import React,{useEffect,useState} from 'react'
import { ArrowUpRight, Check, CheckCircle2, CircleHelp, FileText, Link2, Play, RotateCw, Send, Sparkles } from 'lucide-react'
import { api, Button, clock, Field, Hint, Modal, Panel } from './ui'
import { RemoteBrowser } from './remote-browser'
import { checkApplication, checkTime, currentPortal } from './helper'
import { ApplyOnSite } from './applied'
import { realOptions } from '../shared/questions.mjs'

// The saved states, said the way a person would.
const stateNames={'Submitted':'Application sent','Unconfirmed':'Job Point is not sure this was sent','Needs input':'Job Point needs your help','Connection needed':'Connect your account first','Sign-in needed':'Sign in to continue','Unavailable':'This job is closed','Review in Chrome':'Check the form in Chrome','Resume review':'Check your resume','Resume changed':'Your resume changed','Apply on job board':'Apply on the job board','Already applied':'You already applied','Blocked':'The website stopped this attempt'}
const stateTone=state=>state==='Submitted'||state==='Already applied'?' good':state==='Unconfirmed'||state==='Blocked'?' unconfirmed':''
function StateBanner({state,title,children}){
  const Icon=state==='Submitted'?CheckCircle2:state==='Unconfirmed'?CircleHelp:Link2
  return <div className={'browser-apply-banner'+stateTone(state)}><span className="browser-apply-icon"><Icon size={22}/></span><div><strong>{title||stateNames[state]||state}</strong><p>{children}</p></div></div>
}
// The board's own answer choices, so that an answer always fits its form.
export function QuestionField({item,value,onChange}){
  const options=realOptions(item.options)
  if(options.length&&item.multiple){
    const chosen=value.split('\n').filter(Boolean)
    return <fieldset className="question-choices"><legend>{item.label}</legend>{options.map(option=><label className="check" key={option}>
      <input type="checkbox" checked={chosen.includes(option)} onChange={event=>onChange(options.filter(name=>name===option?event.target.checked:chosen.includes(name)).join('\n'))}/> {option}</label>)}</fieldset>
  }
  if(options.length)return <Field label={item.label} as="select" required value={value} onChange={event=>onChange(event.target.value)}>
    <option value="">Choose an answer</option>{options.map(option=><option key={option}>{option}</option>)}</Field>
  if(item.number)return <Field label={item.label} type="number" min="0" step="any" required value={value} onChange={event=>onChange(event.target.value)}/>
  return <Field label={item.label} as="textarea" rows="2" required maxLength={item.limit||1500} placeholder={item.hint} value={value} onChange={event=>onChange(event.target.value)}/>
}

