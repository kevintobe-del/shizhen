const {ipcRenderer,webFrame}=require('electron')
if(process.isMainFrame&&location.origin==='https://compass.jinritemai.com'){
  window.addEventListener('DOMContentLoaded',bootRank,{once:true})
}

// 在页面世界只读取当前表格的行组件；不查询账号、请求头或浏览器存储。
function readRows(){
  const only=(value,re)=>{
    if(typeof value==='number'&&!Number.isSafeInteger(value))return ''
    const s=String(value??'').trim()
    return re.test(s)?s:''
  }
  const vid=v=>only(v,/^\d{15,22}$/)
  const pid=v=>only(v,/^\d{6,24}$/)
  const clip=s=>typeof s==='string'?s.slice(0,140):''
  const fromUrl=href=>String(href||'').match(/(?:douyin\.com\/(?:share\/)?video\/|[?&](?:modal_id|aweme_id|item_id)=)(\d{15,22})(?!\d)/i)?.[1]||''
  function props(el){
    if(!el)return []
    const keys=Object.keys(el)
    let f=el[keys.find(k=>k.startsWith('__reactFiber$')||k.startsWith('__reactInternalInstance$'))]
    if(f?.alternate){
      let root=f
      while(root.return)root=root.return
      if(root.stateNode?.current===root.alternate)f=f.alternate
    }
    const out=[el[keys.find(k=>k.startsWith('__reactProps$'))]]
    for(let n=0;n<14&&f;n++,f=f.return){
      if(f.memoizedProps)out.push(f.memoizedProps)
      if(f.type==='tr'&&el!==f.stateNode)break
    }
    return out.filter(x=>x&&typeof x==='object')
  }
  function video(raw){
    const x=raw?.videoStruct||raw?.video_struct||raw?.video_base_info||raw
    if(!x||typeof x!=='object')return
    const id=vid(x.video_id_str)||vid(x.video_id)||vid(x.videoId)||vid(x.aweme_id)||vid(x.awemeId)||
      fromUrl(x.video_jump_url)||fromUrl(x.video_url)||fromUrl(x.share_url)||fromUrl(x.video_play_url)||fromUrl(x.href)
    const ref=String(x.video_ref||x.videoRef||x.video_ref_str||(!id&&typeof x.video_id==='string'?x.video_id:'')||'').slice(0,4096)
    if(!id&&!ref)return
    return {id,ref,title:clip(x.video_title||x.video_name||x.title||x.desc),author:clip(x.author?.nick_name||x.author_name)}
  }
  function product(el,rec,row){
    const lookup=[rec.product,rec.product_info,rec.product_base_info,rec.base_info?.product_base_info,rec]
    for(const n of [el,...Array.from(el?.querySelectorAll('*')||[]).slice(0,28)]){
      for(const p of props(n)){
        if(p.product)lookup.push(p.product)
        if(p.product_detail_h5_url!==undefined||p.product_id||p.productId)lookup.push(p.item||p,p)
      }
    }
    let id=pid(el?.dataset.productId||row.dataset.productId),title=''
    for(const x of lookup){
      if(!x)continue
      id||=pid(x.product_id_str)||pid(x.product_id)||pid(x.productId)||pid(x.goods_id)||pid(x!==rec?x.id:'')
      id||=String(x.product_detail_h5_url||'').match(/(?:[?&](?:product_id|productId|goods_id)=|\/product\/)(\d{6,24})/)?.[1]||''
      title||=clip(x.product_name||x.product_title||x.productName||x.goods_name||x.name||x.title)
    }
    id||=pid(el?.querySelector('[data-product-id]')?.dataset.productId)
    const href=el?.querySelector('a[href]')?.href||''
    id||=href.match(/(?:[?&](?:product_id|productId|goods_id)=|\/product\/)(\d{6,24})/)?.[1]||''
    id||=pid(row.dataset.rowKey?.match(/^(\d{10,24})(?:_|$)/)?.[1])
    title||=clip(el?.querySelector('[title]')?.title||el?.innerText?.split(/价格带|\n/)[0]?.trim())
    return {id,title}
  }
  const wrappers='[class*="videoWrapper"],[class*="video-wrapper"],[data-video-id],[data-video-ref],[data-aweme-id],a[href*="/video/"],a[href*="modal_id="]'
  const result=[]
  for(const row of document.querySelectorAll('tr[data-sz-rank-row]')){
    const cells=[...row.cells].filter(x=>!x.hasAttribute('data-sz-tool'))
    const col=cells[+row.dataset.szVideo]
    const item=cells[+row.dataset.szProduct]
    const record=props(row).find(x=>x.record)?.record||{}
    const productInfo=product(item,record,row)
    let list=[]
    function consume(obj){
      if(!obj||typeof obj!=='object')return
      for(const key of ['list','video_list','videoList','videos','video_info_list','videoInfoList','related_video_list','top_videos','short_video_list','items','data']){
        const arr=obj[key]
        if(!Array.isArray(arr)||arr.length>300||arr.length<=list.length)continue
        const vs=arr.map(video).filter(Boolean)
        if(vs.length>list.length)list=vs
      }
    }
    for(const data of [record,record.base_info,record.video_info,record.data])consume(data)
    const rendered=[]
    let hidden=0
    if(col){
      const nodes=[...col.querySelectorAll(wrappers)]
      for(const el of [col,...nodes]){
        const all=props(el)
        let entry=video({video_id:el.dataset.videoId,aweme_id:el.dataset.awemeId,video_ref:el.dataset.videoRef,href:el.href})
        for(const data of all){
          consume(data)
          for(const obj of [data,data.video,data.item,data.data,data.info,data.record?.base_info?.video_base_info]){
            if(!obj||typeof obj!=='object')continue
            consume(obj)
            const v=video(obj)
            if(v&&(!entry||(!entry.id&&v.id)))entry=v
          }
        }
        if(entry)rendered.push(entry)
      }
      const more=col.textContent.match(/\+\s*(\d{1,3})(?!\d)/)
      if(more)hidden=Number(more[1])
    }
    if(!list.length)list=rendered
    const primary=video(record.base_info?.video_base_info)||video(record)
    if(!list.length&&primary)list=[primary]
    const unique=new Map()
    for(const x of list)unique.set(x.id||x.ref,x)
    const videos=[...unique.values()]
    const counts=col?.querySelectorAll('[class*="videoWrapper"],[class*="video-wrapper"]').length||0
    result.push({key:row.dataset.szRankRow,product:productInfo,videos,expected:Math.max(videos.length,hidden?counts+hidden-1:counts)})
  }
  return result
}

