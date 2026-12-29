import { helperMessage, usesHelper } from './board-status'
import { applicationResumeFile } from './hosted'
import { api } from './ui'
import { helperVersion, isOlderVersion } from '../shared/helper-version.mjs'

export const helperBoard=(data,job)=>data.boards.find(board=>board.name===job.browserApply&&board.connectionMode==='chrome-profile'&&board.status==='connected')
// A saved message can describe something you have already done since, such as
// connecting the board or completing your profile.
export function currentPortal(data,app,job){
  const portal=app.portal
  if(!portal||!['Queued','Needs input','Ready to apply'].includes(app.status))return portal
  const connected=portal.state==='Connection needed'&&data.boards.find(board=>board.name===job?.browserApply)?.status==='connected'
  const named=/^Save your name and email/.test(portal.message||'')&&data.profile.name&&data.profile.email&&!data.profile.demo
  return connected||named?null:portal
}
export function canAutoApply(data,job,helper){
  if(job.archived||job.sample||!job.browserApply||job.external)return false
  const board=data.boards.find(item=>item.name===job.browserApply)
  if(board&&board.status!=='connected')return false
  if(board?.connectionMode!=='chrome-profile')return !job.manualApply
  // applyJob repeats this preflight immediately before reserving the attempt.
  return !helper||!usesHelper(data)||Boolean(helper.protocol>=2&&helper.links[board.id])
}

// The Helper needs up to about three and a half minutes when a board is slow
// and asks questions. It always answers before this limit.
export function helperAutoApply(packet,{timeout=240000}={}){
  return new Promise((resolve,reject)=>{
    const nonce=crypto.randomUUID()
    const timer=setTimeout(()=>finish(new Error('Job Point Helper did not finish the application. Check its status in Chrome before retrying.')),timeout)
    const finish=value=>{
      clearTimeout(timer)
      window.removeEventListener('message',onMessage)
      value instanceof Error?reject(value):resolve(value)
    }
    const onMessage=event=>{
      if(event.source!==window||event.origin!==location.origin||event.data?.source!=='waypoint-helper'||event.data?.type!=='AUTO_APPLY_RESULT'||event.data?.nonce!==nonce)return
      finish(event.data.ok?event.data:Object.assign(new Error(event.data.error||'Job Point Helper could not apply to this job.'),{clicked:event.data.clicked}))
    }
    window.addEventListener('message',onMessage)
    window.postMessage({source:'waypoint',type:'AUTO_APPLY',nonce,board:packet.board,packet},location.origin)
  })
}

// Read the posting's status on the board. Older Helpers do not know this
// message, so it can never be mistaken for an application. A second request for
// the same application waits for the first one.
const checks=new Map()
export function checkApplication(data,app,job){
  if(!checks.has(app.id))checks.set(app.id,readStatus(data,app,job).finally(()=>checks.delete(app.id)))
  return checks.get(app.id)
}
async function readStatus(data,app,job){
  const board=helperBoard(data,job)
  if(!board)throw Error('Connect '+job.browserApply+' in this Chrome profile first.')
  const ready=await helperMessage('WAYPOINT_HELPER_PING')
  // Read-only checks arrived in 2.3.1. A newer release must not block them.
  if(!ready?.version||isOlderVersion(ready.version,'2.3.1'))throw Error('Update Job Point Helper to '+helperVersion+' to check applications.')
  const result=await helperMessage('CHECK_APPLICATION',{board:board.id,packet:{applicationId:app.id,job:{title:job.title,company:job.company,url:job.url}}},120000)
  if(!result?.ok)throw Error(result?.error||'Job Point Helper could not check this posting. Try again.')
  const saved=await api('/applications/'+app.id+'/board-check','POST',{state:result.state,message:result.message,receipt:result.receipt,listing:result.listing})
  return {...saved,message:String(saved.message||'').replace(job.browserApply+' · ','')}
}
// Job Point clicked Apply but got no clear answer. The board knows it soon after,
// so look there without being asked: at once, a few times in the first minutes,
// after ten minutes, when an open Apply button proves that nothing was sent, and
// twice more for a board that was slow all that time.
const minute=60000,checkWaits=[0,2,5,10.5,25,60]
// The next look may not start sooner than this, after one that worked and after
// one that failed.
export const nextLook=worked=>Date.now()+(worked?1.5:10)*minute
const wasChecked=/still offers Apply|Checked the posting/i
export function checkTime(data,app,job,earliest=0){
  if(app.status!=='Unconfirmed'||app.sample||!job||!helperBoard(data,job))return null
  const start=Date.parse(app.clickedAt||app.portal?.updated||'')||0
  const done=(app.events||[]).filter(event=>Date.parse(event.date)>=start&&wasChecked.test(event.text)).length
  if(done>=checkWaits.length)return null
  // An application that never reported back may still be running.
  return Math.max(start+(app.helperAttempt?5.5:checkWaits[done])*minute,earliest)
}
export function nextCheck(data,looks){
  return data.applications.filter(app=>app.status==='Unconfirmed').map(app=>{
    const job=data.jobs.find(job=>job.id===app.jobId)
    return {app,job,at:checkTime(data,app,job,looks.get(app.id))}
  }).filter(item=>item.at!==null).sort((a,b)=>a.at-b.at)[0]||null
}

