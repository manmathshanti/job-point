import express from 'express'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { read, change, now, notify, stages, originalPdf, savedBody, saveOriginalPdf, storageUsage } from './store.mjs'
import { chooseUsRemote, chooseGulfRemote, dropJobs, keepChoices, refresh, tidyJobs, viewJobs, importJob, importJobBatch, publicUrl } from './jobs.mjs'
import { audit, extractResume, longestEdit, modelStatus, tailor, resumePdf, suggestResumeEdits } from './resume.mjs'
import { queue, prepare, question, greenhouseEnabled, greenhouseSubmit, exampleResume } from './applications.mjs'
import { addressOk, emailConfigured, inboxConfigured, waConfigured, ingest, pullInbox, messageDraft, sendSequence, sendWhatsApp, replySuggestions, playbooks, tones } from './comms.mjs'
import { recipes, runFlow, stepKinds } from './workflows.mjs'
import { compileGraph, linearGraph } from './workflow-graph.mjs'
import { parse } from 'csv-parse/sync'
import { referralSearchReady, findReferrals } from './referrals.mjs'
import { mailProviders, startMail, finishMail, disconnectMail } from './oauth-mail.mjs'
import { applySelected, autoApply, finishHelperAttempt, recordBoardCheck, startJobApplication, continueApplication, focusApplication, submitApplication, applicationBrowserPage } from './apply/service.mjs'
import { aiSpecialties, matchesAiSpecialty, matchesRole, withinWindow } from '../shared/job-discovery.mjs'
import { targetForJob } from './apply/targets.mjs'
import { closeBrowser } from './apply/browser.mjs'
import { boardConnections, connectBoard, verifyBoard, disconnectBoard, captureBoardJob, scheduleBoardSync, syncBoard, useOpenBoardSource, createChromeProfileCode, importFromChromeProfile, personOfHelper, recordAppliedFromChrome, disconnectChromeProfile, boardBrowserPage } from './board-connections.mjs'
import { boardMode, localHelper } from './board-mode.mjs'
import { ashbyBoard, ashbySubmit } from './apply/ashby.mjs'
import { jobFeedUrl } from './feed-input.mjs'
import { discoverAddress, emailEnrichmentReady, updateAddress, verifyContact } from './contact-email.mjs'
import { actionCode, whatsappInboundReady, startWhatsAppReceiver, sendActivity } from './whatsapp-actions.mjs'
import { hostedAccess, hostedLink, pairHosted } from './hosted.mjs'
import { helperVersion } from '../shared/helper-version.mjs'
import { autoLimits, autoMinimums, autoPlan, autoSettings } from '../shared/auto-apply.mjs'
import { chromeRoutes, cloudAccess, cloudLogin, cloudMode, cloudSession, googleNonce, spendNonce } from './cloud.mjs'
import { googlePerson } from './google-sign-in.mjs'
import { openBoards } from '../shared/open-boards.mjs'
import { workdaySlug } from './workday.mjs'
import { dismissVisits, markApplied, openedEmployerSite } from './apply/applied.mjs'
import { remoteBrowserFrame, remoteBrowserInput } from './cloud-browser.mjs'
import { neededModel, withVisitorModel } from './visitor-model.mjs'
import { jobBrief } from './job-brief.mjs'
import { planListCheck } from './hourly.mjs'
import { asOwner, asPerson, cache, isOwner, owner, person } from './person.mjs'
import { account, backUp, deleteAccount, forEverybody, house, openHouse, peopleReport, personFor, stillHere } from './people.mjs'
import { forgetOldPages } from './shared-pages.mjs'
import { allow } from './limits.mjs'

const app=express()
const env=process.env
const port=Number(env.PORT || 4317)
app.disable('x-powered-by')
// The web server on the same machine passes on the visitor's address.
app.set('trust proxy','loopback')
app.use((req,res,next)=>{
  res.set('Referrer-Policy','no-referrer')
  res.set('X-Content-Type-Options','nosniff')
  // Another website must not show Job Point in a hidden frame and catch clicks.
  res.set('X-Frame-Options','DENY')
  res.set('Content-Security-Policy',"frame-ancestors 'none'")
  if(cloudMode)return cloudAccess(req,res,next)
  if(!['127.0.0.1','localhost','[::1]'].some(host=>req.get('host')===host || req.get('host')===host+':'+port)) return res.sendStatus(403)
  const origin=req.get('origin')
  if(hostedAccess(req,res,next))return
  const chromeRequest=chromeRoutes.includes(req.path)&&req.method==='POST'&&/^chrome-extension:\/\/[a-p]{32}$/.test(origin||'')
  if(origin && !chromeRequest && !['http://localhost:'+port,'http://127.0.0.1:'+port,'http://[::1]:'+port].includes(origin)) return res.sendStatus(403)
  next()
})
const tooMany=res=>res.status(429).json({error:'That was a lot at once. Please wait a moment and try again.'})
// Nobody has signed in yet for these, so they are short and few.
app.use('/api/cloud',(req,res,next)=>!cloudMode||req.person||allow('visitor|'+req.ip,60,60000)?next():tooMany(res),express.json({limit:'64kb'}))
app.use('/api/chrome',(req,res,next)=>!cloudMode||req.person||allow('helper|'+req.ip,300,60000)?next():tooMany(res))
app.use(express.json({limit:'8mb'}))
app.use('/api',(_req,res,next)=>{res.set('Cache-Control','no-store');next()})

