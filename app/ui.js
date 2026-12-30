const $=s=>document.querySelector(s),api=window.studio,modal=$('dialog')
const paths={
 compass:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
 trace:'M2 5h20l-3 5H2zM3 10v10h18V10M7 5l-3 5m9-5-3 5m9-5-3 5m-6 3 5 2-5 2z',
 dedup:'M3 8V3m0 5h5M3 8a9 9 0 0 1 16-2m2 10v5m0-5h-5m5 0a9 9 0 0 1-16 2M9 12l2 2 4-4',
 library:'M3 4h18v5H3zM5 9v12h14V9m-9 5h4',monitor:'M2 13h5l3-9 4 16 3-11 2 4h3',
 story:'M3 5h18v14H3zM8 5v14m8-14v14m-5-10 3 3-3 3z',
 home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
 jobs:'M6 5H4v16h16V5h-2M9 3h6v4H9zM8 12h8m-8 4h5',
 aspect:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5M6 8h12v8H6Z',
 gold:'M12 2 5 12h6l-1 10 9-12h-7Z',
 mix:'M3 4h18v16H3zM7 4v16m10-16v16M3 9h4m10 0h4M3 15h4m10 0h4m-14-3h10',
 fetch:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4',
 edit:'M9 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm0 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM8 8l12 12M8 16 20 4',
 erase:'M10 20H7l-5-5L14 3l7 7-10 10m-5-9 7 7m-3 2h11',
 links:'M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 4a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2',
 roi:'M5 2h14v20H5zM8 6h8M8 11h.1m4 0h.1m4 0h.1M8 15h.1m4 0h.1m4 0v3m-8 0h.1m4 0h.1',
 goods:'M3 7 12 2l9 5v10l-9 5-9-5Zm0 0 9 5 9-5m-9 5v10M7 5l9 5',
 cloud:'M7 18a5 5 0 1 1 0-10 6 6 0 0 1 11.5 1A4.5 4.5 0 0 1 18 18ZM12 16v-6l-3 3m3-3 3 3',
 external:'M13 4h7v7m0-7L9 15M9 5H4v15h15v-5',
 min:'M4 12h16',max:'M4 4h16v16H4z',close:'M5 5l14 14M5 19 19 5',
 next:'m9 6 6 6-6 6',arrow:'M3 12h17m-6-6 6 6-6 6',
 add:'M12 4v16M4 12h16',folder:'M2 6V4h7l3 3h10l-2 13H3L2 6Zm1 4h18',
 film:'M2 5h14v14H2zM16 10l6-4v12l-6-4',
 play:'M6 3l14 9-14 9Z',copy:'M9 9h12v12H9zM15 6V3H3v12h3',
 ai:'M11 3Q10 11 3 12q7 1 8 9 1-8 8-9-7-1-8-9M19 2v5m-2.5-2.5h5',
 shop:'M2 10l2-7h16l2 7q-2 5-5 0-2 5-5 0-2 5-5 0-3 5-5 0M4 13v8h16v-8M9 21v-6h6v6',
 plans:'M4 20V10m7 10V4m7 16v-6M2 20h20',
 box:'M3 9 6 3h12l3 6v11H3ZM3 11h5l2 3h4l2-3h5'
}
const icon=k=>`<svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${paths[k]||(k==='ledger'?paths.plans:paths.box)}"/></svg>`
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const tools={
 gold:['黄金 3 秒','固定开场镜头','#fff3df','#e99516'],mix:['素材混剪','批量组合商品素材','#eeeaff','#7754ef'],
 aspect:['视频比例处理','裁切或补齐画面','#e6f1ff','#3075fa'],dedup:['高级去重','参数调整与多版本导出','#e0f8f6','#0aaca3'],
 fetch:['视频提取','批量保存公开视频','#e4efff','#336bfa'],erase:['视频去水印','修复指定画面区域','#ffecef','#ed5879'],
 links:['短链提取','提取抖音分享链接','#e1f8fc','#039fbe'],roi:['保本 ROI','测算推广成本上限','#e9f8ec','#1fa360']
}
const names={home:'工作台',compass:'全类目选品',trace:'一刀不剪',traceNotes:'一刀不剪任务记录',personal:'素材仓库',jobs:'任务记录',ledger:'投放计划',goods:'自选商品',shop:'选品中心',edit:'视频二创',monitor:'投流监控',library:'混剪素材库',story:'分镜复刻',...Object.fromEntries(Object.entries(tools).map(([k,v])=>[k,v[0]]))}
let ytSelected=false
let page='home',busy=false,historyRows=[],timer,output='',drafts={},shortText='',goods=JSON.parse(localStorage.goods||'[]')
let roi=JSON.parse(localStorage.roi||'null')||{price:'',cost:'',ship:'',ins:'0',fee:'',returns:'',policy:'resell'}
const btn=(a,text,cls='secondary',sym='',v='')=>`<button class="${cls}" data-do="${a}" data-v="${esc(v)}">${sym?icon(sym):''}${text}</button>`
const go=(p,t,cls='link')=>`<button class="${cls}" data-page="${p}">${t}</button>`
const heading=(sub,right='')=>`<div class="heading"><div><h1>${names[page]}</h1><p>${sub}</p></div>${right}</div>`
const title=(s,i)=>`<h2>${icon(i)}${s}</h2>`
const group=(s,l)=>`<small>${s}</small>`+l.map(p=>go(p,icon(p)+names[p],'')).join('')
const show=s=>{clearTimeout(timer);$('#toast').textContent=s;timer=setTimeout(()=>$('#toast').textContent='',4000)}
const field=(key,label,val='',attrs='',cls='')=>`<label class="${cls}">${label}<input name="${key}" value="${esc(val)}" ${attrs}></label>`
const number=(k,l,v,lo=0,hi=99999999)=>field(k,l,v,`type="number" min="${lo}" max="${hi}" step="any" placeholder="0"`)
const select=(k,l,v,opts,cls='')=>`<label class="${cls}">${l}<select name="${k}">${Object.entries(opts).map(([key,t])=>`<option value="${key}" ${key===v?'selected':''}>${t}</option>`).join('')}</select></label>`
const empty=t=>`<div class="empty">${icon('box')}${t}</div>`
function ask(title,html,accept,action,value=''){
 modal.innerHTML=`<div class="row"><h2>${title}</h2><div class="spacer"></div>${btn('close','','','close')}</div>${html}<div class="actions">${accept?btn('close','取消')+btn(action,accept,'primary','',value):btn('close','关闭')}</div>`
 modal.showModal()
}
modal.onclose=()=>modal.innerHTML=''
function status(){
 if(traceData.active){
   $('#status').dataset.page='trace'
   $('#status').innerHTML='<i class="dot active"></i>溯源任务进行中'
   return
 }
 $('#status').dataset.page='jobs'
 $('#status').innerHTML=`<i class="dot ${busy?'active':''}"></i>${busy?(queued?'排队中 '+queued+' 批':'任务运行中'):'本地模式'}`
}
function rows(limit=500){
 const records=historyRows.slice(0,limit)
 return `<div class="panel table"><table><thead><tr><th>任务名称</th><th>处理工具</th><th>开始时间</th><th>状态</th><th>操作</th></tr></thead><tbody>${records.map(r=>`<tr><td title="${esc(r.label)}">${esc(r.label)}</td><td>${names[r.mode]}</td><td>${new Date(r.time).toLocaleString('zh-CN',{hour12:false})}</td><td>${r.state==='处理中'?`<progress max="100" value="${r.progress}"></progress> ${r.progress}%`:`<span class="tag ${r.state==='已完成'?'ok':r.state==='失败'?'bad':''}">${esc(r.state)}</span>`}</td><td>${r.error?btn('error','查看详情','link','',r.id):(r.params?btn('studioParams','参数','link','',r.id):'')+btn('reveal','打开目录','link','',r.id)}</td></tr>`).join('')}</tbody></table>${records.length?'':empty('还没有处理记录，导出的视频会显示在这里')}</div>`
}
function home(){
 return `<section class="hero"><h1>电商视频工作台</h1><p>溯源下载公开视频，组合商品素材，批量制作带货视频。</p><div class="actions">${go('trace',icon('trace')+'一刀不剪','primary')}${go('compass',icon('compass')+'全类目选品','secondary')+go('mix','开始混剪 '+icon('arrow'),'secondary')}</div></section>
 <div class="section"><h2>常用工具</h2></div>
 <div class="tools">${Object.entries(tools).map(([k,[name,sub,bg,color]])=>go(k,`<i class="tile" style="--tint:${bg};--icon:${color}">${icon(k)}</i><div><h3>${name}</h3><p>${sub}</p></div>`,'')).join('')}</div>
 <div class="section"><h2>最近任务</h2><div class="spacer"></div>${go('jobs','查看全部'+icon('next'))}</div><div id="records">${rows(4)}</div>`
}
function jobs(){
 return heading('保留最近 500 条处理记录，清空记录会保留已导出的文件。',busy?btn('stop','停止全部任务','danger'):btn('purge','清空记录'))+`<div id="records">${rows()}</div>`
}
function roiPage(){
 return heading('按支付成交额计算每单可承担的最高广告费用。',btn('reset','重置数据'))+`<div class="columns"><div class="panel">${title('商品成本信息','goods')}<div class="fields">${[['price','商品售价（元）'],['cost','产品成本（元）'],['ship','发货运费（元）'],['ins','运费险（元）'],['fee','平台扣点（%）'],['returns','预估退货率（%）']].map(([k,l],i)=>number(k,l,roi[k],0,i>=4?100:99999999)).join('')}${select('policy','退回商品的成本',roi.policy,{resell:'可以再次销售',loss:'全部损失'},'whole')}</div><p class="note">售价、产品成本和运费险必填。运费险可填 0。运费和运费险按所有支付订单计入。</p></div><div class="panel">${title('保本测算结果','roi')}<div id="calc"></div></div></div>`
}
function calc(){
 const r=breakeven(roi)
 $('#calc').innerHTML=!r?empty('请输入有效的售价、成本和运费险') : `<div class="money">保本 ROI<strong>${r.roi?r.roi.toFixed(2):'无推广空间'}</strong>${r.roi?'支付成交额 ÷ 广告消耗':'有效收入不足以覆盖推广前成本'}</div><div class="metrics">${[['每单可用推广费',r.spend],['有效收入',r.revenue],['预计平台扣点',r.charge],['推广前总成本',r.expenses]].map(([k,v])=>`<div><p>${k}</p><b>¥ ${v.toFixed(2)}</b></div>`).join('')}</div><p class="note">推广前毛利率 ${r.margin.toFixed(2)}%<br>可用推广费 = 有效收入 − 产品成本折算额 − 运费 − 运费险 − 平台扣点金额</p>`
}
function shortPage(){
 return heading('从分享文案中找出 v.douyin.com 短链，自动合并重复项。',btn('clearText','清空文案'))+`<div class="columns"><div class="panel">${title('分享文案','links')}<textarea rows="13" id="text" placeholder="粘贴一条或多条抖音分享文案">${esc(shortText)}</textarea></div><div class="panel"><div class="row"><h2 id="total"></h2><div class="spacer"></div>${btn('copyAll','复制全部','link','copy')}</div><div id="found"></div><div class="bottom">${btn('traceFromLinks','转到一刀不剪','primary','trace')+btn('toFetch','视频提取','secondary','fetch')}</div></div></div>`
}
function updateLinks(){
 const list=links(shortText,true)
 $('#total').textContent='已提取 '+list.length+' 条'
 $('#found').innerHTML=list.map(x=>`<div class="row file"><span>${esc(x)}</span>${btn('copy','','link','copy',x)}</div>`).join('')||empty('还没有识别到短链')
}
function goodsPage(){
 return heading('商品保存在当前电脑，可将售价与成本带入保本测算。',go('shop','选品中心','secondary'))+`<div class="panel"><div class="row"><h2>自选列表 · ${goods.length}</h2><div class="spacer"></div>${btn('import','导入')+btn('export','导出')+btn('newGood','添加商品','primary','add')}</div><div class="table"><table><thead><tr><th>商品</th><th>售价</th><th>成本</th><th>分组</th><th>操作</th></tr></thead><tbody>${goods.map((g,i)=>`<tr><td title="${esc(g.name)}">${esc(g.name)}</td><td>¥ ${esc(g.price)}</td><td>¥ ${esc(g.cost)}</td><td>${esc(g.group)}</td><td>${btn('use','测算','link','',i)+btn('editGood','编辑','link','',i)+btn('delete','移除','link danger','',i)}</td></tr>`).join('')}</tbody></table></div>${goods.length?'':empty('添加商品后可在这里管理分组和成本')}</div>`
}
function goodForm(i){
 const g=goods[i]||{}
 ask(g.name?'修改商品':'添加商品',`<p></p><div class="fields">${field('name','商品名称',g.name,'maxlength="100"','whole')+number('price','售价（元）',g.price)+number('cost','成本（元）',g.cost)+field('group','分组',g.group,'maxlength="50"')+field('link','商品链接或编号',g.link)}</div><p id="warning"></p>`,'保存商品','saveGood',i)
}
function storeGoods(newList){
 localStorage.goods=JSON.stringify(newList)
 goods=newList
 render('goods')
}
function draft(p=page){
 return drafts[p]??={files:[],pics:[],intro:null,text:'',...JSON.parse(localStorage.getItem('opts-'+p)||'{}')}
}
function options(){
 const d=draft(),o=d.opts??={},gold=page==='gold',mix=scenarios.includes(page),edit=page==='edit',erase=page==='erase'
 if(page==='dedup')return variantOptions(o)
 const ratios={'9:16':'9:16  ·  1080 × 1920','16:9':'16:9  ·  1920 × 1080','1:1':'1:1  ·  1080 × 1080','4:3':'4:3  ·  1440 × 1080','3:4':'3:4  ·  1080 × 1440'}
 const def={ratio:edit||erase?'原始':'9:16',fit:'blur',...(mix?{seconds:15,count:1,name:'',mark:''}:{}),...(gold?{lead:3}:{}),...(edit?{head:0,tail:0,zoom:0,volume:100,speed:1,style:'none',fade:false}:{}),...(erase?{left:68,top:6,width:26,height:9}:{})}
 for(const k in def)o[k]??=def[k]
 let html=''
 if(page==='fetch')return ''
 if(mix)html+=field('name','商品名称',o.name,'placeholder="选填，作为文件名" maxlength="50"','whole')+number('count','成片数量（1–100）',o.count,1,100)+number('seconds','每条时长（4–300 秒）',o.seconds,4,300)
 if(gold)html+=number('lead','固定开场（秒）',o.lead,.2,10)
 if(erase)html+=number('left','左边距（%）',o.left,0,99)+number('top','上边距（%）',o.top,0,99)+number('width','区域宽度（%）',o.width,1,100)+number('height','区域高度（%）',o.height,1,100)
 if(!erase)html+=select('ratio','目标比例',o.ratio,edit?{'原始':'保持原比例',...ratios}:ratios)+select('fit','画面适配',o.fit,{blur:'完整保留 · 模糊补边',crop:'居中铺满 · 裁切',pad:'完整保留 · 黑边'})
 if(edit)html+=number('head','裁剪开头（秒）',o.head,0,600)+number('tail','裁剪结尾（秒）',o.tail,0,600)+number('speed','速度（0.5–2 倍）',o.speed,.5,2)+number('volume','原声音量（%）',o.volume,0,300)+number('zoom','居中裁剪（%）',o.zoom,0,35)+select('style','视觉风格',o.style,{none:'自然还原',warm:'暖色生活',clear:'清透商品'})+`<label class="whole check"><input type="checkbox" name="fade" ${o.fade?'checked':''}>自然淡入淡出</label>`
 if(mix)html+=field('mark','移动水印',o.mark,'placeholder="选填，输入作者或品牌名称" maxlength="60"','whole')
 return html?`<div class="panel">${title(erase?'区域修复':'输出设置',page)}<div class="fields">${html}</div>${erase?'<p class="note">对矩形区域做边缘插值，适合固定角标。复杂背景可能有涂抹痕迹。</p>':''}</div>`:''
}

