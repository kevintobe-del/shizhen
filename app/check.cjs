const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const {dialog}=require('electron')
module.exports=async function check(main,dir,traces,portal){
 const run=source=>main.webContents.executeJavaScript(source)
 const delay=ms=>new Promise(r=>setTimeout(r,ms))
 const file=path.join(dir,'测试片段.mp4')
 execFileSync(path.join(process.resourcesPath,'ffmpeg/ffmpeg.exe'),['-v','error','-f','lavfi','-i','testsrc2=s=320x240:d=1:r=25','-c:v','libx264',file],{windowsHide:true})
 const original=dialog.showOpenDialog
 dialog.showOpenDialog=async(win,opts)=>({canceled:false,filePaths:[opts.properties.includes('openDirectory')?dir:file]})
 try {
   const answers=await run('('+function(){
     const click=s=>document.querySelector(s).click()
     const set=(s,v)=>{const t=document.querySelector(s);t.value=v;t.dispatchEvent(new Event('input',{bubbles:true}))}
     const fill=(name,v)=>set('[name='+name+']',v)
     click('nav [data-page=links]')
     set('#text','试 https://v.douyin.com/aBc123/ ，https://v.douyin.com/aBc123/')
     const short=document.querySelector('#total').innerText
     click('nav [data-page=goods]')
     click('[data-do=newGood]')
     fill('name','样品');fill('price',100);fill('cost',50)
     click('[data-do=saveGood]');click('[data-do=use]')
     fill('returns',20);fill('fee',5);fill('ins',1);fill('ship',3)
     const roi=document.querySelector('.money strong').innerText
     click('nav [data-page=ledger]');click('[data-do=ledgerShop]')
     fill('name','店铺');click('[data-do=ledgerCommitShop]');click('[data-do=ledgerEdit]')
     fill('name','测试计划');fill('budget',100);click('[data-do=ledgerCommit]')
     click('[data-do=ledgerLog]');fill('spend',110);fill('gmv',120);click('[data-do=ledgerSnapshot]')
     const warn=document.querySelector('tbody .tag').innerText
     click('nav [data-page=aspect]');click('[data-v=video]')
     return {short,roi,warn}
   }.toString()+')()')
   assert.equal(answers.short,'已提取 1 条')
   assert.equal(answers.roi,'3.13')
   assert(answers.warn.includes('已达预算')&&answers.warn.includes('低于保本线'))
   await delay(350)
   await run("document.querySelector('[data-do=preview]').click()")
   await delay(600)
   answers.preview=await run("document.querySelector('video')?.videoWidth")
   assert.equal(answers.preview,320)
   await run("document.querySelector('dialog').close();document.querySelector('[data-do=start]').click()")
   for(let i=0;i<100;i++){
     await delay(170)
     let info=await run("window.studio.history()")
     if(info.history.length&&!info.busy){answers.state=info.history[0].state;break}
   }
   assert.equal(answers.state,'已完成')
   const click=async s=>run("document.querySelector("+JSON.stringify(s)+").click()")
   const shot=async name=>{
     await delay(500)
     await main.webContents.capturePage()
     await delay(350)
     fs.writeFileSync(path.join(__dirname,'../../../'+name+'.png'),(await main.webContents.capturePage()).resize({width:1320}).toPNG())
   }
   await click('nav [data-page=monitor]')
   answers.alert=await run("document.querySelector('.monitors .tag').innerText")
   assert.match(answers.alert,/低于保本线/)
   await click('nav [data-page=shop]')
   await click('[data-do=studioPaste]')
   await run("document.querySelector('#market-data').value='样品二,80,40,30,10,测试'")
   await click('[data-do=studioImport]')
   answers.sales=await run("document.querySelector('#candidates tbody td:nth-child(4)').innerText")
   assert.equal(answers.sales,'¥ 2400.00')
   await click('footer [data-page=library]')
   await shot('library')
   answers.count=await run('inventory.length')
   assert.equal(answers.count,1359)
   answers.thumbnail=await run("document.querySelector('.thumb img').naturalWidth")
   assert(answers.thumbnail>0)
   await click('.asset [data-do=studioBind]')
   await click('main [data-page=mix]')
   answers.layer=await run("document.querySelector('[name=layer-stickers]').value")
   assert.match(answers.layer,/^stickers-/)
   await click('nav [data-page=dedup]')
   await run("document.querySelector('.truncate[title]').textContent='已选择测试输出目录'")
   await shot('advanced')
   await click('[data-v=video]')
   await delay(450)
   await click('[data-do=start]')
   for(let i=0;i<100;i++){
     await delay(150)
     const info=await run("window.studio.history()")
     if(!info.busy&&info.history[0].mode==='dedup'){answers.dedup=info.history[0].state;break}
   }
   assert.equal(answers.dedup,'已完成')
   await click('nav [data-page=personal]')
   await click('[data-do=shelfImport][data-v=video]')
   await delay(300)
   await click('[data-do=shelfAll]')
   await click('[data-do=shelfSend][data-v=mix]')
   answers.asset=await run("document.querySelector('.files .file span').innerText")
   assert.equal(answers.asset,'测试片段.mp4')
   answers.queue=await run('('+async function(){
     const id=draft('mix').files[0].id
     const opts={mode:'mix',files:[id],count:1,seconds:4,ratio:'1:1',fit:'crop',output,layers:draft('mix').opts.layers}
     await window.studio.start({...opts,name:'商品甲'})
     return (await window.studio.start({...opts,name:'商品乙'})).queued
   }.toString()+')()')
   assert.equal(answers.queue,1)
   for(let i=0;i<200;i++){
     await delay(150)
     const info=await run("window.studio.history()")
     if(!info.busy){answers.batches=info.history.filter(x=>x.mode==='mix'&&x.state==='已完成').map(x=>x.label);break}
   }
   assert.deepEqual(answers.batches,['商品乙_1','商品甲_1'])
   await click('nav [data-page=home]')
   await click('main [data-page=trace]')
   await click('[data-do=traceFolder]')
   await delay(200)
   assert.equal(await run("document.querySelector('#trace-base').value"),dir)
   const traceSet=(key,value)=>run("(()=>{const el=document.getElementById("+JSON.stringify(key)+");el.value="+JSON.stringify(value)+";el.dispatchEvent(new Event('input',{bubbles:true}))})()")
   await traceSet('trace-folder','商品甲')
   assert.equal(await run('traceDestination()'),path.join(dir,'商品甲'))
   assert((await run("document.querySelector('#trace-qc-path').textContent")).endsWith(path.join(dir,'商品甲','千川比例适配')))
   await traceSet('trace-folder',path.join(dir,'商品乙'))
   assert.equal(await run('traceDestination()'),path.join(dir,'商品乙'))
   await traceSet('tr-commission','20')
   await click('[data-do=traceCalculate]')
   answers.quickROI=await run("document.querySelector('#tr-label').value")
   assert.equal(answers.quickROI,'-6.79-20%-1.1')
   const originalSend=traces.send
   try{
     const bytes=fs.readFileSync(file)
     const titles=['冬日  围裙 #新品#标签','保留完整标题 & <试用>','#只有标签']
     const pages=[]
     let verified=false
     traces.send=async(url,method)=>{
       const u=new URL(url)
       if(u.hostname==='www.iesdouyin.com'){
         const id=u.pathname.split('/')[3]
         pages.push(id.slice(-1))
         if(id.endsWith('1')&&!verified)return new Response('<body>Please wait...</body>',{headers:{'Content-Type':'text/html'}})
         const data={aweme_id:id,desc:titles[Number(id.slice(-1))],video:{play_addr:{url_list:['https://v.douyinvod.com/test.mp4']}}}
         return new Response('<script>window._ROUTER_DATA='+JSON.stringify(data)+'</script>',{headers:{'Content-Type':'text/html'}})
       }
       return new Response(method==='HEAD'?null:bytes,{headers:{'content-length':String(bytes.length),'content-type':'video/mp4'}})
     }
     await traceSet('trace-text',titles.map((_,i)=>'720000000000000000'+i).join('\n'))
     await click('[data-do=traceGo]')
     for(let i=0;i<100&&!traces.paused;i++)await delay(100)
     await delay(250)
     assert.equal(traces.paused?.links.length,2)
     assert.deepEqual(pages,['0','1'])
     portal.ses.protocol.handle('https',()=>new Response('<html>模拟页面</html>',{headers:{'Content-Type':'text/html'}}))
     try{
       await click('[data-do=traceOfficial]')
       await delay(450)
       const w=require('electron').BrowserWindow.getAllWindows().find(w=>w.webContents.session===portal.ses)
       assert.equal(w?.webContents.getURL(),'https://www.iesdouyin.com/share/video/7200000000000000001/')
       w.destroy()
     }finally{portal.ses.protocol.unhandle('https')}
     verified=true
     await click('[data-do=traceCheck]')
     await delay(300)
     assert(traces.paused?.ready)
     await click('[data-do=traceContinue]')
     for(let i=0;i<100&&(traces.active||traces.paused);i++)await delay(100)
     assert.deepEqual(pages,['0','1','1','2'])
     answers.accessResume=true
     await delay(240)
     assert(traces.current.every(x=>x.state==='已完成'))
     assert.deepEqual(await run("Array.from(document.querySelectorAll('#tn-panel textarea'),x=>x.value)"),['冬日  围裙','保留完整标题 & <试用>',''])
     await click('#tn-panel [data-do=traceCopyField]')
     await delay(90)
     assert.equal(traces.copied,'冬日  围裙')
     await click('[data-do=traceSaveNotes]')
     await delay(180)
     await click('nav [data-page=traceNotes]')
     await delay(250)
     await click('.tn-record summary')
     assert.equal(await run("document.querySelector('.tn-record strong').textContent"),'商品乙')
     await click('.tn-record .tr-answer button')
     await delay(100)
     assert.equal(traces.copied,answers.quickROI)
     await click('.tn-record .tn-item textarea + button')
     await delay(100)
     assert.equal(traces.copied,'冬日  围裙')
     answers.savedTitles=traces.notes()[0].titles.length
     await click('nav [data-page=trace]')
     await click('[data-do=traceClean]')
     await delay(150)
   }finally{traces.send=originalSend}
   await traceSet('tr-refund','100')
   await click('[data-do=traceCalculate]')
   assert.equal(await run("document.querySelector('#tr-label').value"),'')
   await traceSet('tr-refund','0')
   await traceSet('tr-fee','0')
   await traceSet('tr-multiple','1.2')
   await click('[data-do=traceCalculate]')
   assert.equal(await run("document.querySelector('#tr-label').value"),'-6.00-20%-1.2')
   const fillLinks=async text=>run("(()=>{const el=document.querySelector('#trace-text');el.value="+JSON.stringify(text)+";el.dispatchEvent(new Event('input',{bubbles:true}));return document.querySelector('#trace-count').textContent})()")
   answers.recognized=await fillLinks('分享 https://www.douyin.com/video/1234567890123456789\n1234567890123456789\nhttps://v.douyin.com/ABC123/')
   assert.equal(answers.recognized,'已识别 2 条链接')
   await click('[data-do=traceEmpty]')
   if(/^\d{12,22}$/.test(process.env.TRACE_CHECK_ID||'')){
     await fillLinks('https://www.douyin.com/video/'+process.env.TRACE_CHECK_ID)
     const save=process.env.TRACE_SAVE_TEST==='1'
     await click(save?'[data-do=traceGo]':'[data-do=traceInfo]')
     await click('nav [data-page=home]')
     let snapshot
     for(let i=0;i<220;i++){
       await delay(240)
       snapshot=await run('window.studio.traceSnapshot()')
       if(snapshot.current.length&&!snapshot.active)break
     }
     await click('nav [data-page=trace]')
     const entry=snapshot.current[0]
     if(snapshot.paused&&process.env.TRACE_ALLOW_PAUSE==='1'){
       answers.live={paused:snapshot.paused.message,remaining:snapshot.paused.links.length}
       return answers
     }
     if(entry?.state!==(save?'已完成':'已解析'))throw Error('作品解析验证失败 '+entry?.message+' '+fs.readFileSync(path.join(dir,'trace-diagnostics.jsonl'),'utf8').split('\n').filter(l=>l.includes(process.env.TRACE_CHECK_ID)).join(' '))
     answers.live={count:entry.choices.length,bytes:entry.bytes,seconds:entry.seconds}
     await run("document.querySelector('main').scrollTop=document.querySelector('main').scrollHeight")
     if(save){
       const media=await new (require('./media.cjs').Engine)(process.resourcesPath).probe(entry.result)
       Object.assign(answers.live,{duration:media.d,audio:media.audio,width:media.w,height:media.h,size:fs.statSync(entry.result).size,quality:entry.quality})
       assert(Math.abs(media.d-entry.seconds)<1.5)
     }
     await click('[data-do=traceHistory]')
     assert(await run("document.querySelectorAll('#trace-list .trace-card').length")>=1)
     await run("document.querySelector('dialog').close()")
   }
   return answers
 } finally {dialog.showOpenDialog=original}
}