// What people other than the owner can use. Anything that is not on this list,
// such as the owner's mailbox, keys and browser, is closed to them. A new route
// stays closed until it is added here.
const guestRoutes=new Set(['get /workspace','get /model','get /storage','get /export','delete /account','patch /profile','patch /settings','post /notices/read','post /reports',
  'post /resume/import','post /profile/resume/pdf','get /profile/resume/pdf','post /resume/audit','post /resume/suggest','post /resumes/tailor','patch /resumes/:id','get /resumes/:id/pdf',
  'post /refresh','post /sources','patch /sources/:id','post /jobs','post /jobs/bulk','get /jobs/:id/text','post /jobs/:id/brief','post /jobs/:id/:action',
  'post /boards/:id/chrome-code','post /boards/:id/check','delete /boards/:id','post /chrome/import','post /chrome/applied','post /chrome/disconnect',
  'post /applications','post /applications/start','post /applications/opened','post /applications/applied','post /applications/not-applied','post /applications/:id/helper-result','post /applications/:id/board-check',
  'post /applications/:id/prepare','post /applications/:id/questions','get /applications/:id/browser/activity','post /applications/:id/resolve-attempt','patch /applications/:id',
  'post /inbox','patch /inbox/:id','post /inbox/:id/reply-suggestions','post /contacts','post /contacts/csv','patch /contacts/:id','patch /contacts/:id/email','post /outreach/draft','post /outreach','patch /outreach/:id',
  'post /workflows','post /workflows/:id/run'])
