function traceID(input){
  const u=new URL(input)
  if(!/(^|\.)(ies)?douyin\.com$/i.test(u.hostname))return ''
  const m=u.pathname.match(/\/(?:video|note|jingxuan)\/(\d{6,24})(?:\/|$)/i)
  if(m)return m[1]
  for(const k of ['modal_id','aweme_id','item_id','item_ids','vid']){
    const value=u.searchParams.get(k)||''
    if(/^\d{6,24}$/.test(value))return value
  }
  return ''
}
function traceLinks(input){
  const items=new Set()
  const text=String(input).replace(/[\u200b-\u200d\ufeff]/g,'').replace(/[\r\n]+\s*(?=&\w+=)/g,'')
  const matches=text.matchAll(/(?:https?:\/\/)?(?:(?:www|v|m|vm|share|jingxuan)\.)?(?:ies)?douyin\.com\/[^\s<>"'，。！、？；：【】“”（）\u4e00-\u9fff]+|^\s*\d{12,24}\s*$/gim)
  for(const m of matches){
    if(m.index&&/[a-z0-9_.-]/i.test(text[m.index-1]))continue
    let raw=m[0].trim().replace(/[)\]}>;！!?.,]+$/g,'')
    if(/^\d+$/.test(raw))raw='www.douyin.com/video/'+raw
    try{
      const u=new URL(raw.match(/^https?:/i)?raw:'https://'+raw)
      const id=traceID(u.href)
      if(id)items.add('https://www.douyin.com/video/'+id)
      else if(/^(v|vm)\.douyin\.com$/i.test(u.hostname)&&/^\/[a-z0-9_-]+\/?$/i.test(u.pathname))items.add('https://'+u.hostname+u.pathname.replace(/\/?$/,'/'))
    }catch{}
  }
  return [...items]
}
if(typeof module!=='undefined')module.exports={traceID,traceLinks}
