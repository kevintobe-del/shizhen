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
  constructor(resources,data,emit,finished,send=request){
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
      this.current=old.current.map(x=>terminal.includes(x.state)?x:{...x,state:'已停止',message:'上次退出时任务尚未完成'})
      this.titleBatch=old.titleBatch||null
      this.records=old.records
      this.directory=old.directory||''
      this.base=old.base||this.directory
    }catch{}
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
  snapshot(){return {active:this.active,current:this.current,titleBatch:this.titleBatch,total:this.records.length,base:this.base,directory:this.directory}}
  notify(disk=false){
    if(disk){
      try{
        fs.writeFileSync(this.disk+'.tmp',JSON.stringify({current:this.current,titleBatch:this.titleBatch,records:this.records,base:this.base,directory:this.directory}))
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
  start({text,mode,dir,base=dir,retain=false,retry=false}){
    if(this.active)throw Error('已有溯源任务正在处理')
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
    this.active=true
    this.controller=new AbortController()
    this.notify(true)
    const signal=this.controller.signal
    const seen=new Set()
    let index=0
    const run=async()=>{
      while(index<todo.length&&!signal.aborted){
        const row=todo[index++]
        try{
          await this.trace(row,seen,signal)
        }catch(e){
          this.patch(row,{state:signal.aborted?'已停止':'失败',message:signal.aborted?'已停止，可继续未完成任务':e.message?.slice(-260)||'溯源失败'},true)
        }
        if(row.mode!=='info'&&row.state!=='重复作品')this.finished?.({...row,label:row.title||row.videoId||row.url,mode:'trace',folder:row.result?path.dirname(row.result):this.directory,error:row.message})
      }
    }
    this.promise=Promise.allSettled([run(),run()]).finally(()=>{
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
        try{info=await resolveSource(row.url,signal,this.send,(videoId,caption)=>Object.assign(row,{videoId,caption}));break}
        catch(e){
          if(signal.aborted||attempt||!/超时|无法连接|HTTP 5/.test(e.message))throw e
          await new Promise(r=>setTimeout(r,650))
        }
      }
      signal.throwIfAborted()
      if(seen.has(info.id)){this.patch(row,{state:'重复作品',videoId:info.id,title:info.title});return}
      seen.add(info.id)
      const best=info.options[0]
      this.patch(row,{caption:info.caption,marked:info.marked,skipped:info.skipped,title:info.title,author:info.author,videoId:info.id,seconds:info.seconds,source:info.page,bytes:best.bytes,quality:best.label,choices:info.options.map(x=>({label:x.label,bytes:x.bytes})),state:'已解析'},true)
      if(row.mode==='info')return
      temp=fs.mkdtempSync(path.join(this.directory,'.shizhen-'))
      let file,media,last
      for(let i=0;i<info.options.length;i++){
        const opt=info.options[i],candidate=path.join(temp,'source'+i+'.mp4')
        this.patch(row,{state:i?'切换源':'下载中',quality:opt.label,bytes:opt.bytes,progress:0})
        try{
          await transfer(opt,info.page,candidate,signal,(n,bytes)=>this.patch(row,{state:'下载中',progress:n,received:bytes}),this.send)
          this.patch(row,{state:'校验中'})
          media=await engine.probe(candidate)
          if(info.seconds&&media.d+Math.max(2,info.seconds*.03)<info.seconds)throw Error('下载内容时长不足')
          file=candidate
          break
        }catch(e){signal.throwIfAborted();if(e.code==='MARKED_MEDIA')row.skipped++;last=e}
      }
      if(!file&&row.skipped)throw Error('已拦截含水印标记的地址，其他资源不可用，未保存视频')
      if(!file)throw last||Error('作品暂时无法下载')
      if(!media.audio){
        for(let i=0;i<info.options.length;i++){
          const donor=path.join(temp,'donor'+i+'.mp4')
          if(file===path.join(temp,'source'+i+'.mp4'))continue
          try{
            this.patch(row,{state:'核对音轨'})
            await transfer(info.options[i],info.page,donor,signal,()=>{},this.send)
            const other=await engine.probe(donor)
            if(!other.audio||Math.abs(other.d-media.d)>1)continue
            const mux=path.join(temp,'merged'+i+'.mp4')
            await engine.run(path.join(engine.dir,'ffmpeg.exe'),['-v','error','-n','-nostdin','-protocol_whitelist','file,pipe','-i',file,'-protocol_whitelist','file,pipe','-i',donor,'-map','0:v:0','-map','1:a:0','-c','copy','-movflags','+faststart',mux],temp)
            const check=await engine.probe(mux)
            if(check.audio){file=mux;media=check;row.merged=true;break}
          }catch(e){signal.throwIfAborted();if(e.code==='MARKED_MEDIA')row.skipped++}
        }
      }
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