// These say nothing about anybody and work without a sign-in.
const openRoutes=new Set(['get /health','post /cloud/login','get /cloud/google','post /cloud/google'])
// The heavy ones, with how often one person may use them in an hour.
const hourlyLimit={'post /resume/import':20,'post /profile/resume/pdf':20,'post /refresh':40,'post /jobs/bulk':20,'post /resumes/tailor':80,'post /workflows/:id/run':20,'post /reports':10,'get /export':20,'post /chrome/import':600}
const route=(method,path,action)=>app[method]('/api'+path,async(req,res,next)=>{
  try{
    const name=method+' '+path
    const who=!cloudMode?owner:openRoutes.has(name)?'':chromeRoutes.includes('/api'+path)&&!req.person?personOfHelper(req.body):req.person
    if(who&&who!==owner){
      if(!stillHere(who))return res.status(401).json({error:'This Job Point account was deleted. Sign in to start again.'})
      if(!guestRoutes.has(name))return res.status(403).json({error:'Only the owner of this Job Point can use this.'})
      if(!allow('all|'+who,300,60000)||hourlyLimit[name]&&!allow(name+'|'+who,hourlyLimit[name],3600000))return tooMany(res)
    }
    // Without a person, as before signing in, reading any workspace fails.
    const work=()=>withVisitorModel(req.body,()=>action(req,res))
    const result=await(who?asPerson(who,work):work())
    if(result!==undefined && !res.headersSent) res.json(result)
  }catch(error){const request=neededModel(error);if(request)res.json({needsModel:request});else next(error)}
})
const str=(value,max=2000)=>String(value ?? '').trim().slice(0,max)
const assert=(condition,message)=>{if(!condition) throw Error(message)}
const find=(list,id)=>{const item=list.find(v=>v.id===id);assert(item,'Item not found.');return item}
const newId=()=>crypto.randomUUID()
const ports=['Naukri','Hirist','Instahyre','IIM Jobs','Foundit','Workday','Greenhouse','Ashby','Lever','Workable','Amazon','SmartRecruiters','Capgemini Careers','EY Careers',...Object.values(openBoards).map(board=>board.name),'LinkedIn','Indeed','Glassdoor','Cutshort','Wellfound']
let modelCache
let modelCheckAt=0
async function model(refreshNow=false){
  // What is kept here is about the owner's own model.
  if(!isOwner())return modelStatus()
  if(!modelCache || refreshNow || Date.now()-modelCheckAt>30000){
    modelCache=await modelStatus()
    modelCheckAt=Date.now()
  }
  return modelCache
}
// The page gets the jobs without their texts, so it needs to know what they are about.
const openNames=new Set(Object.values(openBoards).map(board=>board.name))
function topicsOf(job,topics){
  const key=job.id+'|'+job.title+'|'+job.description?.length
  return [key,topics.get(key)||{aiRole:matchesRole(job,'ai'),areas:aiSpecialties.map(([id])=>id).filter(id=>id&&matchesAiSpecialty(job,id))}]
}
function workspaceJobs(state,topics=new Map()){
  const current=new Map()
  const helperBoardIds={Naukri:'naukri',Foundit:'foundit',Instahyre:'instahyre',Hirist:'hirist','IIM Jobs':'iimjobs'}
  const jobs=viewJobs(state).map(({description,...job})=>{
    const [key,topic]=topicsOf({...job,description},topics)
    current.set(key,topic)
    const provider=job.sample?null:targetForJob(job)?.provider||null
    const boardId=helperBoardIds[provider]
    const helperSession=boardId&&state.boardConnections?.[boardId]?.status==='connected'&&state.boardConnections[boardId]?.connectionMode==='chrome-profile'
    return {...job,...topic,...(description?{textLength:description.length,...(description.length>=(openNames.has(job.source)?4990:13990)?{shortened:true}:{})}:{}),helperApply:Boolean(helperSession),manualApply:!helperSession&&(!isOwner()||boardMode==='profile-links'||env.WAYPOINT_BROWSER_ENABLED==='0'),browserApply:provider}
  })
  return {jobs,topics:current}
}
function workspace(state){
  const {imap,whatsappActions,whatsappSeen,masterPdf,chromeProfileTokens,jobs:_jobs,past:_past,google,people:_people,...safe}=state
  const boardDates=Object.values(state.boardConnections||{}).map(entry=>entry?.sync?.date).filter(Boolean)
  const latestSync=[state.lastSync?.date,...boardDates].filter(Boolean).sort((a,b)=>Date.parse(b)-Date.parse(a))[0]
  const lastSync=latestSync?{...state.lastSync,date:latestSync}:state.lastSync
  return {...safe,lastSync,account:account(),google:google?{email:google.email}:null,masterPdf:masterPdf?{name:masterPdf.name}:null,boards:boardConnections(state),stages,recipes,stepKinds,playbooks,tones,portals:ports,cloud:cloudMode,embeddedBrowser:isOwner(),boardConnectionMethod:boardMode,...(localHelper?{localHelper:{folder:fileURLToPath(new URL('../extension',import.meta.url))}}:{}),access:{
    mail:emailConfigured(),inbox:inboxConfigured(),whatsapp:waConfigured(),whatsappInbound:whatsappInboundReady(),whatsappActivity:!!env.WHATSAPP_ACTIVITY_TEMPLATE,greenhouse:greenhouseEnabled(),greenhouseBoard:greenhouseEnabled()?env.GREENHOUSE_BOARD:'',ashbyBoard:ashbyBoard(),checkout:!!env.WAYPOINT_CHECKOUT_URL,mailProviders:isOwner()?mailProviders():{},referralSearch:referralSearchReady(),emailEnrichment:emailEnrichmentReady()
  }}
}
// Scoring every saved job takes seconds on the small free server, so keep the
// finished list until the workspace changes. Freshness is part of a score, so
// it is renewed every ten minutes as well.
const scored=cache(30e6,entry=>entry.json.length+entry.body.length)
function scoredJobs(state,body){
  const id=person(),period=Math.floor(Date.now()/600000),last=scored.get(id)
  if(last?.body===body&&last.period===period)return last
  scored.drop(id)
  // Bytes take half the memory of text here, and are sent without a copy.
  const {jobs,topics}=workspaceJobs(state,last?.topics),json=Buffer.from(JSON.stringify(jobs))
  return scored.set(id,{body,period,json,topics,tag:createHash('sha256').update(json).digest('hex')})
}
// The page asks again and again. When nothing is new, say only that.
route('get','/workspace',({query},res)=>{
  planListCheck()
  const state=read(),{json,tag}=scoredJobs(state,savedBody())
  const rest=JSON.stringify(workspace(state))
  const revision=createHash('sha256').update(tag+rest).digest('hex').slice(0,24)
  if(query.since===revision){res.json({unchanged:true,revision});return}
  res.type('json')
  res.write(rest.slice(0,-1)+',"revision":"'+revision+'","jobs":')
  res.write(json)
  res.end('}')
})
route('post','/cloud/login',({body})=>cloudLogin(str(body.key,128)))
// Sign-in with Google. The owner links their own Google account once, while
// signed in with the access key. Other accounts get a workspace of their own,
// if the owner opened Job Point to other people.
const fromGoogle=async(body,clientId)=>{
  assert(cloudMode,'Google sign-in is for the online Job Point.')
  const person=await googlePerson(str(body.idToken,6000),clientId)
  assert(spendNonce(person.nonce),'This sign-in took too long. Try again.')
  return person
}
route('get','/cloud/google',()=>{
  assert(cloudMode,'Google sign-in is for the online Job Point.')
  const {google,open,contact}=house()
  return {clientId:google?.clientId||'',nonce:googleNonce(),open,contact:open?contact:''}
})
route('post','/cloud/google',async({body})=>{
  const linked=house().google
  assert(linked,'Google sign-in is not set up yet. Use your access key.')
  const person=await fromGoogle(body,linked.clientId)
  return cloudSession(personFor(person))
})
route('post','/cloud/google/link',async({body})=>{
  const clientId=str(body.clientId,200)
  const person=await fromGoogle(body,clientId)
  assert(person.email&&person.verified,'Google has not confirmed the e-mail address of this account.')
  return change(state=>{
    state.google={clientId,id:person.id,email:person.email.slice(0,200)}
    return {email:state.google.email}
  })
})
route('delete','/cloud/google/link',()=>change(state=>{
  assert(!state.people?.open,'Other people sign in with this too. Close Job Point to new people first.')
  delete state.google
  return {ok:true}
}))
route('get','/people',()=>peopleReport())
route('patch','/people',({body})=>{
  const contact=str(body.contact,200)
  assert(!contact||addressOk(contact),'Enter a valid e-mail address.')
  return openHouse({open:body.open===true,contact})
})
route('delete','/account',({body})=>{
  assert(body?.confirm==='delete','Confirm that you want to delete your account.')
  scored.drop(person())
  return deleteAccount()
})
function remotePage(params){
  if(params.kind==='board')return boardBrowserPage(params.id)
  if(params.kind==='application')return applicationBrowserPage(params.id)
  throw Error('Choose a board connection or application.')
}
route('get','/cloud/browser/:kind/:id',({params})=>remoteBrowserFrame(remotePage(params)))
route('post','/cloud/browser/:kind/:id',({params,body})=>remoteBrowserInput(remotePage(params),body))
route('get','/hosted/link',({headers})=>{
  assert(!headers['sec-fetch-site']||['same-origin','none'].includes(headers['sec-fetch-site']),'Open the local workspace to connect it.')
  return hostedLink()
})
route('post','/hosted/pair',({body,headers})=>pairHosted(headers.origin,str(body.code,60)))
route('get','/chrome/helper',()=>({folder:resolve('extension')}))
route('post','/boards/:id/chrome-code',({params})=>createChromeProfileCode(params.id))
route('post','/chrome/import',async({body})=>{
  const result=await importFromChromeProfile({url:str(body.url,2400),code:str(body.code,24).toUpperCase(),token:str(body.token,60),snapshot:body.snapshot})
  planListCheck({after:true})
  return result
})
route('post','/chrome/applied',({body})=>recordAppliedFromChrome({board:str(body.board,30),token:str(body.token,60),jobs:body.jobs}))
route('post','/chrome/disconnect',({body})=>disconnectChromeProfile(str(body.board,30),str(body.token,60)))
route('post','/boards/:id/connect',({params,body})=>connectBoard(params.id,{direct:body?.direct===true}))
route('post','/boards/:id/check',({params})=>verifyBoard(params.id))
route('delete','/boards/:id',({params})=>disconnectBoard(params.id))
route('get','/boards/:id/job',({params})=>captureBoardJob(params.id))
route('post','/boards/:id/sync',({params})=>syncBoard(params.id))
route('post','/boards/:id/source',({params})=>useOpenBoardSource(params.id))
route('get','/model',()=>model(true))
route('get','/health',()=>({ok:true,helperProtocol:2,helper:helperVersion}))
route('post','/refresh',async({body})=>{
  if(body?.connected===true){
    const connected=boardConnections(read()).filter(board=>board.status==='connected'&&board.connectionMode!=='chrome-profile').map(board=>board.id)
    void (async()=>{for(const id of connected)await syncBoard(id)})().catch(console.error)
  }
  const result=await refresh({asked:body?.asked===true})
  return {...result,recent:viewJobs(read()).filter(job=>!job.sample&&!job.archived&&withinWindow(job)).length}
})
route('post','/sources',({body})=>{
  assert(isOwner()||read().sources.length<120,'Your list of job pages is full. Switch some off first.')
  if(body.type==='Feed'){
    assert(isOwner(),'Choose Greenhouse, Ashby, Lever, Workable or Workday.')
    const company=str(body.company,100)
    assert(company,'Enter a company or feed name.')
    const url=jobFeedUrl(body.url).href
    return change(state=>{
      const old=state.sources.find(source=>source.type==='Feed' && source.url===url)
      const source={id:old?.id||'feed:'+newId(),type:'Feed',company,url,portal:ports.includes(body.portal)?body.portal:'Feed',location:str(body.location,100),enabled:true}
      state.sources=[...state.sources.filter(s=>s.id!==source.id),source]
      return source
    })
  }
  assert(['Greenhouse','Ashby','Lever','Workable','Workday'].includes(body.type),'Choose Greenhouse, Ashby, Lever, Workable, Workday, or a published feed.')
  const workday=body.type==='Workday',company=str(body.company,100),slug=workday?workdaySlug(str(body.slug,300)):str(body.slug,80).toLowerCase()
  if(workday)assert(slug && company,'Enter the company and the address of its Workday career page, such as https://company.wd5.myworkdayjobs.com/Careers.')
  else assert(/^[a-z0-9_-]+$/.test(slug) && company,'Enter the company and board slug.')
  return change(s=>{
    const id=body.type.toLowerCase()+':'+slug
    const source={id,slug,company,type:body.type,enabled:true,...(workday?{focused:true}:{})}
    s.sources=[...s.sources.filter(v=>v.id!==id),source]
    return source
  })
})
route('patch','/sources/:id',({params,body})=>change(s=>{
  const source=find(s.sources,params.id)
  source.enabled=!!body.enabled
  if(!source.enabled){
    dropJobs(s,job=>job.sourceId===source.id)
    // Switched on again, it is read at once.
    if(s.lastSync)s.lastSync.results=s.lastSync.results.filter(result=>result.id!==source.id)
  }
  return source
}))
route('post','/jobs',({body})=>{
  assert(str(body.title) && str(body.company),'Enter the job title and company.')
  return importJob({...body,title:str(body.title,180),company:str(body.company,130),location:str(body.location,130)})
})
route('post','/jobs/bulk',({body})=>{
  const rows=parse(str(body.csv,600000),{columns:columns=>columns.map(v=>v.trim().toLowerCase()),skip_empty_lines:true,bom:true,relax_column_count:false})
  assert(rows.length<=500,'Import up to 500 jobs at a time.')
  return importJobBatch(rows,{byHand:true})
})
route('get','/jobs/:id/text',({params})=>{const state=read();return {text:viewJobs({...state,jobs:[find(state.jobs,params.id)]})[0]?.description||''}})
route('post','/jobs/:id/brief',({params})=>jobBrief(find(read().jobs,params.id)))
route('post','/jobs/:id/:action',({params})=>change(s=>{
  find(s.jobs,params.id)
  const field={save:'saved',hide:'hidden'}[params.action]
  assert(field,'Unknown job action.')
  const exists=s[field].includes(params.id)
  s[field]=exists?s[field].filter(id=>id!==params.id):[...s[field],params.id]
  return {active:!exists}
}))
route('patch','/profile',({body})=>change(s=>{
  const profile={...s.profile}
  Object.keys(profile).filter(key=>key!=='demo' && key in body).forEach(key=>{profile[key]=str(body[key],key==='resume'?36000:key==='history'?14000:1500)})
  if(profile.email) assert(addressOk(profile.email),'Enter a valid email.')
  // The owner's example has job titles of its own. Somebody new starts with none.
  profile.demo=!Boolean(profile.name || profile.resume || profile.history || (!isOwner()||localHelper)&&(profile.roles||profile.title))
  s.profile=profile
  return profile
}))
route('post','/resume/import',({body})=>extractResume(str(body.name),String(body.data || '')))
route('post','/profile/resume/pdf',async({body})=>{
  const name=str(body.name,160).split(/[\\/]/).at(-1)
  const encoded=str(body.data,7*1024*1024)
  const bytes=Buffer.from(encoded,'base64')
  assert(/\.pdf$/i.test(name)&&bytes.subarray(0,5).toString()==='%PDF-','Choose an original PDF resume.')
  const extracted=await extractResume(name,encoded)
  const hash=saveOriginalPdf(bytes)
  return change(state=>{
    state.masterPdf={hash,name,text:extracted.text}
    return {name}
  })
})
route('get','/profile/resume/pdf',(_req,res)=>{
  const record=read().masterPdf
  const bytes=originalPdf(record?.hash)
  assert(bytes,'Upload an original PDF resume first.')
  res.type('application/pdf').attachment(record.name).send(Buffer.from(bytes))
})
route('post','/resume/audit',({body})=>audit(str(body.text,36000),{ description:body.jobId?find(read().jobs,body.jobId).description||'':str(body.description,14000),skills:[] }))
route('post','/resume/suggest',({body})=>{
  const state=read()
  const text=str(body.text,36000),request=str(body.request,800)
  assert(text && request,'Enter a resume and the change you want to review.')
  assert(text.length<=longestEdit,'This resume is too long for an AI edit. Shorten it to '+longestEdit.toLocaleString('en-US')+' characters, or change it by hand.')
  return suggestResumeEdits(state.profile,text,state.jobs.find(j=>j.id===body.jobId),request)
})
route('post','/resumes/tailor',async({body})=>{
  const s=read()
  const job=body.jobId ? find(s.jobs,body.jobId) : { id:'',title:str(body.title || 'Custom role',120),company:str(body.company,120),description:str(body.description,14000),skills:[] }
  assert(job.description,'Enter a job description.')
  const version=s.profile.demo && job.sample ? exampleResume(job) : await tailor(s.profile,job,body.ai!==false)
  return change(draft=>{draft.resumes.unshift(version);return version})
})
route('patch','/resumes/:id',({params,body})=>change(s=>{
  const version=find(s.resumes,params.id)
  const text=str(body.text,36000)
  assert(text,'Resume text cannot be empty.')
  if(version.text!==text)delete version.fileHash
  version.text=text
  version.updated=now()
  const job=s.jobs.find(j=>j.id===version.jobId)
  version.audit=audit(text,job || {skills:[],description:str(body.description,14000)})
  return version
}))
route('get','/resumes/:id/pdf',({params},res)=>{
  const version=find(read().resumes,params.id)
  const bytes=originalPdf(version.fileHash)
  // This can fail, so make the file before saying that it is one.
  const made=bytes?null:resumePdf(version.text)
  res.type('application/pdf').attachment('Job-Point-resume.pdf')
  if(bytes)return res.send(Buffer.from(bytes))
  made.pipe(res)
})
route('post','/applications',({body})=>{
  const ids=Array.isArray(body.jobIds)?body.jobIds.slice(0,20):[body.jobId]
  const known=read().jobs
  ids.forEach(id=>find(known,id))
  return ids.map(queue)
})
route('post','/applications/start',({body})=>{
  assert(body.approved===true,'Choose Apply for me to approve this application.')
  const jobId=str(body.jobId,150),auto=body.auto===true
  if(auto){
    const state=read(),plan=autoPlan({...state,jobs:workspaceJobs(state).jobs})
    assert(plan.on,'Auto-apply is off.')
    assert(plan.jobs.some(job=>job.id===jobId)&&plan.at<=Date.now(),'Auto-apply may not apply to this job now.')
  }
  return startJobApplication(jobId,{helper:body.helper===true,protocol:body.protocol,auto})
})
// You applied somewhere else, or opened an employer's website from Job Point.
route('post','/applications/opened',({body})=>openedEmployerSite(str(body.jobId,150)))
route('post','/applications/applied',({body})=>{
  const job=body.job&&typeof body.job==='object'?{...body.job,title:str(body.job.title,180),company:str(body.job.company,130),location:str(body.job.location,130)}:null
  if(job)assert(job.title&&job.company,'Enter the job title and company.')
  return markApplied({jobId:str(body.jobId,150),applicationId:str(body.applicationId,150),visit:str(body.visit,3000),job})
})
route('post','/applications/not-applied',({body})=>dismissVisits((Array.isArray(body.visits)?body.visits:[body.visit]).slice(0,150).map(key=>str(key,3000))))
route('post','/applications/:id/helper-result',({params,body})=>finishHelperAttempt(params.id,body))
route('post','/applications/:id/board-check',({params,body})=>recordBoardCheck(params.id,body))
route('post','/applications/batch/auto',({body})=>{
  assert(body.approved===true,'Approve the selected jobs before enabling automatic submission.')
  return applySelected(body.jobIds)
})
route('post','/applications/:id/prepare',({params,body})=>prepare(params.id,!!body.ai,body.original===true))
route('post','/applications/:id/questions',({params,body})=>question(params.id,{...body,label:str(body.label,500),value:str(body.value,1500)}))
route('post','/applications/:id/submit',({params,body})=>greenhouseSubmit(params.id,body.approved===true))
route('post','/applications/:id/ashby/submit',({params,body})=>ashbySubmit(params.id,body.approved===true))
route('get','/applications/:id/browser/activity',({params})=>{
  const app=find(read().applications,params.id)
  return {events:app.events.slice(-5)}
})
route('post','/applications/:id/browser/continue',({params,body})=>continueApplication(params.id,{confirmResume:body.confirmResume===true,reopen:body.reopen===true}))
route('post','/applications/:id/browser/auto',async({params,body})=>{
  assert(body.approved===true,'Approve this job before enabling automatic submission.')
  return autoApply(params.id,{confirmResume:body.confirmResume===true})
})
route('post','/applications/:id/browser/focus',({params})=>focusApplication(params.id))
route('post','/applications/:id/browser/submit',({params,body})=>submitApplication(params.id,str(body.approval,300)))
route('post','/applications/:id/resolve-attempt',({params,body})=>change(s=>{
  assert(body.checked===true,'Confirm that you checked the original portal and your inbox.')
  const app=find(s.applications,params.id)
  assert(app.status==='Unconfirmed','There is no unresolved submission to reopen.')
  const explanation=str(body.explanation,500)
  assert(explanation.length>=8,'Record what you found in the employer portal before reopening this application.')
  delete app.helperAttempt
  app.status=app.resumeId?'Ready to apply':'Queued'
  app.events.push({date:now(),text:'You checked the portal and reopened this application · '+explanation})
  if(app.portal)app.portal={...app.portal,state:'Review in Chrome',message:'Previous attempt cleared after your review. Reopen the original job to prepare again.',updated:now()}
  delete app.attemptResume
  return app
}))
route('patch','/applications/:id',({params,body})=>change(s=>{
  const app=find(s.applications,params.id)
  const previous=app.status
  if(body.status){
    assert(stages.includes(body.status),'Unknown status.')
    if((app.status==='Unconfirmed'||app.portal?.state==='Unconfirmed') && ['Queued','Ready to apply','Needs input'].includes(body.status)) throw Error('Resolve the previous attempt in the application browser card before reopening this application.')
    if(body.status==='Submitted'){
      assert(app.sample || str(body.receipt,500),'Add a confirmation email, receipt ID, or portal confirmation.')
      app.receipt=str(body.receipt,500) || 'Example submission'
      const version=s.resumes.find(r=>r.id===app.resumeId)
      if(version) app.sentResume={id:version.id,text:version.text}
    }
    app.status=body.status
    if(previous!==app.status) app.events.push({date:now(),text:'You marked this application '+app.status.toLowerCase()})
  }
  if(str(body.note,1000)) app.events.push({date:now(),text:str(body.note,1000)})
  return app
}))
route('get','/mail/connect/callback',async({query},res)=>{
  await finishMail(query.state,query.code)
  res.redirect(303,'/integrations')
})
route('get','/mail/connect/:provider',({params},res)=>{res.redirect(303,startMail(params.provider))})
route('post','/mail/disconnect',async()=>{await disconnectMail();return {ok:true}})
route('post','/inbox/sync',()=>pullInbox())
route('post','/inbox',({body})=>{
  assert(str(body.from,180) && str(body.subject,300),'Enter the sender and subject.')
  return ingest({from:str(body.from,180),subject:str(body.subject,300),body:str(body.body,12000),jobId:str(body.jobId,120)})
})
route('post','/inbox/:id/reply-suggestions',({params,body})=>{
  const s=read(),message=find(s.inbox,params.id)
  assert(!['Bounce','Opt-out'].includes(message.kind),'This message does not need outreach.')
  const sequence=s.sequences.find(v=>v.id===message.sequenceId)
  return replySuggestions(s.profile,message,s.contacts.find(c=>c.id===sequence?.contactId),!!body.ai)
})
route('patch','/inbox/:id',({params,body})=>change(s=>{
  const item=find(s.inbox,params.id)
  item.seen=true
  if('jobId' in body){
    if(body.jobId) find(s.jobs,body.jobId)
    item.jobId=str(body.jobId,100)
  }
  if(body.label) item.label=str(body.label,100)
  return item
}))
function contact(body){
  const name=str(body.name,180),company=str(body.company,150),email=str(body.email,240).toLowerCase()
  assert(name && company,'Enter a contact name and company.')
  if(email) assert(addressOk(email),'Enter a valid work email.')
  return {id:newId(),name,company,email,role:str(body.role,140),connection:str(body.connection,180),url:publicUrl(str(body.url,1000)),optedOut:false}
}
route('post','/referrals/search',({body})=>{
  const s=read()
  return findReferrals(str(body.company,100),s.profile,str(body.title,100))
})
route('post','/contacts',({body})=>change(s=>{
  const c=contact(body)
  assert(!c.email || !s.contacts.some(v=>v.email===c.email),'That email is already in your directory.')
  s.contacts.unshift(c);return c
}))
route('post','/contacts/csv',({body})=>{
  const rows=parse(str(body.csv,160000),{columns:true,skip_empty_lines:true,bom:true,relax_column_count:false}).slice(0,300)
  const rejected=[]
  return change(s=>{
    let imported=0
    rows.forEach((row,index)=>{
      try {
        const c=contact(row)
        if(c.email && s.contacts.some(v=>v.email===c.email)) throw Error('Duplicate email')
        s.contacts.push(c);imported++
      } catch(error){rejected.push({line:index+2,error:error.message})}
    })
    return {imported,rejected}
  })
})
route('post','/contacts/:id/email/verify',({params,body})=>verifyContact(params.id,body.mailbox===true))
route('post','/contacts/:id/email/lookup',({params,body})=>discoverAddress(params.id,str(body.domain,250)))
route('patch','/contacts/:id/email',({params,body})=>updateAddress(params.id,body.email))
route('patch','/contacts/:id',({params,body})=>change(s=>{
  const item=find(s.contacts,params.id)
  if('optedOut' in body) item.optedOut=!!body.optedOut
  if(item.optedOut) s.sequences.filter(seq=>seq.contactId===item.id).forEach(seq=>{seq.status='Opted out';seq.next=''})
  return item
}))
route('post','/outreach/draft',({body})=>{
  const s=read()
  return messageDraft(s.profile,s.jobs.find(j=>j.id===body.jobId),find(s.contacts,body.contactId),str(body.tone),str(body.playbook),!!body.ai)
})
route('post','/outreach',({body})=>change(s=>{
  const c=find(s.contacts,body.contactId)
  assert(c.email && !c.optedOut,'Add a work email for a contact who can receive outreach.')
  assert(Array.isArray(body.steps) && body.steps.length>0 && body.steps.length<=5,'Add one to five messages.')
  const steps=body.steps.map((m,i)=>({ subject:str(m.subject,200),body:str(m.body,4500),waitHours:i?Math.max(1,Math.min(720,Number(m.waitHours)||48)):0,variant:m.variant?{subject:str(m.variant.subject,200),body:str(m.variant.body,4500)}:null }))
  assert(steps.every(m=>m.subject && m.body && (!m.variant || m.variant.subject && m.variant.body)),'Each message needs a subject and body.')
  const job=s.jobs.find(j=>j.id===body.jobId)
  const seq={id:newId(),contactId:c.id,email:c.email,jobId:job?.id || '',jobTitle:job?.title || '',name:str(body.name,140) || c.name+' · Outreach',status:'Draft',steps,messages:[],thread:body.thread!==false,weekdays:body.weekdays!==false,startHour:Math.max(0,Math.min(23,Number(body.startHour??9))),endHour:Math.max(1,Math.min(24,Number(body.endHour??18))),daily:Math.max(1,Math.min(25,Number(body.daily)||5)),next:''}
  assert(seq.startHour<seq.endHour,'Set an end hour later than the start hour.')
  s.sequences.unshift(seq)
  return seq
}))
route('patch','/outreach/:id',({params,body})=>change(s=>{
  const seq=find(s.sequences,params.id)
  if(body.action==='start'){
    assert(body.approved===true && emailConfigured() && inboxConfigured(),'Approve the sequence and connect SMTP and IMAP first.')
    assert(['Draft','Paused'].includes(seq.status) && seq.messages.length<seq.steps.length && !find(s.contacts,seq.contactId).optedOut && find(s.contacts,seq.contactId).email===seq.email,'This sequence cannot be restarted. Check the current contact address.')
    seq.status='Active';seq.next=now()
  } else if(body.action==='pause' && seq.status==='Active'){seq.status='Paused';seq.next=''}
  return seq
}))
route('post','/workflows',({body})=>change(s=>{
  const name=str(body.name,150)
  assert(name,'Name the workflow.')
  const steps=Array.isArray(body.steps)?body.steps.filter(v=>stepKinds.includes(v)).slice(0,22):[]
  const graph=compileGraph(body.graph || linearGraph(steps),stepKinds)
  const old=body.id?s.workflows.find(v=>v.id===body.id):undefined
  const sources=Array.isArray(body.sources)?body.sources.filter(v=>ports.includes(v)||v==='Manual'):[]
  const flow={sources,graph:body.graph?graph:undefined,id:old?.id || newId(),revision:(old?.revision||0)+1,name,steps:graph.nodes.map(n=>n.kind),hours:Math.max(1,Math.min(168,Number(body.hours)||24)),minimum:Math.max(0,Math.min(99,Number(body.minimum)||0)),limit:Math.max(1,Math.min(15,Number(body.limit)||5)),enabled:!!body.enabled,lastRun:old?.lastRun || now()}
  s.workflows=[flow,...s.workflows.filter(v=>v.id!==flow.id)]
  return flow
}))
route('post','/workflows/:id/run',({params})=>runFlow(params.id))
route('patch','/settings',({body})=>change(s=>{
  if(['India','All'].includes(body.scope)) s.settings.scope=body.scope
  if(keepChoices.includes(body.keepDays)){
    s.settings.keepDays=body.keepDays
    tidyJobs(s)
  }
  if(typeof body.usRemote==='boolean'){
    chooseUsRemote(s,body.usRemote)
  }
  if(typeof body.gulfRemote==='boolean')chooseGulfRemote(s,body.gulfRemote)
  if(body.autoApply&&typeof body.autoApply==='object'){
    const {on,limit,minimum,approved}=body.autoApply,old=autoSettings(s.settings)
    assert(on!==true||old.on||approved===true,'Approve automatic applications before you turn them on.')
    s.settings.autoApply={on:typeof on==='boolean'?on:old.on,limit:autoLimits.includes(limit)?limit:old.limit,minimum:autoMinimums.includes(minimum)?minimum:old.minimum}
  }
  for(const field of ['hourlyLists','digest','whatsapp','whatsappActivity']) if(typeof body[field]==='boolean') s.settings[field]=body[field]
  return s.settings
}))
route('post','/whatsapp/digest',({body})=>{
  assert(body.approved===true,'Approve sending a WhatsApp message first.')
  return deliverDigest('whatsapp')
})
route('post','/notices/read',()=>change(s=>{s.notices.forEach(n=>{n.seen=true});return {ok:true}}))
route('post','/reports',({body})=>{
  const item=saveReport(body)
  const {email}=account()
  // Somebody else's report goes to the owner, who can answer by e-mail.
  if(email)asOwner(()=>change(s=>notify(s,'Message from '+email,item.message,'Reports')))
  return item
})
const saveReport=body=>change(s=>{
  const message=str(body.message,3000)
  assert(message,'Write a short description of the issue.')
  const item={id:newId(),message,date:now()}
  s.reports.unshift(item)
  return item
})
route('post','/invites',({body})=>change(s=>{
  const item={id:newId(),name:str(body.name,180),kind:body.kind==='Affiliate'?'Affiliate':'Invite',code:newId().slice(0,8),date:now(),status:'Created'}
  assert(item.name,'Enter an invite or campaign name.')
  s.invites.unshift(item)
  return item
}))
route('get','/checkout',()=>({url:publicUrl(env.WAYPOINT_CHECKOUT_URL || '')}))
route('get','/storage',()=>storageUsage())
route('get','/export',(_req,res)=>{const {masterPdf,chromeProfileTokens,google,people,...state}=read();res.attachment('job-point-workspace.json').json({...state,masterPdf:masterPdf?{name:masterPdf.name}:null})})

