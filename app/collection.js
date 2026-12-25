let personal=[],picked=new Set(),currentGroup='',queued=0
function personalPage(){
 const list=personal.filter(x=>!currentGroup||currentGroup===x.group)
 const groups=[...new Set(personal.map(x=>x.group).filter(Boolean))]
 return heading('记录本机文件的位置。移出仓库会保留原文件。',`<div class="row">${btn('shelfImport','添加图片','secondary','add','picture')+btn('shelfImport','添加视频','primary','add','video')}</div>`)+
 `<div class="panel"><div class="row market"><select id="collection-filter"><option value="">全部分组（${personal.length}）</option>${groups.map(g=>`<option value="${esc(g)}" ${g===currentGroup?'selected':''}>${esc(g)}</option>`).join('')}</select>${btn('shelfAll','全选此组','link')+btn('shelfNone','取消选择','link')}<div class="spacer"></div>${btn('shelfGroup','修改分组')+btn('shelfRemove','移出仓库','danger')}</div>
 <div class="row note wrap" style="margin-bottom:12px"><b id="picked">已选 ${picked.size} 个</b><span class="spacer"></span>发送至 ${['mix','gold','story','dedup','edit','aspect'].map(k=>btn('shelfSend',names[k],'link','',k)).join('')}</div>
 <div class="table"><table><thead><tr><th>选择</th><th>名称</th><th>分组</th><th>大小</th><th>类型</th><th>操作</th></tr></thead><tbody>${list.map(x=>`<tr><td><input type="checkbox" data-file="${x.id}" ${picked.has(x.id)?'checked':''}></td><td title="${esc(x.name)}">${esc(x.name)}</td><td>${esc(x.group)||'未分组'}</td><td>${(x.size/1048576).toFixed(2)} MB</td><td>${x.pic?'图片':'视频'}</td><td>${x.missing?'<span class="tag bad">文件已移动</span>':btn('shelfPreview','预览','link','',x.id)}</td></tr>`).join('')}</tbody></table></div>
 ${list.length?'':empty('添加商品视频或图片后，可以按分组选择并发送到剪辑工具。')}</div>`
}
async function shelfAction(a,v){
 const files=personal.filter(x=>picked.has(x.id))
 if(['shelfSend','shelfGroup','shelfRemove'].includes(a)&&!files.length)throw Error('请选择素材')
 switch(a){
 case 'shelfImport':{
   const list=await api.choose(v)
   if(!list.length)return
   personal=await api.collection('add',list.map(x=>x.id),currentGroup)
   break
 }
 case 'shelfPreview':{
   const f=personal.find(x=>x.id===v)
   return ask('素材预览',`${f.pic?`<img src="${f.url}">`:`<video controls src="${f.url}"></video>`}<p>${esc(f.name)}</p>`)
 }
 case 'shelfAll':personal.filter(x=>!currentGroup||currentGroup===x.group).forEach(x=>picked.add(x.id));break
 case 'shelfNone':picked.clear();break
 case 'shelfGroup':return ask('修改分组',field('album','组名',currentGroup,'maxlength="60"'),'确认','shelfCommit')
 case 'shelfCommit':{
   currentGroup=$('dialog [name=album]').value.trim()
   personal=await api.collection('group',[...picked],currentGroup)
   modal.close();break
 }
 case 'shelfRemove':return ask('移出仓库','<p>移出选中的 '+files.length+' 个素材，保留硬盘上的原文件。</p>','移出','shelfConfirm')
 case 'shelfConfirm':personal=await api.collection('remove',[...picked]);picked.clear();currentGroup='';modal.close();break
 case 'shelfSend':{
    if(files.some(x=>x.missing))throw Error('包含已移动的文件，请重新选择')
    const d=draft(v),pics=files.filter(x=>x.pic),videos=files.filter(x=>!x.pic)
    if(pics.length&&(!scenarios.includes(v)||pics.length!==5))throw Error('商品图仅支持混剪工具，请一次选择 5 张')
    const merged=[...new Map(d.files.concat(videos).map(x=>[x.id,x])).values()]
    if(merged.length>100)throw Error('每批最多 100 条视频')
    d.files=merged
    if(pics.length)d.pics=pics
    if(currentGroup&&scenarios.includes(v))optsFor(v).name=currentGroup
    picked.clear()
    return render(v)
 }
 }
 render('personal',false)
}
