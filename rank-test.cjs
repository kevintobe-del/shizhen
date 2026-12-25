const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const delay=n=>new Promise(r=>setTimeout(r,n))
const origin='https://compass.jinritemai.com'
const html=String.raw`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>本地榜单演示</title>
<style>body{font:14px "Microsoft YaHei";margin:0;background:#f4f7fc;color:#172739}header{padding:22px 40px;font-size:19px;background:#fff;font-weight:bold}header small{font-size:13px;color:#8694a6;font-weight:400;margin-left:20px}
main{padding:18px 65px 30px}h1{font-size:25px}section{background:#fff;border-radius:12px;margin:15px 0;padding:16px}em{color:#2662ff}nav{display:flex;gap:32px;padding:12px 0;font-size:16px}b{color:#275ff3}p{color:#687993}table{width:100%;border-collapse:collapse;background:white}td,th{text-align:left;padding:15px 10px;border-bottom:1px solid #e9edf4}th{background:#f8f9fc;color:#526076;font-weight:500}.videos{display:flex;gap:4px}.videoWrapper-123{width:38px;height:59px;border-radius:5px;display:grid;place-items:center;background:linear-gradient(35deg,#255888,#98bfd2);color:white}.videoWrapper-123:nth-child(2n){background:linear-gradient(55deg,#836c50,#dda487)}
.videoWrapper-123:nth-child(3){background:linear-gradient(55deg,#146e67,#81cfb2)}.videoWrapper-123:last-child{background:#425061}.product{font-weight:600}small{color:#8491a4}</style>
<header>拾帧　商品榜单插件 <small>本地模拟数据 · 用于验证交互</small></header><main><section><h1>抖音商品 <em>TOP 200</em></h1>
<nav>总榜　搜索榜　直播榜　商品卡榜　达人带货榜　<b>短视频榜</b></nav><p>行业类目　食品饮料 / 休闲食品　　　品牌类型　不限　　　价格带　不限　　　近 7 天</p></section>
<section><p>通过短视频挂车渠道成交商品的排行榜</p>
<table hidden><thead><tr><th>带货短视频</th></tr></thead><tbody><tr><td><div class="videoWrapper-123"></div></td></tr></tbody></table>
<table id="rank"><colgroup><col><col><col><col><col></colgroup><thead><tr><th>排名</th><th>商品</th><th>带货短视频</th><th>店铺名称</th><th>短视频用户支付金额</th></tr></thead><tbody></tbody></table></section></main>
<script>
const title=['果仁可可脆片','南瓜燕麦饼干','牛乳夹心糖','山核桃仁礼盒','柚子蜂蜜茶','山楂果卷','桂花莲藕粉','青梅小方','红豆薏米糕','抹茶蛋卷']
function setup(offset=0){
 const tbody=document.querySelector('#rank tbody')
 tbody.replaceChildren()
 for(let i=0;i<10;i++){
  const tr=tbody.insertRow(),id='3000000000000000'+String(i+offset).padStart(3,'0')
  tr.dataset.rowKey=id+'_'+i
  tr.innerHTML='<td>'+(offset+i+1)+'</td><td><span class="product">'+title[i]+'</span><div><small>价格带 ¥'+(16+i)+'</small></div></td><td><div class="videos"></div></td><td>示例店铺 '+(i+1)+'</td><td>¥50万–¥75万</td>'
  const list=Array.from({length:10},(_,j)=>({video_title:'样例视频 '+j,video_id:'7000000000000000'+String((i+offset)*10+j).padStart(3,'0')}))
  if(!i&&!offset)list[9]={video_ref:'sample-ref'}
  for(let j=0;j<5;j++){
    const el=document.createElement('div');el.className='videoWrapper-123';el.textContent=j===4?'+6':'▶'
    el.__reactFiber$local={memoizedProps:{videoStruct:list[j]},return:{memoizedProps:{list}}}
    tr.querySelector('.videos').append(el)
  }
 }
}
setup()
</script></html>`
module.exports=async(main,tool)=>{
  const view=code=>main.webContents.executeJavaScript(code)
  const save=async(wc,name)=>{
    await delay(500)
    fs.writeFileSync(path.join(__dirname,name+'.png'),(await wc.capturePage()).resize({width:1320}).toPNG())
  }
  await view("document.querySelector('nav [data-page=compass]').click()")
  await save(main.webContents,'selection')
  let calls=0,requests=[],official
  if(process.env.SZ_CHECK_COMPASS==='1'){
    const login=tool.open('login')
    try{
      for(let i=0;i<60;i++){
        await delay(300)
        try{
          official=await login.webContents.executeJavaScript("({host:location.hostname,merchantChoice:document.body.innerText.includes('请选择您的身份')&&document.body.innerText.includes('商家'),form:/扫码|商家账号|手机号登录/.test(document.body.innerText)})")
          if(official.form||official.merchantChoice)break
        }catch{}
      }
      assert.equal(official.host,'compass.jinritemai.com')
      assert(official.form||official.merchantChoice,'罗盘身份选择页未能载入')
    }finally{login.destroy();await tool.clearSession()}
  }
  tool.ses.protocol.handle('https',async req=>{
    const url=new URL(req.url)
    requests.push(url.pathname)
    if(url.origin!==origin)return new Response('no',{status:403})
    if(url.pathname.endsWith('/entity_by_ref')){
      calls++
      const q=await req.json()
      if(q.ref==='limited-ref')return new Response('{"st":100011,"msg":"quota"}')
      if(q.access_type!==1||q.ref!=='sample-ref')return new Response('no',{status:403})
      return new Response('{"st":0,"entity":{"video":{"video_id":7000000000000000009}}}',{headers:{'Content-Type':'application/json'}})
    }
    return new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}})
  })
  await view("document.querySelector('main [data-v=rank]').click()")
  await delay(250)
  const win=tool.current
  if(!win)throw Error('榜单窗口未创建')
  const wc=win.webContents
  const run=code=>wc.executeJavaScript(code)
  wc.on('console-message',(_,lv,msg)=>{if(lv>=2)console.error(msg)})
  const click=async query=>{
    const p=await run("(()=>{let b=document.querySelector("+JSON.stringify(query)+");if(!b)throw Error('missing '+ "+JSON.stringify(query)+");let r=b.getBoundingClientRect();return {x:Math.floor(r.x+r.width/2),y:Math.floor(r.y+r.height/2)}})()")
    for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,...p,clickCount:1,button:'left'})
    await delay(420)
  }
  const wait=async predicate=>{
    for(let i=0;i<50;i++){if(await predicate())return;await delay(100)}
    throw Error('插件验证超时 '+JSON.stringify(requests)+await run("location.href+document.body.outerHTML.slice(0,440)"))
  }
  try{
    await wait(()=>run("document.querySelector('.szr-status')?.innerText.includes('100')"))
    const count=await run("document.querySelectorAll('.szr-cell').length")
    assert.equal(count,10)
    assert.equal(await run("document.querySelectorAll('.szr-head').length"),1)
    assert.equal(await run("document.querySelectorAll('.szr-clear').length"),1)
    assert.equal(calls,0)
    await save(wc,'rank-preview')
    await click('.szr-id')
    assert.equal(tool.copied,'3000000000000000000')
    await click('.szr-cell .szr-button:first-child')
    assert.equal(calls,1)
    assert.equal(tool.copied.split('\n').length,10)
    assert.equal(tool.copied.split('\n')[9],'7000000000000000009')
    await click('.szr-cell .szr-button:last-child')
    assert(tool.copied.startsWith('https://www.douyin.com/video/'))
    await click('.szr-bar .szr-button')
    const total=tool.copied.split('\n').length
    assert.equal(total,100);assert.equal(calls,1)
    await click('.szr-bar .szr-outline')
    await wait(()=>view("rankInbox.length===100&&page==='trace'"))
    assert.equal(await view("rankPages()"),4)
    await view("document.querySelector('[data-do=compassNext]').click();document.querySelector('[data-do=compassUse]').click();document.querySelector('[data-do=compassReplace]')?.click()")
    assert.equal(await view("traceLinks(traceText).length"),25)
    assert.equal(await view("traceLinks(traceText)[0]"),tool.copied.split('\n')[25])
    await click('.szr-fab')
    assert.equal(await run("document.querySelectorAll('.szr-entry').length"),100)
    await run('setup(10)')
    await delay(600)
    await click('.szr-id')
    assert.equal(tool.copied,'3000000000000000010')
    assert.equal(await run("document.querySelectorAll('.szr-bar').length"),1)
    const refs=calls
    await run("document.querySelector('#rank .videos div').__reactFiber$local.return.memoizedProps.list[9]={video_ref:'limited-ref'}")
    await click('.szr-cell .szr-button:last-child')
    assert.equal(tool.copied.split('\n').length,9)
    assert(await run("document.querySelector('.szr-notice').textContent.includes('额度已用完')"))
    assert.equal(calls,2)
    return {total,count,refs,batches:4,pagination:true,quota:true,official}
  }finally{
    win.destroy()
    tool.ses.protocol.unhandle('https')
  }
}
