const {app,BrowserWindow,ipcMain,dialog,Menu,shell,protocol,session,net,clipboard}=require('electron')
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url')
const {randomUUID}=require('node:crypto')
const {Engine}=require('./media.cjs')
const {TraceJobs}=require('./trace-jobs.cjs')
const {createCompass}=require('./compass.cjs')
const {catalog,findScenes}=require('./library.cjs')
delete process.env.VITE_DEV_SERVER_URL
const testing=process.argv.includes('--test-shizhen') &&
  fs.existsSync(path.resolve(__dirname,'../../../test.cjs')) &&
  fs.existsSync(path.resolve(__dirname,'../../../build.py'))
const data=testing?fs.mkdtempSync(path.join(app.getPath('temp'),'shizhen-check-')):path.join(app.getPath('appData'),'ShizhenLocal')
app.setPath('userData',data)
app.setAppUserModelId('studio.shizhen.local')
app.setName('拾帧')
app.commandLine.appendSwitch('lang','zh-CN')
if(testing&&process.env.SZ_CHECK_COMPASS!=='1'&&!/^\d{12,22}$/.test(process.env.TRACE_CHECK_ID||''))app.commandLine.appendSwitch('proxy-server','127.0.0.1:1')
protocol.registerSchemesAsPrivileged(['szmedia'].map(scheme=>({scheme,privileges:{standard:true,secure:true,stream:true,supportFetchAPI:true}})))
const asset=f=>path.join(__dirname,f)
const resources=process.resourcesPath
const logFile=path.join(data,'jobs.json')
const collectionFile=path.join(data,'collection.json')
const media=new Map(),folders=new Set()
let library=[],pending=[]
function assets(){
  return library.map(item=>{
    media.set(item.id,item.path)
    return {id:item.id,url:'szmedia://local/'+item.id,name:path.basename(item.path),pic:image.test(item.path),size:item.size,group:item.group,missing:!fs.existsSync(item.path)}
  })
}
function saveLibrary(){
  fs.writeFileSync(collectionFile+'.tmp',JSON.stringify(library))
  fs.renameSync(collectionFile+'.tmp',collectionFile)
  return assets()
}
let main,busy,history=[],quitting=false
let traces,compass,tracePortal
function keep(){
  const tmp=logFile+'.tmp'
  fs.writeFileSync(tmp,JSON.stringify(history))
  fs.renameSync(tmp,logFile)
}
const movie=/\.(mp4|mov|webm|avi|m4v|mkv)$/i
const image=/\.(jpe?g|png|webp)$/i
function handle(name,fn){
  ipcMain.handle('sz:'+name,(e,...args)=>{
    if(e.sender!==main.webContents || !e.senderFrame || e.senderFrame!==main.webContents.mainFrame)throw Error('无效请求')
    return fn(...args)
  })
}
function emit(event){
  if(!main.isDestroyed())main.webContents.send('sz:event',event)
}
function processNext(){
  if(!pending.length||quitting){busy=null;emit({done:true});return}
  const o=pending.shift()
  busy=new Engine(resources)
  emit({queued:pending.length})
  busy.batch(o,row=>{
    history=[row,...history.filter(r=>r.id!==row.id)].slice(0,500)
    emit(row)
    if(row.state!=='处理中'||row.progress===0)keep()
  }).catch(e=>emit({message:e.message})).finally(processNext)
}
function register(){
  compass=createCompass(main,emit,testing)
  handle('openCompass',target=>{compass.open(target);return true})
  handle('clearCompass',()=>compass.clearSession())
  handle('compassState',()=>compass.opened)
  const portal=tracePortal=require('./trace-window.cjs').createTraceWindow(testing)
  traces=new TraceJobs(resources,data,emit,row=>{
    history=[row,...history].slice(0,500)
    emit(row);keep()
  },portal.send,true)
  if(testing)traces.interval=0
  if(traces.base&&fs.existsSync(traces.base))folders.add(traces.base)
  const ytSession=require('./yt-session.cjs')
  handle('ytSession',async action=>{
    if(action==='clear')return ytSession.select('')
    if(action==='choose'){
      const res=await dialog.showOpenDialog(main,{title:'选择本人授权使用的抖音会话文件（Netscape 格式）',properties:['openFile'],filters:[{name:'Cookie 文本',extensions:['txt']}]})
      if(!res.canceled)return ytSession.select(res.filePaths[0])
    }
    return ytSession.has()
  })
  handle('traceNotes',()=>traces.notes())
  handle('traceSaveNote',opts=>traces.saveNote(opts))
  handle('traceAccess',action=>{
    if(action==='open'&&traces.paused)return portal.open(traces.paused.url)
    if(action==='check')return traces.checkAccess()
    if(action==='resume')return traces.resume()
    if(action==='end')return traces.defer()
    throw Error('没有暂停的任务')
  })
  handle('traceSnapshot',()=>traces.snapshot())
  handle('traceHistory',()=>traces.records)
  handle('tracePaste',()=>clipboard.readText().slice(0,100000))
  handle('traceStart',opts=>{
    if(opts.mode!=='info'&&!folders.has(opts.base||opts.dir))throw Error('请先选择保存路径')
    return traces.start(opts)
  })
  handle('traceStop',()=>traces.stop())
  handle('traceClear',which=>traces.reset(which))
  handle('traceReveal',id=>{
    const row=[...traces.current,...traces.records].find(x=>x.id===id)
    if(!row?.result||!fs.existsSync(row.result))throw Error('文件已移动或删除')
    shell.showItemInFolder(row.result)
  })
  handle('traceCollect',id=>{
    const row=[...traces.current,...traces.records].find(x=>x.id===id)
    if(!row?.result||!fs.existsSync(row.result))throw Error('文件已移动或删除')
    if(!library.some(x=>x.path===row.result))library.push({id:randomUUID(),path:row.result,group:'一刀不剪',size:fs.statSync(row.result).size})
    return saveLibrary()
  })
  handle('min',()=>main.minimize())
  handle('max',()=>main.isMaximized()?main.unmaximize():main.maximize())
  handle('exit',()=>main.close())
  handle('copy',s=>{if(testing)traces.copied=String(s);else clipboard.writeText(String(s))})
  handle('catalog',()=>catalog(resources,media))
  handle('collection',(op,ids=[],group='')=>{
    if(op==='add'){
      for(const id of ids){
        const p=media.get(id)
        if(!p||!fs.existsSync(p)||!(movie.test(p)||image.test(p)))throw Error('素材不存在')
        if(library.some(x=>x.path===p))continue
        library.push({id:randomUUID(),path:p,group:String(group).slice(0,60),size:fs.statSync(p).size})
      }
    }else if(op==='remove')library=library.filter(x=>!ids.includes(x.id))
    else if(op==='group')library.forEach(x=>{if(ids.includes(x.id))x.group=String(group).slice(0,60)})
    else return assets()
    return saveLibrary()
  })
  handle('scenes',async id=>{
    if(!movie.test(media.get(id)||''))throw Error('请选择参考视频')
    return findScenes(new Engine(resources),media.get(id))
  })
  handle('history',()=>({history,busy:!!busy,queued:pending.length}))
  handle('purge',()=>{if(busy)throw Error('请等待当前任务结束');history=[];keep()})
  handle('output',async()=>{
    const res=await dialog.showOpenDialog(main,{title:'选择保存目录',properties:['openDirectory','createDirectory']})
    if(!res.canceled){const dir=res.filePaths[0];folders.add(dir);return dir}
  })
  handle('choose',async type=>{
    const folder=type==='folder',pic=type==='picture'
    const result=await dialog.showOpenDialog(main,{
      properties:folder?['openDirectory']:type==='intro'?['openFile']:['openFile','multiSelections'],
      filters:folder?[]:[{name:pic?'商品图片':'本地视频',extensions:pic?['jpg','jpeg','png','webp']:['mp4','mov','m4v','avi','webm','mkv']}]
    })
    if(result.canceled)return []
    const paths=(folder?fs.readdirSync(result.filePaths[0],{withFileTypes:true}).filter(x=>x.isFile()).map(x=>path.join(result.filePaths[0],x.name)):result.filePaths).filter(p=>(pic?image:movie).test(p))
    if(!paths.length)throw Error('未找到支持的素材')
    if(paths.length>100)throw Error('每次最多选择 100 个素材')
    return paths.map(p=>{
      const id=randomUUID(),file={id,name:path.basename(p),url:'szmedia://local/'+id,size:fs.statSync(p).size}
      media.set(id,p)
      return file
    })
  })
  handle('inspect',async id=>{
    if(!media.has(id))throw Error('请重新选择素材')
    const p=await new Engine(resources).probe(media.get(id))
    return {w:p.w,h:p.h,d:p.d,audio:p.audio,codec:p.codec}
  })
  handle('reveal',async dir=>{
    if(!folders.has(dir)&&!history.some(r=>r.folder===dir))throw Error('请重新选择目录')
    if(!fs.existsSync(dir)||!fs.statSync(dir).isDirectory())throw Error('目录已移动或删除')
    const err=await shell.openPath(dir)
    if(err)throw Error(err)
  })
  handle('save',async text=>{
    const r=await dialog.showSaveDialog(main,{defaultPath:'拾帧数据.json',filters:[{name:'数据文件',extensions:['json']}]})
    if(!r.canceled){fs.writeFileSync(r.filePath,text,'utf8');return true}
  })
  handle('read',async()=>{
    const r=await dialog.showOpenDialog(main,{properties:['openFile'],filters:[{name:'数据文件',extensions:['json']}]})
    if(r.canceled)return
    if(fs.statSync(r.filePaths[0]).size>5000000)throw Error('请选择小于 5 MB 的数据文件')
    return fs.readFileSync(r.filePaths[0],'utf8')
  })
  handle('stop',()=>{pending=[];busy?.cancel()})
  handle('start',o=>{
    if(pending.length>=30)throw Error('等待队列已满，请稍后添加')
    if(!folders.has(o.output)||!fs.statSync(o.output).isDirectory())throw Error('请重新选择输出目录')
    if(!['edit','aspect','gold','mix','erase','fetch','dedup','story'].includes(o.mode))throw Error('未知任务')
    function resolve(id,pic=false){
      const p=media.get(id)
      if(!p||!(pic?image:movie).test(p))throw Error('请重新选择素材')
      return p
    }
    if(!o.files?.length||o.files.length>100)throw Error('请选择 1 至 100 个素材')
    if(o.mode!=='fetch')o.files=o.files.map(id=>resolve(id))
    if(o.intro)o.intro=resolve(o.intro)
    if(o.pics?.length&&o.pics.length!==5)throw Error('请一次选择五张商品图')
    o.pics=(o.pics||[]).map(id=>resolve(id,true))
    pending.push(o)
    if(!busy)processNext()
    else emit({queued:pending.length})
    return {queued:pending.length}
  })
}
async function boot(){
  Menu.setApplicationMenu(null)
  session.defaultSession.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>cb({cancel:true}))
  const local=session.fromPartition('persist:studio')
  local.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(_,cb)=>cb({cancel:true}))
  local.setPermissionRequestHandler((_,__,cb)=>cb(false))
  local.protocol.handle('szmedia',req=>{
    const p=media.get(new URL(req.url).pathname.slice(1))
    return p?net.fetch(pathToFileURL(p).href,{headers:req.headers}):new Response('',{status:404})
  })
  try{history=JSON.parse(fs.readFileSync(logFile,'utf8')).map(r=>r.state==='处理中'?{...r,state:'已中断'}:r)}catch{history=[]}
  try{library=JSON.parse(fs.readFileSync(collectionFile,'utf8'));assets()}catch{library=[]}
  main=new BrowserWindow({title:'拾帧',width:1320,height:850,minWidth:980,minHeight:660,frame:false,show:false,backgroundColor:'#f5f7fc',icon:path.join(resources,'app-icon.png'),
    webPreferences:{preload:asset('preload.cjs'),session:local,sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:!testing}})
  main.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  main.webContents.on('will-navigate',e=>e.preventDefault())
  main.on('close',e=>{
    if(quitting)return
    if((busy||traces?.active||traces?.checking||BrowserWindow.getAllWindows().length>1)&&dialog.showMessageBoxSync(main,{type:'question',buttons:['返回工作台','退出拾帧'],message:'退出将关闭所有拾帧窗口，并停止正在处理的任务。'})!==1){e.preventDefault();return}
    quitting=true
    busy?.cancel()
    traces?.stop()

    setImmediate(()=>app.quit())
  })
  register()
  if(testing)main.webContents.on('console-message',(_,lv,msg)=>{if(lv>=2)console.error(msg)})
  await main.loadFile(asset('index.html'))
  if(!testing)main.show()
  else await smoke()
}
async function smoke(){
  const result={}
  try{
    await new Promise(r=>setTimeout(r,600))
    const run=code=>main.webContents.executeJavaScript(code)
    result.home=await run('document.body.innerText.slice(0,400)')
    if(await run("!!document.querySelector('[data-page]')")){
      result.pages=await run("Array.from(document.querySelectorAll('nav [data-page],footer [data-page]')).map(b=>{b.click();return document.querySelector('main h1').innerText})")
      await run("document.querySelector('nav [data-page=trace]').click()")
      await new Promise(r=>setTimeout(r,500))
      fs.writeFileSync(asset('../../../trace.png'),(await main.webContents.capturePage()).resize({width:1320}).toPNG())
      await run("document.querySelector('[data-page=home]').click()")
      await new Promise(r=>setTimeout(r,400))
      fs.writeFileSync(asset('../../../home.png'),(await main.webContents.capturePage()).resize({width:1320}).toPNG())
      result.integration=await require('./check.cjs')(main,data,traces,tracePortal)
      result.compass=await require('../../../rank-test.cjs')(main,compass)
    }
    result.windows=BrowserWindow.getAllWindows().length
    result.title=main.getTitle()
  }catch(err){result.error=err.stack}
  fs.writeFileSync(asset('../../../probe.json'),JSON.stringify(result,null,2))
  app.exit(result.error?1:0)
}
if(!testing&&!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',()=>{if(main&&!main.isDestroyed()){main.restore();main.show();main.focus()}})
  app.whenReady().then(boot).catch(e=>{if(testing)fs.writeFileSync(asset('../../../probe.json'),String(e.stack));else dialog.showErrorBox('拾帧启动失败',e.message);app.exit(1)})
}
