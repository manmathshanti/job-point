// Applications that were made outside Job Point: on a job board by hand, or on an
// employer's own website.
import { change, now, notify } from '../store.mjs'
import { addJob } from '../jobs.mjs'
import { applicationTarget, targetForJob, targetKey } from './targets.mjs'
import { approvedStages, note, siteText, updateResult } from './service.mjs'

const day=864e5
const open=app=>app.status==='Unconfirmed'||approvedStages.includes(app.status)
// The Helper is applying to this job right now, so its own result comes first.
const busy=app=>Boolean(app.helperAttempt)&&Date.now()-(Date.parse(app.portal?.updated)||0)<5*60000
const text=(value,max)=>String(value??'').replace(/\s+/g,' ').trim().slice(0,max)
const past=value=>{
  const time=Date.parse(value||'')
  return Number.isFinite(time)&&time>Date.UTC(2015,0)&&time<Date.now()+3600000?new Date(Math.min(time,Date.now())).toISOString():''
}
function clearAttempt(app){
  for(const field of ['helperAttempt','clickedAt','attemptResume','opened'])delete app[field]
}
function newApplication(state,job,at){
  const app={id:crypto.randomUUID(),jobId:job.id,status:'Queued',created:at||now(),events:[],questions:[],resumeId:'',receipt:''}
  state.applications.unshift(app)
  return app
}
const visitKey=url=>{const target=applicationTarget(url);return target?targetKey(target):url}
const jobByKey=(state,key)=>state.jobs.find(job=>!job.sample&&(job.url&&visitKey(job.url)===key||targetForJob(job)&&targetKey(targetForJob(job))===key))

// Rows come from the board's own list of applied jobs and are matched by the
// board's job ID only. Titles and companies are never enough.
export function recordAppliedJobs(provider,input){
  const rows=(Array.isArray(input)?input:[]).slice(0,200).flatMap(row=>{
    const target=applicationTarget(String(row?.url||'').slice(0,2400))
    if(target?.provider!==provider||target.key!==String(row.id))return []
    return [{target,title:text(row.title,180),company:text(row.company,130)||'Company not listed',location:text(row.location,130),at:past(row.at),external:row.external===true,
      seen:['Resume Viewed','Application Viewed'].includes(row.seen)?row.seen:''}]
  })
  return change(state=>{
    const apps=new Map(state.applications.map(app=>[app.jobId,app])),jobs=new Map(),seenJobs=new Map()
    for(const job of state.jobs){
      const target=!job.sample&&targetForJob(job)
      if(target&&target.provider===provider&&(!jobs.has(target.key)||apps.has(job.id)))jobs.set(target.key,job)
    }
    const result={listed:rows.length,updated:0,added:0,external:0,asked:0,seen:0}
    // Oldest first, so that the newest application ends up at the top.
    for(const row of [...rows].reverse()){
      let job=jobs.get(row.target.key),app=job&&apps.get(job.id)
      const added=!app
      if(app&&busy(app))continue
      if(row.external){
        if(app&&open(app)&&(!job.external||app.status==='Unconfirmed')){
          job.external=true
          clearAttempt(app)
          app.status='Needs input'
          updateResult(app,row.target,{state:'Needs input',message:siteText})
          result.external++
        }
        if(job)job.external=true
        // You went to the employer's website. Only you know if you finished there.
        if(!app&&row.at&&Date.now()-Date.parse(row.at)<14*day&&row.title&&rememberVisit(state,{url:row.target.url,title:row.title,company:row.company,location:row.location,source:provider,at:row.at}))result.asked++
        continue
      }
      if(!app){
        const recent=row.at&&Date.now()-Date.parse(row.at)<30*day
        if(!row.title||!job&&!recent||result.added>=150)continue
        if(!job){
          job=addJob(state,{url:row.target.url,title:row.title,company:row.company,location:row.location,source:provider},seenJobs)
          // This is only a record of what you applied to. The board's own feed
          // replaces it with the full posting while that is still open.
          job.archived=true
          jobs.set(row.target.key,job)
        }
        app=newApplication(state,job,row.at)
        apps.set(job.id,app)
        result.added++
      }else if(open(app))result.updated++
      if(open(app)){
        clearAttempt(app)
        delete job.external
        app.status='Submitted'
        app.receipt=app.receipt||'Listed under your applied jobs on '+provider
        if(row.at)app.sentAt=row.at
        updateResult(app,row.target,{state:'Submitted',message:provider+' lists this job under your applied jobs.'})
      }
      if(row.seen&&app.viewed!==row.seen&&!(app.viewed==='Resume Viewed'&&row.seen==='Application Viewed')){
        app.viewed=row.seen
        note(app,provider+' · The employer looked at your '+(row.seen==='Resume Viewed'?'resume.':'application.'))
        result.seen++
      }
      // Its history starts on the day you applied, not today.
      if(added&&row.at)for(const event of app.events)event.date=row.at
    }
    const changed=result.updated+result.added
    if(changed)notify(state,changed===1?'1 application found on '+provider:changed+' applications found on '+provider,'You applied to '+(changed===1?'it':'them')+' on the board. Job Point now shows '+(changed===1?'it':'them')+' as sent.','Applications')
    return {...result,changed:changed+result.external+result.asked+result.seen}
  })
}

