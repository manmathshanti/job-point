import { realOptions } from '../../shared/questions.mjs'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { applicationBrowser } from './browser.mjs'
import { read, change, now, notify } from '../store.mjs'
import { isOwner, mine } from '../person.mjs'
import { match } from '../jobs.mjs'
import { experienceRange } from '../../shared/job-discovery.mjs'
import { applicationPdf } from '../resume.mjs'
import { queue, prepare } from '../applications.mjs'
import { targetForJob, nativeBoard, sameApplication, submissionScopes, targetKey } from './targets.mjs'
import { formVersion } from './forms.mjs'
import { progression, submissionControl, submissionResult, waitForForm } from './runner.mjs'

const running=new Set()
const sessions=new Map()

export const approvedStages=['Queued','Ready to apply','Needs input']
export const note=(app,text)=>app.events.push({date:now(),text})
const digest=input=>createHash('sha256').update(input).digest('hex')
function requireBrowserAutomation(){
  if(!isOwner())throw Error('Connect this board under Boards, or open the posting and apply there.')
  if(process.env.WAYPOINT_BROWSER_ENABLED==='0')throw Error('Auto-apply is unavailable on this cloud engine. Open the original posting in your current browser profile and apply there.')
}
async function getSession(id,target,existingOnly=false){
  const session=sessions.get(id)
  if(session && !session.page.isClosed() && targetKey(session.target)===targetKey(target)){
    return session
  }
  if(existingOnly)throw Error('The Job Point Chrome tab is closed. Reopen the application and review it again.')
  const browser=await applicationBrowser()
  const reusable=browser.pages().find(p=>p.url()==='about:blank' && ![...sessions.values()].some(s=>s.page===p))
  const page=reusable||await browser.newPage()
  const next={page,target,uploaded:false,identified:false}
  sessions.set(id,next)
  page.once('close',()=>{if(sessions.get(id)===next)sessions.delete(id)})
  const response=await page.goto(target.url,{waitUntil:'domcontentloaded',timeout:18000}).catch(()=>null)
  if(response && response.status()>=400 && response.status()!==403 && response.status()!==429) {
    setPortal(id,target,{state:'Unavailable',message:'The original job returned HTTP '+response.status()+'. Confirm the listing is still open.'})
  }
  return next
}
function current(state,id,helper=false){
  const app=state.applications.find(a=>a.id===id)
  const job=state.jobs.find(j=>j.id===app?.jobId)
  const target=targetForJob(job)
  if(!app || !job || !target || job.sample || app.sample)throw Error('This needs a supported live job link.')
  const linkedBoard=connectId[target.provider]
  if(!helper && linkedBoard && state.boardConnections?.[linkedBoard]?.connectionMode==='chrome-profile'){
    throw Error('Open the original posting in the Chrome profile you connected and apply there.')
  }
  const prior=state.applications.find(candidate=>{
    const other=state.jobs.find(j=>j.id===candidate.jobId)
    const otherTarget=targetForJob(other)
    return candidate.id!==id && (!approvedStages.includes(candidate.status) || candidate.portal?.state==='Already applied') &&
      (candidate.portal?.target===targetKey(target) || otherTarget && targetKey(target)===targetKey(otherTarget))
  })
  if(prior)throw Error('A submission or unresolved attempt already exists for this posting.')
  if(job.archived || match(job,state.profile).blocked)throw Error('This posting is closed or excluded from your job search.')
  const resume=state.resumes.find(r=>r.id===app.resumeId)
  return {app,job,target,resume,profile:state.profile,remembered:state.answers||{}}
}
function sealData(item){
  return digest(JSON.stringify([item.job.id,item.job.title,item.target,item.profile,item.resume?.id,item.resume?.text,item.resume?.fileHash,item.app.questions,item.remembered]))
}
async function packet(item,existing){
  if(!nativeBoard(item.target.provider) && (!item.resume || item.resume.sample || !item.resume.text))throw Error('Prepare and review a personal resume for this role first.')
  if(item.profile.demo || !item.profile.name || !item.profile.email)throw Error('Save your personal name and email before preparing a live application.')
  const remembered=Object.entries(item.remembered).map(([label,value])=>({label,value,origin:'Remembered'}))
  return { title:item.job.title, profile:item.profile, answers:[...item.app.questions,...remembered], resume:item.resume && !item.resume.sample ? existing||await applicationPdf(item.resume) : null }
}
export function updateResult(current,target,result){
  const previous=current.portal?.state
  current.portal={provider:target.provider,target:targetKey(target),state:result.state,message:result.message,questions:result.questions||[],confirmResume:!!result.confirmResume,updated:now()}
  if(previous!==result.state || result.state==='Unconfirmed')note(current,target.provider+' · '+result.message)
  return current.portal
}
// Some postings only link to the employer's own application form. Remember that,
// so the feed offers the original page instead of Auto-apply.
export const siteText='This employer takes applications on its own website. Open the original posting to apply there.'
const employerSite=message=>/takes applications on its own website/i.test(message)
function setPortal(id,target,result){
  return change(state=>{
    const app=state.applications.find(a=>a.id===id)
    if(!['Ready for approval','Unconfirmed','Submitted'].includes(result.state)){
      if(approvedStages.includes(app.status))app.status='Needs input'
      if(app.portal?.state!==result.state){
        const job=state.jobs.find(j=>j.id===app.jobId)
        notify(state,'Application needs attention',job?.title+' · '+result.message,'Applications')
      }
    }
    if(result.state==='Ready for approval'&&approvedStages.includes(app.status))app.status='Ready to apply'
    return updateResult(app,target,result)
  })
}
function progress(id,provider,text){
  return change(state=>note(state.applications.find(a=>a.id===id),provider+' · '+text))
}
async function exclusive(id,target,action){
  const key=targetKey(target)
  if(running.has(key) || running.has(id))throw Error('A browser step is already running for this posting.')
  running.add(key);running.add(id)
  try{return await action()}
  finally {running.delete(key);running.delete(id)}
}
function finalize(id,target,result,resume,session){
  return change(state=>{
    const row=state.applications.find(a=>a.id===id)
    // The inbox or a user confirmation may have recorded a later stage while Chrome was open.
    if(result.state==='Submitted'){
      if(row.status==='Unconfirmed' || approvedStages.includes(row.status))row.status='Submitted'
      row.receipt=row.receipt||result.receipt
      if(resume && session.uploaded)row.sentResume={id:resume.id,text:resume.text}
      delete row.attemptResume
      notify(state,'Application submitted',state.jobs.find(j=>j.id===row.jobId)?.title||target.provider,'Applications')
    } else if(['Sign-in needed','Needs input'].includes(result.state) && row.status==='Unconfirmed') {
      // The board showed a follow-up gate before it could accept a submission.
      row.status='Needs input'
      delete row.attemptResume
      notify(state,'Application needs attention',state.jobs.find(j=>j.id===row.jobId)?.title+' · '+result.message,'Applications')
    }
    return updateResult(row,target,result)
  })
}
export async function continueApplication(id,{confirmResume=false,reopen=false}={}) {
  const item=current(read(),id)
  if(!approvedStages.includes(item.app.status))throw Error('This application has already advanced. Check its activity or confirm it from the employer’s receipt.')
  return exclusive(id,item.target,async()=>{
    const checkedPacket=await packet(item,sessions.get(id)?.resumeStamp===digest((item.resume?.fileHash||'')+'\n'+(item.resume?.text||''))?sessions.get(id)?.packet?.resume:null)
    const session=await getSession(id,item.target)
    const seal=sealData(item)
    const resumeStamp=item.resume&&digest((item.resume.fileHash||'')+'\n'+item.resume.text)
    if(session.resumeStamp!==resumeStamp){
      if(session.uploaded || session.reviewedFile){
        session.uploaded=false
        session.reviewedFile=false
        setPortal(id,item.target,{state:'Resume changed',message:'Your resume changed after this form was opened. Replace the file in Chrome with the current version before continuing.',confirmResume:true})
        if(!confirmResume)return {portal:read().applications.find(a=>a.id===id).portal}
      }
      session.resumeStamp=resumeStamp
    }
    if(confirmResume && ['Resume review','Resume changed'].includes(read().applications.find(a=>a.id===id).portal?.state))session.reviewedFile=true
    session.packet=checkedPacket
    session.approval=null
    if(reopen){
      session.uploaded=false;session.reviewedFile=false;session.identified=false
      await session.page.goto(item.target.url,{waitUntil:'domcontentloaded',timeout:18000}).catch(()=>{})
    }
    if(!sameApplication(item.target,session.page.url())){
      return {portal:setPortal(id,item.target,{state:'Review in Chrome',message:'Chrome left the selected employer posting. Complete sign-in or return to the original posting before continuing.'})}
    }
    let result
    try {
      const heading=session.page.getByRole('heading',{name:item.job.title,exact:true})
      const gate=session.page.locator('input[type=password],input[autocomplete=one-time-code],iframe[title*=challenge i]').filter({visible:true})
      await heading.or(gate).first().waitFor({state:'visible',timeout:10000}).catch(()=>{})
      result=await progression(session.page,item.target,session.packet,session,text=>progress(id,item.target.provider,text))
    } catch (error) {
      return {portal:setPortal(id,item.target,{state:'Review in Chrome',message:session.page.isClosed()?'The Job Point Chrome tab closed. Reopen the application to continue.':'The form changed or did not respond to the last safe step. Review the current page in Chrome and continue.'})}
    }
    if(result.state==='Ready for approval'){
      const value=randomBytes(24).toString('base64url')
      session.approval={value,version:digest(formVersion(result.form)),action:result.action,seal,expires:Date.now()+10*60000}
      return {portal:setPortal(id,item.target,result),approval:value,action:result.action}
    }
    if(result.state==='Receipt found'){
      return {portal:setPortal(id,item.target,{state:'Review in Chrome',message:'A receipt is visible in Chrome. Record its confirmation in Applications.'})}
    }
    return {portal:setPortal(id,item.target,result)}
  })
}
export async function submitApplication(id,approval){
  const item=current(read(),id)
  return exclusive(id,item.target,async()=>{
    const session=await getSession(id,item.target,true)
    const grant=session.approval
    const received=Buffer.from(String(approval||''))
    const expected=Buffer.from(grant?.value||'')
    if(!grant || received.length!==expected.length || !timingSafeEqual(received,expected) || grant.expires<Date.now()){
      throw Error('The approval expired or was already used. Review the current browser form again.')
    }
    const form=await waitForForm(session.page)
    if(grant.seal!==sealData(item) || grant.version!==digest(formVersion(form)) || !sameApplication(item.target,session.page.url())){
      session.approval=null
      throw Error('The application changed since review. Run the preparation step again to review the updated form.')
    }
    const control=await submissionControl(session.page,item.target,session.packet,grant.action,form)
    if(!control || !(await control.isEnabled()))throw Error('The employer submit control is unavailable. Review the form in Chrome.')
    session.approval=null
    await control.click({trial:true,timeout:4400}).catch(()=>{throw Error('The employer submit button is blocked. Review the current page in Chrome and prepare it again.')})
    if(!sameApplication(item.target,session.page.url()) || digest(formVersion(await waitForForm(session.page)))!==grant.version)
      throw Error('The application changed just before submitting. Prepare it again.')
    // Reserve the attempt first. A browser crash or timeout after this point is an unknown result.
    change(state=>{
      const latest=current(state,id)
      if(!approvedStages.includes(latest.app.status) || sealData(latest)!==grant.seal)throw Error('The application changed. Review it before submitting.')
      latest.app.status='Unconfirmed'
      if(latest.resume && session.uploaded)latest.app.attemptResume={id:latest.resume.id,text:latest.resume.text}
      updateResult(latest.app,item.target,{state:'Unconfirmed',message:'Submission started. Waiting for portal confirmation.'})
    })
    try { await control.click({timeout:4300}) }
    catch {
      return {portal:finalize(id,item.target,{state:'Unconfirmed',message:'Chrome did not report a reliable submission result. Check the employer portal before retrying.'},item.resume,session)}
    }
    let result
    try { result=await submissionResult(session.page,item.target,form,grant.action) }
    catch { result={state:'Unconfirmed',message:'Job Point lost the result after submitting. Check the employer portal before retrying.'} }
    return {portal:finalize(id,item.target,result,item.resume,session)}
  })
}
export async function focusApplication(id){
  const {target}=current(read(),id)
  await getSession(id,target,true)
  return {focused:true}
}
export function applicationBrowserPage(id){
  if(running.has(id))throw Error('Wait for the current application step to finish.')
  const session=sessions.get(id)
  if(!session||session.page.isClosed())throw Error('Open the application form from Job Point first.')
  return session.page
}