export function BrowserApplication({app,job,data,reload,run,pending,go,toast,applying,applyJobs,checkingId}){
  const [approval,setApproval]=useState(null)
  const [review,setReview]=useState(false)
  const [confirmed,setConfirmed]=useState(false)
  const [confirmResume,setConfirmResume]=useState(false)
  const [resolution,setResolution]=useState(null)
  const [activity,setActivity]=useState([])
  const [answerDrafts,setAnswerDrafts]=useState({})
  const [remote,setRemote]=useState(false)
  const [asked,setChecking]=useState(false)
  const checking=asked||checkingId===app.id
  const [saving,setSaving]=useState(false)
  const tracking=['browser-continue','browser-submit','browser-auto'].includes(pending)
  useEffect(()=>{
    if(!tracking)return
    let active=true
    const update=()=>api('/applications/'+app.id+'/browser/activity').then(result=>{if(active)setActivity(result.events)}).catch(()=>{})
    update()
    const timer=setInterval(update,1200)
    return ()=>{active=false;clearInterval(timer);setActivity([])}
  },[app.id,tracking])
  useEffect(()=>{setApproval(null);setReview(false);setConfirmed(false);setConfirmResume(false);setResolution(null)},[app.id,app.resumeId])
  if(!job.browserApply)return null
  const portal=currentPortal(data,app,job)
  const state=['Unconfirmed','Submitted'].includes(app.status)?app.status:portal?.state||''
  const eligible=['Queued','Ready to apply','Needs input'].includes(app.status)
  const provider=job.browserApply
  const board=data.boards?.find(board=>board.name===provider)
  async function applyWithHelper(answerOverrides={}){
    const [outcome]=await applyJobs([job],answerOverrides)||[]
    if(outcome?.next==='profile')go('profile',{application:app.id})
  }
  async function checkBoard(){
    setChecking(true)
    try{
      const result=await checkApplication(data,app,job)
      toast(result.message)
      await reload()
    }catch(error){toast(error.message,true)}
    finally{setChecking(false)}
  }
  const unanswered=(eligible?app.questions||[]:[]).filter(item=>item.required&&!item.value)
  const helperMessage=app.portal&&!portal?'':[...(app.events||[])].reverse().find(item=>String(item.text||'').startsWith(provider+' · '))?.text.slice(provider.length+3)||''
  async function saveAnswersAndContinue(event){
    event.preventDefault()
    const answers={}
    for(const item of unanswered){
      const value=(answerDrafts[item.label]||'').trim()
      if(!value){toast('Answer each required question to continue.',true);return}
      answers[item.label]=value
    }
    setSaving(true)
    try{
      for(const item of unanswered)await api('/applications/'+app.id+'/questions','POST',{questionId:item.id,label:item.label,value:answers[item.label],remember:true})
      setAnswerDrafts({})
    }catch(error){toast(error.message,true);await reload();return}
    finally{setSaving(false)}
    await applyWithHelper(answers)
  }
  const nextTime=state==='Unconfirmed'?checkTime(data,app,job):null
  const iApplied=<Button tone={app.opened?'primary':''} icon={Check} loading={pending==='applied'} disabled={Boolean(applying)} onClick={()=>run('applied','/applications/applied','POST',{applicationId:app.id},'Saved as sent')}>{job.external?'I applied there':'I already applied'}</Button>
  const resolutionModal=resolution&&<Modal title="You checked and it was not sent?" close={()=>setResolution(null)}>
    <p>Look at your applications on the job board and in your email. If you find it there, set its status to “Sent” under Activity instead.</p>
    <form className="stack" onSubmit={async e=>{e.preventDefault();const result=await run('resolution','/applications/'+app.id+'/resolve-attempt','POST',resolution,'Application reopened for review');if(result)setResolution(null)}}>
      <Field label="What did the job board show?" required minLength={8} value={resolution.explanation} onChange={e=>setResolution(v=>({...v,explanation:e.target.value}))}/>
      <label className="check"><input type="checkbox" checked={resolution.checked} onChange={e=>setResolution(v=>({...v,checked:e.target.checked}))}/> I checked and this application is not there</label>
      <Button type="submit" tone="primary" disabled={!resolution.checked||resolution.explanation.trim().length<8} loading={pending==='resolution'}>Let me apply again</Button>
    </form>
  </Modal>
  if(board?.connectionMode==='chrome-profile'&&board.status==='connected')return <Panel className="apply-panel" title={state==='Submitted'?'All done':job.external?'Apply on the employer’s website':unanswered.length?'Answer these to finish':'Next step'} detail={state==='Submitted'?undefined:job.external?undefined:'Job Point applies through your '+provider+' account.'}>
    {job.external&&!['Submitted','Unconfirmed','Unavailable','Already applied'].includes(state)?<p className="apply-description">This employer takes applications on its own website. {app.opened?'You opened it from here. If you finished the form, say so and Job Point keeps track of it.':'Open the job and apply there. Then come back and tell Job Point, so it can keep track.'}</p>:state?!unanswered.length&&<StateBanner state={state} title={state==='Unconfirmed'&&checking?'Job Point is looking on '+provider:''}>{state==='Unconfirmed'&&checking?'It opens the job in a background tab and reads whether '+provider+' has your application.':state==='Unconfirmed'?(helperMessage||portal?.message||'Check your applications on '+provider+' before trying again.'):portal?.message||helperMessage||provider+' is connected.'}</StateBanner>:!unanswered.length&&!job.external&&<p className="apply-description">Job Point opens the job in a background tab, fills in your details and sends it. If the form asks something new, it stops and asks you here.</p>}
    {state==='Unconfirmed'&&!checking&&<Hint>It may already have been sent, so do not apply again yet. {nextTime?'Job Point looks on '+provider+' again by itself '+(nextTime>Date.now()+60000?'at '+clock(nextTime):'in a moment')+', while this website is open. You can also check now.':'Look at your applications on '+provider+' or in your email.'}</Hint>}
    {unanswered.length>0&&<form className="stack helper-questions" onSubmit={saveAnswersAndContinue}>
      <p>Nothing has been sent yet. Job Point remembers your answers for the next job that asks the same.</p>
      {unanswered.map(item=><QuestionField key={item.id} item={item} value={answerDrafts[item.label]??''} onChange={answer=>setAnswerDrafts(value=>({...value,[item.label]:answer}))}/>)}
      <Button tone="primary" icon={Send} loading={saving||applying?.id===job.id} disabled={saving||Boolean(applying)||Boolean(pending)} type="submit">Save answers and continue applying</Button>
    </form>}
    {!state&&helperMessage&&!unanswered.length&&!job.external&&<Hint>{helperMessage}</Hint>}
    <div className="button-row">{eligible&&job.external&&!['Unavailable','Already applied'].includes(state)&&<>{app.opened&&iApplied}<ApplyOnSite job={job} reload={reload} className={'button'+(app.opened?'':' primary')}/>{!app.opened&&iApplied}</>}{eligible&&state!=='Unconfirmed'&&!['Submitted','Unavailable','Already applied'].includes(state)&&!unanswered.length&&!job.external&&<Button tone="primary" icon={Send} loading={applying?.id===job.id} disabled={Boolean(applying)||Boolean(pending)} onClick={()=>applyWithHelper()}>{state?'Try again':'Apply for me'}</Button>}
      {state&&state!=='Submitted'&&<Button tone={state==='Unconfirmed'?'primary':undefined} icon={RotateCw} loading={checking} disabled={Boolean(applying)||Boolean(pending)} onClick={checkBoard}>Check on {provider}</Button>}
      {state==='Unconfirmed'&&<Button onClick={()=>setResolution({checked:false,explanation:''})}>It was not sent</Button>}
      <Button icon={Link2} onClick={async()=>{try{await navigator.clipboard.writeText(job.url);toast('Job link copied')}catch{toast('Could not copy the link',true)}}}>Copy job link</Button></div>
    {resolutionModal}
  </Panel>
  if(job.manualApply)return <Panel className="apply-panel" title={state==='Submitted'?'All done':'Apply on '+provider} detail={state?undefined:'Use the account you are signed in to.'}>
    {state?<StateBanner state={state}>{portal?.message||helperMessage||'Look at the employer’s page for the latest status.'}</StateBanner>:<p>Open the job and apply there. Opening it does not send anything.</p>}
    {state==='Unconfirmed'&&<Hint>It may already have been sent. Look at your applications on {provider} or in your email before you apply again.</Hint>}
    <div className="button-row">{!['Submitted','Unconfirmed'].includes(state)&&<>{eligible&&app.opened&&iApplied}<ApplyOnSite job={job} reload={reload} className={'button'+(app.opened?'':' primary')}>Open the job</ApplyOnSite>{eligible&&!app.opened&&iApplied}</>}{state==='Unconfirmed'&&<Button onClick={()=>setResolution({checked:false,explanation:''})}>It was not sent</Button>}<Button icon={Link2} onClick={async()=>{try{await navigator.clipboard.writeText(job.url);toast('Job link copied')}catch{toast('Could not copy the link',true)}}}>Copy job link</Button></div>
    {resolutionModal}
  </Panel>
  const needsResume=!board && !app.resumeId
  const needsProfile=data.profile.demo || !data.profile.name || !data.profile.email
  const base='/applications/'+app.id+'/browser/'
  const busy=['browser-continue','browser-submit','browser-focus','browser-auto'].includes(pending)
  const resume=data.resumes.find(r=>r.id===app.resumeId)
  function showIfUserInput(result){
    if(data.embeddedBrowser&&result?.portal&&['Sign-in needed','Needs input','Review in Chrome','Resume review','Resume changed','Blocked'].includes(result.portal.state))setRemote(true)
  }
  async function start({reopen=false}={}){
    setApproval(null)
    const result=await run('browser-continue',base+'continue','POST',{confirmResume,reopen})
    if(result?.approval)setApproval({value:result.approval,action:result.action})
    if(result?.portal?.state!=='Resume review' && result?.portal?.state!=='Resume changed')setConfirmResume(false)
    showIfUserInput(result)
  }
  async function submit(){
    const value=approval?.value
    const automatic=review==='auto'
    setReview(false)
    setApproval(null)
    setConfirmed(false)
    if(!value&&!automatic)return
    const result=await run(automatic?'browser-auto':'browser-submit',base+(automatic?'auto':'submit'),'POST',automatic?{approved:true}:{approval:value},r=>r.portal.state==='Submitted'?'Employer confirmed the application':r.portal.message)
    showIfUserInput(result)
  }
  async function resumeAuto(){
    const result=await run('browser-auto',base+'auto','POST',{approved:true,confirmResume},r=>r.portal.state==='Submitted'?'Employer confirmed the application':r.portal.message)
    showIfUserInput(result)
  }
  async function finishRemote(){
    setRemote(false)
    if(eligible)await start()
  }
  const ready=!needsResume&&!needsProfile
  const verifyBoard=board && board.status!=='connected'
  const waitingConnection=state==='Connection needed'
  const firstRun=!state||waitingConnection
  return <Panel className="apply-panel" title={state==='Submitted'?'All done':'Next step'} detail={state==='Submitted'?undefined:'Apply on '+provider}>
    {state?<StateBanner state={state}>{portal?.message}</StateBanner>:<p className="apply-description">{board?'Job Point uses your '+provider+' account and the profile saved there.':'Job Point opens the employer’s form and fills it in from your resume and profile.'}</p>}
    {tracking&&<div className="apply-activity" aria-live="polite"><strong>What Job Point is doing</strong>{activity.length?<ul>{activity.map((event,index)=><li key={event.date+index}>{event.text}</li>)}</ul>:<p>Opening the application browser…</p>}</div>}
    {portal?.questions?.length>0&&<ul className="apply-question-list">{portal.questions.map(q=><li key={q}><button className="text-button" onClick={()=>go('applications',{id:app.id,view:'questions',question:q})}>{q}</button></li>)}</ul>}
    {portal?.confirmResume&&eligible&&<label className="check"><input type="checkbox" checked={confirmResume} onChange={e=>setConfirmResume(e.target.checked)}/> I checked the resume on the employer form</label>}
    {needsResume&&eligible&&!needsProfile&&<Hint>{data.profile.resume?'Choose the original PDF or prepare a tailored resume.':'Add your resume before you apply here.'}</Hint>}
    {needsProfile&&eligible&&<Hint>Add your name and email before applying. {board?'':'You can upload your resume at the same time.'}</Hint>}
    <div className="button-row browser-apply-actions">
      {eligible&&(needsProfile||needsResume&&!data.profile.resume)&&<Button tone="primary" onClick={()=>go('profile',{application:app.id})}>{needsProfile?'Set up profile':'Upload resume'}</Button>}
      {eligible&&needsResume&&!needsProfile&&data.masterPdf&&<Button tone="primary" icon={FileText} loading={pending==='prepare-original'} onClick={()=>run('prepare-original','/applications/'+app.id+'/prepare','POST',{original:true},'Original PDF selected')}>Use original PDF</Button>}
      {eligible&&needsResume&&!needsProfile&&!!data.profile.resume&&<Button tone={data.masterPdf?'':'primary'} icon={Sparkles} loading={pending==='prepare'} onClick={()=>run('prepare','/applications/'+app.id+'/prepare','POST',{ai:true},'Resume prepared')}>Prepare tailored resume</Button>}
      {eligible&&!needsProfile&&board&&(verifyBoard||state==='Sign-in needed')&&<Button tone={verifyBoard?'primary':''} icon={Link2} onClick={()=>go('connect',{board:board.id,application:app.id})}>{verifyBoard?'Connect ':'Reconnect '}{provider}</Button>}
      {eligible&&ready&&!verifyBoard&&!approval&&firstRun&&<Button tone="primary" icon={Send} disabled={busy} loading={pending==='browser-auto'} onClick={resumeAuto}>Apply for me</Button>}
      {eligible&&ready&&!verifyBoard&&<Button tone={!firstRun&&!approval&&!['Sign-in needed','Needs input','Resume review','Resume changed'].includes(state)?'primary':''} icon={firstRun?Play:RotateCw} disabled={busy||portal?.confirmResume&&!confirmResume} loading={pending==='browser-continue'} onClick={()=>start()}>{firstRun?'Review form first':data.cloud?'Continue application':'Continue in Chrome'}</Button>}
      {eligible&&ready&&!verifyBoard&&['Sign-in needed','Needs input','Resume review','Resume changed'].includes(state)&&<Button tone="primary" icon={Send} disabled={busy||portal?.confirmResume&&!confirmResume} loading={pending==='browser-auto'} onClick={resumeAuto}>Continue for me</Button>}
      {approval&&eligible&&<Button tone="primary" icon={Send} disabled={busy} onClick={()=>{setReview(true);setConfirmed(false)}}>Review and send</Button>}
      {state&&state!=='Submitted'&&!waitingConnection&&<Button icon={ArrowUpRight} disabled={busy} onClick={async()=>{const result=await run('browser-focus',base+'focus','POST',{});if(data.embeddedBrowser&&result)setRemote(true)}}>{data.embeddedBrowser?'Open application browser':'Show Chrome window'}</Button>}
      {app.status==='Unconfirmed'&&<Button onClick={()=>setResolution({checked:false,explanation:''})}>It was not sent</Button>}
      {eligible&&state==='Review in Chrome'&&<Button icon={RotateCw} disabled={busy} onClick={()=>start({reopen:true})}>Reopen original job</Button>}
    </div>
    {remote&&<RemoteBrowser kind="application" id={app.id} title={job.title} close={()=>setRemote(false)} finish={finishRemote}/>}
    {resolutionModal}
    {review&&(approval||review==='auto')&&<Modal title={review==='auto'?'Apply to this job?':'Send this application?'} close={()=>setReview(false)}>
      <div className="submission-review"><div><span>Job</span><strong>{job.title}</strong></div><div><span>Employer</span><strong>{job.company}</strong></div><div><span>Website</span><strong>{provider}</strong></div>
      <div><span>Resume</span><strong>{board && (['naukri-apply','board-apply'].includes(approval?.action) || review==='auto')?'Active resume on '+provider:resume?.fileHash?'Your original PDF':resume?'Review the uploaded file in Chrome':'Resume selected on the employer form'}</strong></div></div>
      <p>{board && (['naukri-apply','board-apply'].includes(approval?.action) || review==='auto')?'The first Apply click can submit immediately. It can also open a screening questionnaire.':review==='auto'?'Job Point will open the employer form, use your approved information, and submit if the form is complete. A sign-in or unanswered question pauses the run.':'Job Point will use the final submit control on the employer’s current form and look for a receipt.'}</p>
      <label className="check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> {review==='auto'?'I authorize an application for this role using my saved details':'I reviewed this role and application in Chrome'}</label>
      <div className="button-row browser-apply-actions"><Button onClick={()=>setReview(false)}>Keep reviewing</Button><Button tone="primary" icon={Send} disabled={!confirmed} onClick={submit}>Send application</Button></div>
    </Modal>}
  </Panel>
}