function mediaPage(){
 const d=draft(),gold=page==='gold',mix=scenarios.includes(page),fetch=page==='fetch',erase=page==='erase'
 let fields=options()
 const file=(f,i,key)=>`<div class="row file">${icon('film')}<span title="${esc(f.name)}">${esc(f.name)}</span><small>${(f.size/1048576).toFixed(1)} MB</small>${btn('preview','预览','link','play',key+i)+btn('remove','','danger','close',key+i)}</div>`
 const inputs=fetch?`<div class="panel">${title('视频链接','links')}<textarea id="urls" rows="11" placeholder="粘贴视频地址、抖音分享文案或视频 ID，每行一条">${esc(d.text)}</textarea><div class="row"><small id="cnt">已识别 ${links(d.text).length} 条</small><div class="spacer"></div>${btn('clear','清空','link')}</div><p class="note">抖音作品默认先尝试公开页面。遇到 403 或会话过期，可选择本人授权的 Netscape 格式 cookies.txt，然后重新下载。仅将抖音域名的有效条目交给本机 yt-dlp，退出后不再记住选择。请勿分享文件。</p><div class="row">${btn('ytChoose',ytSelected?'更换抖音会话文件':'选择抖音会话文件','secondary','folder')}${ytSelected?btn('ytClear','取消使用','link'):''}</div><p class="note">${ytSelected?'已启用会话文件 · 仅用于抖音视频提取':'未选择会话文件 · 仅使用公开信息'}</p></div>`:
 `<div class="panel"><div class="row">${title('视频素材','film')}<div class="spacer"></div><small>${d.files.length} / 100</small>${d.files.length?btn('clear','清空','link'):''}</div><div class="drop">${icon('folder')}<h3>选择本地视频</h3><p>MP4、MOV、M4V、MKV、AVI、WEBM</p><div class="row">${btn('pick','多选视频','primary','add','video')+btn('pick','选择文件夹','secondary','folder','folder')}</div></div>
 ${erase&&d.files.length?`<div class="previewbox"><video controls src="${d.files[0].url}"></video><div id="region"></div></div>`:''}
 ${d.files.length?`<div class="files">${d.files.map((f,i)=>file(f,i,'f')).join('')}</div>`:''}</div>`
 const extra=(gold?`<div class="panel"><div class="row"><h3>固定开场</h3><div class="spacer"></div>${btn('pick','选择视频','secondary','add','intro')}</div>${d.intro?file(d.intro,0,'i'):'<p>未指定时，截取第一条素材的开头。</p>'}</div>`:'')+(mix?`<div class="panel"><div class="row"><h3>商品图片</h3><div class="spacer"></div>${d.pics.length?btn('noPics','清空','link'):''}${btn('pick','选择图片','secondary','add','picture')}</div><p>可选，添加时需一次选择 5 张图片，依次在右下角展示。</p><div class="row pics">${d.pics.map(x=>`<img src="${x.url}" alt="">`).join('')}</div></div>`:'')
 const outputPanel=`<div class="panel">${title('保存位置','folder')}<div class="row"><p class="truncate" title="${esc(output)}">${esc(output)||'尚未选择输出目录'}</p>${btn('output','选择目录')}</div><div class="bottom" id="start">${startButton()}</div></div>`
 return heading(fetch?'批量识别并保存有权使用的视频。':'仅处理自有或已获授权的素材，结果另存，保留原文件。',mix?btn('studioLibrary','混剪素材库','secondary','box'):page==='dedup'?go('edit','视频二创','secondary'):'')+`<div class="columns"><div>${page==='story'?shotPanel(d.opts):''}${inputs}${extra}${page==='dedup'||mix?outputPanel:''}</div><div>${fields}${mix?assetPanel(d.opts):''}${page==='dedup'||mix?'':outputPanel}</div></div>`
}
function startButton(){return busy?btn('start','加入处理队列','primary','add'):btn('start',page==='fetch'?'开始下载':'开始批量处理','primary','play')}
function region(){
 if(!$('#region'))return
 const {left,top,width,height}=draft().opts
 Object.assign($('#region').style,{left:left+'%',top:top+'%',width:Math.min(width,100-left)+'%',height:Math.min(height,100-top)+'%'})
}
function render(p=page,reset=true){
 const y=$('main').scrollTop
 if(page!==p)$('#toast').textContent=''
 page=p
 document.querySelectorAll('nav button,footer button').forEach(b=>b.classList.toggle('selected',b.dataset.page===page))
 $('#crumb').innerHTML=icon('home')+(p==='home'?'<b>工作台</b>':'拾帧 '+icon('next')+'<b>'+names[p]+'</b>')
 $('main').innerHTML='<div>'+({home,jobs,compass:rankPage,trace:tracePage,traceNotes:traceNotesPage,roi:roiPage,links:shortPage,goods:goodsPage,ledger:ledgerPage,personal:personalPage,library:libraryPage,shop:marketPage,monitor:monitorPage}[p]||mediaPage)()+'</div>'
 if(p==='trace')tracePathState()
 if(p==='traceNotes')loadTraceNotes().catch(e=>show(e.message))
 if(page==='roi')calc()
 if(page==='links')updateLinks()
 if(page==='erase')region()
 $('main').scrollTop=reset?0:y
 status()
}
async function start(){
 const d=draft(),o=d.opts
 for(const el of document.querySelectorAll('main input[type=number]'))if(el.value===''||!el.checkValidity()){el.focus();throw Error('请检查数值和允许范围')}
 if(page==='fetch'&&!links(d.text).length)throw Error('未识别到有效链接')
 if(page!=='fetch'&&!d.files.length)throw Error('请先选择视频')
 if(scenarios.includes(page)){
   if(page==='story'){
     const cuts=($('#cut-times').value.trim()?$('#cut-times').value.trim().split(/[,，\s]+/).map(Number):[])
     if(cuts.some((v,i)=>!Number.isFinite(v)||v-(cuts[i-1]||0)<.1||v>Number(o.seconds)-.1)||cuts.length>100)throw Error('分镜时间应递增，间隔至少 0.1 秒且小于成片时长')
     if(!cuts.length)throw Error('请选择有镜头切换的参考片，或输入分镜时间')
     o.cuts=cuts
   }
   if(!Number.isInteger(+o.count))throw Error('成片数量需为整数')
   if(page==='gold'&&+o.lead>=+o.seconds)throw Error('开场时长应小于成片时长')
 }
 if(page==='dedup'){
   if(!Number.isInteger(+o.versions)||!Number.isInteger(+o.parallel))throw Error('成片数和并发数应为整数')
   if(o.manual&&Object.values(o.bounds).some(r=>+r[0]>+r[1]))throw Error('自定义区间下限不能超过上限')
 }
 if(!output)output=await api.output()||''
 if(!output)return
 const payload={...o,mode:page,files:page==='fetch'?links(d.text):d.files.map(x=>x.id),pics:d.pics.map(x=>x.id),intro:d.intro?.id,output}
 const prev=busy;busy=true
 try{const result=await api.start(payload);queued=result.queued;render('jobs')}catch(e){busy=prev;throw e}
}
async function act(a,v){
 if(a.startsWith('compass'))return compassAction(a,v)
 if(a.startsWith('trace'))return traceAction(a,v)
 if(a.startsWith('shelf'))return shelfAction(a,v)
 if(a.startsWith('studio'))return studioAction(a,v)
 if(a.startsWith('ledger'))return ledgerAction(a,v)
 const d=draft()
 switch(a){
 case 'ytChoose':case 'ytClear':
   ytSelected=await api.ytSession(a==='ytChoose'?'choose':'clear')
   if(page==='fetch')render(page,false)
   return
 case 'min':case 'max':case 'exit':return api[a]()
 case 'close':modal.close();return
 case 'pick':{
   const list=await api.choose(v)
   if(!list.length)return
   if(v==='intro')d.intro=list[0]
   else if(v==='picture'){if(list.length!==5)throw Error('请一次选择 5 张商品图');d.pics=list}
   else{if(d.files.length+list.length>100)throw Error('每次最多 100 条');d.files.push(...list)}
   break
 }
 case 'noPics':d.pics=[];break
 case 'preview':{
   const f=v[0]==='i'?d.intro:d.files[+v.slice(1)]
   ask('预览视频',`<video src="${f.url}" controls></video><p id="meta">${esc(f.name)}</p>`)
   const target=$('#meta')
   try{const m=await api.inspect(f.id);target.textContent+=` · ${m.w} × ${m.h} · ${m.d.toFixed(1)} 秒 · ${m.codec}`}catch{target.textContent+=' · 无法读取视频信息'}
   return
 }
 case 'remove':if(v[0]==='i')d.intro=null;else d.files.splice(+v.slice(1),1);break
 case 'clear':d.files=[];d.text='';break
 case 'output':output=await api.output()||output;break
 case 'start':return start()
 case 'stop':await api.stop();show('已请求停止全部任务');return
 case 'reveal':return api.reveal(historyRows.find(r=>r.id===v).folder)
 case 'error':{
   const item=historyRows.find(r=>r.id===v)
   const retry=item.mode==='fetch'&&item.state==='失败'?btn('ytBack','将该链接带回视频提取','secondary','',v):''
   ask('任务详情','<p>'+esc(item.error)+'</p>'+retry);return
 }
 case 'ytBack':{
   const item=historyRows.find(r=>r.id===v)
   if(!item||item.mode!=='fetch')return
   modal.close()
   const field=draft('fetch')
   if(field.text.trim()&&links(field.text).some(x=>x!==item.label))return ask('重试单条链接','<p>用这条失败链接替换视频提取中的现有文案？已提交的任务不受影响。</p>','替换文案','ytReplace',v)
   field.text=item.label;return render('fetch')
 }
 case 'ytReplace':modal.close();draft('fetch').text=historyRows.find(r=>r.id===v).label;return render('fetch')
 case 'purge':ask('清空任务记录','<p>所有处理记录将从列表中移除，导出文件仍然保留。</p>','清空记录','clearJobs');return
 case 'clearJobs':modal.close();await api.purge();historyRows=[];break
 case 'reset':roi={price:'',cost:'',ins:'0',ship:'',fee:'',returns:'',policy:'resell'};localStorage.removeItem('roi');break
 case 'clearText':shortText='';break
 case 'copy':case 'copyAll':{const t=a==='copy'?v:links(shortText,true).join('\n');if(!t)throw Error('暂无可复制的链接');await api.copy(t);show('已复制');return}
 case 'toFetch':if(!links(shortText,true).length)throw Error('请先输入分享文案');draft('fetch').text=links(shortText,true).join('\n');return render('fetch')
 case 'newGood':return goodForm(goods.length)
 case 'editGood':return goodForm(+v)
 case 'saveGood':{
   const g=Object.fromEntries(Array.from(modal.querySelectorAll('input'),x=>[x.name,x.value.trim()]))
   if(!g.name||!(+g.price>0)||g.cost===''||+g.cost<0){$('#warning').textContent='请填写名称、正数售价和非负成本';return}
   const list=goods.slice();list[+v]=g;storeGoods(list);modal.close();return
 }
 case 'use':roi={...roi,price:goods[v].price,cost:goods[v].cost};return render('roi')
 case 'delete':ask('移除商品','<p>'+esc(goods[v].name)+'</p>','移除','removeGood',v);return
 case 'removeGood':modal.close();storeGoods(goods.filter((_,i)=>i!==+v));return
 case 'export':if(await api.save(JSON.stringify(goods,null,2)))show('已导出商品清单');return
 case 'import':{
   const t=await api.read();if(!t)return
   const list=JSON.parse(t)
   if(!Array.isArray(list)||list.some(x=>!x||typeof x.name!=='string'||!x.name||!(+x.price>0)||!(+x.cost>=0)))throw Error('商品清单格式无效')
   storeGoods(goods.concat(list.map(x=>({name:x.name,price:String(+x.price),cost:String(+x.cost),group:String(x.group||''),link:String(x.link||'')}))))
   show('已追加 '+list.length+' 条商品');return
 }
 }
 render(page,false)
}
async function init(){
 document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon))
 $('nav').innerHTML=go('home',icon('home')+'工作台','')+go('compass',icon('compass')+'全类目选品','')+go('trace',icon('trace')+'一刀不剪','')+go('traceNotes',icon('jobs')+'一刀不剪任务记录','')+go('jobs',icon('jobs')+'任务记录','')+group('剪辑创作',['gold','mix','story','dedup','edit','aspect','erase'])+group('素材工具',['personal','fetch','links'])+group('电商运营',['shop','goods','roi','ledger','monitor'])
 compassOpen=await api.compassState()
 ytSelected=await api.ytSession('status')
 traceData=await api.traceSnapshot()
 traceBase=traceData.base||traceData.directory
 traceFolder=traceData.directory
 inventory=await api.catalog()
 personal=await api.collection('list')
 const initial=await api.history()
 queued=initial.queued;busy=initial.busy;historyRows=initial.history
 render('trace')
 api.onJob(row=>{
   if(row.compass){compassOpen=row.compass.open;if(page==='compass')render(page,false);return}
   if(row.rankLinks){rankReceive(row.rankLinks);return}
   if(row.trace){traceUpdate(row.trace);return}
   if(row.queued!==undefined){queued=row.queued;status();return}
   if(row.message){show(row.message);return}
   if(row.done){busy=false;queued=0;status();if(page==='jobs')render(page,false);if($('#start'))$('#start').innerHTML=startButton();return}
   historyRows=[row,...historyRows.filter(x=>x.id!==row.id)].slice(0,500)
   if($('#records'))$('#records').innerHTML=rows(page==='jobs'?500:4)
 })
 document.addEventListener('click',e=>{
   const b=e.target.closest('button');if(!b)return
   if(b.dataset.page)render(b.dataset.page)
   else act(b.dataset.do,b.dataset.do==='traceCopyField'?b.closest('.tn-item').querySelector('input,textarea').value:b.dataset.v).catch(err=>show(err.message.split('Error: ').pop().slice(-280)))
 })
 $('main').addEventListener('input',e=>{
   const t=e.target
   if(page==='trace'&&traceFieldInput(t))return
   if(t.id==='trace-text'){traceSetText(t.value);return}
   if(t.dataset.file){if(t.checked)picked.add(t.dataset.file);else picked.delete(t.dataset.file);$('#picked').textContent='已选 '+picked.size+' 个';return}
   if(t.id==='collection-filter'){currentGroup=t.value;render('personal');return}
   if(studioInput(t))return
   if(t.id==='shop-filter'){filterShop=t.value;render('ledger');return}
   if(t.id==='text'){shortText=t.value;updateLinks();return}
   if(t.id==='urls'){draft().text=t.value;$('#cnt').textContent='已识别 '+links(t.value).length+' 条';return}
   if(!t.name)return
   if(page==='roi'){roi[t.name]=t.value;localStorage.roi=JSON.stringify(roi);calc();return}
   const d=draft()
   d.opts[t.name]=t.type==='checkbox'?t.checked:t.value
   localStorage.setItem('opts-'+page,JSON.stringify({opts:d.opts}))
   if(page==='erase')region()
 })
}
init().catch(err=>show(err.message))