export async function autoApply(id,{confirmResume=false}={}){
  requireBrowserAutomation()
  // A native Apply button may open screening questions before any submission.
  // Continue only after the portal explicitly confirms that intermediate step.
  for(let step=0;step<5;step++){
    const prepared=await continueApplication(id,{confirmResume})
    if(!prepared.approval)return prepared
    const result=await submitApplication(id,prepared.approval)
    if(!['naukri-apply','board-apply'].includes(prepared.action)||result.portal.state!=='Needs input')return result
    progress(id,result.portal.provider,'Screening questions opened. Checking saved profile and answers.')
  }
  const {target}=current(read(),id)
  return {portal:setPortal(id,target,{state:'Needs input',message:'The portal opened several screening steps. Review the current form and continue.'})}
}

const connectId={'Naukri':'naukri','Foundit':'foundit','Instahyre':'instahyre','Hirist':'hirist','IIM Jobs':'iimjobs'}
function connectionRequired(state,app,target){
  const board=connectId[target.provider]
  if(!board)return null
  const connection=state.boardConnections?.[board]
  if(connection?.status==='connected'&&connection.connectionMode!=='chrome-profile')return null
  if(connection?.status==='connected'&&connection.connectionMode==='chrome-profile'){
    const portal=setPortal(app.id,target,{state:'Apply on job board',message:'Job Point Helper will apply from your connected Chrome profile; the cloud engine cannot use that profile’s login.'})
    return {appId:app.id,next:'site',url:target.url,state:portal.state,message:portal.message}
  }
  const message='Connect '+target.provider+' directly to Job Point to finish this application.'
  const portal=setPortal(app.id,target,{state:'Connection needed',message})
  return {appId:app.id,next:'connect',board,state:portal.state,message:portal.message}
}
const starting=new Set()
// Reserve a posting across tabs and restarts before letting Chrome click Apply.
// A lost result must remain reviewable, never eligible for an automatic retry.
function beginHelperAttempt(id,board,auto){
  return change(state=>{
    const {app,target}=current(state,id,true)
    if(!approvedStages.includes(app.status)||app.portal?.state==='Already applied')throw Error('Review the previous application first.')
    const attempt=randomBytes(16).toString('hex')
    app.helperAttempt=digest(attempt)
    delete app.settledAttempt
    if(auto){
      app.autoAt=now()
      note(app,'Auto-apply chose this job')
    }
    app.status='Unconfirmed'
    updateResult(app,target,{state:'Unconfirmed',message:'Waiting for a receipt from '+target.provider+'. If interrupted, check the board before retrying.'})
    return {appId:id,board,attempt,next:'helper',url:target.url}
  })
}
// A question from a board. Older Helpers send only its text.
function boardQuestion(raw){
  const item=raw&&typeof raw==='object'?raw:{label:raw}
  const label=String(item.label||'').trim().slice(0,500)
  const options=Array.isArray(item.options)?[...new Set(realOptions(item.options).map(option=>String(option).trim().slice(0,300)).filter(Boolean))].slice(0,80):[]
  const limit=Math.floor(Number(item.limit))
  return {label,...(options.length?{options,multiple:item.multiple===true}:{}),...(item.number===true?{number:true}:{}),
    ...(limit>0&&limit<=5000?{limit}:{}),...(item.hint?{hint:String(item.hint).slice(0,60)}:{})}
}
// Some lists leave out the employer or the experience. The Helper reads them
// from the posting, and they never replace something that is already known.
function learnFromPosting(job,listing){
  const company=String(listing?.company||'').trim().slice(0,130),years=String(listing?.years||'').trim().slice(0,100)
  if(company&&(!job.company||job.company==='Company not listed'))job.company=company
  if(!job.years&&experienceRange(years))Object.assign(job,{years,experienceBasis:'listing'})
}
export function finishHelperAttempt(id,result){
  return change(state=>{
    const app=state.applications.find(item=>item.id===id)
    // The same result can arrive twice when the first answer was lost.
    if(app?.settledAttempt&&app.settledAttempt===digest(String(result.attempt)))
      return {appId:id,state:app.portal?.state||app.status,message:app.portal?.message||'',questions:app.portal?.questions||[]}
    if(!app||app.status!=='Unconfirmed'||!app.helperAttempt||app.helperAttempt!==digest(String(result.attempt)))throw Error('This attempt is no longer active. Check application history.')
    const target=targetForJob(state.jobs.find(job=>job.id===app.jobId))
    if(!target||app.portal?.target!==targetKey(target))throw Error('This job link has changed. Check application history.')
    learnFromPosting(state.jobs.find(job=>job.id===app.jobId),result.listing)
    const receipt=String(result.receipt||'').trim().slice(0,500)
    const status=result.state==='Submitted'&&receipt?'Submitted':
      ['Needs input','Unavailable'].includes(result.state)?'Needs input':'Unconfirmed'
    const message=String(result.message||'Check the board for confirmation before retrying.').slice(0,1000)
    const asked=new Map()
    if(status==='Needs input'&&Array.isArray(result.questions))for(const raw of result.questions){
      const item=boardQuestion(raw)
      if(item.label&&!asked.has(item.label)&&asked.size<20)asked.set(item.label,item)
    }
    const questions=[...asked.keys()]
    for(const item of asked.values()){
      const index=app.questions.findIndex(previous=>previous.label===item.label)
      const next={id:app.questions[index]?.id||crypto.randomUUID(),...item,value:'',origin:'Needs input',required:true}
      if(index<0)app.questions.push(next)
      else app.questions[index]=next
    }
    if(employerSite(message))state.jobs.find(job=>job.id===app.jobId).external=true
    app.settledAttempt=app.helperAttempt
    delete app.helperAttempt
    app.status=status
    // Older Helpers do not say whether they clicked, so assume that they did.
    if(status==='Unconfirmed'&&result.clicked!==false)app.clickedAt=now()
    else delete app.clickedAt
    if(status==='Submitted')app.receipt=receipt
    // Nobody was watching this one.
    if(app.autoAt&&status==='Submitted')notify(state,'Auto-apply sent an application',state.jobs.find(job=>job.id===app.jobId).title+' · '+target.provider,'Applications')
    const portal=updateResult(app,target,{state:result.state==='Unavailable'?'Unavailable':status,message,questions})
    return {appId:id,state:portal.state,message,questions}
  })
}
// The Helper read the exact posting again without applying. The status that the
// board shows there settles what an unclear attempt could not.
export function recordBoardCheck(id,result){
  return change(state=>{
    const app=state.applications.find(item=>item.id===id)
    const target=targetForJob(state.jobs.find(job=>job.id===app?.jobId))
    if(!app||!target)throw Error('This needs a supported live job link.')
    if(!['Unconfirmed',...approvedStages].includes(app.status))throw Error('This application has already advanced.')
    if(app.helperAttempt&&Date.now()-(Date.parse(app.portal?.updated)||0)<5*60000)throw Error('An application for this job may still be running. Check again in a few minutes.')
    learnFromPosting(state.jobs.find(job=>job.id===app.jobId),result.listing)
    const receipt=String(result.receipt||'').trim().slice(0,500)
    const message=String(result.message||'').trim().slice(0,1000)
    if(result.state==='Submitted'&&receipt){
      delete app.helperAttempt
      app.status='Submitted'
      app.receipt=app.receipt||receipt
      updateResult(app,target,{state:'Submitted',message:target.provider+' shows this job as applied.'})
    }else if(result.state==='Ready'&&app.status==='Unconfirmed'&&Date.now()-(Date.parse(app.clickedAt)||0)<10*60000){
      // Applying again too early could send the same application twice.
      note(app,target.provider+' · '+target.provider+' still offers Apply. It can take a few minutes to show a new application, so this proves nothing yet.')
    }else if(result.state==='Ready'){
      delete app.clickedAt
      delete app.helperAttempt
      if(app.status==='Unconfirmed')app.status='Needs input'
      delete state.jobs.find(job=>job.id===app.jobId).external
      updateResult(app,target,{state:'Needs input',message:target.provider+' still offers Apply for this job, so it has no application from you. You can try again.'})
    }else if(employerSite(message)&&app.status!=='Unconfirmed'){
      state.jobs.find(job=>job.id===app.jobId).external=true
      if(app.portal?.state==='Needs input')note(app,target.provider+' · '+siteText)
      updateResult(app,target,{state:'Needs input',message:siteText})
    }else if(result.state==='Unavailable'&&app.status!=='Unconfirmed')updateResult(app,target,{state:'Unavailable',message:message||'This posting is closed.'})
    else note(app,target.provider+' · Checked the posting. '+(message||'It did not show an application status.'))
    return {appId:id,state:app.portal?.state||app.status,status:app.status,message:app.events.at(-1)?.text||message}
  })
}
export async function startJobApplication(jobId,{helper=false,protocol,auto=false}={}){
  // Two people can apply to the same job at the same time.
  const own=mine(jobId)
  if(starting.has(own))throw Error('This application is already opening.')
  starting.add(own)
  try {
    const state=read()
    const job=state.jobs.find(row=>row.id===jobId)
    const target=targetForJob(job)
    if(!job||!target||job.sample||job.archived||state.hidden.includes(jobId)||match(job,state.profile).blocked)throw Error('This posting is unavailable. It may be closed or hidden.')
    const linkedBoard=connectId[target.provider]
    const helperConnected=helper&&linkedBoard&&state.boardConnections?.[linkedBoard]?.status==='connected'&&state.boardConnections[linkedBoard]?.connectionMode==='chrome-profile'
    if(helper&&protocol===2&&!helperConnected)throw Error('Connect this board with Job Point Helper in the current Chrome profile.')
    if(auto&&!(helperConnected&&protocol===2))throw Error('Auto-apply needs a board that is connected with Job Point Helper.')
    if(!helperConnected)requireBrowserAutomation()
    const app=queue(jobId)
    if(!approvedStages.includes(app.status)||['Already applied','Unconfirmed','Submitted'].includes(app.portal?.state))return {appId:app.id,state:app.status,message:'Open the existing application.'}
    if(state.profile.demo||!state.profile.name||!state.profile.email){
      setPortal(app.id,target,{state:'Needs input',message:'Save your name and email in your profile to continue this application.'})
      return {appId:app.id,next:'profile'}
    }
    if(helperConnected&&protocol===2)return beginHelperAttempt(app.id,linkedBoard,auto)
    const blocked=connectionRequired(state,app,target)
    if(blocked)return blocked
    if(!nativeBoard(target.provider)&&!app.resumeId){
      if(!state.masterPdf&&!state.profile.resume?.trim()){
        setPortal(app.id,target,{state:'Needs input',message:'Upload your resume to continue this application.'})
        return {appId:app.id,next:'profile'}
      }
      await prepare(app.id,false,Boolean(state.masterPdf))
    }
    try{
      const {portal}=await autoApply(app.id)
      return {appId:app.id,state:portal.state,message:portal.message}
    }catch(error){
      const latest=read().applications.find(row=>row.id===app.id)
      if(latest.status!=='Unconfirmed'&&approvedStages.includes(latest.status))setPortal(app.id,target,{state:'Needs input',message:error.message})
      throw error
    }
  }finally{starting.delete(own)}
}
let runningBatch=false
export async function applySelected(jobIds){
  requireBrowserAutomation()
  if(runningBatch)throw Error('An approved batch is already running.')
  const ids=Array.isArray(jobIds)?[...new Set(jobIds)]:[]
  if(!ids.length || ids.length>5)throw Error('Choose one to five jobs for this batch.')
  const state=read()
  if(state.profile.demo || !state.profile.name || !state.profile.email)throw Error('Save your personal name and email before applying.')
  const jobs=ids.map(id=>{
    const job=state.jobs.find(item=>item.id===id)
    const target=targetForJob(job)
    if(!job || !target || job.sample || job.archived || state.hidden.includes(id) || match(job,state.profile).blocked)throw Error('Job Point cannot apply to one of the selected jobs. It may be closed or hidden.')
    return {job,target,score:match(job,state.profile).score}
  }).sort((a,b)=>b.score-a.score)
  runningBatch=true
  try{
    const results=[]
    for(const {job,target} of jobs){
      let app
      try {
        app=queue(job.id)
        if(!approvedStages.includes(app.status) || ['Already applied','Unconfirmed','Submitted'].includes(app.portal?.state))throw Error('This application already has a submission or an attempt to review.')
        const blocked=connectionRequired(read(),app,target)
        if(blocked){results.push({jobId:job.id,...blocked});continue}
        current(read(),app.id)
        if(!nativeBoard(target.provider) && !app.resumeId){
          if(!state.masterPdf&&!state.profile.resume?.trim())throw Error('Upload your master resume before applying to '+target.provider+'.')
          await prepare(app.id,false,Boolean(state.masterPdf))
        }
        const {portal}=await autoApply(app.id)
        results.push({jobId:job.id,appId:app.id,state:portal.state,message:portal.message})
      } catch (error) {
        const latest=read().applications.find(row=>row.id===app?.id)
        if(latest&&approvedStages.includes(latest.status)&&!['Already applied','Unconfirmed','Submitted'].includes(latest.portal?.state))setPortal(app.id,target,{state:'Needs input',message:error.message})
        results.push({jobId:job.id,appId:app?.id,state:latest?.status==='Unconfirmed'?'Unconfirmed':'Needs review',message:error.message})
      }
    }
    return {results}
  } finally {runningBatch=false}
}
