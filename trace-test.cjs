const assert=require('node:assert/strict')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {execFileSync}=require('node:child_process')
const {traceLinks}=require('./app/trace-input.js')
const {TraceJobs,prepareFolder}=require('./app/trace-jobs.cjs')
const {markedMedia,alternateMedia,request,transfer,qcPolicy,adapt,resolveSource}=require('./app/trace-source.cjs')
const {Engine}=require('./app/media.cjs')
const root=path.resolve('拾帧独立版/resources')
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'shizhen-trace-tests-'))
const id='1234567890123456789',id2='2345678901234567891',publicLink='https://www.douyin.com/video/'+id
function video(filename,args){
  const file=path.join(folder,filename)
  execFileSync(path.join(root,'ffmpeg/ffmpeg.exe'),['-v','error','-nostdin','-n',...args,file],{windowsHide:true})
  return file
}
const standard=['-f','lavfi','-i','testsrc2=size=320x240:duration=2:rate=24']
async function suite(){
  assert.deepEqual(traceLinks('分享 '+publicLink+'?x=10 \nhttps://www.douyin.com/user/a?modal_id='+id+'，v.douyin.com/Xy12/。 \n'+id),[publicLink,'https://v.douyin.com/Xy12/'])
  assert.deepEqual(traceLinks('https://notdouyin.com/video/'+id+' https://example.org/nope'),[])
  assert.equal(traceLinks([id,id2].join('\n')).length,2)
  const cdn='https://v.douyinvod.com/'
  assert.throws(()=>prepareFolder(folder,'../escape','source'),/上级目录/)
  assert.throws(()=>prepareFolder(folder,'NUL','source'),/无效/)
  assert.throws(()=>prepareFolder(folder,path.dirname(folder),'source'),/所选目录/)
  assert.equal(prepareFolder(folder,'商品甲','source').dest,path.join(folder,'商品甲'))
  for(const part of ['playwm/x','PLAYwm/x','v?wm=1','v?WaterMark=TRUE','v?wm=0&WM=true','v?w%6d=1']){
    assert(markedMedia(cdn+part))
    assert(!markedMedia(alternateMedia(cdn+part)))
  }
  for(const part of ['play/x','v?wm=0','v?watermark=false','v?notwm=1','v?wm=10'])assert(!markedMedia(cdn+part))
  assert.equal(alternateMedia(cdn+'playwm/x?a=%20&wm=1&z=b%2Fc'),cdn+'play/x?a=%20&z=b%2Fc')
  const abort=new AbortController().signal
  const originalFetch=global.fetch
  try{
    let calls=0
    global.fetch=async(url,opts)=>{
      calls++
      assert(!markedMedia(url))
      if(!opts.headers.Referer){
        const item={aweme_id:id,video:{play_addr:{url_list:[cdn+'playwm/main?wm=true',cdn+'other']}}}
        return new Response('<script>window._ROUTER_DATA='+JSON.stringify(item)+'</script>',{headers:{'content-type':'text/html'}})
      }
      if(url===cdn+'other'&&opts.method==='HEAD')return new Response(null,{headers:{'content-type':'video/mp4','content-length':'401'}})
      return new Response(null,{status:302,headers:{location:'/stream?WATERMARK=1'}})
    }
    const clean=await resolveSource(id,abort)
    assert.deepEqual([clean.marked,clean.skipped,clean.options.length],[1,1,1])
    const blocked=path.join(folder,'blocked.mp4')
    await assert.rejects(transfer(clean.options[0],publicLink,blocked,abort,()=>{}),/水印标记/)
    assert(!fs.existsSync(blocked))
    assert.equal(calls,4)
    await assert.rejects(request(cdn+'playwm/x','HEAD',abort,publicLink),/水印标记/)
    assert.equal(calls,4)
    const prevFetch=global.fetch
    global.fetch=(url,opts)=>prevFetch(url===cdn+'other'?cdn+'blocked':url,opts)
    await assert.rejects(resolveSource(id,abort),/未找到可用的替代资源/)
  }finally{global.fetch=originalFetch}
  const rich=video('source.mp4',[...standard,'-f','lavfi','-i','anullsrc=r=48000:cl=stereo','-t','2','-c:v','libx264','-c:a','aac'])
  const muted=video('muted.mp4',[...standard,'-c:v','libx264','-crf','7'])
  const file=fs.readFileSync(rich),silent=fs.readFileSync(muted)
  const session=new Engine(root)
  let damaged=false,merge=false
  async function send(url,method,signal){
    signal.throwIfAborted()
    const u=new URL(url)
    if(u.hostname==='v.douyin.com')return {url:publicLink}
    if(u.hostname==='www.iesdouyin.com'){
      const aid=u.pathname.split('/')[3]
      const item={aweme_id:aid,desc:'测试/视频',author:{nickname:'本地测试'},video:{duration:2000,play_addr:{uri:'abc'+aid,url_list:['https://v.douyinvod.com/test.mp4']}}}
      const html='<script>window._ROUTER_DATA = '+JSON.stringify({loaderData:{items:[{...item,aweme_id:'123'},item]}})+';</script>'
      return new Response(html,{headers:{'Content-Type':'text/html'}})
    }
    const top=u.searchParams.get('improve_bitrate')
    const content=top&&merge?silent:file
    const length=top?content.length:merge?file.length:file.length-10
    return new Response(method==='HEAD'?null:damaged&&top?Buffer.from('x'):content,{headers:{'content-type':'video/mp4','content-length':String(method==='HEAD'?length:content.length)}})
  }
  const events=[]
  const create=()=>new TraceJobs(root,folder,e=>events.push(JSON.stringify(e)),()=>{},send)
  const jobs=create()
  async function run(mode,text=id){
    jobs.start({mode,text,base:folder,dir:path.join(folder,'商品乙','测试批次')})
    await jobs.promise
    const row=jobs.current[0]
    if(row.state==='失败'||row.state==='适配失败')throw Error(row.message)
    return row
  }
  assert.throws(()=>jobs.start({text:Array.from({length:26},(_,i)=>'11111111111111'+i).join('\n'),mode:'info'}),/25/)
  const info=await run('info','https://v.douyin.com/Xy12/')
  assert.equal(info.state,'已解析')
  assert.equal(info.bytes,file.length)
  assert.equal(info.choices.length,3)
  assert.equal(info.result,undefined)
  const first=await run('source')
  assert.equal(first.state,'已完成')
  assert(fs.readFileSync(first.result).equals(file))
  assert.equal(path.dirname(first.result),path.join(folder,'商品乙','测试批次'))
  assert(!fs.existsSync(path.join(path.dirname(first.result),'千川比例适配')))
  assert.equal(create().base,folder)
  assert.equal(create().directory,path.dirname(first.result))
  const record={directory:jobs.directory,batchId:jobs.titleBatch.id,roi:'6.79',label:'-6.79-20%-1.1',rates:{commission:20}}
  jobs.saveNote(record);jobs.saveNote(record)
  assert.equal(create().notes().length,2)
  assert.equal(create().notes()[0].name,'测试批次')
  assert.deepEqual(create().notes()[0].titles,['测试/视频'])
  assert.equal(create().notes()[0].label,record.label)
  const dup=await run('source',publicLink+'\nhttps://v.douyin.com/Xy12/')
  assert.equal(jobs.current.filter(x=>x.state==='重复作品').length,1)
  assert.notEqual(first.result,jobs.current.find(x=>x.result).result)
  const qc=await run('qc')
  assert.equal(qc.state,'已完成')
  assert(qc.adapted)
  assert.equal(path.dirname(qc.result),path.join(path.dirname(first.result),'千川比例适配'))
  assert.equal(create().directory,path.dirname(first.result))
  assert(fs.readFileSync(first.result).equals(file))
  const output=await session.probe(qc.result)
  assert(qcPolicy(output,fs.statSync(qc.result).size).ok)
  assert.deepEqual([output.w,output.h,output.d,output.audio],[2560,1440,4,true])
  assert.equal((await adapt(session,qc.result,folder,()=>{})).adapted,false)
  assert.equal(qcPolicy({w:720,h:1280,d:330,bitrate:1500000},4000000).d,300)
  assert.equal(qcPolicy({w:720,h:1280,d:48,bitrate:1500000},4000000).ok,true)
  const vertical=video('portrait.mp4',['-f','lavfi','-i','testsrc2=size=180x320:duration=1:rate=24','-c:v','libx264'])
  const portrait=await adapt(session,vertical,folder,()=>{})
  const p=await session.probe(portrait.file)
  assert.deepEqual([p.w,p.h,p.d,p.audio],[1440,2560,4,false])
  damaged=true
  const fallback=await run('source')
  assert.equal(fallback.state,'已完成')
  assert.notEqual(fallback.quality,'高清播放')
  damaged=false;merge=true
  const combined=await run('source')
  assert(combined.merged&&combined.audio)
  assert.equal(create().records.length,1)
  jobs.start({text:id+'\n'+id2,mode:'source',dir:folder})
  jobs.stop()
  await jobs.promise
  assert(jobs.current.every(x=>x.state==='已停止'))
  const retried=await run('source',id2)
  assert.equal(retried.state,'已完成')
  assert.equal(create().records.length,2)
  jobs.reset('done')
  assert.equal(create().current.length,0)
  assert(fs.existsSync(first.result))
  assert(!events.some(x=>x.includes('aweme/v1/play')))
  assert(!fs.readdirSync(folder).some(x=>x.startsWith('.shizhen-')))
  const sound=fs.readFileSync(video('track.m4a',['-f','lavfi','-i','sine=frequency=440:duration=2','-c:a','aac']))
  async function splitSend(url,method,signal){
    if(url.includes('iesdouyin.com')){
      const item={aweme_id:id,desc:'分轨测试',video:{duration:2000,play_addr:{url_list:['https://www.iesdouyin.com/aweme/v1/playwm/?video_id=test']}}}
      return new Response('<script>window._ROUTER_DATA='+JSON.stringify(item)+'</script>',{headers:{'content-type':'text/html'}})
    }
    assert(url.startsWith('https://v.douyinvod.com/'))
    const audio=url.endsWith('m4a'),content=audio?sound:silent
    return new Response(method==='HEAD'?null:content,{headers:{'content-length':String(content.length),'content-type':audio?'audio/mp4':'video/mp4'}})
  }
  splitSend.player=async()=>['https://v.douyinvod.com/video.mp4','https://v.douyinvod.com/audio.m4a']
  const split=new TraceJobs(root,folder,()=>{},null,splitSend,true)
  split.start({mode:'source',text:id,dir:folder})
  await split.promise
  assert(split.current[0].merged&&split.current[0].audio,split.current[0].message)
  // 模拟分享页有标记、播放器只有小文件、详情的第 12 档才是原画。
  let rounds=0
  async function grades(url,method,signal){
    if(url.includes('iesdouyin.com'))return splitSend(url,method,signal)
    if(!url.startsWith('https://v.douyinvod.com/'))throw Error('HTTP 404')
    if(method==='GET'&&rounds===1)throw Error('HTTP 410')
    const isLarge=url.includes('/large')
    return new Response(method==='HEAD'?null:file,{headers:{'content-type':'video/mp4','content-length':String(isLarge?file.length:100)}})
  }
  grades.player=async()=>{
    rounds++
    const rates=Array.from({length:12},(_,i)=>({play_addr_h264:{width:720,height:1280,url_list:['https://v.douyinvod.com/'+(i===11?'large':i)]}}))
    return {native:{aweme_id:id,video:{bit_rate:rates}},urls:['https://v.douyinvod.com/player']}
  }
  const ranked=new TraceJobs(root,folder,()=>{},null,grades,true)
  ranked.interval=0
  ranked.start({mode:'source',text:id,dir:folder})
  await ranked.promise
  assert.equal(rounds,2)
  assert.equal(ranked.current[0].state,'已完成',ranked.current[0].message)
  assert.equal(ranked.current[0].choices.length,13)
  assert.match(ranked.current[0].quality,/H.264/)
  assert.equal(ranked.current[0].savedBytes,file.length)
  const {readItem}=require('./app/trace-source.cjs')
  assert.throws(()=>readItem('<body></body><script>byted_acrawler;__ac_nonce</script>',id),{kind:'BROWSER_CHECK'})
  assert.throws(()=>readItem('<script>请完成验证</script><body>作品</body>',id),{code:'NO_DETAIL'})
  let calls=0
  const guarded=()=>new TraceJobs(root,folder,()=>{},null,async()=>{
    if(++calls>1)throw Error('HTTP 429')
    return new Response('<title>Please wait...</title>',{headers:{'content-type':'text/html'}})
  },true)
  const gated=guarded()
  gated.start({mode:'info',text:id+'\n'+id2})
  await gated.promise
  assert.equal(calls,1)
  const reopened=guarded()
  assert.equal(reopened.paused.links.length,2)
  await reopened.checkAccess()
  assert(reopened.paused.until>Date.now()+290000)
  await assert.rejects(reopened.checkAccess(),/冷却/)
  reopened.defer()
  assert.throws(()=>guarded().start({mode:'info',text:id}),/冷却/)
  assert.equal(calls,2)
  console.log('PASS watermark flags, redirects, nested output and QC subfolder, source lookup, byte-for-byte save, fallbacks, audio merge, both QC orientations, cancellation, retry, history, deduplication')
}
suite().finally(()=>fs.rmSync(folder,{recursive:true,force:true,maxRetries:3}))
