const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {setTimeout:wait}=require('node:timers/promises')
const {traceID}=require('./trace-input.js')
const douyin=url=>/(^|\.)(ies)?douyin\.com$/i.test(new URL(url).hostname)
let selected='',next=0,blocked=0,reason=''
function filterCookies(raw){
  const rows=[]
  for(const line of raw.replace(/^\uFEFF/,'').split(/\r?\n/)){
    const fields=line.replace(/^#HttpOnly_/,'').split('\t')
    if(fields.length!==7||!/^(?:[a-z0-9-]+\.)*(?:ies)?douyin\.com$/i.test(fields[0].replace(/^\./,'')))continue
    if(!/^\d+$/.test(fields[4])||(+fields[4]&&+fields[4]<=Date.now()/1000))continue
    if(!fields[5]||!fields[6]||!fields[2].startsWith('/')||line.includes('\0'))continue
    rows.push(line)
  }
  if(!rows.length)throw Error('未找到有效的抖音会话，请选择本人未过期的 Netscape 格式 cookies.txt。')
  return '# Netscape HTTP Cookie File\n'+rows.join('\n')+'\n'
}
function read(file){
  let raw
  try{
    if(fs.statSync(file).size>5000000)throw Error()
    raw=fs.readFileSync(file,'utf8')
  }catch{throw Error('会话文件无法读取或超过 5 MB，请重新选择。')}
  return filterCookies(raw)
}
function select(file){
  if(file)read(file)
  selected=file||''
  if(file&&reason==='session')blocked=0
  return !!selected
}
function classify(message){
  if(/(?:HTTP (?:Error )?429|Too Many Requests|rate.limit)/i.test(message))return 'limit'
  if(/Fresh cookies|cookies are needed|HTTP (?:Error )?40[13]|login required|sign in to confirm/i.test(message))return 'session'
  return ''
}
function restriction(){
  const seconds=Math.ceil((blocked-Date.now())/1000)
  if(seconds<=0)return ''
  return reason==='limit'?'抖音请求受限（429），暂停同站下载。请在 '+seconds+' 秒后重试。':
    '抖音拒绝访问或需要新的会话（403 / Cookies）。请在官方页面确认作品可播放，在“视频提取”选择有效的抖音会话文件，或等待 '+seconds+' 秒后重试。'
}
function block(kind){
  reason=kind
  blocked=Date.now()+(kind==='limit'?300000:90000)
  return Error(restriction())
}
async function pace(signal){
  if(restriction())throw Error(restriction())
  if(next>Date.now())await wait(next-Date.now(),undefined,{signal})
  signal.throwIfAborted()
  if(restriction())throw Error(restriction())
  next=Date.now()+3500
}
async function withSession(run){
  if(!selected)return run([])
  const data=read(selected)
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shizhen-yt-'))
  const file=path.join(dir,'cookies.txt')
  try{
    fs.writeFileSync(file,data,{flag:'wx',mode:0o600})
    return await run(['--cookies',file])
  }finally{fs.rmSync(dir,{recursive:true,force:true,maxRetries:3})}
}
function unique(files){
  const seen=new Set()
  return files.filter(url=>{
    let key=url
    try{if(douyin(url))key=traceID(url)||url}catch{}
    if(seen.has(key))return false
    seen.add(key);return true
  })
}
module.exports={douyin,select,filterCookies,withSession,pace,block,classify,unique,has:()=>!!selected}
