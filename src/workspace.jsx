import React,{useEffect,useState} from 'react'
import { JobText } from './job-text'
import { useBoardStatus } from './board-status'
import { ApplyResults, ApproveJobs } from './discover'
import { DidYouApply, FindApplied } from './applied'
import { groupOf, isNew, listed, openVisits, profileProgress, queueFor, reasonFor, shownStatus, stageGroups } from './progress'
import { BrowserApplication, QuestionField } from './browser-apply'
import { ArrowDownToLine, ArrowLeft, ArrowRight, BriefcaseBusiness, Check, Clipboard, FileText, Inbox, Link2, Mail, Plus, RefreshCw, Save, Send, Sparkles, Upload, UserRound } from 'lucide-react'
import { age, api, Button, Chip, date, Download, Empty, External, Field, Heading, Hint, Logo, Modal, Notice, Panel, Rows, Status, statusName, Tabs } from './ui'

const profileSections=[['resume','Resume'],['about','About you'],['wants','Jobs you want'],['history','Work and education'],['answers','Saved answers']]
export function Profile({data,place,go,run,pending,toast}){
  const [form,setForm]=useState({...data.profile}),[importing,setImporting]=useState(false),[original,setOriginal]=useState(null),[changed,setChanged]=useState(false)
  const {missing,percent}=profileProgress(form.demo?{...form,demo:!changed}:form)
  const newcomer=isNew(data)
  const [section,setSection]=useState(['resume','about','wants','history'].includes(place.query.section)?place.query.section:place.query.application||data.profile.resume&&!data.profile.demo?'about':'resume')
  const f=key=>({value:form[key]||'',onChange:e=>{setChanged(true);setForm(old=>({...old,[key]:e.target.value}))}})
  async function upload(e){
    const file=e.target.files[0]
    if(!file)return
    if(file.size>5*1024*1024){toast('Choose a resume under 5 MB.',true);return}
    setImporting(true)
    try {
      const bytes=new Uint8Array(await file.arrayBuffer())
      let raw=''
      for(let i=0;i<bytes.length;i+=32768) raw+=String.fromCharCode(...bytes.subarray(i,i+32768))
      const encoded={name:file.name,data:btoa(raw)}
      const result=await api('/resume/import','POST',encoded)
      setOriginal(/\.pdf$/i.test(file.name)?encoded:null)
      setChanged(true)
      setForm(p=>({...p,resume:result.text,name:result.suggested.name||p.name,email:result.suggested.email||p.email,phone:result.suggested.phone||p.phone,title:result.suggested.title||p.title,roles:result.suggested.roles||p.roles,experience:result.suggested.experience??p.experience,city:result.suggested.city||p.city,education:result.suggested.education||p.education,history:result.suggested.history||p.history,links:result.suggested.links||p.links,skills:result.suggested.skills||p.skills}))
      // Somebody new sees at once what decides about their jobs.
      if(newcomer)setSection('wants')
      toast(newcomer?'Resume read. Check these job titles and skills, then save.':result.model?`Resume read with ${result.model} on this computer. Check the other sections, then save.`:'Resume added. Check the other sections, then save.')
    } catch(error){toast(error.message,true)}
    finally {setImporting(false);e.target.value=''}
  }
  const answers=Object.entries(data.answers)
  return <div className="profile-page"><Heading title="Your profile" description="Job Point uses this to rank jobs and fill in application forms."/>
    {place.query.application&&<button className="back-link" onClick={()=>go('applications',{id:place.query.application})}><ArrowLeft size={18}/>Back to application</button>}
    <section className="card profile-meter" aria-label="Profile progress"><div><strong>{percent===100?'Your profile is complete':'Your profile is '+percent+'% complete'}</strong><p>{missing.length?'Still missing: '+listed(missing)+'.':'Job Point has what most forms ask for.'}</p></div><progress max="100" value={percent} aria-label="Profile complete"/></section>
    <Tabs label="Profile sections" value={section} onChange={setSection} options={profileSections.filter(([id])=>id!=='answers'||answers.length).map(([id,name])=>[id,name,id==='answers'?answers.length:undefined])}/>
    <form className="stack" onSubmit={async e=>{
      e.preventDefault()
      if((data.account?.owner===false||data.localHelper)&&!String(form.roles||form.title).trim()){setSection('wants');toast('Enter at least one job title that you want.',true);return}
      if(original){
        const uploaded=await run('master-pdf','/profile/resume/pdf','POST',original)
        if(!uploaded)return
        setOriginal(null)
      }
      const result=await run('profile','/profile','PATCH',form,'Profile saved')
      if(result)setChanged(false)
      if(result&&newcomer&&!place.query.application)go('home')
      if(result&&place.query.application)go('applications',{id:place.query.application})
    }}>
      {section==='resume'&&<Panel title="Your resume" detail="Upload it once. Job Point reads it and fills in the other sections."><label className="upload"><Upload size={24}/><span><strong>{importing?'Reading your resume…':'Choose a resume file'}</strong><small>PDF, DOCX, TXT or Markdown, up to 5 MB</small></span><input type="file" accept=".pdf,.docx,.txt,.md" onChange={upload}/></label>{data.masterPdf&&<Download path="/profile/resume/pdf" onError={toast}><ArrowDownToLine size={17}/> Download the saved PDF</Download>}<Field label="Resume text" as="textarea" rows="14" placeholder="Your work history, achievements and skills." {...f('resume')}/></Panel>}
      {section==='about'&&<><Panel title="About you" detail="Forms ask for these every time."><Rows><Field label="Full name" autoComplete="name" {...f('name')}/><Field label="Email" type="email" autoComplete="email" {...f('email')}/><Field label="Phone" type="tel" autoComplete="tel" {...f('phone')}/><Field label="City" {...f('city')}/><Field label="Current job title" {...f('title')}/><Field label="Years of experience" type="number" min="0" max="75" step="0.1" {...f('experience')}/><Field label="Notice period or start date" placeholder="30 days" {...f('notice')}/><Field label="Links" placeholder="LinkedIn, GitHub or portfolio" {...f('links')}/></Rows><Field label="Work permit and visa sponsorship" as="textarea" rows="2" {...f('workAuthorization')}/></Panel>
        <Panel title="Address" detail="Only some employers ask for it."><Rows><Field label="Address line 1" {...f('address1')}/><Field label="Address line 2" {...f('address2')}/><Field label="State or region" {...f('region')}/><Field label="Postal code" {...f('postalCode')}/><Field label="Country" {...f('country')}/></Rows></Panel></>}
      {section==='wants'&&<><Panel title="Jobs you want" detail="These decide which jobs reach the top of your list."><Field label="Job titles, separated by commas" {...f('roles')}/><Field label="Your skills, separated by commas" as="textarea" rows="3" {...f('skills')}/><Rows><Field label="Cities you like" {...f('locations')}/><Field label="Where you work" as="select" {...f('workMode')}>{['Any','Remote','Hybrid','On-site'].map(v=><option key={v}>{v}</option>)}</Field><Field label="Yearly pay you want (LPA)" type="number" min="0" {...f('salary')}/><Field label="What matters most" as="select" {...f('priority')}>{['Balanced','Compensation','Work–life balance'].map(v=><option key={v}>{v}</option>)}</Field></Rows></Panel>
        <Panel title="Employers" detail="Narrow it down if you like."><Rows><Field label="Industry" {...f('preferredIndustry')}/><Field label="Company size" as="select" {...f('preferredSize')}>{['','1–50','51–200','201–500','501–1000','1001–5000','5001–10000','10000+'].map(v=><option value={v} key={v}>{v||'Any size'}</option>)}</Field><Field label="Company type" as="select" {...f('employerType')}>{['Any','Product','Services'].map(v=><option key={v}>{v}</option>)}</Field><Field label="Your current employer (never applied to)" {...f('company')}/></Rows><Field label="Companies or words to leave out" {...f('exclusions')}/></Panel></>}
      {section==='history'&&<Panel title="Work and education" detail="Facts that are not in your resume yet."><Field label="Work history" as="textarea" rows="8" {...f('history')}/><Field label="Education" as="textarea" rows="6" {...f('education')}/></Panel>}
      {section==='answers'&&<Panel title="Saved answers" detail="Job Point reuses these when a form asks the same question."><dl className="answers">{answers.map(([q,a])=><div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl></Panel>}
      {section!=='answers'&&<div className={'save-bar'+(changed?' changed':'')}><span>{changed?'You have changes that are not saved.':'Everything is saved.'}</span><Button tone="primary" type="submit" icon={Save} loading={pending==='profile'||pending==='master-pdf'}>Save profile</Button></div>}
    </form>
  </div>
}
export function ResumeStudio({data,place,go,run,pending,toast}){
  // Other people start with their newest resume, or with the job that fits best.
  const guest=data.account?.owner===false,options=guest?data.jobs.filter(item=>!item.archived&&!item.sample).sort((a,b)=>b.match.score-a.match.score):data.jobs
  const start=()=>place.query.job||(guest?data.resumes[0]?data.resumes[0].jobId:options[0]?.id:'')||''
  const [jobId,setJob]=useState(start),[picked,setPicked]=useState(place.query.id||''),[text,setText]=useState(''),[custom,setCustom]=useState({title:'',company:'',description:''}),[check,setCheck]=useState(null),[show,setShow]=useState(false),[useAI,setAI]=useState(true),[editRequest,setEditRequest]=useState(''),[suggestion,setSuggestion]=useState(null)
  const job=data.jobs.find(j=>j.id===jobId)
  const versions=jobId ? data.resumes.filter(r=>r.jobId===jobId) : data.resumes
  const version=versions.find(r=>r.id===picked)||versions[0]
  useEffect(()=>{setJob(start());setPicked(place.query.id || '');setCheck(null)},[place.query.job,place.query.id])
  useEffect(()=>{setText(version?.text||'');setCheck(null)},[version?.id,version?.updated])
  async function build(){
    const result=await run('tailor','/resumes/tailor','POST',{jobId,ai:useAI,...custom},r=>guest?'Your resume for this job is ready':'Resume created · '+r.model)
    if(result){setPicked(result.id);setText(result.text)}
  }
  async function save(){const result=await run('version','/resumes/'+version.id,'PATCH',{text,description:custom.description},'Resume saved');if(result)setCheck(null)}
  async function checkText(){
    const audit=await run('audit','/resume/audit','POST',{text,...(job?{jobId:job.id}:{description:custom.description})},'Score updated')
    if(audit)setCheck(audit)
  }
  const score=check || version?.audit
  // Other people see the next steps once there is something to check or edit.
  const started=!guest||Boolean(version||text)
  return <><Heading title={guest?'Tailor your resume':'Resume studio'} description="Fit your resume to one job, check it, then download the PDF."><Button icon={UserRound} onClick={()=>go('profile')}>Edit profile</Button>{version&&<Download path={'/resumes/'+version.id+'/pdf'} className="button primary" onError={toast}><ArrowDownToLine size={17}/>Download PDF</Download>}</Heading>
    <div className="two-column resume-top">
      <Panel title="1. Choose a job"><Field label="Job" as="select" value={jobId} onChange={e=>{setJob(e.target.value);setPicked('');setCheck(null)}}><option value="">Paste a job description instead</option>{options.slice(0,500).map(j=><option key={j.id} value={j.id}>{j.title} · {j.company}{j.sample?' (Example)':''}</option>)}{guest&&job&&!options.includes(job)&&<option value={job.id}>{job.title} · {job.company}</option>}</Field>
      {job?<div className="role-mini inset"><Logo company={job.company}/><div><strong>{job.title}</strong><small>{job.company} · {job.location}</small></div><Button onClick={()=>setShow(true)}>Read</Button></div>:<><Rows><Field label="Job title" value={custom.title} onChange={e=>setCustom(v=>({...v,title:e.target.value}))}/><Field label="Company" value={custom.company} onChange={e=>setCustom(v=>({...v,company:e.target.value}))}/></Rows><Field label="Job description" as="textarea" rows={4} value={custom.description} onChange={e=>setCustom(v=>({...v,description:e.target.value}))}/></>}
      <div className="button-row"><Button tone="primary" icon={Sparkles} loading={pending==='tailor'} disabled={!job&&!custom.description} onClick={build}>Tailor my resume</Button>{guest?!started&&data.profile.resume&&<Button onClick={()=>setText(data.profile.resume)}>Check the resume I have</Button>:<label className="check"><input type="checkbox" checked={useAI} onChange={e=>setAI(e.target.checked)}/> Use AI when it is available</label>}</div></Panel>
      {started&&<Panel title="2. Check the score" detail="How well a hiring system can read and match this resume.">
      {score?<><div className="ats-score"><strong>{score.score}</strong><span>out of 100</span>{version?.model&&!guest&&<Chip tone="muted">{version.model}</Chip>}</div>{score.details.map(d=><div className="range" key={d.label}><div><span>{d.label}</span><strong>{d.value}/{d.max}</strong></div><progress max={d.max} value={d.value}/></div>)}<div className="chips">{score.matched.map(v=><Chip tone="good" key={v}>{v}</Chip>)}{score.missing.slice(0,7).map(v=><Chip tone="muted" key={v}>{v} missing</Chip>)}</div></>:<Empty icon={FileText} title="No score yet"><p>{guest?'Press “Check score” below.':'Tailor a resume, or paste one below and check it.'}</p></Empty>}
      </Panel>}
    </div>
    {started&&<div className="two-column resume-editor"><Panel title="3. Edit" action={<Button icon={Check} loading={pending==='audit'} disabled={!text} onClick={checkText}>Check score</Button>}>
      {!!versions.length&&<Field label="Saved versions" as="select" value={version?.id||''} onChange={e=>setPicked(e.target.value)}>{versions.map(r=><option value={r.id} key={r.id}>{r.title} · {date(r.updated)}{r.sample?' · Example':''}</option>)}</Field>}
      <Field label="Resume text" as="textarea" rows={19} value={text} onChange={e=>setText(e.target.value)} placeholder="Paste a resume here to check it on its own."/>
      <Button icon={Save} tone="primary" onClick={save} loading={pending==='version'} disabled={!version||!text}>Save edits</Button>
      {!guest&&<details className="plain-details"><summary>Ask AI for a change</summary><Field label="Describe the change" placeholder="Make the experience bullets more concise" value={editRequest} onChange={e=>setEditRequest(e.target.value)}/><Button icon={Sparkles} disabled={!text||!editRequest.trim()} loading={pending==='suggest'} onClick={async()=>{const r=await run('suggest','/resume/suggest','POST',{text,request:editRequest,jobId});if(r)setSuggestion(r)}}>Review suggested edit</Button></details>}
      {!guest&&version?.evidence?.length>0&&<details className="plain-details"><summary>Facts it was built from</summary>{version.evidence.map(e=><p key={e.id}>{e.text}</p>)}</details>}
    </Panel><Panel title="Preview"><div className="paper">{text?text.split('\n').map((line,i)=>i===0?<h2 key={i}>{line}</h2>:/^[A-Z][A-Z &/-]{2,40}$/.test(line)?<h3 key={i}>{line}</h3>:<p key={i}>{line || '\u00a0'}</p>):<Empty title="Your resume preview" icon={FileText}/>}</div></Panel></div>}
    {suggestion&&<Modal title="Review the suggested edit" close={()=>setSuggestion(null)}><p>Read the revised text and confirm each claim before using it.</p><div className="suggestion-review"><div><strong>Current text</strong><p className="message-body">{text}</p></div><div><strong>{suggestion.model}</strong><p className="message-body">{suggestion.text}</p></div></div><Button tone="primary" icon={Check} onClick={()=>{setText(suggestion.text);setSuggestion(null)}}>Use this draft</Button></Modal>}
    {show&&job&&<Modal title={job.title} close={()=>setShow(false)}><JobText job={job}>{text=><p className="job-description expanded">{text}</p>}</JobText></Modal>}
  </>
}
const trail=[['Added',['Queued']],['Preparing',['Ready to apply','Needs input','Unconfirmed']],['Sent',['Submitted','Assessment']],['Interview',['Interview']],['Offer',['Offer']]]
// The route of one application, with the point it has reached.
const day=value=>new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short'}).format(new Date(value))
function Trail({status}){
  const at=trail.findIndex(([,stages])=>stages.includes(status))
  if(at<0)return null
  return <ol className="trail" aria-label="Progress">{trail.map(([name],index)=><li key={name} className={index<at?'done':index===at?'here':''} aria-current={index===at?'step':undefined}><span>{index<at&&<Check size={13} strokeWidth={3}/>}</span>{name}</li>)}</ol>
}
export function Applications({data,place,go,reload,run,pending,toast,applying,applyJobs,checking,show:openModal}){
  const [notes,setNotes]=useState(''),[receipt,setReceipt]=useState(''),[stage,setStage]=useState(''),[q,setQ]=useState(''),[answer,setAnswer]=useState(''),[remember,setRemember]=useState(false),[questionId,setQuestionId]=useState(''),[approval,setApproval]=useState(false)
  const [batchReview,setBatchReview]=useState(null),[batchApproved,setBatchApproved]=useState(false),[batchResults,setBatchResults]=useState(null)
  const board=useBoardStatus(data)
  const filter=stageGroups.some(([id])=>id===place.query.stage)?place.query.stage:''
  const grouped=data.applications.map(app=>[app,groupOf(data,app)])
  const latest=app=>(app.events||[]).at(-1)?.date||''
  // What needs the user comes first, then the newest activity.
  const apps=grouped.filter(([,group])=>!filter||group===filter).sort(([a,x],[b,y])=>Number(y==='needs')-Number(x==='needs')||latest(b).localeCompare(latest(a))).map(([app])=>app)
  const {ready:readyBatch,waiting}=queueFor(data,board)
  const selected=data.applications.find(a=>a.id===place.query.id)||apps[0]
  const job=data.jobs.find(j=>j.id===selected?.jobId)
  const ashbyDirect=job?.browserApply==='Ashby' && !!data.access.ashbyBoard && job.url.split('/')[3]?.toLowerCase()===data.access.ashbyBoard
  useEffect(()=>{setNotes('');setStage(selected?.status || '');setReceipt(selected?.receipt || '');setQ('');setAnswer('');setQuestionId('');setRemember(false)},[selected?.id,selected?.status])
  useEffect(()=>{
    const label=place.query.question
    if(!label)return
    const existing=selected?.questions.find(item=>item.label===label)
    setQuestionId(existing?.id||'');setQ(label);setAnswer(existing?.value||'');setRemember(false)
  },[selected?.id,place.query.question])
  async function copyProfile(){
    const p=data.profile
    const content={name:p.name,email:p.email,phone:p.phone,city:p.city,links:p.links,answers:selected.questions.filter(q=>q.value && ['You','Profile','Remembered'].includes(q.origin)).map(q=>({label:q.label,value:q.value}))}
    try{await navigator.clipboard.writeText(JSON.stringify(content));toast('Details copied. Paste them with the Helper.')}catch{toast('Clipboard is unavailable',true)}
  }
  const editing=selected?.questions.find(item=>item.id===questionId)
  const view=['questions','activity'].includes(place.query.view)?place.query.view:'apply'
  const sample=selected?.sample
  const canPrepare=['Queued','Needs input','Ready to apply'].includes(selected?.status)
  const show=next=>go('applications',{stage:filter,...next})
  const chosen=Boolean(place.query.id)
  return <div className={'applications'+(chosen?' chosen':'')}><Heading title="Applications" description="Every job you applied to, here or on the boards, and what happens next."><Button icon={Plus} onClick={()=>openModal('job',{applied:true})}>Add one you sent</Button><FindApplied reload={reload} toast={toast} helper={board.helper}/>{readyBatch.length>0&&<Button tone="primary" icon={Send} onClick={()=>{setBatchApproved(false);setBatchReview(readyBatch)}}>Send {readyBatch.length} ready {readyBatch.length===1?'application':'applications'}</Button>}</Heading>
    {waiting.length>0&&<Notice tone="warn" icon={Link2} title={waiting.length+(waiting.length===1?' application is':' applications are')+' waiting for '+(waiting[0].board?.name||'a job board')} action={<Button tone="primary" onClick={()=>go('connect',{board:waiting[0].board?.id,application:waiting[0].app.id})}>Connect {waiting[0].board?.name||'job board'}</Button>}>Connect your account once and Job Point can send {waiting.length===1?'it':'them'}.</Notice>}
    {!filter&&!place.query.id&&<DidYouApply visits={openVisits(data)} run={run} pending={pending}/>}
    {batchReview&&<ApproveJobs jobs={batchReview.map(({job})=>job)} applying={applying} approved={batchApproved} setApproved={setBatchApproved} close={()=>{if(!applying)setBatchReview(null)}} send={async()=>{const results=await applyJobs(batchReview.map(({job})=>job));if(results){setBatchReview(null);setBatchResults(results)}}}/>}
    {batchResults&&<ApplyResults data={data} results={batchResults} close={()=>setBatchResults(null)} open={id=>{setBatchResults(null);go('applications',{id})}}/>}
    {data.applications.length>0&&<Tabs className="stage-tabs" label="Application stages" value={filter} onChange={id=>go('applications',{stage:id})} options={[['','All',data.applications.length],...stageGroups.map(([id,name])=>[id,name,grouped.filter(([,group])=>group===id).length])]}/>}
    {!selected?<div className="card">{filter?<Empty title="Nothing here right now" icon={Send}><Button onClick={()=>go('applications')}>Show all applications</Button></Empty>:<Empty title="No applications yet" icon={Send}><p>{data.account?.owner===false?'Open a job you like and apply. You can follow it here.':'Pick a job you like and choose “Apply for me”. You can follow it here.'}</p><Button tone="primary" onClick={()=>go('discover')}>Find jobs</Button></Empty>}</div>:<div className="app-grid">
      <section className="card app-list" aria-label="Your applications">{apps.length?<div className="dialog-list">{apps.map(a=>{const j=data.jobs.find(j=>j.id===a.jobId),reason=reasonFor(data,a,j);return <button className={selected.id===a.id?'active':''} aria-current={selected.id===a.id?'true':undefined} key={a.id} onClick={()=>show({id:a.id,view:chosen?place.query.view:''})}><Logo company={j?.company}/><span><strong>{j?.title||'Job'}</strong><small>{j?.company}{a.sample?' · Example':''}</small>{reason&&['needs','ready'].includes(groupOf(data,a))&&<small className="application-reason">{reason}</small>}{a.sentAt&&groupOf(data,a)==='sent'&&<small className="application-reason">{'Sent '+day(a.sentAt)+(a.viewed?' · Employer looked at your '+(a.viewed==='Resume Viewed'?'resume':'application'):'')}</small>}<Status value={shownStatus(data,a)}/></span></button>})}</div>:<Empty title="Nothing here right now" icon={Send}/>}</section>
      <div className="app-detail">
        <button className="back-link" onClick={()=>show({id:''})}><ArrowLeft size={18}/>All applications</button>
        <header className="card app-head">
          <div className="role-employer"><Logo company={job?.company} size="large"/><div><h2>{job?.title||'Application'}</h2><p>{[job?.company,sample?'Example application':job?.source&&'from '+job.source].filter(Boolean).join(', ')}</p></div><Status value={shownStatus(data,selected)}/></div>
          <Trail status={shownStatus(data,selected)}/>
          <Tabs label="Application sections" value={view} onChange={id=>show({id:selected.id,view:id==='apply'?'':id})} options={[['apply','Next step'],['questions','Questions',selected.questions.length||undefined],['activity','Activity']]}/>
        </header>
        {view==='apply'&&<>
          {job?.browserApply&&<BrowserApplication applying={applying} applyJobs={applyJobs} checkingId={checking} key={selected.id} app={selected} job={job} data={data} reload={reload} run={run} pending={pending} go={go} toast={toast}/>}
          <Panel title={job?.browserApply?'Resume and job':'Prepare your application'} detail={!job?.browserApply&&job?.url?'Check your resume, then fill in the employer’s form.':undefined}>
            <div className="button-row">{canPrepare&&(!job?.browserApply||!!selected.resumeId)&&<Button tone={job?.browserApply?'':'primary'} icon={Sparkles} loading={pending==='prepare'} onClick={()=>run('prepare','/applications/'+selected.id+'/prepare','POST',{ai:true},'Application prepared')}>{job?.browserApply?'Prepare resume':'Prepare application'}</Button>}
            {canPrepare&&job&&!job.browserApply&&!sample&&<Button icon={Check} loading={pending==='applied'} onClick={()=>run('applied','/applications/applied','POST',{applicationId:selected.id},'Saved as sent')}>I already applied</Button>}
            {job&&<Button icon={BriefcaseBusiness} onClick={()=>go('discover',{job:job.id,feed:job.sample?'sample':''})}>Read the job</Button>}
            {selected.resumeId&&<Button icon={FileText} onClick={()=>go('resume',{job:selected.jobId,id:selected.resumeId})}>Review resume</Button>}
            {selected.resumeId&&<Download path={'/resumes/'+selected.resumeId+'/pdf'} onError={toast}><ArrowDownToLine size={17}/> Download PDF</Download>}
            {job?.url&&<External className="button" href={job.url}>Open employer page</External>}</div>
            {job?.url&&data.account?.owner!==false&&<details className="plain-details"><summary>More ways to apply</summary><div className="button-row">
              <Button icon={Clipboard} onClick={copyProfile}>Copy my details for the Helper</Button>
              {data.access.greenhouse && job?.slug===data.access.greenhouseBoard && selected.status==='Ready to apply'&&<Button icon={Send} onClick={()=>setApproval('Greenhouse')}>Submit via Greenhouse</Button>}
              {ashbyDirect && selected.status==='Ready to apply'&&<Button icon={Send} onClick={()=>setApproval('Ashby')}>Submit via Ashby API</Button>}
            </div></details>}
            {sample&&<Hint>This is an example. Try preparing a resume and changing its status.</Hint>}
          </Panel>
        </>}
        {view==='questions'&&<Panel title="Questions from the employer" detail="Tick “Remember” and Job Point answers the same question next time.">{selected.questions.map(item=><div className="question" key={item.id}><div><strong>{item.label}</strong><p>{item.value||'No answer yet'}</p></div>{!item.value&&item.required&&<Chip tone="status warn">Needed</Chip>}<Button onClick={()=>{setQuestionId(item.id);setQ(item.label);setAnswer(item.value)}}>Edit</Button></div>)}
          {canPrepare&&<form className="stack inset" onSubmit={async(e)=>{e.preventDefault();const result=await run('question','/applications/'+selected.id+'/questions','POST',{questionId,label:q,value:answer,remember},'Answer saved');if(result){setQ('');setAnswer('');setQuestionId('');setRemember(false)}}}><Field required label="Question" value={q} onChange={e=>setQ(e.target.value)}/>{editing?.options?.length?<QuestionField item={editing} value={answer} onChange={setAnswer}/>:<Field label="Your answer" value={answer} onChange={e=>setAnswer(e.target.value)}/>}<label className="check"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Remember my answer</label><Button icon={questionId?Check:Plus} type="submit" loading={pending==='question'}>{questionId?'Update answer':'Add question'}</Button></form>}
        </Panel>}
        {view==='activity'&&<><Panel title="What happened so far"><div className="timeline">{[...selected.events].reverse().map((event,i)=><div key={event.date+i}><span/><div><strong>{event.text}</strong><small>{date(event.date)}</small></div></div>)}</div>{selected.receipt&&<Hint>Confirmation: {selected.receipt}</Hint>}</Panel>
        <Panel title="Did something change?" detail="Update the status when you hear from the employer.">
          <form className="stack" onSubmit={async(e)=>{e.preventDefault();const result=await run('status','/applications/'+selected.id,'PATCH',{status:stage,receipt,note:notes},'Application updated');if(result)setNotes('')}}>
            <Rows><Field label="Status" as="select" value={stage} onChange={e=>setStage(e.target.value)}>{data.stages.map(s=><option key={s} value={s}>{s==='Queued'?'Added':s==='Ready to apply'?'Ready to send':statusName(s)}</option>)}</Field>{stage==='Submitted'&&!sample&&<Field label="Confirmation or receipt" value={receipt} onChange={e=>setReceipt(e.target.value)} required/>}</Rows>
            <Field label="Note" placeholder="For example: recruiter called, interview on Friday" value={notes} onChange={e=>setNotes(e.target.value)}/>
            <Button type="submit" icon={Check} loading={pending==='status'}>Save update</Button>
          </form>
        </Panel></>}
      </div></div>}
    {approval&&<Modal title="Send this application?" close={()=>setApproval(false)}><p>Your resume and details go to {job?.company} through {approval}.</p><Button tone="primary" icon={Send} loading={pending==='submit'} onClick={async()=>{const r=await run('submit','/applications/'+selected.id+(approval==='Ashby'?'/ashby/submit':'/submit'),'POST',{approved:true},'Employer confirmed the application');if(r)setApproval(false)}}>Send application</Button></Modal>}
  </div>
}
const labels=['Interested','Not now','Out of office','Wrong person','Action required','Archived']
export function InboxPage({data,run,pending,go,show}){
  const [selected,setSelected]=useState(''),[filter,setFilter]=useState(''),[modal,setModal]=useState(false),[draft,setDraft]=useState({from:'',subject:'',body:'',jobId:''})
  const list=data.inbox.filter(m=>!filter||m.kind===filter)
  const mail=list.find(m=>m.id===selected)||list[0]
  const fields=k=>({value:draft[k],onChange:e=>setDraft(d=>({...d,[k]:e.target.value}))})
  return <><Heading title="Inbox" description="Replies from recruiters, linked to the job they are about."><Button icon={Plus} onClick={()=>setModal(true)}>Add an email</Button><Button tone="primary" icon={RefreshCw} loading={pending==='sync'} onClick={()=>data.access.inbox?run('sync','/inbox/sync','POST',{},r=>r.count+' messages synced'):go('integrations')}>{data.access.inbox?'Sync mailbox':'Connect mailbox'}</Button></Heading>
    {!data.inbox.length?<div className="card"><Empty title="No messages yet" icon={Inbox}><p>Connect the mailbox you use for job hunting, or add an email yourself.</p></Empty></div>:<div className="app-grid even">
      <Panel title="Conversations"><Field label="Message type" as="select" value={filter} onChange={e=>setFilter(e.target.value)}><option value="">All messages</option>{[...new Set(data.inbox.map(m=>m.kind))].map(k=><option key={k}>{k}</option>)}</Field><div className="dialog-list">{list.map(m=><button className={mail?.id===m.id?'active':''} key={m.id} onClick={()=>{setSelected(m.id);if(!m.seen)run('view','/inbox/'+m.id,'PATCH',{})}}><Mail size={17}/><span><strong>{m.subject}</strong><small>{m.from} · {age(m.date)}</small><Chip tone={m.seen?'muted':'lilac'}>{m.kind}</Chip></span></button>)}</div></Panel>
      {mail&&<Panel title={mail.subject} detail={mail.from+' · '+date(mail.date)} action={<Status value={mail.kind}/>}>
        <p className="message-body">{mail.body||'This message did not contain plain text.'}</p>
        {!!mail.links?.length&&<div className="stack compact"><strong>Jobs in this email</strong>{mail.links.map(link=><div className="settings-row" key={link.url}><div><strong>{link.title||link.provider+' job listing'}</strong><External href={link.url}>Open original</External></div><Button icon={Plus} onClick={()=>show('job',{title:link.title,source:link.provider,url:link.url})}>Review and add</Button></div>)}</div>}
        <Rows><Field label="Linked application" as="select" value={mail.jobId||''} onChange={e=>run('link','/inbox/'+mail.id,'PATCH',{jobId:e.target.value},'Message updated')}><option value="">Needs a match</option>{data.applications.map(a=><option value={a.jobId} key={a.id}>{data.jobs.find(j=>j.id===a.jobId)?.title}</option>)}</Field>
        <Field label="Label" as="select" value={mail.label||''} onChange={e=>run('link','/inbox/'+mail.id,'PATCH',{label:e.target.value},'Conversation labelled')}><option value="">Add a label</option>{labels.map(l=><option key={l}>{l}</option>)}</Field></Rows>
        {mail.jobId&&<Button icon={ArrowRight} onClick={()=>go('applications',{id:data.applications.find(a=>a.jobId===mail.jobId)?.id,view:'activity'})}>View application</Button>}
      </Panel>}
    </div>}
    {modal&&<Modal title="Add an email" close={()=>setModal(false)}><form className="stack" onSubmit={async e=>{e.preventDefault();const m=await run('mail','/inbox','POST',draft,'Email added');if(m){setSelected(m.id);setModal(false);setDraft({from:'',subject:'',body:'',jobId:''})}}}><Field label="Sender" required {...fields('from')}/><Field label="Subject" required {...fields('subject')}/><Field label="Message" as="textarea" rows={7} {...fields('body')}/><Field label="Application" as="select" {...fields('jobId')}><option value="">Try to match automatically</option>{data.applications.map(a=><option key={a.id} value={a.jobId}>{data.jobs.find(j=>j.id===a.jobId)?.title}</option>)}</Field><Button type="submit" tone="primary" icon={Mail} loading={pending==='mail'}>Add email</Button></form></Modal>}
  </>
}
