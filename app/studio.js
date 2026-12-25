let inventory=[],category='stickers',offset=0,returnTo='mix',favoriteOnly=false
const favorites=new Set(JSON.parse(localStorage.stars||'[]'))
const types={stickers:'贴纸',lightfx:'光效',masks:'蒙版',textures:'纹理',transitions:'转场',bgm:'背景音乐'}
const scenarios=['mix','gold','story']
const modeText={full:'裂变去重',detail:'细节处理',remux:'重封装'}
const optsFor=key=>(draft(key).opts??={})
const persist=key=>localStorage.setItem('opts-'+key,JSON.stringify({opts:optsFor(key)}))
const checked=(key,text,value)=>`<label class="check"><input type="checkbox" name="${key}" ${value?'checked':''}>${text}</label>`
const badge=x=>types[x.kind]+' '+String(x.num).padStart(3,'0')
function assetPanel(o){
 const selected=o.layers??={}
 return `<div class="panel"><div class="row">${title('混剪素材','box')}<div class="spacer"></div>${btn('studioLibrary','挑选素材','link','next')}</div>
 <div class="fields">${Object.keys(types).map(k=>{
   const item=inventory.find(x=>x.id===selected[k])
   return select('layer-'+k,types[k],selected[k],{'':'不添加',random:'每条随机',...(item?{[item.id]:badge(item)}:{})})
 }).join('')}${number('opacity','画面素材不透明度（%）',o.opacity??85,1,100)+number('musicVolume','配乐音量（%）',o.musicVolume??16,0,100)}</div><div class="row bottom">${btn('studioAuto','随机画面素材')+btn('studioClear','全部关闭','link')}</div></div>`
}
function libraryPage(){
 const o=optsFor(returnTo),sel=o.layers??={}
 const pool=inventory.filter(x=>x.kind===category&&(!favoriteOnly||favorites.has(x.id)))
 const size=category==='bgm'?9:15
 if(offset>=pool.length)offset=0
 return heading('本机素材共 '+inventory.length.toLocaleString()+' 个。选择素材后会记住当前工具的设置。',go(returnTo,'返回'+names[returnTo],'primary'))+
 `<div class="panel"><div class="row wrap"><b>用于</b>${scenarios.map(k=>btn('studioTarget',names[k],returnTo===k?'activeTab':'', '', k)).join('')}<div class="spacer"></div>${btn('studioStarOnly',favoriteOnly?'查看全部':'仅收藏 · '+favorites.size,'secondary')}</div>
 <div class="row wrap tabs">${Object.keys(types).map(k=>btn('studioType',types[k]+' '+inventory.filter(x=>x.kind===k).length,category===k?'activeTab':'','',k)).join('')}</div>
 <div class="row wrap summary"><span class="truncate">${Object.entries(sel).filter(([,v])=>v).map(([k,v])=>v==='random'?types[k]+'随机':badge(inventory.find(x=>x.id===v))).join('　')||'尚未添加素材'}</span>${btn('studioBind','本类随机','link','','random')+btn('studioBind','本类关闭','link','','')}</div>
 <div class="assetgrid ${category==='bgm'?'songs':''}">${pool.slice(offset,offset+size).map(x=>`<article class="asset ${sel[x.kind]===x.id?'chosen':''}">${x.kind==='bgm'?`<audio src="${x.url}" controls preload="none"></audio>`:`<button class="thumb" data-do="studioView" data-v="${x.id}"><img loading="lazy" src="${x.url}"></button>`}
 <div class="row"><small>${badge(x)}${x.kind==='bgm'?' · '+x.ext:''}</small><div class="spacer"></div>${btn('studioStar',favorites.has(x.id)?'★':'☆','star','',x.id)+btn('studioBind',sel[x.kind]===x.id?'已选':'使用','link','',x.id)}</div></article>`).join('')}</div>${pool.length?'':empty('本类暂无收藏')}
 <div class="row pager">${btn('studioPage','上一页','secondary','',Math.max(0,offset-size))}<span>${Math.floor(offset/size)+1} / ${Math.max(1,Math.ceil(pool.length/size))}</span>${btn('studioPage','下一页','secondary','',offset+size<pool.length?offset+size:offset)}</div></div>`
}
const ranges={
 speed:['播放速度',.995,1.008],fps:['帧率偏移',-.3,.3],interval:['抽帧间隔',60,120],frames:['替换帧数',3,5],crop:['裁切比例',.01,.03],zoom:['缩放幅度',.01,.1],brightness:['亮度',-.02,.02],contrast:['对比度增量',-.03,.03],saturation:['饱和度增量',-.04,.04],hue:['色相',-3,3],sharp:['锐化',.15,.45],gain:['音量（dB）',-.5,.5],rate:['码率倍率',.95,1.1],crf:['编码质量 CRF',16,24],detail:['细节锐化',.012,.028],grain:['亮度噪声',.12,.22],marker:['容器标识字节',24,128],qualityDrift:['多轮 CRF 浮动',0,2],rateDrift:['多轮码率浮动',.96,1.04]
}
function variantOptions(o){
 const defaults={method:'full',versions:1,parallel:1,dynamic:true,detail:true,grain:true,hold:false,adjustAudio:true,strength:'medium',rounds:1,ratio:'原始',bounds:{}}
 for(const k in defaults)o[k]??=defaults[k]
 const full=o.method==='full',copy=o.method==='remux'
 const basic=select('method','处理模式',o.method,modeText,'whole')+number('versions','每条成片数',o.versions,1,20)+number('parallel','并发任务数',o.parallel,1,5)
 const tuning=select('strength','随机强度',o.strength,{low:'低强度',medium:'中强度',high:'高强度'})+select('preference','处理倾向',o.preference,{balanced:'均衡',strong:'变化优先',quality:'细节优先'})+
 select('ratio','目标比例',o.ratio,{'原始':'保持原比例','9:16':'竖版 9:16'})+select('rounds','编码轮数',String(o.rounds),{1:'一轮 · 高速',2:'两轮 · 综合',3:'三轮 · 增强'})+
 select('encoder','编码器',o.encoder,{cpu:'CPU · H.264',nvenc:'NVIDIA NVENC',qsv:'Intel QSV',amf:'AMD AMF'})+select('preset','编码预设',o.preset,{normal:'标准',fast:'速度优先',quality:'质量优先'})+
 (full?checked('dynamic','动态缩放',o.dynamic)+checked('hold','间隔替帧',o.hold):'')+checked('detail','细节锐化',o.detail)+checked('grain','亮度噪声',o.grain)+checked('adjustAudio','音量和采样率调整',o.adjustAudio)+select('sampleRate','采样率',String(o.sampleRate),{'44100':'44.1 kHz','48000':'48 kHz',auto:'随机 44.1 / 48 kHz'}).replace('value="auto"','value="auto" '+(!o.sampleRate?'selected':''))
 return `<div class="panel">${title('高级去重设置','dedup')}<div class="fields">${basic}${copy?'':tuning}</div>
 <p class="note">${copy?'复制原始视频和音频流，重写 MP4 封装信息。画面保持不变，部分编码不支持 MP4。':full?'同步调整播放速度与声音。间隔替帧可能出现短暂停顿。每个版本的参数会保存在成片旁的 JSON 文件中。':'保留播放速度，对亮度噪声、细节、声音与编码进行处理。'} 仅用于有权编辑的素材。</p>
 ${copy?'':`<details ${o.manual?'open':''}><summary>自定义参数范围</summary>${checked('manual','启用自定义区间',o.manual)}<p>两个值相同时固定该参数，其余在区间内随机取值。</p>
 ${Object.entries(ranges).filter(([k])=>full||['gain','rate','crf','detail','grain','marker','qualityDrift','rateDrift'].includes(k)).map(([k,[l,min,max]])=>`<div class="range"><small>${l}</small>${[0,1].map(i=>`<input type="number" min="${min}" max="${max}" step="any" name="range-${k}-${i}" value="${esc(o.bounds[k]?.[i]??[min,max][i])}">`).join('')}</div>`).join('')}${btn('studioDefaults','恢复默认范围','link')}</details>`}</div>`
}
function shotPanel(o){
 return `<div class="panel"><div class="row">${title('参考片分镜','story')}<div class="spacer"></div>${btn('studioAnalyze','选择参考片','secondary','film')}</div>
 <p>读取前 300 秒的画面变化。成片沿用切换时间，画面和声音来自你选择的新素材。</p>
 ${o.cuts?`<div class="note">${esc(o.template)} · ${o.seconds} 秒 · ${o.cuts.length+1} 个镜头</div><div class="timeline">${[0,...o.cuts].map((n,i)=>`<span style="flex:${(o.cuts[i]??o.seconds)-n}"></span>`).join('')}</div>`:''}
 <label>分镜时间（秒，用逗号分隔）<input id="cut-times" placeholder="例如 2, 5.5, 9" value="${esc((o.cuts||[]).join(', '))}"></label></div>`
}
let candidates=JSON.parse(localStorage.candidates||'[]'),sortBy='sales',term=''
function marketPage(){
 return heading('粘贴商品表格，按销量、销售额、佣金或毛利比较商品。',btn('studioPaste','导入选品表','primary','add'))+`<div class="panel"><div class="row market"><input id="search" placeholder="搜索商品名称或分组" value="${esc(term)}"><select id="sort">${Object.entries({sales:'销量',gmv:'销售额',commission:'单件佣金',margin:'毛利率'}).map(([key,l])=>`<option value="${key}" ${sortBy===key?'selected':''}>按${l}降序</option>`).join('')}</select><div class="spacer"></div>${go('goods','自选商品 '+icon('next'))}</div><div class="table" id="candidates">${marketRows()}</div></div>`
}
function marketRows(){
 const list=candidates.map((g,i)=>({...g,i})).filter(x=>(x.name+x.group).toLowerCase().includes(term.toLowerCase())).sort((a,b)=>b[sortBy]-a[sortBy])
 return `<table><thead><tr><th>商品</th><th>售价</th><th>销量</th><th>销售额</th><th>预估佣金 / 件</th><th>毛利率</th><th>操作</th></tr></thead><tbody>${list.map(g=>`<tr><td>${esc(g.name)}<p>${esc(g.group)}</p></td><td>${cash(g.price)}</td><td>${g.sales}</td><td>${cash(g.gmv)}</td><td>${cash(g.commission)}</td><td>${g.margin.toFixed(1)}%</td><td>${btn('studioAddGood','加入自选','link','',g.i)+btn('studioCompare','测算','link','',g.i)}</td></tr>`).join('')}</tbody></table>${list.length?'':empty('暂无匹配商品，使用上方按钮导入选品表')}`
}
function monitorPage(){
 const total=accounts.plans.reduce((a,p)=>a+(p.log.at(-1)?.spend||0),0)
 return heading('根据本机计划的历史快照计算投放趋势和盈亏，不会自动修改预算。',go('ledger','管理投放计划','primary'))+
 `<div class="row monitor-summary"><h2>${accounts.shops.length} 家店铺 · ${accounts.plans.length} 个计划</h2><div class="spacer"></div><small>累计消耗</small><h2>${cash(total)}</h2></div><div class="monitors">${accounts.plans.map((p,i)=>{
   const last=p.log.at(-1)||{gmv:0,spend:0},profit=last.gmv/p.target-last.spend
   const trend=p.log.slice(-25).map(x=>x.spend?x.gmv/x.spend:0)
   const max=Math.max(...trend,p.target,1)
   const warn=[...(profit<0?['低于保本线']:[]),...(last.spend>=p.budget?['已达预算']:[])]
   return `<div class="panel"><div class="row"><h3 class="truncate">${esc(p.name)}</h3><span class="tag ${warn.length?'bad':'ok'}">${warn.join(' · ')||(p.log.length?'正常':'等待数据')}</span></div><p>${esc(accounts.shops.find(x=>x.id===p.shop)?.name)}　${esc(p.product)}</p>
   <div class="row stats"><div>支付 ROI<b>${ratioText(last.spend,last.gmv)}</b></div><div>累计消耗<b>${cash(last.spend)}</b></div><div>预估盈亏<b>${cash(profit)}</b></div></div>
   <div class="trend">${trend.map((x,j)=>`<span title="第 ${j+1} 个快照 · ROI ${x.toFixed(2)}" style="height:${Math.max(2,x/max*100)}%;background:${x<p.target?'#fa8191':'#6493ff'}"></span>`).join('')}<i style="bottom:${p.target/max*100}%"></i></div>
   <div class="row"><small>最近 ${trend.length} 次 · 保本线 ${p.target}</small><div class="spacer"></div>${btn('ledgerHistory','历史','link','',i)+btn('ledgerLog','更新数据','link','',i)}</div></div>`
 }).join('')}</div>${accounts.plans.length?'':empty('先在投放计划中建立店铺和计划')}`
}

