const fs=require('node:fs'),path=require('node:path')
const {randomUUID}=require('node:crypto')
const {traceID,traceLinks}=require('./trace-input.js')
const {Engine}=require('./media.cjs')
const {resolveSource,request,transfer,adapt,filename,publish}=require('./trace-source.cjs')
const terminal=['已完成','已解析','失败','已停止','重复作品','适配失败']
// 限定在用户选择的目录内，逐层检查已有子目录，避免联接点重定向。
function prepareFolder(base,dir,mode){
  if(!base||!path.isAbsolute(base)||!fs.existsSync(base)||!fs.statSync(base).isDirectory())throw Error('请先浏览并选择可用的保存目录')
  const raw=String(dir||'').trim().replace(/^"(.*)"$/,'$1')||base
  if(raw.split(/[\\/]/).includes('..')||/^[A-Za-z]:(?![\\/])/.test(raw))throw Error('请填写所选目录内的路径，不能使用上级目录')
  const target=path.resolve(base,raw)
  const rel=path.relative(base,target)
  if(path.isAbsolute(rel)||rel==='..'||rel.startsWith('..'+path.sep))throw Error('完整目录需在所选目录下，换位置请先点“浏览”')
  const parts=rel?rel.split(path.sep):[]
  if(mode==='qc')parts.push('千川比例适配')
  if(parts.some(x=>/[<>:"|?*\x00-\x1f]|[ .]$/.test(x)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(x)))throw Error('文件夹名称无效，请检查特殊字符和末尾的句点或空格')
  let dest=base
  try{
    for(const part of parts){
      dest=path.join(dest,part)
      if(!fs.existsSync(dest))fs.mkdirSync(dest)
      const stat=fs.lstatSync(dest)
      if(!stat.isDirectory()||stat.isSymbolicLink())throw Error()
    }
    fs.accessSync(dest,fs.constants.W_OK)
  }catch{throw Error('无法创建或写入文件夹，请检查名称、同名文件和权限：'+dest)}
  return {target,dest}
}
class TraceJobs{
  constructor(resources,data,emit,finished,send=request,guard=false){
    this.guard=guard
    this.interval=guard?3500:0
    this.cache=new Map()
    this.cooldownUntil=0
    this.lastRequest=0
    this.paused=null
    this.checking=false
    this.resources=resources
    this.notesFile=path.join(data,'trace-notes.json')
    this.titleBatch=null
    this.disk=path.join(data,'source-records.json')
    this.emit=emit
    this.finished=finished
    this.send=send
    this.current=[]
    this.records=[]
    this.active=false
    this.directory=''
    this.base=''
    try{
      const old=JSON.parse(fs.readFileSync(this.disk,'utf8'))
      this.cooldownUntil=Number(old.cooldownUntil)||0
      this.current=old.current.map(x=>terminal.includes(x.state)?x:{...x,state:'已停止',message:'上次退出时任务尚未完成'})
      if(old.paused)this.paused={...old.paused,ready:false,message:'上次任务已暂停。请重新检测后继续。'}
      this.titleBatch=old.titleBatch||null
      this.records=old.records
      this.directory=old.directory||''
      this.base=old.base||this.directory
    }catch{}
  }
  log(event,fields={}){
    if(!this.guard)return
    try{
      const file=path.join(path.dirname(this.disk),'trace-diagnostics.jsonl')
      if(fs.existsSync(file)&&fs.statSync(file).size>1024*1024)fs.renameSync(file,file+'.1')
      fs.appendFileSync(file,JSON.stringify({time:new Date().toISOString(),event,...fields})+'\n')
    }catch{}
  }
  async lookup(url,signal,caption,fresh=false){
    const key=traceID(url)||url
    const hit=this.cache.get(key)
    if(!fresh&&hit&&hit.until>Date.now()){
      caption?.(hit.info.id,hit.info.caption)
      this.log('cache',{id:hit.info.id})
      return hit.info
    }
    const delay=this.lastRequest+this.interval-Date.now()
    if(delay>0)await require('node:timers/promises').setTimeout(delay,undefined,{signal})
    signal.throwIfAborted()
    this.lastRequest=Date.now()
    const send=async(...args)=>{
      const phase=!args[3]?'page':'probe'
      try{
        const r=await this.send(...args)
        this.log(phase,{id:traceID(url),host:new URL(args[0]).hostname,status:r.status,type:r.headers?.get('content-type')?.split(';')[0]})
        return r
      }catch(e){
        this.log(phase,{id:traceID(url),status:+(/HTTP (\d+)/.exec(e.message)?.[1]||0),reason:e.kind||e.code||'REQUEST'})
        throw e
      }
    }
    if(this.send.player)send.player=async(...args)=>{
      let urls
      try{urls=await this.send.player(...args)}
      catch(e){this.log('player-failed',{id:traceID(args[0]),reason:e.code||'REQUEST',...e.diagnostic});throw e}
      this.log('player',{id:traceID(args[0]),count:(urls.urls||urls).length,detail:!!urls.native})
      return urls
    }
    const info=await resolveSource(url,signal,send,caption)
    if(this.guard){
      for(const [k,v] of this.cache)if(v.until<=Date.now())this.cache.delete(k)
      if(this.cache.size>=50)this.cache.delete(this.cache.keys().next().value)
      this.cache.set(key,{info,until:Date.now()+60000})
    }
    return info
  }
  async checkAccess(){
    if(!this.paused||this.active||this.checking)throw Error('当前没有可检测的暂停任务')
    if(this.paused.until>Date.now())throw Error('请等冷却结束后再检测')
    this.checking=true
    this.controller=new AbortController()
    this.notify()
    try{
      const info=await this.lookup(this.paused.url,this.controller.signal,null,true)
      this.paused.ready=true
      this.paused.message='检测通过，已找到 '+info.options.length+' 个可用视频地址。点击继续处理剩余任务。'
      this.log('ready',{id:info.id})
    }catch(e){
      this.paused.ready=false
      this.paused.until=Date.now()+(/HTTP 429/.test(e.message)?300000:30000)
      if(/HTTP 429/.test(e.message))this.cooldownUntil=this.paused.until
      this.paused.message=(this.controller.signal.aborted?'已取消检测':e.message)+'。任务仍保留。'
      this.log('check-failed',{reason:e.kind||e.code||'UNAVAILABLE'})
    }finally{this.checking=false;this.controller=null;this.notify(true)}
    return this.snapshot()
  }
  resume(){
    const p=this.paused
    if(!p?.ready||this.active||this.checking)throw Error('请先重新检测')
    return this.start({text:p.links.join('\n'),mode:p.mode,dir:this.directory,base:this.base,retain:true,retry:true},true)
  }
  defer(){
    if(this.active||this.checking)throw Error('请先停止检测')
    this.paused=null
    this.notify(true)
    return this.snapshot()
  }
  notes(){
    if(!fs.existsSync(this.notesFile))return []
    const list=JSON.parse(fs.readFileSync(this.notesFile,'utf8'))
    if(!Array.isArray(list))throw Error('无法读取一刀不剪任务记录')
    return list
  }
  saveNote({batchId,roi,label,rates,directory}){
    const batch=this.titleBatch
    if(this.active||!batch||batch.id!==batchId||!batch.items.length)throw Error('请等待本批下载完成后再保存')
    if(!roi||!label||typeof label!=='string'||!label.startsWith('-'))throw Error('请先计算保本 ROI')
    if(!directory||!path.isAbsolute(directory))throw Error('请选择完整目录')
    const dir=path.resolve(directory)
    const item={id:randomUUID(),time:Date.now(),name:path.basename(dir)||dir,directory:dir,batchId,
      titles:batch.items.map(x=>x.caption),roi,label,rates}
    const list=this.notes()
    fs.writeFileSync(this.notesFile+'.tmp',JSON.stringify([item,...list]))
    fs.renameSync(this.notesFile+'.tmp',this.notesFile)
    return item
  }
  snapshot(){return {active:this.active,checking:this.checking,paused:this.paused,current:this.current,titleBatch:this.titleBatch,total:this.records.length,base:this.base,directory:this.directory}}
  notify(disk=false){
    if(disk){
      try{
        fs.writeFileSync(this.disk+'.tmp',JSON.stringify({cooldownUntil:this.cooldownUntil,paused:this.paused,current:this.current,titleBatch:this.titleBatch,records:this.records,base:this.base,directory:this.directory}))
        fs.renameSync(this.disk+'.tmp',this.disk)
      }catch(e){this.emit({message:'解析记录未能写入磁盘，请检查磁盘空间'})}
    }
    this.emit({trace:this.snapshot()})
  }
  reset(which){
    if(this.active)throw Error('请等本批任务结束')
    if(which==='history')this.records=[]
    else if(which==='done')this.current=this.current.filter(x=>x.state!=='已完成'&&x.state!=='重复作品')
    else if(which==='all')this.current=[]
    this.notify(true)
    return this.snapshot()
  }
  stop(){this.controller?.abort()}
  patch(row,fields,disk=false){
    Object.assign(row,fields)
    if(disk&&row.videoId&&row.title&&row.state!=='重复作品'){
      this.records=[{...row},...this.records.filter(x=>x.videoId!==row.videoId)].slice(0,1000)
    }
    this.notify(disk)
  }
  start({text,mode,dir,base=dir,retain=false,retry=false},resuming=false){
    if(this.checking||this.paused&&!resuming)throw Error('有暂停的任务，请先重新检测或结束本批')
    if(this.active)throw Error('已有溯源任务正在处理')
    if(this.guard&&this.cooldownUntil>Date.now())throw Error('请求冷却中，请在 '+Math.ceil((this.cooldownUntil-Date.now())/1000)+' 秒后重试')
    const links=traceLinks(text)
    if(!links.length||links.length>25)throw Error('请每批输入 1 至 25 条抖音作品链接')
    if(!['source','qc','info'].includes(mode))throw Error('未知溯源模式')
    if(mode!=='info'){
      const {target,dest}=prepareFolder(base,dir,mode)
      this.base=base
      this.directory=target
      this.destination=dest
    }
    const todo=links.map(url=>({id:randomUUID(),url,mode,state:'排队中',videoId:traceID(url),time:Date.now(),progress:0}))
    this.current=retain?[...todo,...this.current.filter(x=>!links.includes(x.url)&&!todo.some(y=>y.videoId&&x.videoId===y.videoId))].slice(0,25):todo
    this.paused=null
    this.active=true
    this.controller=new AbortController()
    this.notify(true)
    const signal=this.controller.signal
    const seen=new Set()
    let index=0,failures=0
    const run=async()=>{
      while(index<todo.length&&!signal.aborted){
        const row=todo[index++]
        try{
          for(let attempt=0;;attempt++){
            try{await this.trace(row,seen,signal);break}
            catch(e){
              if(signal.aborted||attempt>=2||!e.refreshSource)throw e
              this.cache.delete(traceID(row.url)||row.url)
              seen.delete(row.videoId)
              this.log('retrace',{id:row.videoId,attempt:attempt+1})
              this.patch(row,{state:'重新溯源',progress:0})
            }
          }
          failures=0
        }catch(e){
          this.cache.delete(traceID(row.url)||row.url)
          const status=Number(e.message.match(/HTTP (\d+)/)?.[1]||0)
          const verify=e.code==='VERIFY_PAGE'||status===403||status===401
          const transient=e.code==='NO_DETAIL'||/无法连接|超时|HTTP 5/.test(e.message)
          failures=transient?failures+1:0
          this.log('error',{id:row.videoId,phase:row.state,reason:e.kind||e.code||'OTHER',status})
          if(this.guard&&!signal.aborted&&(verify||status===429||failures>=3)){
            const pending=todo.slice(index-Math.max(1,failures))
            const message=verify?e.message+'。请在官方窗口确认作品可访问，完成验证后重新检测。':status===429?'抖音请求受限（429），请等待冷却结束。':'连续 3 条未取得有效数据，请检查网络或官方页面。'
            this.paused={url:row.url,links:pending.map(x=>x.url),mode,ready:false,message,until:verify?0:Date.now()+300000}
            if(status===429)this.cooldownUntil=this.paused.until
            for(const x of pending)Object.assign(x,{state:'已停止',message:x===row?message:x.message||'已暂停，尚未处理'})
            this.log('paused',{id:row.videoId,remaining:pending.length})
            break
          }
          this.patch(row,{state:signal.aborted?'已停止':'失败',message:signal.aborted?'已停止，可继续未完成任务':e.message?.slice(-260)||'溯源失败'},true)
        }
        if(row.mode!=='info'&&row.state!=='重复作品')this.finished?.({...row,label:row.title||row.videoId||row.url,mode:'trace',folder:row.result?path.dirname(row.result):this.directory,error:row.message})
      }
    }
    this.promise=Promise.allSettled([run()]).finally(()=>{
      for(const item of todo)if(!terminal.includes(item.state))item.state='已停止'
      if(mode!=='info'){
        const entries=todo.filter(x=>x.state!=='重复作品'&&x.caption!==undefined)
        const prior=retry&&this.titleBatch?.directory===this.directory?this.titleBatch.items:[]
        const items=new Map(prior.map(x=>[x.videoId,x]))
        for(const {videoId,caption} of entries)items.set(videoId,{videoId,caption})
        this.titleBatch={id:randomUUID(),directory:this.directory,items:[...items.values()]}
      }
      this.active=false;this.controller=null;this.notify(true)
    })
    return this.snapshot()
  }
  async trace(row,seen,signal){
    const engine=new Engine(this.resources)
    const stop=()=>engine.cancel()
    signal.addEventListener('abort',stop,{once:true})
    let temp
    try{
      this.patch(row,{state:'溯源中'})
      let info
      for(let attempt=0;attempt<2;attempt++){
        try{info=await this.lookup(row.url,signal,(videoId,caption)=>Object.assign(row,{videoId,caption}));break}
        catch(e){
          if(signal.aborted||attempt||!/超时|无法连接|HTTP 5/.test(e.message))throw e
          await new Promise(r=>setTimeout(r,650))
        }
      }
      signal.throwIfAborted()
      if(seen.has(info.id)){this.patch(row,{state:'重复作品',videoId:info.id,title:info.title});return}
      seen.add(info.id)
      const best=info.options[0]
      this.log('selected',{id:info.id,count:info.options.length,bytes:best.bytes,player:!!best.player})
      this.patch(row,{caption:info.caption,marked:info.marked,skipped:info.skipped,title:info.title,author:info.author,videoId:info.id,seconds:info.seconds,source:info.page,bytes:best.bytes,quality:best.label,choices:info.options.map(x=>({label:x.label,bytes:x.bytes})),state:'已解析'},true)
      if(row.mode==='info')return
      temp=fs.mkdtempSync(path.join(this.directory,'.shizhen-'))
      let file,media,last,chosen
      const streams=info.options.flatMap(x=>[x,...(x.backups||[])])
      for(let i=0;i<streams.length;i++){
        const opt=streams[i]
        if(opt.audioOnly)continue
        const candidate=path.join(temp,'source'+i+'.mp4')
        this.patch(row,{state:i?'切换源':'下载中',quality:opt.label,bytes:opt.bytes,progress:0})
        try{
          await transfer(opt,info.page,candidate,signal,(n,bytes)=>this.patch(row,{state:'下载中',progress:n,received:bytes}),this.send)
          this.patch(row,{state:'校验中'})
          media=await engine.probe(candidate)
          if((opt.player||this.guard)&&info.seconds&&Math.abs(media.d-info.seconds)>1.5)throw Error('源视频时长与作品不符')
          if(info.seconds&&media.d+Math.max(2,info.seconds*.03)<info.seconds)throw Error('下载内容时长不足')
          chosen=opt
          file=candidate
          break
        }catch(e){signal.throwIfAborted();if(/HTTP 429/.test(e.message))throw e;if(e.code==='MARKED_MEDIA')row.skipped++;last=e}
      }
      if(!file&&last&&/HTTP (404|410|5\d\d)|文件大小不符|下载中断|访问超时/.test(last.message)){
        last.refreshSource=true
        throw last
      }
      if(!file&&row.skipped)throw Error('已拦截含水印标记的地址，其他资源不可用，未保存视频')
      if(!file)throw last||Error('作品暂时无法下载')
      if(!media.audio){
        const donors=info.options.filter(x=>x!==chosen&&(!x.mirror||x.mirror!==chosen.mirror))
          .sort((a,b)=>Number(b.audioOnly)-Number(a.audioOnly)||Number(!!b.player)-Number(!!a.player)||a.bytes-b.bytes)
        for(let i=0;i<donors.length;i++){
          const donor=path.join(temp,'donor'+i+'.mp4')
          try{
            this.patch(row,{state:'核对音轨'})
            await transfer(donors[i],info.page,donor,signal,()=>{},this.send)
            const other=await engine.probe(donor,true)
            if(!other.audio||Math.abs(other.d-media.d)>1)continue
            const mux=path.join(temp,'merged'+i+'.mp4')
            await engine.run(path.join(engine.dir,'ffmpeg.exe'),['-v','error','-n','-nostdin','-protocol_whitelist','file,pipe','-i',file,'-protocol_whitelist','file,pipe','-i',donor,'-map','0:v:0','-map','1:a:0','-c','copy','-movflags','+faststart',mux],temp)
            const check=await engine.probe(mux)
            if(check.audio){file=mux;media=check;row.merged=true;break}
          }catch(e){signal.throwIfAborted();if(/HTTP 429/.test(e.message))throw e;if(e.code==='MARKED_MEDIA')row.skipped++}
        }
      }
      if(!media.audio&&info.options.some(x=>x.player||x.audioOnly))throw Error('官方播放器仅返回画面，未能取得匹配的音轨，未保存静音文件')
      const base=filename(row.title,row.videoId)
      const bytes=fs.statSync(file).size
      this.patch(row,{bytes,dimensions:media.w+' × '+media.h,seconds:+media.d.toFixed(1),audio:media.audio})
      if(row.mode==='qc'){
        this.patch(row,{state:'千川适配中',progress:0})
        try{
          const changed=await adapt(engine,file,temp,n=>this.patch(row,{progress:n}))
          file=changed.file;row.adapted=changed.adapted
        }catch(e){
          signal.throwIfAborted()
          const result=publish(file,this.directory,base+'_保留源视频')
          this.patch(row,{state:'适配失败',message:'源视频已保留。'+e.message.slice(-160),result},true)
          return
        }
      }
      signal.throwIfAborted()
      const output=await engine.probe(file)
      const result=publish(file,this.destination,base+(row.mode==='qc'?'_千川':''))
      this.patch(row,{state:'已完成',result,progress:100,savedBytes:fs.statSync(result).size,finalSize:output.w+' × '+output.h,finalSeconds:+output.d.toFixed(2)},true)
    }finally{
      signal.removeEventListener('abort',stop)
      if(temp)try{fs.rmSync(temp,{recursive:true,force:true,maxRetries:3})}catch{}
    }
  }
}
module.exports={TraceJobs,prepareFolder}