function bootRank(){
  const selector='[class*="videoWrapper"],[class*="video-wrapper"],[data-video-id],[data-video-ref],a[href*="douyin.com/video/"]'
  const owned='[data-sz-tool]'
  let table=null,bar,drawer,notice,noticeTimer,status,seq=0,rows=[],running=false,refresh=0,reading=false,again=false,activeBatch
  const resolved=new Map()
  const byKey=new Map()
  const invoke=(type,ids)=>ipcRenderer.invoke('rank:action',type,ids)
  function create(name,cls,text=''){
    const el=document.createElement(name)
    el.dataset.szTool='1';el.className='szr-'+cls;el.textContent=text
    return el
  }
  function button(label,action,type='button',description=''){
    const b=create('button',type,label)
    b.type='button';b.title=description||label
    b.addEventListener('click',ev=>{
      ev.preventDefault();ev.stopPropagation()
      if(!ev.isTrusted)return
      Promise.resolve().then(action).catch(e=>toast(e.message||'操作失败，请重试'))
    })
    return b
  }
  function toast(text){
    if(!notice?.isConnected){notice=create('div','notice');document.body.append(notice)}
    notice.textContent=text
    clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>notice.remove(),4200)
  }
  const shown=n=>n?.isConnected&&n.getClientRects().length>0&&getComputedStyle(n).visibility!=='hidden'
  const cells=tr=>Array.from(tr?.cells||[]).filter(x=>!x.matches(owned))
  function detect(){
    let best
    for(const t of document.querySelectorAll('table')){
      if(!shown(t)||t.closest(owned))continue
      const trs=[...t.querySelectorAll('tbody tr')].filter(tr=>tr.closest('table')===t&&shown(tr)&&cells(tr).length>1&&!tr.className.includes('measure'))
      if(!trs.length)continue
      const area=t.closest('.ant-table,.arco-table,[class*="table-container"],[class*="TableContainer"]')
      let head=t.tHead?.rows?.[t.tHead.rows.length-1]||area?.querySelector('thead tr:last-child')
      if(!head){
        let parent=t.parentElement
        for(let level=0;parent&&level<4&&!head;level++,parent=parent.parentElement){
          head=[...parent.querySelectorAll('thead tr:last-child')].find(h=>shown(h)&&/带货短视频|短视频信息/.test(h.innerText)&&cells(h).length===cells(trs[0]).length)
        }
      }
      const headers=cells(head).map(x=>x.innerText.replace(/\s+/g,''))
      let v=headers.findIndex(s=>/带货短视频|短视频信息|关联短视频|带货视频/.test(s))
      if(v<0)for(const tr of trs.slice(0,6)){
        v=cells(tr).findIndex(td=>td.querySelector(selector));if(v>=0)break
      }
      if(v<0)continue
      let p=headers.findIndex(s=>/^(商品|商品信息|商品名称)$/.test(s))
      if(p<0)p=cells(trs[0]).findIndex(c=>c.innerText.includes('价格带'))
      const score=trs.length*10+headers.length+(p>=0?5:0)
      if(!best||score>best.score)best={t,trs,head,v,p,area,score}
    }
    return best
  }
  function cleanup(){
    document.querySelectorAll('tr[data-sz-rank-row]').forEach(t=>{
      delete t.dataset.szRankRow;delete t.dataset.szProduct;delete t.dataset.szVideo
    })
    document.querySelectorAll('.szr-cell,.szr-head,.szr-id,.szr-col,.szr-bar,.szr-fab,.szr-drawer').forEach(x=>x.remove())
    bar=drawer=table=null;rows=[];byKey.clear()
  }
  const idOf=v=>v.id||resolved.get(v.ref)
  function containers(d){
    if(!bar?.isConnected){
      bar=create('div','bar')
      const title=create('strong','label','短视频')
      const copy=button('复制整页',()=>perform('links'), 'button','按行提取当前页全部作品链接并去重')
      const send=button('送入一刀不剪',()=>perform('send'),'outline')
      const stop=button('停止解析',()=>activeBatch?.abort(),'stop')
      status=create('span','status')
      bar.append(title,copy,send,stop,status)
      const parent=d.area||table
      parent.before(bar)
      const fab=button('☷',()=>toggleDrawer(),'fab','拾帧 · 查看本页短视频')
      fab.setAttribute('aria-label','视频列表')
      document.body.append(fab)
    }
    if(d.head&&!d.head.querySelector('.szr-head')){
      const head=create('th','head','复制')
      head.className+=' '+(cells(d.head)[d.v]?.className||'')
      cells(d.head)[d.v]?.after(head)
    }
    for(const tbl of new Set([table,d.head?.closest('table')])){
      const group=tbl?.querySelector(':scope > colgroup')
      if(!group||group.querySelector('.szr-col'))continue
      const target=group.children[d.v];if(target)target.after(create('col','col'))
    }
    byKey.clear()
    for(const tr of d.trs){
      const key=tr.dataset.szRankRow||String(++seq)
      if(!tr.dataset.szRankRow)tr.dataset.szRankRow=key
      tr.dataset.szVideo=String(d.v);tr.dataset.szProduct=String(d.p)
      byKey.set(key,tr)
      const td=cells(tr)[d.v]
      if(!td)continue
      let actions=tr.querySelector(':scope > .szr-cell')
      if(!actions){
        actions=create('td','cell')
        const group=create('span','actions')
        group.append(button('ID',()=>perform('ids',key),'button','复制该行全部视频 ID'),button('复制链接',()=>perform('links',key),'button','复制该行全部视频链接'))
        actions.append(group);td.after(actions)
      }else if(actions.previousElementSibling!==td)td.after(actions)
      const product=cells(tr)[d.p]
      if(product&&!product.querySelector('.szr-id')){
        const band=[...product.querySelectorAll('span,div,p')].reverse().find(x=>x.textContent.includes('价格带')&&x.textContent.length<60)
        ;(band||product).append(button('ID',()=>perform('product',key),'id','复制商品 ID'))
      }
    }
  }
  function showStatus(extra=''){
    if(!status||!bar)return
    const videos=rows.flatMap(r=>r.videos)
    const waiting=videos.filter(x=>!idOf(x)).length
    const missed=rows.reduce((n,r)=>n+Math.max(0,r.expected-r.videos.length),0)
    const line=extra||('共 '+videos.length+' 条视频'+(waiting?' · 复制时自动解析 '+waiting+' 条':'')+(missed?' · 另有 '+missed+' 条待加载':''))
    if(status.textContent!==line)status.textContent=line
    bar.classList.toggle('szr-busy',running)
  }
  async function scan(){
    if(reading){again=true;return}
    reading=true
    try{
      const d=detect()
      if(!d){if(table)cleanup();return}
      if(table!==d.t){cleanup();table=d.t}
      containers(d)
      const old=JSON.stringify(rows)
      const next=await webFrame.executeJavaScript('('+readRows.toString()+')()')
      if(!Array.isArray(next)||!table?.isConnected)return
      rows=next.filter(x=>byKey.has(x.key))
      if(!running)showStatus()
      if(drawer?.isConnected&&old!==JSON.stringify(rows))fillDrawer()
    }finally{reading=false;if(again){again=false;schedule()}}
  }
  function schedule(){
    if(refresh)return
    refresh=setTimeout(()=>{refresh=0;scan().catch(()=>showStatus('请刷新页面后再试'))},220)
  }
  async function resolveOne(ref,signal){
    const response=await fetch('/compass_api/shop/common/market/entity_by_ref',{
      method:'POST',credentials:'same-origin',redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify({ref,access_type:1}),
      signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])
    })
    if(!response.ok)throw Error('罗盘暂时无法解析（'+response.status+'）')
    const text=await response.text()
    const data=JSON.parse(text.replace(/("video_id"\s*:\s*)(\d{15,22})/g,'$1"$2"'))
    if(+data.st!==0)throw Error(/次数|上限|配额|quota/i.test(data.msg||'')||data.st===100011?'罗盘预览额度已用完':'当前账号无法解析该引用')
    const id=String(data.entity?.video?.video_id||'')
    if(/^\d{15,22}$/.test(id))resolved.set(ref,id)
  }
  async function perform(mode,key,index){
    if(running)return toast('当前批次正在处理')
    running=true
    activeBatch=new AbortController()
    try{
      const original=byKey.get(key)
      while(reading)await new Promise(resolve=>setTimeout(resolve,20))
      await scan()
      if(key&&(!original||byKey.get(key)!==original))return toast('榜单已变化，请重新选择')
      const selected=rows.filter(x=>!key||x.key===key)
      if(mode==='product'){
        const id=selected[0]?.product.id
        if(!id)return toast('未取得商品 ID，请等待商品加载完成')
        await invoke('product',[id]);return toast('已复制商品 ID')
      }
      const videos=selected.flatMap(x=>x.videos).filter((v,i)=>index===undefined||index===i)
      const refs=[...new Set(videos.filter(v=>!idOf(v)&&v.ref).map(v=>v.ref))]
      let reason=''
      for(let i=0;i<refs.length;i++){
        if(activeBatch.signal.aborted)return toast('解析已停止，剪贴板未更改')
        showStatus('正在解析 '+(i+1)+' / '+refs.length)
        try{await resolveOne(refs[i],activeBatch.signal)}
        catch(err){reason=err.message?.includes('罗盘')||err.message?.includes('账号')?err.message:'未能取得视频 ID';break}
        if(i+1<refs.length)await new Promise(r=>setTimeout(r,150))
      }
      if(activeBatch.signal.aborted)return toast('解析已停止，剪贴板未更改')
      const ready=videos.map(idOf).filter(Boolean)
      const ids=[...new Set(ready)]
      const missing=videos.length-ready.length+(index===undefined?selected.reduce((s,r)=>s+Math.max(0,r.expected-r.videos.length),0):0)
      if(!ids.length)return toast(reason||'未读取到作品 ID，请展开视频或等待榜单加载后重试')
      const n=await invoke(mode,ids)
      toast((mode==='send'?'已送入一刀不剪 ':'已复制 ')+n+(mode==='ids'?' 个视频 ID':' 条链接')+(missing?' · '+missing+' 条未解析':'')+(reason?' · '+reason:''))
      if(drawer?.isConnected)fillDrawer()
    }finally{running=false;activeBatch=null;showStatus()}
  }
  function fillDrawer(){
    drawer.replaceChildren()
    const top=create('div','panel-top')
    top.append(create('strong','label','本页带货视频'),button('关闭',()=>drawer.remove(),'outline'))
    drawer.append(top)
    for(const row of rows){
      const group=create('section','group')
      group.append(create('strong','product',row.product.title||row.product.id||'榜单商品'))
      const actions=create('div','actions')
      actions.append(button('复制链接',()=>perform('links',row.key)),button('送入一刀不剪',()=>perform('send',row.key),'outline'))
      group.append(actions)
      row.videos.forEach((v,i)=>{
        const entry=create('div','entry')
        const name=create('span','video',(i+1)+'. '+(v.title||v.author||idOf(v)||'待解析作品'))
        name.title=v.title||''
        entry.append(name,button('复制',()=>perform('links',row.key,i),'outline'))
        group.append(entry)
      })
      drawer.append(group)
    }
  }
  function toggleDrawer(){
    if(drawer?.isConnected)return drawer.remove()
    drawer=create('aside','drawer');document.body.append(drawer);fillDrawer()
  }
  const shortcut=button('拾帧 · 商品榜单',()=>invoke('rank'),'shortcut')
  const clear=button('清空商家账号',()=>invoke('clear'),'clear')
  function route(){
    const visible=location.pathname!=='/login'&&!location.pathname.startsWith('/shop/chance/rank-product')
    if(visible&&!shortcut.isConnected)document.body.append(shortcut)
    if(!visible&&shortcut.isConnected)shortcut.remove()
    const shop=location.pathname.startsWith('/shop/')
    if(shop&&!clear.isConnected)document.body.append(clear)
    if(!shop&&clear.isConnected)clear.remove()
  }
  const observer=new MutationObserver(entries=>{
    if(entries.some(x=>!x.target.closest?.(owned)&&
       (x.type==='attributes'||[...x.addedNodes,...x.removedNodes].some(n=>!n.matches?.(owned)))))schedule()
  })
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','data-row-key','aria-hidden']})
  route();schedule()
  setInterval(()=>{if(!document.hidden){route();schedule()}},2400)
}
