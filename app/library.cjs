const path=require('node:path'),fs=require('node:fs')
const kinds=['stickers','lightfx','masks','textures','transitions','bgm']
let items
function catalog(resources,media){
  if(!items){
    items=[]
    for(const kind of kinds){
      const base=path.join(resources,'library',kind==='bgm'?'bgm_mixkit':'effects/'+kind)
      if(!fs.existsSync(base))continue
      const names=fs.readdirSync(base).filter(s=>/^[a-z0-9_-]+\.(png|mp3|wav)$/i.test(s)).sort()
      names.forEach((name,i)=>{
        const id=kind+'-'+path.parse(name).name
        items.push({kind,id,num:i+1,ext:path.extname(name).slice(1).toUpperCase(),file:path.join(base,name),url:'szmedia://local/'+id})
      })
    }
  }
  if(media)for(const x of items)media.set(x.id,x.file)
  return items.map(({file,...row})=>row)
}
function choose(resources,selections,kind){
  if(!selections?.[kind])return
  catalog(resources)
  const group=items.filter(x=>x.kind===kind)
  const selected=selections[kind]==='random'?group[Math.floor(Math.random()*group.length)]:group.find(x=>x.id===selections[kind])
  if(!selected)throw Error('素材不存在，请在素材库重新选择')
  return selected
}
function applyAssets(resources,o,clips,args,graph,k,w,h,hasAudio){
  let a=hasAudio?'a':'',selected=[]
  for(const kind of kinds){
    const item=choose(resources,o.layers,kind)
    if(!item)continue
    const input=clips.length+(o.pics||[]).length+selected.length
    selected.push({kind,number:item.num})
    if(kind==='bgm'){
      const gain=Number(o.musicVolume??16)
      if(!(gain>=0&&gain<=100))throw Error('配乐音量超出范围')
      args.push('-stream_loop','-1','-protocol_whitelist','file,pipe','-i',item.file)
      graph.push('['+input+':a]atrim=duration='+Number(o.seconds)+',asetpts=PTS-STARTPTS,aresample=48000,aformat=channel_layouts=stereo,volume='+gain/100+'[bed]')
      if(hasAudio)graph.push('[a][bed]amix=inputs=2:duration=first:normalize=0:dropout_transition=0,alimiter=limit=.98[combined]')
      a=hasAudio?'combined':'bed'
      continue
    }
    args.push('-protocol_whitelist','file,pipe','-i',item.file)
    const sticker=kind==='stickers',transition=kind==='transitions'
    const scale=sticker?Math.round(w*.26)+':-2':w+':'+h
    let time=0
    const cuts=clips.slice(0,-1).map(x=>{time+=x.d;return 'between(t,'+(time-.11).toFixed(3)+','+(time+.11).toFixed(3)+')'})
    const condition=transition?":enable='"+(cuts.join('+')||'between(t,0,0.2)')+"'":''
    const position=sticker?'x=W*0.055:y=H*0.105':'x=0:y=0'
    const alpha=Number(o.opacity??85)
    if(!(alpha>=1&&alpha<=100))throw Error('画面素材透明度超出范围')
    graph.push('['+input+':v]scale='+scale+',format=rgba,colorchannelmixer=aa='+alpha/100+'[layer'+k+']')
    graph.push('[m'+k+'][layer'+k+']overlay='+position+':eof_action=repeat'+condition+'[m'+(k+1)+']')
    k++
  }
  return {k,a,selected}
}
// 参考片只决定剪辑节奏，成片画面和声音来自新选择的素材。
async function findScenes(engine,file){
  const p=await engine.probe(file)
  const duration=Math.min(300,p.d)
  if(duration<4)throw Error('参考片需至少 4 秒')
  const raw=await engine.run(path.join(engine.dir,'ffmpeg.exe'),['-v','error','-nostdin','-protocol_whitelist','file,pipe','-t',String(duration),'-i',file,'-an','-vf',"fps=10,scale=240:-2,select='gt(scene,0.30)',metadata=print:file=-",'-f','null','-'])
  const times=[...raw.matchAll(/pts_time:\s*([\d.]+)/g)].map(x=>x[1])
  return summarize(times.join('\n'),duration)
}
function summarize(raw,duration){
  const points=[0]
  for(const line of raw.split(/\r?\n/)){
    const t=Number(line.split(',')[0])
    if(t-points.at(-1)>=.55&&t<=duration-.55&&points.length<100)points.push(t)
  }
  return {seconds:+duration.toFixed(3),cuts:points.slice(1).map(x=>+x.toFixed(3))}
}
module.exports={catalog,applyAssets,findScenes}
