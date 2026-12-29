import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { owner } from './person.mjs'

export const cloudMode=process.env.WAYPOINT_CLOUD==='1'
const ownerKey=process.env.WAYPOINT_CLOUD_ACCESS_KEY||''
const frontendOrigin=process.env.WAYPOINT_FRONTEND_ORIGIN||''
const backendOrigin=process.env.WAYPOINT_CLOUD_ORIGIN||process.env.RENDER_EXTERNAL_URL||''
let failures=[]

if(cloudMode){
  if(!/^(?:[a-f0-9]{64}|[A-Za-z0-9+/]{43}=)$/i.test(ownerKey))throw Error('Configure a random 256-bit WAYPOINT_CLOUD_ACCESS_KEY (64 hex characters or Render-generated base64).')
  for(const value of [frontendOrigin,backendOrigin]){
    const url=new URL(value)
    if(url.protocol!=='https:'||url.origin!==value)throw Error('Cloud origins must be explicit HTTPS origins.')
  }
}

function equal(a,b){
  return typeof a==='string'&&typeof b==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b))
}
function sign(payload){return createHmac('sha256',ownerKey).update(payload).digest('base64url')}
export function cloudLogin(key){
  if(!cloudMode)throw Error('Cloud sign-in is unavailable.')
  const now=Date.now()
  failures=failures.filter(time=>now-time<60000)
  if(failures.length>=10)throw Error('Too many attempts. Wait a minute and try again.')
  if(!equal(ownerKey,key)){
    failures.push(now)
    throw Error('The workspace access key is incorrect.')
  }
  failures=[]
  return cloudSession()
}
// A session without a person is the owner's, as it was before other people came.
export function cloudSession(person=owner){
  const payload=Buffer.from(JSON.stringify({expires:Date.now()+30*86400000,nonce:randomBytes(16).toString('hex'),...(person===owner?{}:{person})})).toString('base64url')
  return {token:payload+'.'+sign(payload)}
}
// A number for one sign-in with Google. It works once and for ten minutes, so
// an answer from Google cannot be used a second time.
const spent=new Map()
const signNonce=value=>sign('google-nonce|'+value)
export function googleNonce(){
  const value=(Date.now()+10*60000)+'.'+randomBytes(16).toString('hex')
  return value+'.'+signNonce(value)
}
export function spendNonce(nonce){
  const [expires,random,signature,...rest]=String(nonce||'').split('.')
  const value=expires+'.'+random,now=Date.now()
  for(const [old,until] of spent)if(until<now)spent.delete(old)
  if(rest.length||!signature||!equal(signNonce(value),signature)||!(Number(expires)>now)||spent.has(value))return false
  spent.set(value,Number(expires))
  return true
}
// Says whose session this is, or nothing when it is not valid.
function sessionPerson(header){
  const token=header?.startsWith('Bearer ')?header.slice(7):''
  const [payload,signature,...rest]=token.split('.')
  if(!payload||!signature||rest.length||!equal(sign(payload),signature))return ''
  try {const {expires,person=owner}=JSON.parse(Buffer.from(payload,'base64url'));return expires>Date.now()&&typeof person==='string'?person:''}catch{return ''}
}

// Job Point Helper uses these with the board's own connection token.
export const chromeRoutes=['/api/chrome/import','/api/chrome/applied','/api/chrome/disconnect']
export function cloudAccess(req,res,next){
  const host=req.get('host')
  const port=process.env.PORT||'4317'
  if(![new URL(backendOrigin).host,'127.0.0.1:'+port,'localhost:'+port].includes(host))return res.sendStatus(403)
  const origin=req.get('origin')
  const extensionRequest=chromeRoutes.includes(req.path)&&['POST','OPTIONS'].includes(req.method)&&/^chrome-extension:\/\/[a-p]{32}$/.test(origin||'')
  if(origin&&origin!==frontendOrigin&&origin!==backendOrigin&&!extensionRequest)return res.sendStatus(403)
  if(origin){
    res.set('Access-Control-Allow-Origin',origin)
    res.set('Access-Control-Allow-Methods','GET, POST, PATCH, DELETE, OPTIONS')
    res.set('Access-Control-Allow-Headers','Authorization, Content-Type')
    res.set('Access-Control-Expose-Headers','Content-Disposition')
    res.vary('Origin')
  }
  res.set('Cache-Control','no-store')
  if(req.method==='OPTIONS')return res.sendStatus(204)
  if(req.path==='/api/health')return next()
  if(!req.path.startsWith('/api/'))return res.sendStatus(404)
  if(req.path==='/api/cloud/login'&&req.method==='POST'||req.path==='/api/cloud/google'&&['GET','POST'].includes(req.method))return next()
  req.person=sessionPerson(req.get('authorization'))
  if(!req.person&&!extensionRequest)return res.status(401).json({error:'Sign in to your private Job Point workspace.'})
  if(req.path.startsWith('/api/hosted/')||req.path.startsWith('/api/chrome/')&&!chromeRoutes.includes(req.path))return res.sendStatus(404)
  return next()
}