// A result is worth more than the connection. Keep it in this browser until
// the workspace has saved it, also across a restart of the engine or a reload.
const resultsKey='waypoint-results'
const keptResults=()=>{try{return JSON.parse(localStorage.getItem(resultsKey))||{}}catch{return {}}}
function keepResult(id,result){
  const all=keptResults()
  if(result)all[id]=result
  else delete all[id]
  try{localStorage.setItem(resultsKey,JSON.stringify(all))}catch{}
}
export async function saveResult(id,result,waits=[2000,5000,10000,20000,30000]){
  keepResult(id,result)
  for(let attempt=0;;attempt++){
    try{
      const saved=await api('/applications/'+id+'/helper-result','POST',result)
      keepResult(id)
      return saved
    }catch(error){
      // The workspace answered and refused it, so sending it again is useless.
      if(error.status>=400&&error.status<500&&![401,408,429].includes(error.status)){keepResult(id);throw error}
      if(error.status===401||attempt>=waits.length)throw Error('Job Point could not save the result yet. It is kept in this browser and will be added when you open Job Point again.')
      await new Promise(resolve=>setTimeout(resolve,waits[attempt]))
    }
  }
}
export async function saveKeptResults(){
  let saved=0
  for(const [id,result] of Object.entries(keptResults()))await saveResult(id,result,[]).then(()=>{saved++},()=>{})
  return saved
}

// All entry points use the same dispatch and receipt handling. Only a fresh
// server-issued attempt may instruct the extension to act on a listing.
export async function applyJob(data,job,overrides={},{auto=false}={}){
  const board=helperBoard(data,job)
  if(!canAutoApply(data,job))throw Error('Open this posting on the employer site to apply.')
  if(auto&&!board)throw Error('Auto-apply needs a board that is connected with Job Point Helper.')
  if(!board)return api('/applications/start','POST',{jobId:job.id,approved:true})
  const ready=await helperMessage('WAYPOINT_HELPER_PING')
  if(!ready?.protocol||ready.protocol<2)throw Error('Update Job Point Helper to '+helperVersion+' and reload Job Point before applying.')
  // Older ones would let the AI model answer an employer without you.
  if(auto&&isOlderVersion(ready.version,'2.6.8'))throw Error('Update Job Point Helper to '+helperVersion+' to use auto-apply.')
  const link=await helperMessage('BOARD_STATUS',{board:board.id},4000)
  if(!link?.connected)throw Error('Open Boards and connect '+board.name+' in this Chrome profile.')
  if(link.permissionRequired)throw Error('Allow Job Point Helper access to '+board.name+' in Chrome.')
  const resumeFile=data.masterPdf?await applicationResumeFile():null
  const app=data.applications.find(item=>item.jobId===job.id)
  const answers=[
    ...Object.entries(overrides).map(([label,value])=>({label,value,origin:'You'})),
    ...(app?.questions||[]).filter(item=>item.value),
    ...Object.entries(data.answers||{}).map(([label,value])=>({label,value,origin:'Remembered'}))
  ]
  const start=await api('/applications/start','POST',{jobId:job.id,approved:true,helper:true,protocol:2,...(auto?{auto:true}:{})})
  if(start.next!=='helper'||!start.attempt)return start
  let result
  try{
    result=await helperAutoApply({applicationId:start.appId,board:board.id,job:{...job,url:start.url},profile:data.profile,answers,resumeFile,...(auto?{auto:true}:{})})
  }catch(error){
    // Only the Helper can say that it did not click. Anything else stays open.
    result=error.clicked===false?{state:'Needs input',clicked:false,message:error.message+' Nothing was sent.'}:
      {state:'Unconfirmed',message:error.message+' Check the board before trying again.'}
  }
  const saved=await saveResult(start.appId,{
    attempt:start.attempt,state:result.state,message:result.message,receipt:result.receipt,questions:result.questions,listing:result.listing,clicked:result.clicked
  })
  if(saved.state!=='Unconfirmed'||wasChecked.test(saved.message))return saved
  const checked=await checkApplication(data,{id:start.appId},job).catch(()=>null)
  return checked?{...saved,...checked}:saved
}
