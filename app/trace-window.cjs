const {BrowserWindow,session}=require('electron')
const {request}=require('./trace-source.cjs')
const {traceID}=require('./trace-input.js')
function official(url){
  try{
    const u=new URL(url)
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&/(^|\.)(ies)?douyin\.com$/i.test(u.hostname)
  }catch{return false}
}
function createTraceWindow(testing){
  // 仅本次运行有效，不读取系统浏览器、罗盘或用户选择的文件。
  const ses=session.fromPartition('trace-official')
  ses.setUserAgent(ses.getUserAgent().replace(/[^\x20-\x7e]+/g,'Shizhen'),'zh-CN,zh;q=0.9')
  ses.setPermissionRequestHandler((wc,p,cb)=>cb(false))
  ses.setPermissionCheckHandler(()=>false)
  ses.on('will-download',e=>e.preventDefault())
  let win,lastTarget
  const mobileUA='Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/120.0 Mobile Safari/537.36'
  function secure(wc){
    wc.setUserAgent(mobileUA)
    wc.setWindowOpenHandler(()=>({action:'deny'}))
    wc.on('will-navigate',(e,to)=>{if(!official(to))e.preventDefault()})
    wc.on('will-redirect',(e,to,_,top)=>{if(top!==false&&!official(to))e.preventDefault()})
  }
  function open(url){
    if(!official(url))throw Error('请使用抖音官方作品链接')
    const id=traceID(url)
    const target=id?'https://www.iesdouyin.com/share/video/'+id+'/':url
    if(win&&!win.isDestroyed()){
      if(lastTarget===target){if(!testing){win.show();win.focus()}return}
      win.destroy()
    }
    lastTarget=target
    win=new BrowserWindow({width:1090,height:820,show:!testing,title:'拾帧 · 抖音官方验证（完成后返回一刀不剪重新检测）',autoHideMenuBar:true,
      webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true}})
    win.setMenu(null)
    win.on('page-title-updated',e=>e.preventDefault())
    const wc=win.webContents
    secure(wc)
    const current=win
    return current.loadURL(target).catch(()=>{if(!current.isDestroyed())current.destroy();throw Error('官方页面暂时无法打开，请稍后重试')})
  }
  async function rendered(url,signal,timeout,detail){
    const id=traceID(url)
    const page=new BrowserWindow({width:420,height:840,show:false,webPreferences:{
      session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
      preload:require('node:path').join(__dirname,'trace-timing.cjs'),
      autoplayPolicy:'document-user-activation-required',backgroundThrottling:false}})
    const wc=page.webContents
    secure(wc)
    if(detail)wc.setUserAgent(ses.getUserAgent())
    wc.setAudioMuted(true)
    let native,blocked
    async function observeDetail(){
      // 只处理本次公开作品页自己加载的目标详情，不读取请求头或其他响应正文。
      const dbg=wc.debugger
      try{
        dbg.attach('1.3')
        dbg.on('message',async(_,method,p)=>{
          if(method!=='Fetch.requestPaused')return
          const requestId=p.requestId
          try{
            if(native||signal.aborted||page.isDestroyed())return
            const u=new URL(p.request.url)
            if(u.origin!=='https://www.douyin.com'||u.pathname!=='/aweme/v1/web/aweme/detail/'||u.searchParams.get('aweme_id')!==id)return
            if([401,403,429].includes(p.responseStatusCode))blocked=p.responseStatusCode
            if(p.responseStatusCode!==200||traceID(wc.getURL())!==id)return
            const {body,base64Encoded}=await dbg.sendCommand('Fetch.getResponseBody',{requestId})
            const data=base64Encoded?Buffer.from(body,'base64').toString('utf8'):body
            if(data.length>6000000)return
            const item=JSON.parse(data.replace(/("aweme_id"\s*:\s*)(\d{15,})/g,'$1"$2"')).aweme_detail
            if(String(item?.aweme_id)===id&&item.video)native={aweme_id:id,video:item.video,desc:item.desc}
          }catch{}finally{
            try{await dbg.sendCommand('Fetch.continueRequest',{requestId})}catch{}
          }
        })
        await dbg.sendCommand('Fetch.enable',{patterns:[{urlPattern:'https://www.douyin.com/aweme/v1/web/aweme/detail/?*',requestStage:'Response'}]})
      }catch{} // 部分运行环境不可用时仍保留播放器解析。
    }
    let status=0
    wc.on('did-navigate',(_,to,code)=>{status=code})
    const abort=()=>{if(!page.isDestroyed())page.destroy()}
    let timer
    const limit=new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('官方分享页加载超时')),timeout)
      signal.addEventListener('abort',cancel,{once:true})
      function cancel(){reject(signal.reason)}
      page.once('closed',()=>signal.removeEventListener('abort',cancel))
    })
    async function load(){
      const ready=new Promise(resolve=>wc.once('dom-ready',resolve))
      try{await Promise.race([wc.loadURL(url),ready])}catch{throw Error('无法连接抖音分享页，请检查网络')}
      if(detail)await Promise.race([observeDetail(),require('node:timers/promises').setTimeout(1200)])
      if(status>=400)throw Error('平台未提供可用内容（HTTP '+status+'）')
      if(detail){
        let diagnostic={}
        for(let i=0;i<24;i++){
          signal.throwIfAborted()
          await require('node:timers/promises').setTimeout(400,undefined,{signal})
          if(blocked)throw Error('平台未提供可用内容（HTTP '+blocked+'）')
          if(native&&i>=12)return {native,urls:[]}
          let view
          try{view=await wc.executeJavaScript(`(()=>{
            const players=[...document.querySelectorAll('[data-e2e="player-container"] video')].filter(v=>v.duration>0&&v.getBoundingClientRect().width>0)
            return {source:players.length===1?players[0].currentSrc:"",duration:players.length===1?players[0].duration:0,title:document.title,
              verify:/安全验证|请完成验证|拖动滑块|人机验证/.test(document.body.innerText.slice(0,300)),
              urls:performance.getEntriesByType('resource').map(x=>x.name).filter(v=>v.includes('.douyinvod.com/')).slice(0,12)}
          })()`)}catch{continue}
          if(view.verify||/安全验证|Please wait/i.test(view.title))throw Object.assign(Error('请在官方页面完成验证'),{code:'VERIFY_PAGE'})
          diagnostic={same:traceID(wc.getURL())===id,duration:view.duration,expected:detail.video.duration,direct:view.source.startsWith('https:'),count:view.urls.length,title:view.title.replace(/\s/g,'').includes(String(detail.desc||'').replace(/\s/g,'').slice(0,8))}
          if(!official(wc.getURL())||traceID(wc.getURL())!==id)continue
          if(!view.duration||!detail.video.duration||Math.abs(view.duration-detail.video.duration/1000)>1)continue
          const prefix=String(detail.desc||'').replace(/\s/g,'').slice(0,8)
          if(prefix&&!view.title.replace(/\s/g,'').includes(prefix))continue
          const direct=view.source.startsWith('https://')
          const urls=[...new Set(direct?[view.source]:view.urls)].filter(v=>{
            try{const u=new URL(v);return u.protocol==='https:'&&u.hostname.endsWith('.douyinvod.com')&&(direct||['video_mp4','audio_mp4'].includes(u.searchParams.get('mime_type')))}catch{return false}
          })
          if((native||i>=5)&&(urls.length>=2||urls.length&&(direct||i>=9)))return {native,urls:urls.slice(0,3)}
        }
        throw Object.assign(Error('未找到与作品标题和时长匹配的播放器资源，请在官方页面确认能否播放'),{code:'NO_DETAIL',diagnostic})
      }
      for(let n=0;n<10;n++){
        signal.throwIfAborted()
        if(!official(wc.getURL()))throw Error('分享页已离开官方域名')
        // 只读取公开页面的结构化作品数据，不执行页面返回的脚本文本。
        let html
        try{
          html=await wc.executeJavaScript(`(()=>{
            const scripts=Array.from(document.scripts).filter(s=>/^(?:window\\.)?_ROUTER_DATA\\s*=/.test(s.textContent.trim())||['RENDER_DATA','__NEXT_DATA__'].includes(s.id)||s.type==='application/json')
            if(!scripts.length&&document.scripts.length&&!document.body?.innerText&&!document.title)return '<body>Please wait...</body>'
            const body=document.createElement('div')
            body.textContent=document.title+' '+(document.body?.innerText||'').slice(0,500)
            return (scripts.map(s=>s.outerHTML).join('')+body.outerHTML).slice(0,6000000)
          })()`)
        }catch{if(page.isDestroyed())throw Error('分享页已关闭')}
        if(html&&(html.includes(id)||n===9||/安全验证|请完成验证|拖动滑块|人机验证/.test(html.slice(-500)))){
          if(traceID(wc.getURL())!==id&&!/验证|滑块/.test(html))throw Error('分享页未指向当前作品')
          const result=new Response(html,{headers:{'content-type':'text/html'}})
          Object.defineProperty(result,'url',{value:wc.getURL()})
          return result
        }
        await require('node:timers/promises').setTimeout(350,undefined,{signal})
      }
      throw Error('分享页读取超时')
    }
    try{return await Promise.race([load(),limit])}
    finally{clearTimeout(timer);if(!wc.isDestroyed()&&wc.debugger.isAttached())wc.debugger.detach();abort()}
  }
  async function send(url,method,signal,referer='',timeout=15000,short=false){
    if(referer||method!=='GET')return request(url,method,signal,referer,timeout,short)
    if(!official(url))throw Error('仅支持抖音官方作品链接')
    signal.throwIfAborted()
    if(new URL(url).hostname==='www.iesdouyin.com'&&traceID(url)&&!short)return rendered(url,signal,timeout)
    // Electron 的 fetch 响应可能没有 url，逐跳检查官方域名并保留短链落地地址。
    return new Promise((resolve,reject)=>{
      const req=require('electron').net.request({url,session:ses,useSessionCookies:true,redirect:'manual'})
      let target=url,hops=0,done=false
      const timer=setTimeout(()=>fail(Error('访问超时')),timeout)
      function cleanup(){done=true;clearTimeout(timer);signal.removeEventListener('abort',abort)}
      function fail(e){if(done)return;cleanup();reject(e);req.abort()}
      function abort(){fail(signal.reason)}
      signal.addEventListener('abort',abort,{once:true})
      req.setHeader('Accept','text/html')
      req.setHeader('Cache-Control','no-cache')
      req.on('redirect',(_,method,to)=>{
        if(!official(to)||++hops>6)return fail(Error('作品跳转至非官方地址或跳转次数过多'))
        target=to
        req.followRedirect()
      })
      req.on('error',()=>fail(Error('无法连接抖音，请检查网络')))
      req.on('response',res=>{
        res.on('error',()=>fail(Error('作品页面读取失败')))
        res.on('aborted',()=>fail(Error('作品页面传输中断')))
        const status=res.statusCode
        if(status<200||status>=300)return fail(Error('平台未提供可用内容（HTTP '+status+'）'))
        const chunks=[]
        let size=0
        res.on('data',chunk=>{
          size+=chunk.length
          if(size>6000000)return fail(Error('作品页面过大'))
          chunks.push(chunk)
        })
        res.on('end',()=>{
          if(done)return
          cleanup()
          const type=String(res.headers['content-type']||'').split(';')[0]
          const result=new Response(Buffer.concat(chunks),{headers:{'content-type':type}})
          Object.defineProperty(result,'url',{value:target})
          resolve(result)
        })
      })
      req.end()
    })
  }
  send.player=(url,signal,detail)=>rendered(url,signal,20000,detail)
  return {send,open,ses}
}
module.exports={createTraceWindow}
