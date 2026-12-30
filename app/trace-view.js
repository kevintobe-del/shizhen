let traceData={active:false,current:[],total:0},traceFolder='',traceRecords=[]
let traceText=localStorage.getItem('trace.input')||''
const traceBytes=n=>n>0?(n/1048576).toFixed(1)+' MB':'大小待确认'
const traceFinished=new Set(['已完成','已解析','失败','已停止','适配失败','重复作品'])
const traceRetryable=x=>['失败','已停止','适配失败'].includes(x.state)
const traceUrl=row=>row.source||row.url
let traceBase=''
const traceRates={commission:'',refund:'10',fee:'10',multiple:'1.1'}
let traceRoiResult=null
function traceRoiValue(fields){
 const vals=['commission','refund','fee','multiple'].map(key=>String(fields[key]).trim())
 if(vals.some(v=>!/^\d*\.?\d+$/.test(v)||!Number.isFinite(Number(v))))throw Error('请填完整四项数字，百分比按 20 表示 20%')
 const [commission,refund,fee,multiple]=vals.map(Number)
 if(commission<=0||commission>100)throw Error('商品佣金率需大于 0 且不超过 100%')
 if(refund>=100||fee>=100)throw Error('退款率和技术服务费率均需低于 100%')
 if(multiple<=0)throw Error('盈利倍率需大于 0')
 const value=multiple*1000000/(commission*(100-fee)*(100-refund))
 if(!Number.isFinite(value))throw Error('数值超出范围，请重新输入')
 const roi=(Math.round((value+Number.EPSILON*value)*100)/100).toFixed(2)
 return {roi,label:'-'+roi+'-'+commission+'%-'+multiple}
}
function traceRoiPanel(){
 const fields=[['commission','商品佣金率'],['refund','退款率'],['fee','技术服务费率'],['multiple','盈利倍率']]
 return '<section class="tr-calc"><div class="row"><h2>保本 ROI 计算器</h2><small>按商品佣金扣除技术服务费和退款后计算</small></div>'+
 '<div class="tr-fields">'+fields.map(([key,label])=>'<label>'+label+'<span><input id="tr-'+key+'" data-rate="'+key+'" type="number" step="any" min="0" placeholder="请输入" value="'+esc(traceRates[key])+'"><i>'+(key==='multiple'?'倍':'%')+'</i></span></label>').join('')+
 btn('traceCalculate','计算','primary')+'</div><div class="tr-answer row" aria-live="polite"><span>保本 ROI</span><b id="tr-value">'+(traceRoiResult?.roi||'—')+'</b><span class="spacer"></span><input readonly aria-label="可复制的 ROI 字符串" id="tr-label" placeholder="-保本ROI-佣金率-盈利倍率" value="'+esc(traceRoiResult?.label||'')+'">'+btn('traceCopyROI','复制字符串','secondary','copy')+'</div></section>'
}
function traceShowRoi(result){
 traceRoiResult=result
 $('#tr-value').textContent=result?.roi||'—'
 $('#tr-label').value=result?.label||''
}
function traceDestination(){
 const value=traceFolder.trim().replace(/^"(.*)"$/,'$1')
 if(!value)return traceBase
 if(!traceBase||/^(?:[a-z]:|[\\/])/i.test(value))return value
 return traceBase.replace(/[\\/]+$/,'')+'\\'+value
}
function tracePathPreview(){
 const line=$('#trace-qc-path')
 if(!line)return
 const target=traceDestination()
 line.textContent=target?'千川适配目录　'+target.replace(/[\\/]+$/,'')+'\\千川比例适配':'选择目录后可填写子文件夹名或完整路径，开始下载时自动创建。'
}
function traceFieldInput(t){
 if(t.id==='trace-folder'){traceFolder=t.value;tracePathPreview();return true}
 if(!t.dataset.rate)return false
 traceRates[t.dataset.rate]=t.value
 traceShowRoi(null)
 return true
}
function traceTitleList(titles){
 return titles.map((title,i)=>`<div class="tn-item row"><small>${String(i+1).padStart(2,'0')}</small><textarea aria-label="标题 ${i+1}" rows="2" readonly placeholder="首个 # 前没有标题">${esc(title)}</textarea>${title?btn('traceCopyField','复制标题','secondary','copy'):'<small>空标题</small>'}</div>`).join('')
}
function traceTitlePanel(){
 const batch=traceData.titleBatch
 if(traceData.active)return '<p class="trace-hint">本批任务结束后会更新标题。</p>'
 const titles=batch?.items.map(x=>x.caption)||[]
 return `<div class="row"><h2>标题</h2><small>${titles.length?'共 '+titles.length+' 条 · 只保留首个 # 前的文字':'下载结束后会在这里列出标题'}</small><span class="spacer"></span>${btn('traceSaveNotes','保存标题&amp;ROI记录','primary')}</div>
 ${titles.length?'<div class="tn-list">'+traceTitleList(titles)+'</div>':''}`
}
function traceNotesPage(){
 return heading('按保存时间排列。展开一条记录，可重新复制标题和 ROI 字符串。',go('trace','返回一刀不剪','secondary'))+'<div id="tn-history">正在读取记录…</div>'
}
async function loadTraceNotes(){
 const list=await api.traceNotes()
 const target=$('#tn-history')
 if(!target)return
 target.innerHTML=list.length?list.map(item=>`<details class="tn-record">
 <summary><strong>${esc(item.name)}</strong><small>${new Date(item.time).toLocaleString('zh-CN')}　·　${item.titles.length} 条标题　·　保本 ROI ${esc(item.roi)}</small></summary>
 <div class="tn-body"><p>${esc(item.directory)}</p>
 <div class="tr-answer tn-item row"><span>保本 ROI</span><b>${esc(item.roi)}</b><span class="spacer"></span><input readonly aria-label="ROI 字符串" value="${esc(item.label)}">${btn('traceCopyField','复制字符串','secondary','copy')}</div>
 <p>佣金率 ${esc(item.rates.commission)}%　退款率 ${esc(item.rates.refund)}%　技术服务费率 ${esc(item.rates.fee)}%　盈利倍率 ${esc(item.rates.multiple)}</p>
 <h2>标题</h2>${traceTitleList(item.titles)}</div></details>`).join(''):empty('暂无记录。下载结束后，在「一刀不剪」点击「保存标题&ROI记录」。')
}
let savingNote=false
async function saveTraceNote(){
 if(savingNote)return
 if(traceData.active||!traceData.titleBatch?.items.length)throw Error('请先完成一批视频下载并取得标题')
 if(!traceRoiResult)traceShowRoi(traceRoiValue(traceRates))
 savingNote=true
 try{
   const item=await api.traceSaveNote({...traceRoiResult,rates:{...traceRates},directory:traceDestination(),batchId:traceData.titleBatch.id})
   show('已保存到「一刀不剪任务记录」 · '+item.name)
 }finally{savingNote=false}
}
function traceCount(){
 const n=traceLinks(traceText).length
 return '已识别 <b>'+n+'</b> 条链接'+(n>25?' <span class="danger">每批最多 25 条</span>':'')
}
function traceSetText(t){
 traceText=t.slice(0,100000)
 localStorage.setItem('trace.input',traceText)
 if($('#trace-count'))$('#trace-count').innerHTML=traceCount()
}
function traceAccessPanel(){
 const p=traceData.paused
 if(!p)return '<small class="trace-hint">'+(traceData.active?'正在逐条比选源视频 · 作品请求间隔至少 3.5 秒':'多档画质比选 · 优先保存实测体积最大的可用视频 · 遇到验证自动暂停')+'</small>'
 const actions=traceData.checking?btn('traceStop','取消检测','secondary'):
   (p.ready?btn('traceContinue','继续本批','primary'):btn('traceOfficial','打开官方验证页面','secondary')+btn('traceCheck','重新检测','primary'))+btn('traceEnd','结束本批','link')
 return '<section class="trace-alert" role="status"><h2>'+(traceData.checking?'正在检测当前作品':p.ready?'可以继续处理':'已暂停 · 剩余 '+p.links.length+' 条')+'</h2><p>'+esc(p.message)+'</p><div class="row">'+actions+'<small id="trace-clock"></small></div></section>'
}
function traceClock(){
 const node=document.getElementById('trace-clock')
 if(!node)return
 const seconds=Math.max(0,Math.ceil(((traceData.paused?.until||0)-Date.now())/1000))
 node.textContent=seconds?'冷却剩余 '+seconds+' 秒':''
 const check=document.querySelector('[data-do=traceCheck]')
 if(check)check.disabled=seconds>0
}
setInterval(traceClock,1000)
function traceControls(){
 if(traceData.paused)return ''
 if(traceData.active)return btn('traceStop','停止本批','secondary danger')
 return btn('traceEmpty','清空','secondary')+btn('tracePaste','粘贴','secondary','copy')+btn('traceInfo','仅解析','secondary')+btn('traceQC','千川比例适配下载','secondary qc')+btn('traceGo','开始溯源','primary','play')
}
function traceCard(r,history=false){
 const result=!!r.result
 const status=['失败','适配失败','已停止'].includes(r.state)?'bad':r.state==='已完成'||r.state==='已解析'?'ok':''
 const active=!traceFinished.has(r.state)
 const pending=['下载中','千川适配中','切换源'].includes(r.state)
 const fileInfo=[r.author,r.seconds?r.seconds+' 秒':'',r.dimensions].filter(Boolean).join(' · ')
 const buttons=btn('traceCopy','复制链接','link','',r.id)+(result?btn('traceReveal','打开位置','link','',r.id)+btn('traceCollect','入库','link','',r.id):'')+
   (!traceData.active&&!traceData.paused?(r.state==='已解析'||history?btn('traceSave','下载源视频','link','',r.id)+btn('traceAdapt','千川适配','link','',r.id):traceRetryable(r)?btn('traceRetry','重试','link','',r.id):''):'')
 return `<section class="trace-card"><div class="row"><h3 title="${esc(r.title||r.url)}">${esc(r.title||r.videoId||r.url)}</h3><span class="spacer"></span><span class="tag ${status}">${esc(r.state)}${pending?' '+r.progress+'%':''}</span></div>
 <div class="row sub"><b>${esc(r.videoId||'短链')}</b><small>${esc(fileInfo)}</small>${history?`<small>${new Date(r.time).toLocaleString('zh-CN')}</small>`:''}</div>
 ${pending?`<progress value="${r.progress}" max="100"></progress>`:''}
 ${r.message?`<p class="trace-error">${esc(r.message)}</p>`:''}
 <div class="row trace-bar">${r.choices?`<span class="source-size" title="${esc(r.choices.map(x=>x.label+' '+traceBytes(x.bytes)).join(' · '))}">源视频 ${traceBytes(r.bytes)}</span><small>${esc(r.quality)} · ${r.choices.length} 个候选</small>`:''}${r.marked!==undefined?'<small title="仅核对媒体地址标记，无法判断画面内的文字或图标">'+(r.marked||r.skipped?'水印标记 '+r.marked+' 个 · 跳过 '+r.skipped+' 个跳转':'地址未见水印标记')+'</small>':''}${r.mode==='qc'?`<small>${r.adapted===true?'千川已适配':r.adapted===false?'已符合比例':'千川适配'} ${esc(r.finalSize||'')}</small>`:''}${r.audio===false?'<small>无音轨</small>':''}<span class="spacer"></span>${active?'':buttons}</div>
 ${result?`<p class="trace-path" title="${esc(r.result)}">${esc(r.result)}</p>`:''}</section>`
}
function traceTasks(){
 const rows=traceData.current
 const complete=rows.filter(x=>x.state==='已完成').length
 const resolved=rows.filter(x=>x.title&&x.state!=='重复作品').length
 const failures=rows.filter(traceRetryable).length
 const total=rows.filter(x=>x.state!=='重复作品').length
 const hasInfo=rows.some(x=>x.state==='已解析')
 return `<div class="row trace-tasks"><h2>下载任务</h2><small>已解析 ${resolved}/${total}　已下载 ${complete}/${total}${failures?'　待重试 '+failures:''}</small><span class="spacer"></span>${traceData.active||traceData.paused?'':(hasInfo?btn('traceAll','下载全部源视频','link'):'')+(failures?btn('traceResume','继续未完成','link'):'')+btn('traceClean','清空已完成','secondary')}</div>
 ${rows.length?rows.map(x=>traceCard(x)).join(''):'<div class="trace-empty">'+icon('trace')+'<div><h3>等待添加视频</h3><p>解析后会在这里显示作品标题、视频 ID、源文件大小和下载进度。</p></div></div>'}`
}
function tracePage(){
 return `<div class="trace-page"><div class="row"><span class="trace-label">实用工具</span><div class="spacer"></div>${btn('traceHelp','使用说明','secondary')}<button class="secondary" id="trace-records" data-do="traceHistory">${icon('jobs')}解析记录（${traceData.total}）</button></div>
 <h1>一刀不剪</h1><p class="trace-intro">粘贴抖音作品链接或分享文案，自动比较可用视频，优先保存较大的版本。源视频下载保留完整时长，不做裁剪或重编码。</p>
 ${rankBanner()}<section class="trace-box"><label for="trace-text">${icon('links')}视频溯源</label><textarea id="trace-text" maxlength="100000" spellcheck="false" placeholder="粘贴抖音作品链接、短链接、分享文案或作品 ID，每批最多 25 条。&#10;支持多行输入，重复链接会自动合并。">${esc(traceText)}</textarea>
 <div class="row trace-actions"><span id="trace-count">${traceCount()}</span><span class="spacer"></span><div class="row" id="trace-controls">${traceControls()}</div></div>
 <div id="trace-access">${traceAccessPanel()}</div>
 <div class="row trace-dir"><strong>保存路径</strong><input id="trace-base" aria-label="保存路径" placeholder="选择保存文件夹" readonly value="${esc(traceBase)}">${btn('traceFolder','浏览','secondary','folder')}</div>
 <div class="row trace-dir"><strong>完整目录</strong><input id="trace-folder" aria-label="完整目录" placeholder="填写所选目录下的完整路径或子文件夹名，留空使用上方目录" spellcheck="false" value="${esc(traceFolder)}"></div>
 <p class="trace-hint" id="trace-qc-path"></p>
 ${traceRoiPanel()}
 <section id="tn-panel">${traceTitlePanel()}</section>
 <div id="trace-tasks">${traceTasks()}</div></section></div>`
}
function traceUpdate(snapshot){
 const old=traceData.active,previousBatch=traceData.titleBatch?.id
 traceData=snapshot
 status()
 if(page!=='trace')return
 if(!snapshot.active||!old)$('#trace-controls').innerHTML=traceControls()
 if(!snapshot.active||!old)$('#trace-access').innerHTML=traceAccessPanel()
 traceClock()
 if(old!==snapshot.active||previousBatch!==snapshot.titleBatch?.id)$('#tn-panel').innerHTML=traceTitlePanel()
 tracePathState()
 $('#trace-records').innerHTML=icon('jobs')+'解析记录（'+traceData.total+'）'
 $('#trace-tasks').innerHTML=traceTasks()
 if(old&&!snapshot.active)show(snapshot.paused?'本批已暂停，请查看验证提示':'本批任务结束，可在下方查看结果')
}
function displayHistory(){
 const query=$('#trace-search').value.trim().toLowerCase()
 const list=traceRecords.filter(x=>(x.title+x.videoId+x.author).toLowerCase().includes(query))
 const target=$('#trace-list')
 target.innerHTML=list.length?'':empty('没有匹配的解析记录')
 let end=0
 function append(){
   target.querySelector('.more')?.remove()
   const chunk=list.slice(end,end+30);end+=chunk.length
   target.insertAdjacentHTML('beforeend',chunk.map(x=>traceCard(x,true)).join(''))
   if(end<list.length){
     target.insertAdjacentHTML('beforeend','<button class="link more">加载更多</button>')
     target.querySelector('.more').onclick=append
   }
 }
 append()
}
function tracePathState(){
 traceClock()
 if(!$('#trace-folder'))return
 $('#trace-folder').disabled=traceData.active||!!traceData.paused
 $('[data-do=traceFolder]').disabled=traceData.active||!!traceData.paused
 tracePathPreview()
}
async function chooseTraceFolder(){
 const dir=await api.output()
 if(dir){
   if(traceBase||!traceFolder.trim())traceFolder=dir.replace(/[\\/]+$/,'')+'\\'
   traceBase=dir
   if($('#trace-folder')){
     $('#trace-base').value=dir
     $('#trace-folder').value=traceFolder
     $('#trace-folder').focus()
     tracePathPreview()
   }
 }
 return dir
}
let submittingTrace=false
async function beginTrace(mode,text=traceText,retain=false,retry=false){
 if(submittingTrace||traceData.active)return
 const urls=traceLinks(text)
 if(!urls.length)throw Error('未找到抖音作品链接，请检查输入内容')
 if(urls.length>25)throw Error('本批超过 25 条，请分批处理')
 submittingTrace=true
 try{
   if(modal.open)modal.close()
   if(mode!=='info'&&!traceBase&&!await chooseTraceFolder())return
   const state=await api.traceStart({text:urls.join('\n'),mode,base:traceBase,dir:traceDestination(),retain,retry})
   if(mode!=='info'){traceFolder=state.directory;if($('#trace-folder'))$('#trace-folder').value=traceFolder}
   traceUpdate(state)
 }finally{submittingTrace=false}
}
async function traceAction(a,v){
 const row=[...traceData.current,...traceRecords].find(x=>x.id===v)
 switch(a){
 case 'traceFromLinks':traceSetText(links(shortText,true).join('\n'));render('trace');return
 case 'traceHelp':return ask('一刀不剪 · 使用说明',`<p>每批最多 25 条。支持抖音分享文案、短链、作品页、带 modal_id 的链接和单独一行的作品 ID。仅在点击粘贴时读取剪贴板。</p>
 <p>仅解析会请求公开页面并核对候选文件大小。开始溯源会边解析边下载，任务在切换页面后继续。若同一作品的较大视频缺少音轨，会尝试合并该作品其他版本的原有音轨。</p>
 <p>保存路径选择父文件夹，完整目录可填写其中的完整路径或子文件夹名，留空则使用父文件夹。千川成片放入完整目录下的“千川比例适配”。只检查资源地址的水印标记，无法判断画面上已有的水印。</p>
 <p>千川比例适配按横版 16∶9 或竖版 9∶16 检查分辨率、时长、大小和码率。合规时保留文件。需要处理时等比缩放并补黑边，短于 4 秒补尾帧，长于 300 秒截断。失败时保留已下载的源视频。</p>
 <p>请仅处理有权使用的公开作品。平台可能只提供压缩版或带标识的版本，无法保证得到作者上传的原始文件。遇到私密、删除、访问受限或仅图文的作品时，请更换链接。</p>`)
 case 'traceHistory':
   traceRecords=await api.traceHistory()
   ask('解析记录（'+traceRecords.length+'）',`<div class="row"><input id="trace-search" placeholder="搜索标题、作者或视频 ID">${btn('traceForget','清空记录','danger')}</div><div id="trace-list"></div>`)
   $('#trace-search').oninput=displayHistory;displayHistory();return
 case 'traceForget':
   if(traceData.active){$('#trace-list').textContent='请先等待当前任务完成';return}
   ask('清空解析记录','<p>会清除本机解析历史，已保存的视频仍会保留。</p>','清空','traceForgetConfirm');return
 case 'traceForgetConfirm':modal.close();traceRecords=[];traceUpdate(await api.traceClear('history'));return
 case 'traceSaveNotes':return saveTraceNote()
 case 'traceCopyField':await api.copy(v);show('已复制');return
 case 'traceCalculate':traceShowRoi(traceRoiValue(traceRates));return
 case 'traceCopyROI':
   if(!traceRoiResult)traceShowRoi(traceRoiValue(traceRates))
   await api.copy(traceRoiResult.label);show('已复制 '+traceRoiResult.label);return
 case 'traceFolder':return chooseTraceFolder()
 case 'traceEmpty':traceSetText('');$('#trace-text').value='';$('#trace-text').focus();return
 case 'tracePaste':{
   const input=$('#trace-text'),text=await api.tracePaste()
   if(!text.trim())throw Error('剪贴板没有文本')
   traceSetText([input.value.trim(),text.trim()].filter(Boolean).join('\n'))
   input.value=traceText;input.scrollTop=input.scrollHeight;return
 }
 case 'traceGo':return beginTrace('source')
 case 'traceQC':return beginTrace('qc')
 case 'traceInfo':return beginTrace('info')
 case 'traceOfficial':await api.traceAccess('open');return
 case 'traceCheck':await api.traceAccess('check');return
 case 'traceContinue':await api.traceAccess('resume');return
 case 'traceEnd':return ask('结束暂停的任务','<p>保留当前列表和已下载文件，解除暂停后可提交新任务。新批次会替换当前列表。</p>','结束本批','traceEndConfirm')
 case 'traceEndConfirm':modal.close();await api.traceAccess('end');return
 case 'traceStop':return api.traceStop()
 case 'traceSave':return beginTrace('source',traceUrl(row),true)
 case 'traceAdapt':return beginTrace('qc',traceUrl(row),true)
 case 'traceRetry':return beginTrace(row.mode,traceUrl(row),true,true)
 case 'traceResume':{
   const retry=traceData.current.filter(traceRetryable)
   return beginTrace(retry[0].mode,retry.filter(x=>x.mode===retry[0].mode).map(traceUrl).join('\n'),true,true)
 }
 case 'traceAll':return beginTrace('source',traceData.current.filter(x=>x.state==='已解析').map(traceUrl).join('\n'),true)
 case 'traceClean':traceUpdate(await api.traceClear('done'));return
 case 'traceCopy':await api.copy(traceUrl(row));show('已复制作品链接');return
 case 'traceReveal':return api.traceReveal(v)
 case 'traceCollect':personal=await api.traceCollect(v);if(modal.open)modal.close();show('已添加到素材仓库的「一刀不剪」分组');return
 }
}