function rememberVisit(state,visit){
  const key=visitKey(visit.url),list=state.visits??=[]
  if(list.some(item=>item.key===key))return false
  list.unshift({key,...visit})
  // Answered questions stay, so that the same one is not asked again.
  state.visits=list.slice(0,150)
  return true
}
// "Apply on site" was used in Job Point. Ask about it once you are back.
export function openedEmployerSite(jobId){
  return change(state=>{
    const job=state.jobs.find(item=>item.id===jobId)
    if(!job||job.sample||!job.url)throw Error('Choose a job with a link.')
    const app=state.applications.find(item=>item.jobId===job.id)
    if(app){
      if(!open(app)||app.status==='Unconfirmed')return {asked:false}
      app.opened=now()
      return {asked:true}
    }
    const prior=(state.visits||[]).find(item=>item.key===visitKey(job.url))
    if(prior)Object.assign(prior,{at:now(),answer:undefined})
    else rememberVisit(state,{url:job.url,title:job.title,company:job.company,location:job.location,source:job.source,at:now(),jobId:job.id})
    return {asked:true}
  })
}
export function dismissVisits(keys){
  const chosen=new Set(keys)
  return change(state=>{
    for(const visit of state.visits||[])if(chosen.has(visit.key)&&!visit.answer)visit.answer='no'
    return {ok:true}
  })
}
// You say that you applied. This is your word and not a receipt, so it is
// recorded as exactly that.
export function markApplied({jobId='',applicationId='',visit='',job:details}={}){
  return change(state=>{
    const known=applicationId&&state.applications.find(item=>item.id===applicationId)
    const asked=visit&&(state.visits||[]).find(item=>item.key===visit)
    let job=known?state.jobs.find(item=>item.id===known.jobId):jobId?state.jobs.find(item=>item.id===jobId):asked?jobByKey(state,asked.key):null
    if(!job&&(asked||details)){
      job=addJob(state,asked||details)
      if(asked)job.archived=true
    }
    if(!job||job.sample)throw Error('Choose the job you applied to.')
    const app=known||state.applications.find(item=>item.jobId===job.id)||newApplication(state,job,asked?.at)
    if(busy(app))throw Error('Job Point may still be applying to this job. Check again in a few minutes.')
    const question=(state.visits||[]).find(item=>item.key===visit||job.url&&item.key===visitKey(job.url))
    if(question)question.answer='yes'
    if(!open(app))return app
    const elsewhere=Boolean(asked||job.external||!targetForJob(job))
    app.sentAt=asked?.at||app.opened||now()
    clearAttempt(app)
    app.status='Submitted'
    app.receipt='You told Job Point that you applied'+(elsewhere?' on the employer’s website':'')
    if(app.portal)app.portal={...app.portal,state:'Submitted',message:app.receipt+'.',questions:[],updated:now()}
    note(app,app.receipt)
    return app
  })
}
