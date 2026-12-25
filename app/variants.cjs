const path=require('node:path'),fs=require('node:fs')
const {randomBytes}=require('node:crypto')
const schema={
 speed:[.995,1.008,1],fps:[-.3,.3,0],interval:[60,120,120],frames:[3,5,3],
 crop:[.01,.03,.01],zoom:[.01,.1,.01],brightness:[-.02,.02,0],contrast:[-.03,.03,0],
 saturation:[-.04,.04,0],hue:[-3,3,0],sharp:[.15,.45,.15],gain:[-.5,.5,0],
 rate:[.95,1.1,1],crf:[16,24,16],detail:[.012,.028,.012],grain:[.12,.22,.12],
 marker:[24,128,24],qualityDrift:[0,2,0],rateDrift:[.96,1.04,1]
}
function parameters(o){
  const factor=({low:.4,medium:.7,high:1})[o.strength]||.7
  const p={}
  const seed=randomBytes(4).readUInt32LE()
  let state=seed
  for(const [k,[min,max,center]] of Object.entries(schema)){
    state=(Math.imul(1664525,state)+1013904223)>>>0
    let r=state/4294967296
    const custom=o.manual&&o.bounds?.[k]
    let a=min,b=max
    if(custom){
      a=Number(custom[0]);b=Number(custom[1])
      if(!(a>=min&&b<=max&&a<=b))throw Error('请检查自定义参数范围 '+k)
    }else{
      if(o.preference==='quality')r=.5+(r-.5)*.75
      if(o.preference==='strong')r=r<.5?r*.62:1-(1-r)*.62
      const scale=factor*(o.preference==='quality'?.75:1)
      a=center+(min-center)*scale;b=center+(max-center)*scale
    }
    p[k]=+(a+(b-a)*r).toFixed(['interval','frames','marker'].includes(k)?0:4)
  }
  p.seed=seed
  p.sampleRate=[44100,48000].includes(+o.sampleRate)?+o.sampleRate:seed%2?44100:48000
  p.rounds=Number(o.rounds||1)
  if(![1,2,3].includes(p.rounds))throw Error('编码次数应为 1 至 3')
  return p
}
function frames(o,p,meta,duration){
  const portrait=o.ratio==='9:16'
  const w=portrait?1080:2*Math.ceil(meta.w/2),h=portrait?1920:2*Math.ceil(meta.h/2)
  const rate=Math.max(1,meta.fps+p.fps).toFixed(3)
  let chain=['setpts=(PTS-STARTPTS)/'+p.speed,'fps='+rate]
  if(o.method!=='detail')chain.push('crop=trunc(iw*'+(1-p.crop)+'/2)*2:trunc(ih*'+(1-p.crop)+'/2)*2')
  chain.push(portrait?'scale=1080:1920:force_original_aspect_ratio=increase:flags=lanczos,crop=1080:1920':'scale='+w+':'+h+':flags=lanczos','setsar=1')
  if(o.method!=='detail'){
    if(o.dynamic!==false)chain.push("zoompan=z='1+"+p.zoom+"*(.5+.5*sin(on/45))':x='(iw-iw/zoom)/2':y='(ih-ih/zoom)/2':d=1:s="+w+'x'+h+':fps='+rate)
    chain.push('eq=brightness='+p.brightness+':contrast='+(1+p.contrast)+':saturation='+(1+p.saturation),'hue=h='+p.hue,'unsharp=5:5:'+p.sharp+':5:5:0')
  }
  if(o.detail!==false)chain.push('unsharp=5:5:'+(p.detail*10).toFixed(4)+':5:5:0')
  if(o.grain!==false)chain.push('noise=c0s='+p.grain+':c0f=t+u')
  chain.push('format=yuv420p')
  const count=o.hold&&o.method!=='detail'?Math.max(0,Math.min(24,Math.floor((duration*rate-p.frames-1)/p.interval))):0
  p.holds=count
  let filter='[0:v:0]'+chain.join(',')
  if(!count)return filter+'[video]'
  const refs=Array.from({length:count},(_,i)=>'[ref'+i+']')
  filter+=',split='+(count+1)+'[v0]'+refs.join('')
  for(let i=0;i<count;i++){
    const start=(i+1)*p.interval
    filter+=';[v'+i+']'+refs[i]+'freezeframes=first='+start+':last='+(start+p.frames-1)+':replace='+(start-1)+(i===count-1?'[video]':'[v'+(i+1)+']')
  }
  return filter
}
function encoder(name,q,style){
  const speed=style==='fast',hq=style==='quality'
  switch(name){
    case 'nvenc':return ['-c:v','h264_nvenc','-preset',speed?'p1':hq?'p6':'p3','-rc','vbr','-cq',String(q),'-b:v','0']
    case 'qsv':return ['-c:v','h264_qsv','-preset',hq?'slower':'veryfast','-global_quality',String(q)]
    case 'amf':return ['-c:v','h264_amf','-quality',hq?'quality':'speed','-rc','cqp','-qp_i',String(q),'-qp_p',String(q)]
    default:return ['-c:v','libx264','-preset',speed?'ultrafast':hq?'slow':'veryfast','-crf',String(q),'-threads','5']
  }
}
async function variant(engine,o,file,dest,progress){
  const meta=await engine.probe(file),p=parameters(o)
  let codec=['nvenc','amf','qsv'].includes(o.encoder)?o.encoder:'cpu'
  const copy=o.method==='remux'
  if(copy||o.method==='detail')p.speed=1
  if(copy)p.rounds=1
  const duration=meta.d/p.speed
  let current=file
  for(let round=0;round<p.rounds;round++){
    const last=round===p.rounds-1
    const target=last?dest:path.join(path.dirname(dest),'round'+round+'.mp4')
    const args=['-v','error','-hide_banner','-nostdin','-n','-progress','pipe:1','-filter_complex_threads','3','-protocol_whitelist','file,pipe','-i',current]
    if(copy)args.push('-map','0:v:0','-map','0:a?','-c','copy')
    else{
      if(!round)args.push('-filter_complex',frames(o,p,meta,duration),'-map','[video]')
      else args.push('-map','0:v:0')
      if(meta.audio){
        args.push('-map','0:a:0')
        if(round)args.push('-c:a','copy')
        else{
          const audio=['asetpts=PTS-STARTPTS','atempo='+p.speed]
          if(o.adjustAudio!==false)audio.push('volume='+p.gain+'dB','aresample='+p.sampleRate+':async=1:first_pts=0')
          args.push('-af',audio.join(','),'-c:a','aac','-b:a','160k')
        }
      }
      const cap=Math.max(250000,Math.round(meta.bitrate*p.rate*(round?p.rateDrift:1)))
      if(meta.bitrate)args.push('-maxrate',String(cap),'-bufsize',String(cap*2))
      args.push('-pix_fmt','yuv420p')
    }
    const q=Math.round(p.crf+(round?p.qualityDrift:0))
    const suffix=['-map_metadata','-1','-metadata','comment=Shizhen-'+randomBytes(p.marker).toString('hex'),'-movflags','+faststart',target]
    const work=()=>engine.run(path.join(engine.dir,'ffmpeg.exe'),args.concat(copy?[]:encoder(codec,q,o.preset),suffix),path.dirname(dest),s=>{
      const n=s.match(/out_time_us=(\d+)/)
      if(n)progress((round+Math.min(1,+n[1]/1e6/duration))*100/p.rounds)
    })
    try{await work()}catch(err){
      if(engine.cancelled||copy||codec==='cpu')throw err
      if(fs.existsSync(target))fs.unlinkSync(target)
      p.fallback=codec;codec='cpu';await work()
    }
    current=target
  }
  const actual=await engine.probe(dest)
  if(actual.d+.4<duration)throw Error('导出时长检查未通过')
  return copy?{method:'remux',marker:p.marker,duration:actual.d}:{...p,method:o.method||'full',encoder:codec,duration:actual.d,output:actual.w+'×'+actual.h}
}
module.exports={variant,schema,parameters}
