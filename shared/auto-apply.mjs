// Auto-apply: which job Job Point may apply to next without a press of the
// button, and when. The page asks this to know what to do, and the server asks
// it again before every application, so that an old page cannot go too far.
import { DAY, matchesCity, withinWindow } from './job-discovery.mjs'

export const autoWindow=2*DAY
export const autoLimits=[3,5,10]
export const autoMinimums=[75,80,85,90]
export const autoSettings=settings=>({on:false,limit:10,minimum:75,...settings?.autoApply})
const minute=60000
// The next one starts this long after the last, and never while one still runs.
export const autoGap=3*minute
const longestRun=5.5*minute
const open=['Queued','Ready to apply','Needs input']
const time=value=>Date.parse(value||'')||0
const list=value=>String(value||'').split(',').map(item=>item.trim()).filter(Boolean)
const words=value=>String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
// The same opening is often on several boards.
const opening=job=>/^company not listed$/i.test(job.company||'')||!job.company?'':words(job.company)+'|'+words(job.title)
export const isRemote=job=>matchesCity(job,'remote')

// The most that a listing offers, in lakhs a year. Other ways to write pay say
// too little to compare, so they give nothing.
export function topPay(salary){
  if(!/\b(?:lpa|lacs?|lakhs?)\b/i.test(salary||''))return null
  const numbers=(salary.replace(/,/g,'').match(/\d+(?:\.\d+)?/g)||[]).map(Number)
  return numbers.length?Math.max(...numbers):null
}
function suits(job,profile,minimum,now){
  if(job.sample||job.archived||job.external||!job.helperApply||!job.browserApply||job.reach==='us'||job.reach==='gulf')return false
  if(job.match.blocked||job.match.relevant===false||job.match.score<minimum||!withinWindow(job,autoWindow,now))return false
  if(profile.workMode&&profile.workMode!=='Any'&&profile.workMode!==job.mode)return false
  const places=list(profile.locations),pay=topPay(job.salary),wanted=Number(profile.salary)
  if(places.length&&!isRemote(job)&&!places.some(place=>matchesCity(job,place)))return false
  return !(wanted>0&&pay!==null&&pay<wanted)
}
// A board that wants a sign-in or a check by a person, or that failed twice in a
// row, is left alone for a day. An application that works opens it again.
const gate=/\b(?:sign[ -]?in|log ?in|verif\w*|human|too many|access denied|limit|connect|allow waypoint|complete your)\b/i
function troubled(apps,jobs,now){
  const byBoard=new Map()
  for(const app of apps){
    const provider=app.portal?.provider
    if(provider&&!app.helperAttempt)byBoard.set(provider,[...(byBoard.get(provider)||[]),app])
  }
  const failed=app=>app.status==='Unconfirmed'||app.status==='Needs input'&&app.portal.state!=='Unavailable'&&
    !app.portal.questions?.length&&!jobs.get(app.jobId)?.external&&!/personal review/i.test(app.portal.message||'')
  return [...byBoard].filter(([,rows])=>{
    const [last,before]=rows.sort((a,b)=>time(b.portal.updated)-time(a.portal.updated))
    return failed(last)&&now-time(last.portal.updated)<DAY&&(gate.test(last.portal.message||'')||Boolean(before&&failed(before)))
  }).map(([provider])=>provider)
}
// {on,limit,minimum,sent,paused,jobs,at,reason}. `jobs` are in the order to
// apply: remote ones first, then the newest. `at` is when the first may start.
export function autoPlan(data,now=Date.now()){
  const {on,limit,minimum}=autoSettings(data.settings),profile=data.profile
  const jobs=new Map(data.jobs.map(job=>[job.id,job]))
  const recent=data.applications.filter(app=>now-time(app.autoAt)<DAY)
  // An unclear application may have been sent, so it counts.
  const counted=recent.filter(app=>!open.includes(app.status))
  const paused=troubled(data.applications.filter(app=>!app.sample),jobs,now)
  const plan={on,limit,minimum,sent:counted.length,paused,jobs:[],at:null}
  if(!on)return {...plan,reason:'off'}
  if(profile.demo||!profile.name||!profile.email)return {...plan,reason:'profile'}
  if(!data.jobs.some(job=>job.helperApply)&&!Object.values(data.boardConnections||{}).some(board=>board?.status==='connected'))return {...plan,reason:'boards'}
  const oldest=rows=>Math.min(...rows.map(app=>time(app.autoAt)))+DAY
  if(counted.length>=limit)return {...plan,reason:'limit',at:oldest(counted)}
  // Jobs with questions are not sent, but opening them all day is too much too.
  if(recent.length>=limit*3)return {...plan,reason:'tries',at:oldest(recent)}
  const applied=new Set(data.applications.map(app=>app.jobId))
  const openings=new Set(data.applications.map(app=>jobs.get(app.jobId)).filter(Boolean).map(opening).filter(Boolean))
  const hidden=new Set(data.hidden)
  plan.jobs=data.jobs.filter(job=>!applied.has(job.id)&&!hidden.has(job.id)&&!openings.has(opening(job))&&!paused.includes(job.browserApply)&&suits(job,profile,minimum,now))
    .sort((a,b)=>Number(isRemote(b))-Number(isRemote(a))||time(b.posted)-time(a.posted)||b.match.score-a.match.score)
  if(!plan.jobs.length)return {...plan,reason:'none'}
  const running=data.applications.filter(app=>app.helperAttempt).map(app=>time(app.portal?.updated)+longestRun)
  const last=Math.max(0,...data.applications.map(app=>time(app.autoAt)))
  return {...plan,at:Math.max(now,last?last+autoGap:0,...running),reason:''}
}
