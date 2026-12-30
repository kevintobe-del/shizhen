const ytSession=require('./yt-session.cjs')
const fs = require('node:fs')
const path = require('node:path')
const {spawn} = require('node:child_process')
const {randomUUID} = require('node:crypto')
const {applyAssets}=require('./library.cjs')
const {variant}=require('./variants.cjs')

const sizes = {'9:16':[1080,1920],'16:9':[1920,1080],'1:1':[1080,1080],'4:3':[1440,1080],'3:4':[1080,1440]}
const even = n => 2 * Math.max(1,Math.round(n/2))
function num(v,min,max) {
  const n=Number(v)
  if (!Number.isFinite(n) || n<min || n>max) throw Error('参数应在 '+min+' 至 '+max+' 之间')
  return n
}
function geometry(w,h,fit,i) {
  const resize='scale='+w+':'+h+':force_original_aspect_ratio='
  if(fit==='crop') return resize+'increase,crop='+w+':'+h+',setsar=1'
  if(fit==='pad') return resize+'decrease:force_divisible_by=2,pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2,setsar=1'
  return 'split=2[bg'+i+'][fg'+i+'];[bg'+i+']'+resize+'increase,crop='+w+':'+h+',setsar=1,gblur=sigma=32[b'+i+'];[fg'+i+']'+resize+'decrease:force_divisible_by=2,setsar=1[f'+i+'];[b'+i+'][f'+i+']overlay=(W-w)/2:(H-h)/2:shortest=1,setsar=1'
}
function cleanName(s) {
  return String(s||'成片').replace(/[<>:"/\\|?*\x00-\x1F]/g,'_').slice(0,65)
}
function masks(o,p) {
  const x=Math.max(2,Math.round(p.w*num(o.left,0,99)/100)),y=Math.max(2,Math.round(p.h*num(o.top,0,99)/100))
  const w=Math.min(p.w-x-2,Math.round(p.w*num(o.width,1,100)/100)),h=Math.min(p.h-y-2,Math.round(p.h*num(o.height,1,100)/100))
  if(w<3||h<3) throw Error('修复区域太小或超出画面')
  return 'delogo=x='+x+':y='+y+':w='+w+':h='+h+','
}
class Engine {
  constructor(resources) {
    this.resources=resources
    this.dir=path.join(resources,'ffmpeg')
    this.fetcher=path.join(resources,'yt-dlp','yt-dlp.exe')
    this.cache=new Map()
  }
  cancel() {
    this.cancelled=true
    this.fetchAbort?.abort()
    this.publicJob?.stop()
    for(const worker of this.workers||[])worker.cancel()
    if(this.child) this.child.kill()
  }
  run(exe,args,dir,receive=()=>{}) {
    if(this.cancelled) throw Error('已取消')
    return new Promise((resolve,reject)=>{
      const proc=spawn(exe,args,{windowsHide:true,cwd:dir,stdio:['ignore','pipe','pipe']})
      this.child=proc
      let err='',data=''
      proc.stdout.setEncoding('utf8').on('data',s=>{data=(data+s).slice(-2000000);receive(s)})
      proc.stderr.setEncoding('utf8').on('data',s=>err=(err+s).slice(-1000))
      proc.on('error',reject)
      proc.on('close',code=>{
        this.child=null
        if(this.cancelled) reject(Error('已取消'))
        else if(code) reject(Error(err.trim()||'处理失败，错误码 '+code))
        else resolve(data)
      })
    })
  }
  async probe(file,allowAudioOnly=false) {
    if(this.cache.has(file)) return this.cache.get(file)
    const raw=await this.run(path.join(this.dir,'ffprobe.exe'),['-v','error','-protocol_whitelist','file,pipe','-show_streams','-show_format','-of','json',file])
    const meta=JSON.parse(raw),v=meta.streams.find(x=>x.codec_type==='video'&&!x.disposition?.attached_pic)
    let w=v?.width,h=v?.height,d=Number(v?.duration)||Number(meta.format.duration)
    if(allowAudioOnly&&!v&&Number.isFinite(d)&&d>0&&meta.streams.some(x=>x.codec_type==='audio'))return {d,audio:true,file}
    if(!(w&&h&&d>0&&isFinite(d))) throw Error('未找到有效视频流或时长')
    if(Math.abs(v.side_data_list?.find(x=>x.rotation)?.rotation||0)%180===90) [w,h]=[h,w]
    const [n,div]=String(v.avg_frame_rate||v.r_frame_rate).split('/').map(Number)
    const p={w,h,d,audio:meta.streams.some(x=>x.codec_type==='audio'),codec:v.codec_name,file,fps:(div&&n/div)||30,bitrate:Number(v.bit_rate)||0}
    this.cache.set(file,p)
    return p
  }
  async download(url,folder,progress) {
    const uri=new URL(url)
    if(!['http:','https:'].includes(uri.protocol) || uri.username || uri.password || !/^https?:\/\//i.test(url)) throw Error('请输入公开的视频地址')
    if(!ytSession.douyin(url))return this.fetchVideo(url,folder,progress,[])
    this.fetchAbort=new AbortController()
    await ytSession.pace(this.fetchAbort.signal)
    if(!ytSession.has()&&require('./trace-input.js').traceLinks(url).length){
      // 复用本地公开作品解析、校验和补音轨流程，临时状态与一刀不剪的记录隔离。
      const {TraceJobs}=require('./trace-jobs.cjs')
      const job=this.publicJob=new TraceJobs(this.resources,folder,event=>{
        const row=event.trace?.current[0]
        if(row?.progress)progress(row.progress)
      })
      job.start({mode:'source',text:url,dir:folder})
      await job.promise
      this.publicJob=null
      if(this.cancelled)throw Error('已取消')
      const row=job.current[0]
      if(row.result)return row.result
      const blocked=ytSession.classify(row.message||'')
      if(blocked)throw ytSession.block(blocked)
      if(/已删除|仅图文|图文作品|水印标记/.test(row.message||''))throw Error(row.message)
      await ytSession.pace(this.fetchAbort.signal)
    }
    try{
      return await ytSession.withSession(extra=>this.fetchVideo(url,folder,progress,['--extractor-retries','0','--sleep-requests','1',...extra]))
    }catch(e){
      if(this.cancelled)throw Error('已取消')
      const kind=ytSession.classify(e.message)
      if(kind)throw ytSession.block(kind)
      if(/会话文件|Netscape/.test(e.message))throw e
      throw Error('抖音下载失败，请确认作品公开、网络可用且链接未过期。')
    }
  }
  async fetchVideo(url,folder,progress,extra){
    const log=await this.run(this.fetcher,['--ignore-config',...extra,'--no-playlist','--no-overwrites','--no-cache-dir','--no-part','--socket-timeout','20','--retries',extra.length?'0':'2','--ffmpeg-location',this.dir,'--newline','--no-simulate','--print','after_move:filepath','--progress','-f','bv*[ext=mp4]+ba[ext=m4a]/b[ext=mp4]/b','--windows-filenames','-o','%(title).70s-%(id)s.%(ext)s','--',url],folder,str=>{
      let m=str.match(/(\d+(?:\.\d+)?)%/)
      if(m)progress(Number(m[1]))
    })
    const file=fs.readdirSync(folder).find(x=>/\.(mp4|mov|webm|mkv|m4v)$/i.test(x))
    if(!file) throw Error('未获得视频文件 '+log.slice(-160))
    const saved=path.join(folder,file)
    await this.probe(saved)
    return saved
  }
  async encode(args,filter,duration,dest,progress) {
    const opts=['-hide_banner','-loglevel','error','-nostdin','-n','-progress','pipe:1','-filter_complex_threads','4',...args,...filter,
        '-c:v','libx264','-preset','veryfast','-crf','19','-threads','6','-pix_fmt','yuv420p','-c:a','aac','-b:a','192k','-movflags','+faststart','-t',String(duration),dest]
    let pending=''
    await this.run(path.join(this.dir,'ffmpeg.exe'),opts,path.dirname(dest),chunk=>{
      pending+=chunk
      let lines=pending.split('\n');pending=lines.pop()
      for(const l of lines) if(l.startsWith('out_time_us='))progress((parseInt(l.slice(12))||0)/10000/duration)
    })
    const m=await this.probe(dest)
    if(m.d+0.35<duration) throw Error('成片时长异常，已停止导出')
  }
  async single(o,file,dest,progress) {
    const p=await this.probe(file),edit=o.mode==='edit'
    const speed=edit?num(o.speed,0.5,2):1, start=edit?num(o.head,0,600):0
    const duration=(p.d-start-(edit?num(o.tail,0,600):0))/speed
    if(duration<0.1)throw Error('裁剪后视频过短')
    const [w,h]=sizes[o.ratio]||[even(p.w),even(p.h)]
    let video=o.mode==='erase'?masks(o,p):''
    if(edit && Number(o.zoom)>0) {
      const k=1-num(o.zoom,0,35)/100
      video+='crop=trunc(iw*'+k+'/2)*2:trunc(ih*'+k+'/2)*2,'
    }
    video+= o.ratio==='原始'&&!Number(o.zoom)?'pad=ceil(iw/2)*2:ceil(ih/2)*2,setsar=1':geometry(w,h,o.fit,0)
    video+=',setpts=(PTS-STARTPTS)/'+speed
    let audio='asetpts=PTS-STARTPTS,atempo='+speed+',volume='+(edit?num(o.volume,0,300)/100:1)
    if(edit) {
      if(o.style==='warm')video+=',colorbalance=rs=.06:bs=-.06,eq=saturation=1.12'
      if(o.style==='clear')video+=',eq=contrast=1.06:brightness=.03:saturation=1.08,unsharp=5:5:.45'
      if(o.fade) {
        const d=Math.min(.45,duration/3)
        video+=',fade=in:d='+d+',fade=out:st='+(duration-d)+':d='+d
        audio+=',afade=in:d='+d+',afade=out:st='+(duration-d)+':d='+d
      }
    }
    let args=['-ss',String(start),'-protocol_whitelist','file,pipe','-i',file]
    await this.encode(args,['-filter_complex','[0:v:0]'+video+'[out]','-map','[out]',...(p.audio?['-map','0:a:0','-af',audio]:[]),'-fps_mode','vfr'],duration,dest,progress)
  }
  async mix(o,index,dest,progress) {
    const sources=[]
    for(const file of o.files)sources.push(await this.probe(file))
    const intro=o.mode==='gold'?await this.probe(o.intro||o.files[0]):null
    const [w,h]=sizes[o.ratio]||sizes['9:16']
    const total=num(o.seconds,4,300), clips=[],args=[],graph=[]
    let remain=total
    if(intro) {
      const d=Math.min(num(o.lead,0.2,10),intro.d,total-0.5)
      clips.push({p:intro,start:0,d});remain-=d
    }
    let order=[...sources]
    for(let i=order.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]]
    }
    let n=0
    const cuts=o.mode==='story'?[0,...(o.cuts||[]).map(t=>num(t,0,total)),total]:null
    if(cuts&&cuts.length>102)throw Error('镜头数量过多')
    while(remain>.001) {
      const p=order[(index+n++)%order.length]
      const d=cuts?cuts[n]-cuts[n-1]:Math.min(remain,Math.max(2,Math.min(6,total/Math.max(2,sources.length))),Math.max(1,p.d))
      if(!(d>0))throw Error('请检查分镜时间')
      clips.push({p,d,start:Math.random()*Math.max(0,p.d-d)})
      remain-=d
      if(clips.length>160)throw Error('镜头过多，请缩短成片时长')
    }
    const hasAudio=clips.some(c=>c.p.audio)
    for(let i=0;i<clips.length;i++) {
      const {p,d,start}=clips[i]
      args.push('-threads','1','-ss',String(start),'-t',String(d),'-protocol_whitelist','file,pipe','-i',p.file)
      graph.push('['+i+':v:0]'+geometry(w,h,o.fit,i)+',fps=30,format=yuv420p,tpad=stop_mode=clone:stop_duration='+d+',trim=duration='+d+',setpts=PTS-STARTPTS[v'+i+']')
      if(hasAudio)graph.push((p.audio?'['+i+':a:0]aresample=48000,aformat=channel_layouts=stereo,apad':'anullsrc=r=48000:cl=stereo')+',atrim=duration='+d+',asetpts=PTS-STARTPTS[a'+i+']')
    }
    graph.push(clips.map((_,i)=>'[v'+i+']'+(hasAudio?'[a'+i+']':'')).join('')+'concat=n='+clips.length+':v=1:a='+(hasAudio?'1[m0][a]':'0[m0]'))
    let k=0
    for(const img of o.pics||[]) {
      args.push('-protocol_whitelist','file,pipe','-i',img)
      const from=(intro?clips[0].d:0), step=(total-from)/o.pics.length
      graph.push('['+(clips.length+k)+':v]scale='+even(w*.28)+':'+even(h*.35)+':force_original_aspect_ratio=decrease[p'+k+']')
      graph.push('[m'+k+'][p'+k+']overlay=W-w-38:H-h-64:enable=\'between(t,'+(from+k*step)+','+(from+(k+.86)*step)+')\'[m'+(k+1)+']')
      k++
    }
    if(o.mark?.trim()) {
      fs.writeFileSync(path.join(path.dirname(dest),'brand.txt'),o.mark.slice(0,60),'utf8')
      graph.push("[m"+k+"]drawtext=fontfile='C\\:/Windows/Fonts/msyh.ttc':textfile=brand.txt:expansion=none:fontsize="+Math.round(w/26)+":fontcolor=white@0.8:shadowcolor=black@0.5:shadowx=2:shadowy=2:x='(w-tw)*(0.5+0.45*sin(t/3))':y='(h-th)*(0.5+0.43*cos(t/4))'[m"+(k+1)+']')
      k++
    }
    const layers=applyAssets(this.resources,o,clips,args,graph,k,w,h,hasAudio)
    await this.encode(args,['-filter_complex',graph.join(';'),'-map','[m'+layers.k+']',...(layers.a?['-map','['+layers.a+']']:[])],total,dest,progress)
    return {clips:clips.map(c=>[path.basename(c.p.file),+c.start.toFixed(3),+c.d.toFixed(3)]),layers:layers.selected}
  }
  async batch(o,report) {
    if(o.mode==='fetch')o={...o,files:ytSession.unique(o.files)}
    const mix=['gold','mix','story'].includes(o.mode)
    const copies=o.mode==='dedup'?Math.floor(num(o.versions||1,1,20)):1
    const count=mix?Math.floor(num(o.count,1,100)):o.files.length*copies
    const folder=path.join(o.output,'拾帧_'+new Date().toISOString().replace(/\D/g,'').slice(0,14)+'_'+randomUUID().slice(0,6))
    fs.mkdirSync(folder)
    let cursor=0
    const work=async worker=>{while(cursor<count&&!this.cancelled) {
      const i=cursor++,source=o.files[Math.floor(i/copies)]
      const label=mix?cleanName(o.name)+'_'+(i+1):o.mode==='fetch'?source:path.basename(source)+(copies>1?' · 版本 '+(1+i%copies):'')
      const row={id:randomUUID(),label,mode:o.mode,progress:0,index:i+1,count,folder,time:Date.now()}
      const send=(state,extra={})=>report({...row,state,...extra})
      if(this.cancelled)break
      send('处理中')
      const progress=n=>{const v=Math.max(row.progress,Math.min(99,Math.floor(n)));if(v!==row.progress){row.progress=v;send('处理中')}}
      const temp=fs.mkdtempSync(path.join(folder,'.working-'))
      try {
        let file=path.join(temp,'temp.mp4')
        if(mix) row.params=await worker.mix(o,i,file,progress)
        else if(o.mode==='dedup')row.params=await variant(worker,o,source,file,progress)
        else if(o.mode==='fetch')file=await worker.download(source,temp,progress)
        else await worker.single(o,source,file,progress)
        if(this.cancelled) throw Error('已取消')
        const name=String(i+1).padStart(3,'0')+'_'+(o.mode==='fetch'?path.basename(file):cleanName(mix?label:path.parse(label).name)+'.mp4')
        const result=path.join(folder,name)
        if(fs.existsSync(result))throw Error('同名文件已存在')
        fs.renameSync(file,result)
        if(row.params)fs.writeFileSync(result+'.json',JSON.stringify(row.params,null,2))
        send('已完成',{progress:100,result})
      } catch(e) {
        send(this.cancelled?'已取消':'失败',{error:e.message})
      } finally {
        fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})
      }
    }}
    const parallel=o.mode==='dedup'?Math.min(count,Math.floor(num(o.parallel||1,1,5))):1
    this.workers=Array.from({length:parallel},()=>new Engine(this.resources))
    const results=await Promise.allSettled(this.workers.map(work))
    const error=results.find(x=>x.status==='rejected')
    if(error)throw error.reason
  }
}
module.exports={Engine,sizes}
