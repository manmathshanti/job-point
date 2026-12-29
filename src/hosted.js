const localHost=['localhost','127.0.0.1','[::1]'].includes(location.hostname)
export const isHosted=!localHost
export const localOrigin=localHost?location.origin:'http://127.0.0.1:4317'
export const cloudOrigin=import.meta.env.VITE_WAYPOINT_CLOUD_API||''
export const isCloud=isHosted&&Boolean(cloudOrigin)
export const apiOrigin=isCloud?cloudOrigin:localOrigin
const tokenKey='waypoint-local-access'
const cloudTokenKey='waypoint-cloud-access'
const codeKey='waypoint-pending-link'

if(isHosted&&location.hash.startsWith('#connect=')){
  const code=location.hash.slice('#connect='.length)
  if(/^[a-f0-9]{48}$/.test(code))sessionStorage.setItem(codeKey,code)
  history.replaceState(history.state,'',location.pathname+location.search)
}

// Google sends you back with a signed answer after the # of the address. It is
// taken out of the address at once and counts only if this tab asked for it.
const googleKey='waypoint-google'
export const googleReturn=location.origin+'/'
let googleAnswer=null
if(isCloud&&/[#&](?:id_token|error)=/.test(location.hash)){
  const answer=new URLSearchParams(location.hash.slice(1))
  let asked=null
  try{asked=JSON.parse(sessionStorage.getItem(googleKey))}catch{/* Not asked from this tab. */}
  sessionStorage.removeItem(googleKey)
  const expected=asked&&answer.get('state')===asked.state
  if(expected)googleAnswer={purpose:asked.purpose,clientId:asked.clientId,idToken:answer.get('id_token')||'',error:answer.get('error')||''}
  history.replaceState(history.state,'',expected?asked.from:location.pathname+location.search)
}
export function takeGoogleAnswer(purpose){
  if(googleAnswer?.purpose!==purpose)return null
  const answer=googleAnswer
  googleAnswer=null
  return answer
}
export const googleProblem=answer=>answer.error?answer.error==='access_denied'?'You stopped the Google sign-in.':'Google could not sign you in ('+answer.error.replace(/[^a-z_]/gi,'').slice(0,40)+').':''
export async function googleSetup(){
  const response=await fetch(cloudOrigin+'/api/cloud/google',{credentials:'omit'})
  if(!response.ok)throw Error('Google sign-in is not available right now.')
  return response.json()
}
export async function openGoogle(purpose,clientId=''){
  const setup=await googleSetup()
  const id=clientId||setup.clientId
  if(!id)throw Error('Google sign-in is not set up yet. Use your access key.')
  const state=crypto.randomUUID()
  sessionStorage.setItem(googleKey,JSON.stringify({state,purpose,clientId:id,from:location.pathname+location.search}))
  location.assign('https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id:id,redirect_uri:googleReturn,response_type:'id_token',scope:'openid email',nonce:setup.nonce,state,...(purpose==='link'?{prompt:'select_account'}:{})}))
}
export const signInWithGoogle=answer=>openSession('/api/cloud/google',{idToken:answer.idToken})

let pairing
export async function hostedPermission(){
  if(!isHosted||isCloud)return 'granted'
  try{return (await navigator.permissions.query({name:'loopback-network'})).state}catch{return 'prompt'}
}
async function accessToken(){
  const pending=sessionStorage.getItem(codeKey)
  if(!pending)return localStorage.getItem(tokenKey)||''
  if(!pairing)pairing=(async()=>{
    let response
    try{response=await fetch(localOrigin+'/api/hosted/pair',{
      method:'POST',credentials:'omit',mode:'cors',targetAddressSpace:'loopback',signal:AbortSignal.timeout(30000),headers:{'Content-Type':'application/json'},body:JSON.stringify({code:pending})
    })}catch{throw Error('Allow local or loopback network access in Chrome’s site permissions, then try again.')}
    const result=await response.json()
    sessionStorage.removeItem(codeKey)
    if(!response.ok)throw Error(result.error||'Connect the workspace again.')
    localStorage.setItem(tokenKey,result.token)
    return result.token
  })().finally(()=>{pairing=null})
  return pairing
}

export function needsHostedConnection(){
  if(isCloud)return !localStorage.getItem(cloudTokenKey)
  return isHosted&&!localStorage.getItem(tokenKey)&&!sessionStorage.getItem(codeKey)
}

// What this browser remembers for one person must not show up for the next.
const personKey='waypoint-person'
function whose(token){try{return JSON.parse(atob(token.split('.')[0].replace(/-/g,'+').replace(/_/g,'/'))).person||'owner'}catch{return 'owner'}}
function forgetPerson(){for(const key of ['waypoint-briefs','waypoint-board-pauses','waypoint-results'])localStorage.removeItem(key)}
export const beenHere=()=>Boolean(localStorage.getItem(personKey))
export function accountDeleted(){
  forgetPerson()
  localStorage.removeItem('waypoint-board-people')
  localStorage.removeItem(personKey)
  localStorage.removeItem(cloudTokenKey)
  location.assign('/')
}
export const signInCloud=key=>openSession('/api/cloud/login',{key})
async function openSession(path,body){
  const response=await fetch(cloudOrigin+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit'})
  const result=await response.json()
  if(!response.ok)throw Error(result.error||'Could not sign in.')
  const person=whose(result.token)
  if((localStorage.getItem(personKey)||'owner')!==person)forgetPerson()
  localStorage.setItem(personKey,person)
  localStorage.setItem(cloudTokenKey,result.token)
}
export function signOutCloud(){localStorage.removeItem(cloudTokenKey);location.reload()}

export async function apiFetch(path,options={}){
  if(!isHosted)return fetch('/api'+path,options)
  const token=isCloud?localStorage.getItem(cloudTokenKey):await accessToken()
  if(!token)throw Error(isCloud?'Sign in to your cloud workspace.':'Connect your local workspace to continue.')
  const headers=new Headers(options.headers)
  headers.set('Authorization','Bearer '+token)
  let response
  try {
    response=await fetch(apiOrigin+'/api'+path,{...options,signal:options.signal||(path==='/refresh'?AbortSignal.timeout(200000):undefined),headers,credentials:'omit',mode:'cors',...(isCloud?{}:{targetAddressSpace:'loopback'})})
  } catch {
    throw Error(isCloud?'Could not reach the cloud job engine. Try again shortly.':'Could not reach Job Point on this computer. Start Job Point and allow local network access in Chrome.')
  }
  if(response.status===401)localStorage.removeItem(isCloud?cloudTokenKey:tokenKey)
  return response
}

export async function downloadFile(path){
  const response=await apiFetch(path)
  if(!response.ok)throw Error('Could not download the file.')
  const disposition=response.headers.get('content-disposition')||''
  const filename=disposition.match(/filename="?([^";\r\n]+)/i)?.[1]||'waypoint-download'
  const url=URL.createObjectURL(await response.blob())
  const link=document.createElement('a')
  link.href=url
  link.download=filename
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),1000)
}

export async function applicationResumeFile(path='/profile/resume/pdf'){
  const response=await apiFetch(path)
  if(!response.ok)throw Error('Could not load the saved resume PDF.')
  const bytes=new Uint8Array(await response.arrayBuffer())
  let binary=''
  for(let i=0;i<bytes.length;i+=0x8000)binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000))
  const name=(response.headers.get('content-disposition')||'').match(/filename="?([^";\r\n]+)/i)?.[1]||'Job-Point-resume.pdf'
  return {name,data:btoa(binary)}
}