function digestText(channel) {
  const s=read()
  const jobs=viewJobs(s).filter(j=>!j.sample && !j.archived && withinWindow(j) && !s.hidden.includes(j.id) && !s.applications.some(a=>a.jobId===j.id)).sort((a,b)=>b.match.score-a.match.score).slice(0,3)
  return 'Job Point · Your job search update\n'+(jobs.length?jobs.map(j=>j.title+' · '+j.company+' · '+j.match.score+'% match\n'+j.url+(channel==='whatsapp' && whatsappInboundReady()?'\nReply QUEUE '+actionCode('QUEUE',j.id):'')).join('\n\n'):'No new live matches in your feed today.')
}
async function deliverDigest(channel) {
  const text=digestText(channel)
  if(channel==='whatsapp') return sendWhatsApp(text,env.WHATSAPP_DIGEST_TEMPLATE || '')
  const {outbound}=await import('./comms.mjs')
  return outbound({to:env.DIGEST_TO,subject:'Job Point · Your top matches',text})
}
let working=false
let lastMail=0
async function tick() {
  if(working) return
  working=true
  try {
    const s=read()
    scheduleBoardSync()
    planListCheck()
    const active=s.sequences.filter(seq=>seq.status==='Active')
    let checkedMail=false
    if(inboxConfigured() && Date.now()-lastMail>3*60000){
      lastMail=Date.now()
      try { await pullInbox(); checkedMail=true } catch(error) { console.error('Mailbox sync:',error.message) }
    }
    if(checkedMail) for(const seq of active) await sendSequence(seq.id).catch(()=>{})
    await sendActivity().catch(error=>console.error('WhatsApp activity:',error.message))
    for(const flow of s.workflows.filter(w=>w.enabled && Date.now()-Date.parse(w.lastRun)>w.hours*3600000)) await runFlow(flow.id).catch(()=>{})
    const tz=env.WAYPOINT_TZ || 'Asia/Kolkata'
    const hour=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',hourCycle:'h23'}).format(new Date())
    const day=new Intl.DateTimeFormat('en-CA',{timeZone:tz,dateStyle:'short'}).format(new Date())
    for(const [channel,on] of [['email',s.settings.digest && emailConfigured() && addressOk(env.DIGEST_TO)],['whatsapp',s.settings.whatsapp && waConfigured()]]){
      if(on && Number(hour)>=18 && s.digests?.[channel]!==day){
        change(d=>{d.digests={...d.digests,[channel]:day}})
        await deliverDigest(channel).catch(error=>change(d=>notify(d,'Digest needs review',error.message,'Integrations')))
      }
    }
  } finally { working=false }
}
app.use('/api',(_req,res)=>res.status(404).json({error:'API route not found.'}))
app.use((error,_req,res,_next)=>{
  if(res.headersSent) return res.end()
  res.status(error.type==='entity.too.large'?413:400).json({error:error.message || 'Something went wrong.'})
})
if(process.argv.includes('--dev')){
  const {createServer}=await import('vite')
  const vite=await createServer({...(env.WAYPOINT_VITE_CACHE?{cacheDir:env.WAYPOINT_VITE_CACHE}:{}),server:{middlewareMode:true,ws:env.WAYPOINT_DISABLE_HMR==='1'?false:undefined}})
  app.use(vite.middlewares)
} else {
  app.use(express.static(resolve('dist')))
  app.get(/.*/,(req,res)=>res.sendFile(resolve('dist/index.html')))
}
const listener=app.listen(port,cloudMode?(env.WAYPOINT_BIND||'127.0.0.1'):'127.0.0.1',error=>{
  if(error){console.error('Job Point could not start:',error.message);process.exitCode=1;return}
  console.log(cloudMode?'Job Point cloud engine is running.':'Job Point is running at http://'+(localHelper?'localhost':'127.0.0.1')+':'+port)
  asOwner(startWhatsAppReceiver)
})
// Old jobs also go when no list is read for a while.
async function sweep(){
  await forEverybody(()=>change(state=>{tidyJobs(state)}))
  for(const step of [forgetOldPages,backUp])try{step()}catch(error){console.error(error.message)}
}
void sweep()
setInterval(()=>void sweep(),60*60000).unref()
const timer=env.WAYPOINT_BACKGROUND_TASKS==='0'?null:setInterval(()=>asOwner(tick).catch(console.error),60000)
timer?.unref()
async function shutdown(){
  clearInterval(timer)
  const timeout=setTimeout(()=>process.exit(0),4000)
  timeout.unref()
  await closeBrowser()?.catch(()=>{})
  listener.close(()=>process.exit(0))
}
process.once('SIGTERM',shutdown)
process.once('SIGINT',shutdown)
