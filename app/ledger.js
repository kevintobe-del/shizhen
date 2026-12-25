/* 本地台账只处理手工录入和导入的数据，不向投放平台提交变更。 */
let accounts=JSON.parse(localStorage.getItem('ledger')||'{"shops":[],"plans":[]}')
let filterShop=''
const readForm=()=>Object.fromEntries(Array.from(modal.querySelectorAll('[name]'),el=>[el.name,el.value.trim()]))
const cash=x=>'¥ '+Number(x).toFixed(2)
const ratioText=(s,v)=>s>0?(v/s).toFixed(2):'—'
function validateLedger(obj){
  if(!Array.isArray(obj?.shops)||!Array.isArray(obj?.plans))throw Error('请选择拾帧导出的计划文件')
  const ids=new Set()
  const positive=(v,min=0)=>Number.isFinite(v)&&v>=min
  for(const s of obj.shops){
    if(!s||typeof s.name!=='string'||!s.name.trim()||typeof s.id!=='string'||!s.id||ids.has(s.id))throw Error('店铺信息不完整')
    ids.add(s.id)
  }
  for(const p of obj.plans){
    if(!p||typeof p.name!=='string'||!p.name.trim()||!ids.has(p.shop)||typeof p.product!=='string'||!positive(p.budget,0.01)||!positive(p.target,0.01)||!Array.isArray(p.log))throw Error('计划信息不完整')
    if(p.log.some(x=>!x||!positive(x.time)||!positive(x.spend)||!positive(x.gmv)))throw Error('快照数据有误')
  }
}
function commitLedger(obj){
  validateLedger(obj)
  localStorage.setItem('ledger',JSON.stringify(obj))
  accounts=obj
  modal.close()
  render('ledger')
}
function ledgerPage(){
  const {shops,plans}=accounts
  const list=plans.map((p,i)=>({...p,i})).filter(p=>!filterShop||p.shop===filterShop)
  let spend=0,gmv=0,budget=0,alerts=0
  const body=list.map(p=>{
    const s=shops.find(x=>x.id===p.shop)
    const last=p.log.at(-1)||{spend:0,gmv:0}
    spend+=last.spend;gmv+=last.gmv;budget+=p.budget
    const warning=[]
    if(last.spend>=p.budget)warning.push('已达预算')
    if(last.spend*p.target>last.gmv)warning.push('低于保本线')
    if(warning.length)alerts++
    const profit=last.gmv/p.target-last.spend
    return `<tr><td title="${esc(p.name)}">${esc(p.name)}<p>${esc(s.name)} · ${esc(p.product||'未关联商品')}</p></td><td>${cash(p.budget)}<p>${cash(last.spend)}</p></td><td>${cash(last.gmv)}<p>${ratioText(last.spend,last.gmv)} / ${p.target.toFixed(2)}</p></td><td>${cash(profit)}</td><td><span class="tag ${warning.length?'bad':'ok'}">${warning.join(' · ')||(p.log.length?'正常':'尚未录入')}</span></td><td>${btn('ledgerLog','更新','link','',p.i)+btn('ledgerHistory','历史','link','',p.i)+btn('ledgerEdit','编辑','link','',p.i)}</td></tr>`
  }).join('')
  return heading('根据录入的累计数据检查预算和盈亏。这里的操作只保存在本机。',go('monitor','投流监控','secondary'))+
  `<div class="panel"><div class="row">${title('店铺与计划','shop')}<div class="spacer"></div>${btn('ledgerRead','导入')+btn('ledgerSave','导出')+btn('ledgerShop','添加店铺')+btn('ledgerEdit','新建计划','primary','add',plans.length)}</div>
  <div class="row"><select id="shop-filter" style="max-width:190px;margin:0"><option value="">全部店铺（${shops.length}）</option>${shops.map(s=>`<option ${filterShop===s.id?'selected':''} value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select>${filterShop?btn('ledgerRename','编辑店铺','link'):''}<div class="spacer"></div><small>共 ${list.length} 个计划</small></div>
  <div class="metrics money" style="grid-template-columns:repeat(4,1fr)">${[['累计消耗',cash(spend)],['成交金额',cash(gmv)],['支付 ROI',ratioText(spend,gmv)],['预警计划',alerts]].map(([l,v])=>`<div><p>${l}</p><b>${v}</b></div>`).join('')}</div>
  <div class="table"><table><thead><tr><th>计划 / 店铺</th><th>预算 / 消耗</th><th>成交额 / ROI 与保本线</th><th>预估盈亏</th><th>预警</th><th>操作</th></tr></thead><tbody>${body}</tbody></table></div>${body?'':empty('先添加店铺，再创建计划并录入累计数据。')}</div><p class="note">每个计划取最新一次录入值。预估盈亏 = 成交额 ÷ 保本 ROI − 消耗。当前预算合计 ${cash(budget)}。本地预警不会自动调整线上投放。</p>`
}
async function ledgerAction(a,v){
  const next=structuredClone(accounts),p=next.plans[+v],s=next.shops.find(x=>x.id===filterShop)
  const warning=m=>{$('#warning').textContent=m}
  const form=(name,html,action)=>ask(name,'<p></p><div class="fields">'+html+'</div><p id="warning" class="danger"></p>','保存',action,v)
  switch(a){
    case 'ledgerShop':case 'ledgerRename':
      ask('店铺信息',field('name','店铺名称',a==='ledgerRename'?s.name:'','maxlength="60"')+'<p id="warning"></p>'+(a==='ledgerRename'?btn('ledgerDeleteShop','删除空店铺','danger'):''),'保存','ledgerCommitShop',a==='ledgerRename'?s.id:'');return
    case 'ledgerCommitShop':{
      const name=readForm().name
      if(!name||next.shops.some(x=>x.name===name&&x.id!==v))return warning('请输入不重复的店铺名称')
      if(v)s.name=name
      else{filterShop=crypto.randomUUID();next.shops.push({name,id:filterShop})}
      break
    }
    case 'ledgerDeleteShop':
      if(next.plans.some(x=>x.shop===s.id))return warning('请先移除该店铺下的计划')
      next.shops=next.shops.filter(x=>x.id!==s.id);filterShop='';break
    case 'ledgerEdit':{
      if(!next.shops.length)return ledgerAction('ledgerShop','')
      const productList=Object.fromEntries([...new Set([p?.product||'',...goods.map(x=>x.name)])].filter(Boolean).map(x=>[x,x]))
      const target=breakeven(roi)?.roi
      form(p?'编辑计划':'新建本地计划',field('name','计划名称',p?.name,'maxlength="100"','whole')+
        select('shop','所属店铺',p?.shop||filterShop,Object.fromEntries(next.shops.map(x=>[x.id,x.name])))+
        select('product','关联自选商品',p?.product||'',{'':'不关联',...productList})+
        number('budget','计划预算（元）',p?.budget,.01)+number('target','保本 ROI',p?.target??target?.toFixed(2),.01)+
        (p?btn('ledgerDelete','删除此计划','danger','',v):'<small class="whole">可先在保本 ROI 页面完成测算，创建计划时自动带入结果。</small>'),'ledgerCommit')
      return
    }
    case 'ledgerCommit':{
      const g=readForm()
      if(!g.name||!(+g.budget>=.01)||!(+g.target>=.01))return warning('请填写计划名称、预算和保本 ROI')
      next.plans[+v]={...g,budget:+g.budget,target:+g.target,log:p?.log||[]};filterShop=g.shop;break
    }
    case 'ledgerLog':{
      const last=p.log.at(-1)
      form('更新累计数据',number('spend','累计消耗（元）',last?.spend)+number('gmv','累计成交额（元）',last?.gmv),'ledgerSnapshot')
      return
    }
    case 'ledgerSnapshot':{
      const g=readForm()
      if(!g.spend||!g.gmv||+g.spend<0||+g.gmv<0)return warning('请输入非负的消耗和成交金额')
      p.log.push({time:Date.now(),spend:+g.spend,gmv:+g.gmv});break
    }
    case 'ledgerHistory':
      ask('历史快照',`<p>${esc(p.name)}</p><table><thead><tr><th>录入时间</th><th>消耗</th><th>成交额</th><th>ROI</th></tr></thead><tbody>${p.log.reverse().map(x=>`<tr><td>${new Date(x.time).toLocaleString('zh-CN')}</td><td>${cash(x.spend)}</td><td>${cash(x.gmv)}</td><td>${ratioText(x.spend,x.gmv)}</td></tr>`).join('')}</tbody></table>${p.log.length?'':empty('暂无记录')}`);return
    case 'ledgerDelete':ask('删除计划','<p>将删除「'+esc(p.name)+'」及其历史快照。</p>','确认删除','ledgerRemove',v);return
    case 'ledgerRemove':next.plans.splice(+v,1);break
    case 'ledgerSave':if(await api.save(JSON.stringify(accounts,null,2)))show('已导出店铺与计划');return
    case 'ledgerRead':{
      const text=await api.read();if(!text)return
      const obj=JSON.parse(text);validateLedger(obj)
      for(const shop of obj.shops){
        const id=crypto.randomUUID()
        next.shops.push({id,name:shop.name})
        next.plans.push(...obj.plans.filter(x=>x.shop===shop.id).map(x=>({...x,shop:id})))
      }
      filterShop='';break
    }
    default:return
  }
  commitLedger(next)
}