async function studioAction(a,v){
 const key=page==='library'?returnTo:page
 const o=optsFor(key)
 switch(a){
  case 'studioLibrary':returnTo=page;return render('library')
  case 'studioTarget':returnTo=v;break
  case 'studioType':category=v;offset=0;break
  case 'studioPage':offset=Number(v);break
  case 'studioStarOnly':favoriteOnly=!favoriteOnly;offset=0;break
  case 'studioStar':
   if(favorites.has(v))favorites.delete(v);else favorites.add(v)
   localStorage.stars=JSON.stringify([...favorites]);break
  case 'studioView':{
    const x=inventory.find(x=>x.id===v)
    ask(badge(x),`<img class="checker" src="${x.url}">`,'使用此素材','studioBind',v);return
  }
  case 'studioBind':
   modal.close();o.layers??={};o.layers[category]=v;persist(key);show('已更新'+names[key]+'的'+types[category]);break
  case 'studioAuto':
   o.layers??={}
   for(const k of Object.keys(types))if(k!=='bgm')o.layers[k]='random'
   persist(key);break
  case 'studioClear':o.layers={};persist(key);break
  case 'studioDefaults':o.bounds={};o.manual=false;persist(key);break
  case 'studioAnalyze':{
    const [f]=await api.choose('intro')
    if(!f)return
    show('正在识别参考片的镜头切换…')
    const scene=await api.scenes(f.id)
    Object.assign(o,{template:f.name,...scene});persist(key)
    show('识别到 '+(scene.cuts.length+1)+' 个镜头')
    if(page!==key)return
    break
  }
  case 'studioParams':{
    const p=historyRows.find(x=>x.id===v).params
    const translations={method:'处理模式',encoder:'编码器',duration:'成片秒数',output:'画面尺寸',rounds:'编码轮数',seed:'随机种子',holds:'替帧组数',sampleRate:'采样率',fallback:'硬件回退',layers:'叠加素材',clips:'镜头（文件、起点、时长）'}
    const values=Object.entries(p).map(([k,n])=>[translations[k]||ranges[k]?.[0]||k,k==='layers'?n.map(x=>types[x.kind]+' '+x.number).join('，'):k==='clips'?n.map(x=>x.join(' · ')).join('\n'):modeText[n]||n])
    return ask('本次导出参数','<p>'+values.map(([k,x])=>esc(k)+'　'+esc(x)).join('\n')+'</p>')
  }
  case 'studioPaste':
   ask('导入选品表',`<p>从表格复制以下列，不含表头。列之间用制表符或半角逗号分隔。前四列必填，导入后替换候选表，不影响自选商品。</p><p>名称、售价、成本、销量、佣金率（%）、分组、链接</p><textarea id="market-data" placeholder="示例商品,99,42,120,12,家居"></textarea><p id="warning" class="danger"></p>`,'导入','studioImport');return
  case 'studioImport':{
   const parsed=[]
   const lines=$('#market-data').value.trim().split(/\r?\n/).filter(t=>t.trim())
   if(!lines.length||lines.length>2000){$('#warning').textContent='请粘贴 1 至 2000 行';return}
   for(const [i,line] of lines.entries()){
    const [name,price,cost,sales,raw='',group='',link='']=line.split(line.includes('\t')?'\t':',').map(x=>x.trim())
    const rate=Number(raw.replace('%',''))
    if(!name||!cost||!sales||!(+price>0&&+cost>=0&&+sales>=0&&rate>=0&&rate<=100)||!Number.isFinite(+price + +sales + +cost)){
      $('#warning').textContent='请检查第 '+(i+1)+' 行，金额与销量应为数字';return
    }
    parsed.push({name,price:+price,cost:+cost,sales:+sales,commission:price*rate/100,group,link,gmv:price*sales,margin:100*(price-cost)/price})
   }
   localStorage.candidates=JSON.stringify(parsed);candidates=parsed;term='';modal.close();break
  }
  case 'studioAddGood':{
   const g=candidates[v]
   if(goods.some(x=>x.name===g.name&&x.link===g.link))return show('这件商品已在自选列表')
   const items=[...goods,g]
   localStorage.goods=JSON.stringify(items);goods=items;show('已加入自选商品');return
  }
  case 'studioCompare':roi={...roi,price:candidates[v].price,cost:candidates[v].cost};return render('roi')
 }
 render(page,false)
}
function studioInput(t){
 if(t.id==='sort'||t.id==='search'){
   if(t.id==='sort')sortBy=t.value;else term=t.value
   $('#candidates').innerHTML=marketRows();return true
 }
 if(t.id==='cut-times'){
   optsFor(page).cuts=t.value.trim()?t.value.split(/[,，\s]+/).map(Number):[]
   persist(page);return true
 }
 if(t.name.startsWith('range-')){
   const [,k,i]=t.name.split('-')
   const b=optsFor(page).bounds
   b[k]??=ranges[k].slice(1)
   b[k][i]=t.value;persist(page);return true
 }
 if(t.name.startsWith('layer-')){
   optsFor(page).layers[t.name.slice(6)]=t.value;persist(page);return true
 }
 if(page==='dedup'&&t.name==='method'){optsFor(page).method=t.value;persist(page);render(page,false);return true}
 return false
}
