import { randomBytes, timingSafeEqual } from 'node:crypto'
import { readFileSync } from 'node:fs'

function config(){
  try {
    const {origin,token}=JSON.parse(readFileSync(process.env.WAYPOINT_HOSTED_CONFIG||'data/hosted.json','utf8'))
    const url=new URL(origin)
    if(url.protocol==='https:'&&url.origin===origin&&/^[a-f0-9]{64}$/.test(token))return {origin,token}
  } catch {}
  return null
}

const links=new Map()
function equal(a,b){
  return typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
}

export function hostedLink(){
  const settings=config()
  if(!settings)throw Error('A hosted Job Point address has not been configured.')
  const now=Date.now()
  for(const [code,expiry] of links)if(expiry<=now)links.delete(code)
  const code=randomBytes(24).toString('hex')
  links.set(code,now+5*60000)
  return {url:settings.origin+'/#connect='+code}
}

export function pairHosted(origin,code){
  const settings=config()
  if(!settings||origin!==settings.origin||!links.has(code)||links.get(code)<=Date.now())throw Error('Open the local workspace to create a new connection link.')
  links.delete(code)
  return {token:settings.token}
}

export function hostedAccess(req,res,next){
  const settings=config()
  if(!settings||req.get('origin')!==settings.origin)return false
  if(!req.path.startsWith('/api/')||req.path==='/api/hosted/link'||['/api/chrome/import','/api/chrome/applied'].includes(req.path)){
    res.sendStatus(403)
    return true
  }
  res.set('Access-Control-Allow-Origin',settings.origin)
  res.set('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS')
  res.set('Access-Control-Allow-Headers','Authorization, Content-Type')
  res.set('Access-Control-Expose-Headers','Content-Disposition')
  res.set('Access-Control-Allow-Private-Network','true')
  res.set('Cache-Control','no-store')
  res.vary('Origin')
  if(req.method==='OPTIONS')res.sendStatus(204)
  else if(req.path==='/api/hosted/pair'&&req.method==='POST')next()
  else if(equal(req.get('authorization'),'Bearer '+settings.token))next()
  else res.status(401).json({error:'Connect this browser to your local Job Point workspace.'})
  return true
}
