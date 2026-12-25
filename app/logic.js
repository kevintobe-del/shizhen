function breakeven(o){
  const nums=['price','cost','ship','ins','fee','returns'].map(k=>Number(o[k]||0))
  const [price,cost,ship,ins,fee,returns]=nums
  if(nums.some(x=>!isFinite(x)||x<0)||!price||fee>100||returns>100||o.cost===''||o.ins==='')return null
  const valid=1-returns/100, revenue=price*valid, charge=revenue*fee/100
  const expenses=cost*(o.policy==='loss'?1:valid)+ship+ins+charge
  const spend=revenue-expenses
  return {revenue,charge,expenses,spend,margin:100*spend/price,roi:spend>0?price/spend:null}
}
function links(text,short=false){
  if(short)return [...new Set(Array.from(text.matchAll(/https?:\/\/v\.douyin\.com\/[a-z0-9_-]+\/?/gi),m=>m[0].replace(/\/?$/,'/')))]
  const found=[]
  for(const line of text.split(/\r?\n/)){
    if(/^\s*\d{12,22}\s*$/.test(line))found.push('https://www.douyin.com/video/'+line.trim())
    for(const m of line.matchAll(/https?:\/\/[^\s<>"'，。、！；）【】「」：\u4e00-\u9fff]+/gi)){
      const value=m[0].replace(/[.!?,;:)]+$/,'')
      try{if(new URL(value).hostname)found.push(value)}catch{}
    }
  }
  return [...new Set(found)]
}
if(typeof module!=='undefined')module.exports={links,breakeven}
