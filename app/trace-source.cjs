const {traceID,traceLinks}=require('./trace-input.js')
const fs=require('node:fs'),path=require('node:path')
const {Readable,Transform}=require('node:stream')
const {pipeline}=require('node:stream/promises')
const ua='Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'
const allowed=['douyin.com','iesdouyin.com','snssdk.com','douyinvod.com','douyincdn.com','bytevod.com','bytecdn.cn','amemv.com','douyinpic.com','volcvod.com','toutiaovod.com','zjcdn.com','bytedance.com']
function trusted(value){
  const u=new URL(value)
  if(!['https:','http:'].includes(u.protocol)||u.port||u.username||u.password||
    !allowed.some(x=>u.hostname===x||u.hostname.endsWith('.'+x)))throw Error('作品跳转至不支持的地址')
  u.protocol='https:'
  return u.href
}
// 只判断资源地址。不能据此断言视频画面中没有水印。
function markedMedia(value){
  if(/\/playwm\//i.test(value))return true
  try{
    for(const [name,flag] of new URL(value).searchParams){
      if(/^(wm|watermark)$/i.test(name)&&/^(1|true)$/i.test(flag))return true
    }
  }catch{}
  return false
}
function alternateMedia(value){
  // 只移除命中的标记，保留其他参数的原始编码与顺序。
  const u=new URL(value)
  u.pathname=u.pathname.replace(/\/playwm\//ig,'/play/')
  u.search=u.search.slice(1).split('&').filter(pair=>{
    const [[key,val]=[]]=new URLSearchParams(pair)
    return !(/^(watermark|wm)$/i.test(key)&&/^(1|true)$/i.test(val))
  }).join('&')
  return u.href
}
function checkMedia(value){
  if(value&&markedMedia(value)){
    const e=Error('视频地址含水印标记，已跳过该资源')
    e.code='MARKED_MEDIA'
    throw e
  }
}
async function request(url,method,signal,referer='',maxTime=15000,stopOnID=false){
  const timeout=AbortSignal.timeout(maxTime)
  for(let i=0;i<8;i++){
    signal.throwIfAborted()
    url=trusted(url)
    if(referer)checkMedia(url)
    if(stopOnID&&traceID(url))return {url}
    let r
    try{
      r=await fetch(url,{method:method==='RANGE'?'GET':method,redirect:'manual',headers:{'User-Agent':ua,...(method==='RANGE'?{Range:'bytes=0-0'}:{}),'Accept-Encoding':'identity',Accept:referer?'*/*':'text/html',...(referer?{Referer:referer}:{})},signal:AbortSignal.any([signal,timeout])})
    }catch(e){
      signal.throwIfAborted()
      throw Error(timeout.aborted?'访问超时，请稍后重试':'无法连接抖音，请检查网络'+(e.cause?.code?'（'+e.cause.code+'）':''))
    }
    if(r.status>=300&&r.status<400&&r.headers.has('location')){
      await r.body?.cancel()
      url=new URL(r.headers.get('location'),url).href
      continue
    }
    if(method==='HEAD'&&referer&&[404,405,501].includes(r.status)){
      await r.body?.cancel()
      method='RANGE'
      continue
    }
    if(!r.ok){
      await r.body?.cancel()
      throw Error('平台未提供可用内容（HTTP '+r.status+'）')
    }
    if(method==='RANGE')await r.body?.cancel()
    return r
  }
  throw Error('作品链接跳转次数过多')
}
async function htmlText(res){
  if(!res.headers.get('content-type')?.includes('text/html')){await res.body?.cancel();throw Error('未返回公开作品页面')}
  let len=0,chunks=[]
  for await(const data of res.body){
    len+=data.length
    if(len>6000000)throw Error('作品页面过大')
    chunks.push(data)
  }
  return Buffer.concat(chunks).toString('utf8')
}
function readItem(html,id){
  const blocks=[]
  const raw=html.match(/(?:window\.)?_ROUTER_DATA\s*=\s*([\s\S]*?)<\/script>/i)
  if(raw)blocks.push(raw[1].trim().replace(/;\s*$/,''))
  for(const m of html.matchAll(/<script[^>]+(?:id=["'](?:RENDER_DATA|__NEXT_DATA__)["']|type=["']application\/json["'])[^>]*>([\s\S]*?)<\/script>/gi)){
    try{blocks.push(m[1].trim().startsWith('%')?decodeURIComponent(m[1]):m[1])}catch{}
  }
  for(const b of blocks){
    let root
    try{root=JSON.parse(b.replace(/("(?:aweme_id|awemeId|itemId)"\s*:\s*)(\d{15,})/g,'$1"$2"'))}catch{continue}
    const stack=[root]
    while(stack.length){
      const item=stack.pop()
      if(!item||typeof item!=='object')continue
      const key=item.aweme_id??item.awemeId??item.itemId
      if(String(key)===id&&item.video)return item
      for(const child of Object.values(item))if(child&&typeof child==='object')stack.push(child)
    }
  }
  const visible=html.replace(/<(script|style|noscript)\b[^>]*>[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim()
  if(!visible&&/byted_acrawler/i.test(html)&&/__ac_nonce/.test(html)){
    throw Object.assign(Error('抖音返回浏览器检查页，未取得作品信息'),{code:'VERIFY_PAGE',kind:'BROWSER_CHECK'})
  }
  if(/^(?:please wait[. …]*|请稍候[. …]*)$/i.test(visible)||/安全验证|完成验证后继续|请完成验证|访问过于频繁|请拖动滑块|异常访问|人机验证/.test(visible.slice(0,300))){
    throw Object.assign(Error('抖音返回等待或验证页面，未取得作品信息'),{code:'VERIFY_PAGE'})
  }
  if(/作品已删除|视频已删除|视频不存在|作品不存在/.test(visible))throw Error('该作品已删除或不可访问')
  throw Object.assign(Error('页面未包含该作品的视频数据，请确认作品可见或检查页面结构'),{code:'NO_DETAIL'})
}
function sources(item){
  const video=item.video,addr=video.play_addr||video.playAddr
  const pool=new Map()
  const marked=new Set()
  function add(url,label,meta={}){
    try{
      let href=trusted(url)
      if(markedMedia(href)){
        marked.add(href)
        href=alternateMedia(href)
        if(markedMedia(href))return
      }
      if(!pool.has(href))pool.set(href,{url:href,label,...meta})
    }catch{}
  }
  function addrList(a,label,gear={}){
    const pixels=(a?.width||gear.width||video.width||0)*(a?.height||gear.height||video.height||0)
    const declared=Number(a?.data_size||a?.dataSize)||0
    const bitrate=Number(gear.bit_rate||gear.bitRate)||Math.round(declared*8000/(video.duration||1))
    const h264=label.includes('H.264')||/h264|avc/i.test(gear.gear_name||gear.codec_type||'')||gear.is_h265===0
    const meta={pixels,declared,bitrate,h264,mirror:declared?{}:null,width:a?.width||gear.width||video.width,height:a?.height||gear.height||video.height}
    const list=a?.url_list||a?.urlList||a?.src||a
    if(Array.isArray(list))for(const url of list.slice(0,3))add(url,label,meta)
    else if(typeof list==='string')add(list,label,meta)
  }
  const uri=addr?.uri||video.vid
  if(typeof uri==='string'&&/^[a-z0-9_-]{8,128}$/i.test(uri)){
    const play='https://www.douyin.com/aweme/v1/play/?'
    add(play+new URLSearchParams({video_id:uri,line:'0',ratio:'default',improve_bitrate:'1',watermark:'0',media_type:'4',vr_type:'0',is_play_url:'1',source:'PackSourceEnum_AWEME_DETAIL'}),'高清播放')
    add(play+new URLSearchParams({video_id:uri,ratio:'1080p'}),'标准播放')
  }
  addrList(addr,'分享页视频')
  addrList(video.play_addr_h264||video.playAddrH264,'H.264')
  const rates=video.bit_rate||video.bitRateList||video.bit_rate_list||video.bitRate
  for(const rate of Array.isArray(rates)?rates:[]){
    if(!rate)continue
    const name=String(rate.gear_name||rate.gearName||'多码率').slice(0,28)
    addrList(rate.play_addr_h264||rate.playAddrH264,'H.264 '+name,rate)
    addrList(rate.play_addr||rate.playAddr,name,rate)
  }
  addrList(video.download_addr||video.downloadAddr,'公开下载')
  return {candidates:[...pool.values()],marked:marked.size}
}
function validType(r,player=false){
  const type=(r.headers.get('content-type')||'').toLowerCase()
  return (player&&type.startsWith('audio/'))||type.startsWith('video/')||type.startsWith('application/octet-stream')
}
async function resolveSource(input,signal,send=request,onCaption){
  const [link]=traceLinks(input)
  if(!link)throw Error('请粘贴有效的抖音作品链接或作品 ID')
  let id=traceID(link)
  if(!id){
    const landing=await send(link,'GET',signal,'',15000,true)
    id=traceID(landing.url)
    if(!id&&/text\/html/i.test(landing.headers?.get('content-type')||'')){
      try{readItem(await htmlText(landing),'')}catch(e){if(e.code==='VERIFY_PAGE')throw e}
    }else await landing.body?.cancel()
    if(!id)throw Error('短链没有指向单个作品，请复制作品详情链接')
  }
  const page='https://www.douyin.com/video/'+id
  const mobile='https://www.iesdouyin.com/share/video/'+id+'/'
  let detail,error
  for(const source of [mobile,page]){
    try{
      const html=await htmlText(await send(source,'GET',signal))
      detail=readItem(html,id);break
    }catch(e){signal.throwIfAborted();if(e.code==='VERIFY_PAGE'||/HTTP (401|403|429)/.test(e.message))throw e;error??=e}
  }
  let desktop,playerError
  if(send.player){
    try{
      const result=await send.player(page,signal,detail||{video:{}})
      desktop=Array.isArray(result)?{urls:result}:result
    }catch(e){
      signal.throwIfAborted()
      if(e.code==='VERIFY_PAGE'||/HTTP (401|403|429)/.test(e.message))throw e
      playerError=e
    }
  }
  const native=desktop?.native
  const exact=native&&String(native.aweme_id)===id&&native.video?native:null
  detail=detail||exact
  if(!detail)throw playerError||error
  const caption=String(detail.desc||detail.title||'').split('#',1)[0].trim()
  onCaption?.(id,caption)
  const {candidates,marked:initialMarks}=sources(detail)
  let marked=initialMarks
  if(exact){
    const extra=exact===detail?{candidates,marked:0}:sources(exact)
    marked+=extra.marked
    for(const x of extra.candidates){
      if(x.label==='分享页视频')x.label='作品详情'
      x.label+=(x.pixels?' · '+Number(x.width)+'×'+Number(x.height):'')
    }
    if(exact!==detail)candidates.unshift(...extra.candidates)
  }
  for(const url of desktop?.urls||[]){
    try{candidates.push({url:trusted(url),label:'官方播放器',player:true})}catch{}
  }
  const rank=(a,b)=>Number(!!b.h264)-Number(!!a.h264)||(b.pixels||0)-(a.pixels||0)||(b.bitrate||0)-(a.bitrate||0)||(b.declared||0)-(a.declared||0)
  candidates.sort(rank)
  let skipped=0,probeError
  const unavailable='检测到水印标记，未找到可用的替代资源，已停止保存'
  if(!candidates.length&&marked)throw Error(unavailable)
  if(!candidates.length)throw Error('该作品没有公开的视频轨道，图文作品不支持视频溯源')
  const checked=[]
  // 按顺序探测，遇到明确限流时不继续请求余下地址。
  const seen=new Set(),confirmed=new Set(),reserve=[]
  for(const x of candidates){
    if(seen.has(x.url))continue
    seen.add(x.url)
    signal.throwIfAborted()
    try{
      checkMedia(x.url)
      if(x.mirror&&confirmed.has(x.mirror)){reserve.push(x);continue}
      const r=await send(x.url,'HEAD',signal,page,12000)
      checkMedia(r.url)
      if(!validType(r,x.player))continue
      const bytes=Number(r.headers.get('content-range')?.split('/')[1]||r.headers.get('content-length'))||0
      if(x.mirror&&bytes===x.declared)confirmed.add(x.mirror)
      checked.push({...x,audioOnly:/^audio\//i.test(r.headers.get('content-type')||''),bytes})
    }catch(e){if(/HTTP 429/.test(e.message))throw e;if(e.code==='MARKED_MEDIA')skipped++;else if(!probeError||/HTTP 403/.test(e.message))probeError=e}
  }
  signal.throwIfAborted()
  const options=checked.sort((a,b)=>Number(a.audioOnly)-Number(b.audioOnly)||b.bytes-a.bytes||rank(a,b))
  if(options[0]?.audioOnly)throw Error('仅取得音轨，未找到可用视频')
  if(!options.length&&playerError&&(!probeError||/HTTP 404/.test(probeError.message)))throw playerError
  if(!options.length&&probeError)throw probeError
  if(!options.length&&(marked||skipped))throw Error(unavailable)
  if(!options.length)throw Error('未能确认视频播放地址，请检查作品是否公开或稍后重试')
  for(const x of options)x.backups=x.mirror?reserve.filter(y=>y.mirror===x.mirror):[]
  return {id,page,marked,skipped,caption,title:String(detail.desc||detail.title||'抖音视频 '+id).replace(/\s+/g,' ').slice(0,140),author:String(detail.author?.nickname||'').slice(0,60),seconds:Math.round((detail.video.duration||0)/1000),options}
}
function qcPolicy(meta,bytes){
  const {w,h,d,bitrate}=meta
  const longer=Math.max(w,h),shorter=Math.min(w,h)
  const ok=shorter*16===longer*9&&shorter>=720&&shorter<=1440&&d>=4&&d<=300&&bitrate>=516000&&bytes<=1000*1024*1024
  return {ok,w:w>h?2560:1440,h:w>h?1440:2560,d:Math.min(300,Math.max(4,d))}
}
async function adapt(engine,file,temp,progress){
  const meta=await engine.probe(file)
  const profile=qcPolicy(meta,fs.statSync(file).size)
  if(profile.ok)return {file,adapted:false}
  const {w,h,d}=profile
  const dest=path.join(temp,'千川.mp4')
  const rate=Math.round(Math.min(60,Math.max(24,meta.fps)))
  const frames=Math.min(300*rate,Math.max(4*rate,Math.round(d*rate)))
  const filter='scale='+w+':'+h+':force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad='+w+':'+h+':(ow-iw)/2:(oh-ih)/2,setsar=1,fps='+rate+',tpad=stop_mode=clone:stop_duration=4,format=yuv420p'
  const opts=['-v','error','-nostdin','-n','-progress','pipe:1','-filter_threads','2','-protocol_whitelist','file,pipe','-i',file,'-map','0:v:0','-vf',filter,'-c:v','libx264','-preset','veryfast','-threads','5','-b:v','12M','-minrate','12M','-maxrate','12M','-bufsize','24M','-x264-params','nal-hrd=cbr:force-cfr=1']
  if(meta.audio)opts.push('-map','0:a:0','-af','apad','-c:a','aac','-b:a','160k')
  opts.push('-t',String(frames/rate),'-map_metadata','-1','-movflags','+faststart',dest)
  await engine.run(path.join(engine.dir,'ffmpeg.exe'),opts,temp,s=>{
    const time=s.match(/out_time_us=(\d+)/)
    if(time)progress(Math.min(99,Math.floor(Number(time[1])/10000/d)))
  })
  const output=await engine.probe(dest)
  if(!qcPolicy(output,fs.statSync(dest).size).ok||Math.abs(output.d-d)>.15||output.audio!==meta.audio)throw Error('转码后的尺寸、码率或时长不符合适配规则')
  return {file:dest,adapted:true}
}
async function transfer(opt,ref,file,signal,progress,send=request){
  checkMedia(opt.url)
  const r=await send(opt.url,'GET',signal,ref,900000)
  try{checkMedia(r.url)}catch(e){await r.body?.cancel();throw e}
  if(!validType(r,opt.player)){await r.body?.cancel();throw Error('返回内容不是视频')}
  const size=Number(r.headers.get('content-length'))||opt.bytes
  let got=0,prev=-1
  const meter=new Transform({transform(buf,_,done){
    got+=buf.length
    const pc=size?Math.min(99,Math.floor(got*100/size)):0
    if(pc!==prev){progress(pc,got);prev=pc}
    done(null,buf)
  }})
  await pipeline(Readable.fromWeb(r.body),meter,fs.createWriteStream(file,{flags:'wx'}),{signal})
  if(!got||size&&size!==got)throw Error('文件大小不符，可能下载中断')
}
function filename(title,id){
  return String(title).replace(/[\\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,50).replace(/[. ]+$/g,'')+'_'+id
}
function publish(file,folder,base){
  for(let i=0;i<1000;i++){
    const output=path.join(folder,base+(i?' ('+i+')':'')+'.mp4')
    try{
      try{fs.linkSync(file,output)}
      catch(e){
        if(e.code==='EEXIST')throw e
        fs.copyFileSync(file,output,fs.constants.COPYFILE_EXCL)
      }
      return output
    }
    catch(e){if(e.code!=='EEXIST')throw e}
  }
  throw Error('同名文件过多，请更换保存目录')
}
module.exports={markedMedia,alternateMedia,resolveSource,readItem,request,transfer,qcPolicy,adapt,publish,filename}
