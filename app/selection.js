let compassOpen=false,rankInbox=JSON.parse(localStorage.getItem('rankInbox')||'[]'),rankPart=0
const rankPages=()=>Math.ceil(rankInbox.length/25)
function rankBanner(){
 if(!rankInbox.length)return ''
 const pages=rankPages(),pos=rankPart*25,count=Math.min(25,rankInbox.length-pos)
 return '<div class="rank-inbox row"><b>罗盘选品</b><span>共 '+rankInbox.length+' 条 · 第 '+(rankPart+1)+' / '+pages+' 批</span><div class="spacer"></div>'+
 (pages>1?btn('compassPrev','上一批','link')+btn('compassNext','下一批','link'):'')+
 btn('compassUse','填入本批 '+count+' 条','secondary')+btn('compassClear','清空','link')+'</div>'
}
function rankPage(){
 const cards=[
   ['shop','登录抖音电商罗盘','在官方页面选择商家店铺，完成平台验证。下次打开时会沿用本机罗盘会话。'],
   ['plans','进入商品榜单','点击「商品 → 商品榜单 → 短视频榜」，按类目、日期、价格带筛选。'],
   ['links','复制或送入一刀不剪','商品旁的 ID 是商品编号。视频右侧可复制该行全部作品 ID 或链接。']
 ]
 return heading('使用商家账号可访问的罗盘榜单，按商品提取带货视频。',btn('compassLogout','清空商家账号','secondary'))+
 '<div class="hero"><h1>抖音电商罗盘</h1><p>在商品榜单中选品，直接将视频链接带回拾帧。</p><div class="actions">'+
 btn('compassOpen','打开商品榜单','primary','external','rank')+btn('compassOpen','罗盘登录','secondary','shop','login')+
 (compassOpen?btn('compassOpen','返回已打开的窗口','secondary','','focus'):'')+'</div></div>'+
 '<div class="section"><h2>使用步骤</h2></div><div class="compass-steps">'+
 cards.map(([k,t,desc],i)=>'<article class="panel">'+icon(k)+'<h3>'+(i+1)+'　'+t+'</h3><p>'+desc+'</p></article>').join('')+'</div>'+
 '<div class="section"><h2>罗盘视频</h2><div class="spacer"></div>'+go('trace','一刀不剪 '+icon('next'))+'</div>'+
 '<div class="panel">'+(rankInbox.length?rankBanner()+'<div class="files">'+rankInbox.slice(rankPart*25,rankPart*25+25).map(x=>'<div class="row file"><span>'+esc(x)+'</span>'+btn('copy','复制','link','copy',x)+'</div>').join('')+'</div>':empty('在罗盘短视频榜点击「送入一刀不剪」，作品链接会显示在这里。'))+
 '<p class="note">插件仅在拾帧打开的罗盘窗口生效。整页指当前页，不会自动翻页。部分作品需要消耗罗盘预览额度，权限不足时会提示未解析数量。</p></div>'
}
function rankReceive(lines){
 const urls=traceLinks(lines.join('\n'))
 if(!urls.length)return
 const first=rankInbox.length
 rankInbox=[...new Set(rankInbox.concat(urls))]
 localStorage.rankInbox=JSON.stringify(rankInbox)
 rankPart=first===rankInbox.length?0:Math.floor(first/25)
 if(!traceText.trim()&&!traceData.active)traceSetText(rankInbox.slice(rankPart*25,rankPart*25+25).join('\n'))
 if(modal.open)modal.close()
 render('trace')
 show('已收到 '+urls.length+' 条罗盘链接，去重后共 '+rankInbox.length+' 条。')
}
async function compassAction(a,v){
 switch(a){
 case 'compassOpen':
    await api.openCompass(v);return
 case 'compassLogout':
    return ask('清空商家账号','<p>关闭拾帧内的罗盘窗口并清空该窗口的商家会话，保留本地商品、链接和视频。</p>','确认清空','compassSignout')
 case 'compassSignout':
    modal.close();await api.clearCompass();compassOpen=false;render('compass');show('罗盘会话已清空');return
 case 'compassClear':
    return ask('清空罗盘视频列表','<p>仅清空送入列表，不会删除下载文件和解析记录。</p>','清空','compassEmpty')
 case 'compassEmpty':modal.close();rankPart=0;rankInbox=[];localStorage.removeItem('rankInbox');break
 case 'compassPrev':rankPart=Math.max(0,rankPart-1);break
 case 'compassNext':rankPart=Math.min(rankPages()-1,rankPart+1);break
 case 'compassUse':{
   const text=rankInbox.slice(rankPart*25,rankPart*25+25).join('\n')
   if(traceText.trim()&&traceText.trim()!==text)return ask('填入罗盘链接','<p>替换输入框中的现有文案？已开始的任务不受影响。</p>','替换文案','compassReplace')
   traceSetText(text);return render('trace')
 }
 case 'compassReplace':modal.close();traceSetText(rankInbox.slice(rankPart*25,rankPart*25+25).join('\n'));return render('trace')
 }
 render(page,false)
}
