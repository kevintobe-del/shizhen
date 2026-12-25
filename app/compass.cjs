const {BrowserWindow,Menu,session,ipcMain,dialog,clipboard}=require('electron')
const path=require('node:path'),fs=require('node:fs')
const origin='https://compass.jinritemai.com'
const home=origin+'/login'
const ranking=origin+'/shop/chance/rank-product'
function allowed(raw){
  try{
    const u=new URL(raw)
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&
      ['jinritemai.com','douyin.com','bytedance.com','byted.org','toutiao.com','feishu.cn'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d))
  }catch{return false}
}
function createCompass(main,emit,testing){
  const ses=session.fromPartition(testing?'compass-check':'persist:shizhen-compass')
  // HTTP 请求头应为 ASCII。Electron 默认会把中文产品名写入 User-Agent。
  ses.setUserAgent(ses.getUserAgent().replace(/[^\x20-\x7e]+/g,'Shizhen'),'zh-CN,zh;q=0.9')
  const views=new Set()
  let preferred=null
  const prefs={session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
    preload:path.join(__dirname,'rank-preload.cjs'),backgroundThrottling:!testing}
  ses.setPermissionRequestHandler((_,__,cb)=>cb(false))
  ses.setPermissionCheckHandler(()=>false)
  function status(){emit({compass:{open:views.size>0}})}
  function protect(win){
    views.add(win)
    const wc=win.webContents
    if(testing){
      wc.on('preload-error',(_,src,err)=>console.error('preload',err))
      wc.on('did-fail-load',(_,code,msg)=>console.error('load',code,msg))
      wc.on('console-message',(_,lv,msg)=>{if(lv>=2)console.error('plugin',msg.slice(0,150))})
    }
    const to=url=>{
      if(win.isDestroyed())return
      wc.loadURL(url).catch(e=>{
        if(win.isDestroyed()||e.code==='ERR_ABORTED')return
        if(!testing)dialog.showErrorBox('罗盘暂时无法打开','请检查网络后重新打开商品榜单。'+(e.code||''))
      })
    }
    wc.on('will-navigate',(e,url)=>{if(!allowed(url))e.preventDefault()})
    wc.on('will-redirect',(e,url,_,top)=>{if(top!==false&&!allowed(url))e.preventDefault()})
    wc.setWindowOpenHandler(({url})=>{
      if(!allowed(url)&&url!=='about:blank')return {action:'deny'}
      return {action:'allow',overrideBrowserWindowOptions:{width:1350,height:890,show:!testing,webPreferences:prefs}}
    })
    wc.on('did-create-window',child=>protect(child))
    wc.on('dom-ready',()=>{
      try{
        if(new URL(wc.getURL()).origin===origin)wc.insertCSS(fs.readFileSync(path.join(__dirname,'rank-style.css'),'utf8')).catch(()=>{})
      }catch{}
    })
    win.on('closed',()=>{views.delete(win);if(preferred===win)preferred=null;status()})
    win.on('focus',()=>{preferred=win})
    win.setMenu(Menu.buildFromTemplate([
      {label:'商品榜单',click:()=>to(ranking)},
      {label:'罗盘登录',click:()=>to(home)},
      {label:'后退',accelerator:'Alt+Left',click:()=>{if(wc.canGoBack())wc.goBack()}},
      {label:'刷新',accelerator:'F5',click:()=>wc.reload()},
      {label:'显示',submenu:[{label:'放大',role:'zoomIn'},{label:'缩小',role:'zoomOut'},{label:'实际大小',role:'resetZoom'},{label:'全屏',role:'togglefullscreen'}]},
      {label:'返回拾帧',click:focusMain},
      {label:'清空商家账号',click:()=>confirmClear(win)}
    ]))
    win.on('page-title-updated',e=>e.preventDefault())
    win.setTitle('拾帧 · 全类目选品  |  抖音电商罗盘')
    status()
    return to
  }
  function focusMain(){
    if(main.isDestroyed()||testing)return
    if(main.isMinimized())main.restore()
    main.show();main.focus()
  }
  async function confirmClear(win){
    const choice=await dialog.showMessageBox(win,{type:'question',message:'关闭罗盘窗口并清空当前商家会话？',detail:'本地商品、已送入拾帧的链接和已保存视频会保留。',buttons:['取消','清空商家账号'],defaultId:0,cancelId:0})
    if(choice.response===1)await clearSession()
  }
  async function clearSession(){
    for(const w of [...views])if(!w.isDestroyed())w.destroy()
    await ses.clearStorageData()
    await ses.clearCache()
    await ses.clearAuthCache()
    await ses.closeAllConnections()
  }
  function open(target){
    const url=target==='login'?home:ranking
    let win=preferred&&!preferred.isDestroyed()?preferred:[...views].at(-1)
    if(win){
      if(!testing){if(win.isMinimized())win.restore();win.show();win.focus()}
      if(target!=='focus')win.webContents.loadURL(url).catch(()=>{})
      return win
    }
    win=new BrowserWindow({width:1580,height:970,minWidth:980,minHeight:640,show:false,
      icon:path.join(process.resourcesPath,'app-icon.png'),backgroundColor:'#f6f8fd',webPreferences:prefs})
    const to=protect(win)
    if(!testing){win.maximize();win.show()}
    to(url)
    return win
  }
  // 远程窗口只接受榜单插件的固定动作，不暴露本机工作台 API。
  ipcMain.handle('rank:action',async(e,action,ids)=>{
    const owner=BrowserWindow.fromWebContents(e.sender)
    if(!views.has(owner)||!e.senderFrame||e.senderFrame!==e.sender.mainFrame||
       new URL(e.senderFrame.url).origin!==origin)throw Error('非罗盘窗口')
    if(action==='rank'){open('rank');return}
    if(action==='clear'){await confirmClear(owner);return}
    if(!['product','ids','links','send'].includes(action)||!Array.isArray(ids)||ids.length>1000||!ids.length)throw Error('选中内容无效')
    const valid=action==='product'?/^\d{6,24}$/:/^\d{15,22}$/
    if(ids.some(id=>typeof id!=='string'||!valid.test(id)))throw Error('编号无效')
    const unique=[...new Set(ids)]
    const lines=['send','links'].includes(action)?unique.map(id=>'https://www.douyin.com/video/'+id):unique
    if(action==='send'){emit({rankLinks:lines});focusMain()}
    else if(testing)state.copied=lines.join('\n')
    else clipboard.writeText(lines.join('\n'))
    return unique.length
  })
  const state={ses,open,clearSession,copied:'',get current(){return [...views].at(-1)},get opened(){return !!views.size}}
  return state
}
module.exports={createCompass,allowed,origin,ranking}
