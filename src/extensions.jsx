import React,{Suspense,lazy,useEffect,useState} from 'react'
const WorkflowCanvas=lazy(()=>import('./workflow-canvas'))
import { ArrowDown, ArrowDownToLine, ArrowRight, ArrowUp, ArrowUpRight, Bell, Check, Copy, Cpu, CreditCard, FileText, GitBranch, Globe2, Inbox, Link2, Mail, Pause, Play, Plus, RefreshCw, Search, Send, Settings2, ShieldCheck, Sparkles, Users, Workflow, X } from 'lucide-react'
import { api, Button, Chip, date, Download, Empty, External, Field, Heading, Hint, IconButton, Logo, Modal, Panel, Rows, Status, Tabs } from './ui'
import { accountDeleted, googleProblem, googleReturn, localOrigin, isCloud, isHosted, openGoogle, signOutCloud, takeGoogleAnswer } from './hosted'
import { findModel } from './local-ai'

export function Integrations({data,go,run,pending,toast}){
  const [model,setModel]=useState(null),[source,setSource]=useState({type:'Greenhouse',slug:'',company:'',url:'',portal:'Workday',location:'India'})
  useEffect(()=>{findModel().then(setModel).catch(()=>{})},[])
  const month=data.lastSync?.results || [],guest=data.account?.owner===false
  const [looking,setLooking]=useState(false)
  async function check(){setLooking(true);const result=await findModel().catch(()=>null);setModel(result);setLooking(false);toast(result?.connected?'Connected to '+result.model:'No AI model answered',!result?.connected)}
  async function add(e){e.preventDefault();if(await run('source','/sources','POST',source,'Career board added'))setSource(v=>({...v,slug:'',company:'',url:''}))}
  return <><Heading title="Integrations" description={guest?"Optional extras: an AI model on your computer and more places to find jobs.":"Optional extras: your mailbox, an AI model and more places to find jobs."}/>
    <div className="integration-grid">
      <Panel title="AI on your computer" detail={model?.connected?model.model:'Needs the free Ollama app'} action={<Cpu size={20}/>}><Status value={model?.connected?'Active':'Ready to connect'}/><p>{model?.connected?(model.local?'It is free, and your resume and drafts go to no AI service.':'It runs on the service you set up.')+' It reads your resume, sums up jobs, answers written questions in forms and drafts your messages.':'Job Point works without it. Start Ollama and Chrome’s Job Point Helper to get job summaries and better drafts.'}</p><Button icon={RefreshCw} onClick={check} loading={looking}>Check model</Button></Panel>
      {!guest&&<Panel title="Mailbox" detail="Read replies and send mail" action={<Mail size={20}/>}><div className="chips"><Chip tone={data.access.inbox?'good':'muted'}>Inbox · {data.access.inbox?'Connected':'Setup needed'}</Chip><Chip tone={data.access.mail?'good':'muted'}>Sending · {data.access.mail?'Connected':'Setup needed'}</Chip></div><p>Connect Gmail or Outlook, or use a separate mailbox for your job search.</p><div className="button-row">{Object.entries(data.access.mailProviders||{}).map(([key,p])=>p.connected?<Button key={key} onClick={()=>run('disconnect','/mail/disconnect','POST',{},'Mailbox disconnected')}>Disconnect {p.name}</Button>:p.available?<a key={key} className="button" href={localOrigin+'/api/mail/connect/'+key}>Connect {p.name}</a>:<Chip tone="muted" key={key}>{p.name} OAuth · Setup needed</Chip>)}</div><Button icon={RefreshCw} disabled={!data.access.inbox} loading={pending==='sync'} onClick={()=>run('sync','/inbox/sync','POST',{},r=>r.count+' messages synced')}>Sync inbox</Button></Panel>}
      {!guest&&<Panel title="WhatsApp" detail="Evening job shortlist" action={<Bell size={20}/>}><Status value={data.access.whatsapp?'Active':'Setup needed'}/><p>Get your best matches in the evening. It needs a WhatsApp Cloud API sender in the server settings.</p><label className="check"><input type="checkbox" checked={data.settings.whatsapp} disabled={!data.access.whatsapp} onChange={e=>run('settings','/settings','PATCH',{whatsapp:e.target.checked},'WhatsApp preference saved')}/> Send an evening digest</label><div className="chips"><Chip tone={data.access.whatsappInbound?'good':'muted'}>{data.access.whatsappInbound?'Replies enabled':'Replies require webhook setup'}</Chip></div><label className="check"><input type="checkbox" checked={!!data.settings.whatsappActivity} disabled={!data.access.whatsapp||!data.access.whatsappActivity} onChange={e=>run('settings','/settings','PATCH',{whatsappActivity:e.target.checked},'Application alert preference saved')}/> Send recruiter and application alerts</label><Button icon={Send} disabled={!data.access.whatsapp} loading={pending==='wa'} onClick={()=>run('wa','/whatsapp/digest','POST',{approved:true},'WhatsApp digest sent')}>Send digest to my number</Button></Panel>}
    </div>
    <div className="two-column">
      <Panel title="Employer job pages" detail={data.lastSync?'Last checked '+date(data.lastSync.date):'Add an employer’s job page to your list.'} action={<Button icon={RefreshCw} loading={pending==='feeds'} onClick={()=>run('feeds','/refresh','POST',{asked:true},r=>r.total+' live listings loaded')}>Refresh</Button>}>
        <div className="button-row settings-line"><Field label="Listings region" as="select" value={data.settings.scope} onChange={e=>run('region','/settings','PATCH',{scope:e.target.value},'Region saved. Refresh to update your feed.')}><option value="India">India</option><option value="All">All locations</option></Field><label className="check"><input type="checkbox" checked={data.settings.hourlyLists!==false} onChange={e=>run('refresh-option','/settings','PATCH',{hourlyLists:e.target.checked},'Refresh preference saved')}/> Check every hour</label></div>
        <details className="plain-details"><summary>{data.sources.filter(s=>s.enabled).length} of {data.sources.length} job lists switched on</summary>{data.sources.map(s=>{const result=month.find(r=>r.id===s.id);return <div className="settings-row" key={s.id}><Logo company={s.company}/><div><strong>{s.company}</strong><small>{s.type} · {result?.error || (result?result.count+(Number.isFinite(result.total)&&s.focused?' for your roles, '+result.total+' in all':' in region'):'Not read yet')}</small></div><label className="toggle" aria-label={'Enable '+s.company}><input type="checkbox" checked={s.enabled} onChange={e=>run('source-state','/sources/'+encodeURIComponent(s.id),'PATCH',{enabled:e.target.checked},'Source preference saved')}/><span/></label></div>})}</details>
        <form className="stack compact" onSubmit={add}><Rows><Field label="Board type" as="select" value={source.type} onChange={e=>setSource(s=>({...s,type:e.target.value}))}><option>Greenhouse</option><option>Ashby</option><option>Lever</option><option>Workable</option><option>Workday</option>{!guest&&<option value="Feed">Published RSS, Atom, or JSON feed</option>}</Field>{source.type==='Feed'?<Field label="Source label" as="select" value={source.portal} onChange={e=>setSource(s=>({...s,portal:e.target.value}))}>{['Feed',...data.portals].map(p=><option key={p}>{p}</option>)}</Field>:<Field label={source.type==='Workday'?'Address of its Workday career page':'Board slug'} placeholder={source.type==='Workday'?'https://company.wd5.myworkdayjobs.com/Careers':undefined} required value={source.slug} onChange={e=>setSource(s=>({...s,slug:e.target.value}))}/>}</Rows>{source.type==='Feed'&&<Rows><Field label="Authorized HTTPS feed URL" required type="url" value={source.url} onChange={e=>setSource(s=>({...s,url:e.target.value}))}/><Field label="Default listing location" value={source.location} onChange={e=>setSource(s=>({...s,location:e.target.value}))}/></Rows>}<Field label="Company or feed name" required value={source.company} onChange={e=>setSource(s=>({...s,company:e.target.value}))}/><Button type="submit" icon={Plus} loading={pending==='source'}>Add source</Button></form>
      </Panel>
      <Panel title="Where Job Point can apply" detail="Connected boards, or the employer’s own form." action={<Button icon={Link2} onClick={()=>go('connect')}>Connect job boards</Button>}><p>Job Point applies through your connected boards. On other sites the Helper can fill in the form for you.</p>
      <External href="https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked">Chrome’s load unpacked guide</External>
      {data.portals.map(name=><div key={name} className="settings-row"><span className="platform-dot"><Globe2 size={16}/></span><div><strong>{name}</strong><small>{['Ashby','Greenhouse','Workday'].includes(name)?'Live listings and original forms':'Import a listing or open the original board'}</small></div><Chip tone={name==='Greenhouse'&&data.access.greenhouse?'good':'muted'}>{name==='Greenhouse'&&data.access.greenhouse?'Authorized board':([...data.boards.map(board=>board.name),'Workday','Ashby','Greenhouse'].includes(name))?'Job Point can apply':'Helper fills the form'}</Chip></div>)}</Panel>
    </div></>
}

const contactEmpty={name:'',company:'',email:'',role:'',connection:'',url:''}
export function Outreach({data,place,run,pending,toast}){
  const [tab,setTab]=useState('contacts'),[term,setTerm]=useState(place.query.company||''),[contact,setContact]=useState(contactEmpty),[mode,setMode]=useState(''),[pick,setPick]=useState(''),[jobId,setJob]=useState(''),[csv,setCsv]=useState(''),[tone,setTone]=useState('Professional'),[playbook,setPlaybook]=useState('Warm referral'),[draft,setDraft]=useState(null),[ai,setAI]=useState(true),[seq,setSeq]=useState({weekdays:true,startHour:9,endHour:18,daily:5,thread:true}),[view,setView]=useState(''),[suggestions,setSuggestions]=useState([]),[replyDrafts,setReplyDrafts]=useState({}),[domain,setDomain]=useState(''),[emailResult,setEmailResult]=useState(null),[editAddress,setEditAddress]=useState('')
  const c=data.contacts.find(c=>c.id===pick)
  useEffect(()=>{setDomain('');setEmailResult(null);setEditAddress(c?.email||'')},[pick])
  const filtered=data.contacts.filter(c=>(c.company+' '+c.name+' '+c.role).toLowerCase().includes(term.toLowerCase())).sort((a,b)=>Number(Boolean(b.connection))-Number(Boolean(a.connection)))
  function contactProp(k){return {value:contact[k],onChange:e=>setContact(c=>({...c,[k]:e.target.value}))}}
  function seqProp(k){return {value:seq[k],onChange:e=>setSeq(s=>({...s,[k]:e.target.value}))}}
  async function createDraft(){
    const result=await run('draft','/outreach/draft','POST',{contactId:pick,jobId,tone,playbook,ai},'Outreach draft generated')
    if(result)setDraft({ ...result,steps:[{subject:result.subject,body:result.body,waitHours:0},{subject:'Re: '+result.subject,body:result.follow,waitHours:48}] })
  }
  function editStep(i,key,value){setDraft(d=>({...d,steps:d.steps.map((step,index)=>index===i?{...step,[key]:value}:step)}))}
  async function copy(text){try{await navigator.clipboard.writeText(text);toast('Draft copied')}catch{toast('Clipboard is unavailable',true)}}
  const matchedMail=data.inbox.filter(m=>m.sequenceId)
  const active=data.sequences.find(s=>s.id===view)
  const searchUrl='https://www.google.com/search?q='+encodeURIComponent('site:linkedin.com/in/ "'+term+'" recruiter OR hiring manager OR engineer')
  return <><Heading title="Referrals" description="Find someone who can introduce you, and write to them."><Button icon={Plus} onClick={()=>setMode('csv')}>Import CSV</Button><Button tone="primary" icon={Plus} onClick={()=>{setContact({...contactEmpty,company:term});setMode('contact')}}>Add contact</Button></Heading>
    <Tabs label="Referral sections" value={tab} onChange={setTab} options={[['contacts','People'],['sequences','Messages'],['conversations','Replies']]}/>
    {tab==='contacts'&&<div className={data.contacts.length?'two-column':''}>
      <Panel title="People you know" detail="A shared school or employer goes first."><Field label="Company or contact" placeholder="Search your directory…" value={term} onChange={e=>setTerm(e.target.value)}/>{term&&<div className="button-row"><External href={searchUrl}>Search public professional profiles</External>{data.access.referralSearch&&<Button icon={Search} loading={pending==='referrals'} onClick={async()=>{const r=await run('referrals','/referrals/search','POST',{company:term,title:data.jobs.find(j=>j.id===jobId)?.title});if(r)setSuggestions(r)}}>Find in Job Point</Button>}</div>}
      {!!suggestions.length&&<div className="dialog-list">{suggestions.map(result=><button key={result.url} onClick={()=>{setContact({...contactEmpty,...result});setMode('contact')}}><Users size={18}/><span><strong>{result.name}</strong><small>{result.role||result.description}</small>{result.connection&&<Chip tone="good">{result.connection}</Chip>}</span><Plus size={15}/></button>)}</div>}
      <div className="dialog-list">{filtered.map(item=><button className={pick===item.id?'active':''} key={item.id} onClick={()=>{setPick(item.id);setDraft(null)}}><Logo company={item.company}/><span><strong>{item.name}</strong><small>{item.role?item.role+' · ':''}{item.company}</small>{item.connection&&<Chip tone="good">{item.connection}</Chip>}</span><ArrowRight size={15}/></button>)}</div>{!filtered.length&&<Empty title="Nobody here yet" icon={Users}>Add someone you want to reach, or import a CSV file.</Empty>}</Panel>
      {data.contacts.length>0&&<Panel title={c?'Message for '+c.name:'Message'} detail={c?.email || 'Choose a person to write to.'}>
      {c&&<div className="stack"><div className="chips">{c.connection&&<Chip tone="good">{c.connection}</Chip>}{c.optedOut&&<Status value="Opted out"/>}{c.url&&<External href={c.url}>Open profile</External>}</div>
        <details className="plain-details"><summary>Find or verify work email</summary>
          <div className="stack compact"><Field label="Work email" type="email" value={editAddress} onChange={e=>setEditAddress(e.target.value)}/>
          <div className="button-row">
            <Button disabled={!editAddress||editAddress===c.email||c.optedOut} onClick={()=>run('address','/contacts/'+c.id+'/email','PATCH',{email:editAddress},'Work email saved')}>Save email</Button>
            <Button disabled={!c.email||c.optedOut} loading={pending==='dns'} onClick={()=>run('dns','/contacts/'+c.id+'/email/verify','POST',{},r=>'DNS · '+r.status)}>Check email domain</Button>
            {data.access.emailEnrichment&&<Button disabled={!c.email||c.optedOut} loading={pending==='verify-mailbox'} onClick={()=>run('verify-mailbox','/contacts/'+c.id+'/email/verify','POST',{mailbox:true},r=>'Hunter · '+r.status)}>Verify mailbox</Button>}
          </div>
          {c.emailCheck&&<Chip tone="lilac">{c.emailCheck.provider} · {c.emailCheck.status}</Chip>}
          <Hint>A DNS check tests whether the domain can receive mail. A mailbox check uses the optional Hunter integration.</Hint>
          {data.access.emailEnrichment&&<><Field label="Employer email domain" value={domain} onChange={e=>setDomain(e.target.value)} placeholder="company.com"/><Button icon={Search} disabled={!domain||c.optedOut} loading={pending==='lookup-address'} onClick={async()=>{const result=await run('lookup-address','/contacts/'+c.id+'/email/lookup','POST',{domain});if(result)setEmailResult(result)}}>Find a published work address</Button>
            {emailResult?.found&&<div><p>{emailResult.email} · {emailResult.status}</p>{emailResult.sources.map(url=><External key={url} href={url}>Source</External>)}<Button onClick={()=>setEditAddress(emailResult.email)}>Use this address</Button></div>}
            {emailResult&&!emailResult.found&&<p>No published work email was found for this domain.</p>}</>}
          </div>
        </details>
        <Field label="Target job" as="select" value={jobId} onChange={e=>setJob(e.target.value)}><option value="">No specific listing</option>{data.jobs.slice(0,300).map(j=><option key={j.id} value={j.id}>{j.title} · {j.company}</option>)}</Field>
        <Rows><Field label="Playbook" as="select" value={playbook} onChange={e=>setPlaybook(e.target.value)}>{data.playbooks.map(p=><option key={p}>{p}</option>)}</Field><Field label="Tone" as="select" value={tone} onChange={e=>setTone(e.target.value)}>{data.tones.map(t=><option key={t}>{t}</option>)}</Field></Rows>
        <div className="button-row"><Button tone="primary" icon={Sparkles} loading={pending==='draft'} onClick={createDraft}>Generate draft</Button><label className="check"><input type="checkbox" checked={ai} onChange={e=>setAI(e.target.checked)}/> Use model if available</label></div>
        {draft&&<><Chip tone="lilac">{draft.model}</Chip>{draft.steps.map((step,i)=><div className="sequence-step" key={i}><div className="step-title"><strong>{i?'Follow-up '+i:'First message'}</strong>{i>0&&<IconButton label={'Remove follow-up '+i} icon={X} onClick={()=>setDraft(d=>({...d,steps:d.steps.filter((_,index)=>i!==index)}))}/>}</div><Field label="Subject" value={step.subject} onChange={e=>editStep(i,'subject',e.target.value)}/><Field label="Message" as="textarea" rows={5} value={step.body} onChange={e=>editStep(i,'body',e.target.value)}/>{i>0&&<Field label="Wait hours" min="1" max="720" type="number" value={step.waitHours} onChange={e=>editStep(i,'waitHours',e.target.value)}/>}
          {step.variant?<><Field label="Variant subject" value={step.variant.subject} onChange={e=>editStep(i,'variant',{...step.variant,subject:e.target.value})}/><Field label="Variant message" as="textarea" rows={4} value={step.variant.body} onChange={e=>editStep(i,'variant',{...step.variant,body:e.target.value})}/><Button onClick={()=>editStep(i,'variant',null)}>Remove variant</Button></>:<Button icon={Plus} onClick={()=>editStep(i,'variant',{subject:step.subject,body:step.body})}>Add A/B variant</Button>}
          </div>)}
          <Hint>Available merge fields {'{{firstName}}, {{companyName}}, {{jobTitle}}'}.</Hint><div className="button-row"><Button icon={Copy} onClick={()=>copy(draft.steps[0].body)}>Copy message</Button><Button icon={Copy} onClick={()=>copy((data.profile.name || 'Candidate')+' is interested in '+(data.jobs.find(j=>j.id===jobId)?.title || 'a role')+' at '+c.company+'. '+(data.profile.skills?'Relevant skills: '+data.profile.skills+'.':'')+' Could you point them to the hiring team?')}>Copy internal pitch</Button>{draft.steps.length<5&&<Button icon={Plus} onClick={()=>setDraft(d=>({...d,steps:[...d.steps,{subject:'Re: '+d.subject,body:'',waitHours:48}]}))}>Add follow-up</Button>}</div>
          <details className="plain-details"><summary>Sequence schedule</summary><Rows><Field label="Start hour (local)" type="number" min="0" max="23" {...seqProp('startHour')}/><Field label="End hour (local)" type="number" min="1" max="24" {...seqProp('endHour')}/><Field label="Daily mailbox cap" type="number" min="1" max="25" {...seqProp('daily')}/></Rows><label className="check"><input type="checkbox" checked={seq.weekdays} onChange={e=>setSeq(v=>({...v,weekdays:e.target.checked}))}/> Weekdays only</label><label className="check"><input type="checkbox" checked={seq.thread} onChange={e=>setSeq(v=>({...v,thread:e.target.checked}))}/> Thread follow-ups</label></details>
          <Button icon={Mail} tone="primary" disabled={!c.email||c.optedOut} loading={pending==='sequence'} onClick={async()=>{const result=await run('sequence','/outreach','POST',{...seq,contactId:pick,jobId,steps:draft.steps},'Sequence saved for review');if(result){setView(result.id);setTab('sequences')}}}>Save draft sequence</Button>
        </>}
      </div>}</Panel>}
    </div>}
    {tab==='sequences'&&<div className="two-column"><Panel title="Your messages">{data.sequences.length?<div className="dialog-list">{data.sequences.map(s=><button key={s.id} className={s.id===view?'active':''} onClick={()=>setView(s.id)}><Mail size={18}/><span><strong>{s.name}</strong><small>{s.email} · {s.messages.length}/{s.steps.length} sent</small></span><Status value={s.status}/></button>)}</div>:<Empty title="No messages yet" icon={Mail}><Button onClick={()=>setTab('contacts')}>Choose a person</Button></Empty>}</Panel>
    <Panel title={active?.name || 'Message'} detail={active?.email}>{active&&<><div className="button-row"><Status value={active.status}/>{!data.access.mail||!data.access.inbox?<Hint>Connect both IMAP and SMTP to send approved sequences.</Hint>:['Draft','Paused'].includes(active.status)?<Button tone="primary" icon={Play} onClick={()=>setMode('approve')}>Review sending approval</Button>:active.status==='Active'&&<Button icon={Pause} onClick={()=>run('pause','/outreach/'+active.id,'PATCH',{action:'pause'},'Sequence paused')}>Pause sequence</Button>}</div>{active.error&&<Hint>{active.error}</Hint>}{active.steps.map((step,i)=><div className="sequence-step" key={i}><strong>{step.subject}</strong><p className="message-body">{step.body}</p>{step.variant&&<details className="plain-details"><summary>Variant B</summary><strong>{step.variant.subject}</strong><p className="message-body">{step.variant.body}</p></details>}<Chip tone="muted">{i?step.waitHours+'h after previous message':'First message'}</Chip></div>)}</>}</Panel></div>}
    {tab==='conversations'&&<Panel title="Replies">{matchedMail.length?matchedMail.map(m=><article className="sequence-step" key={m.id}><strong>{m.subject}</strong><p className="message-body">{m.body}</p><div className="button-row"><Chip>{m.kind}</Chip>{!['Bounce','Opt-out'].includes(m.kind)&&<Button icon={Sparkles} loading={pending===m.id} onClick={async()=>{const r=await run(m.id,'/inbox/'+m.id+'/reply-suggestions','POST',{ai:true});if(r)setReplyDrafts(p=>({...p,[m.id]:r}))}}>Draft replies</Button>}</div>{replyDrafts[m.id]?.map(d=><details key={d.label} className="plain-details"><summary>{d.label}</summary><p className="message-body">{d.text}</p><Button icon={Copy} onClick={()=>copy(d.text)}>Copy draft</Button></details>)}</article>):<Empty title="No replies yet" icon={Inbox}>Answers to your messages show up here.</Empty>}</Panel>}
    {mode&&<Modal title={{contact:'Add referral contact',csv:'Import contacts',approve:'Approve outreach sequence'}[mode]} close={()=>setMode('')}>
      {mode==='contact'&&<form className="stack" onSubmit={async e=>{e.preventDefault();const item=await run('contact','/contacts','POST',contact,'Contact added');if(item){setPick(item.id);setTab('contacts');setTerm('');setDraft(null);setMode('')}}}><Rows><Field label="Contact name" required {...contactProp('name')}/><Field label="Company" required {...contactProp('company')}/><Field label="Work email" type="email" {...contactProp('email')}/><Field label="Role or team" {...contactProp('role')}/></Rows><Field label="Shared connection" placeholder="University, employer, or team" {...contactProp('connection')}/><Field label="Public profile URL" type="url" {...contactProp('url')}/><Button tone="primary" type="submit" icon={Plus} loading={pending==='contact'}>Save contact</Button></form>}
      {mode==='csv'&&<form className="stack" onSubmit={async e=>{e.preventDefault();const result=await run('csv','/contacts/csv','POST',{csv},r=>r.imported+' contacts imported · '+r.rejected.length+' skipped');if(result){setCsv('');setMode('')}}}><Field label="CSV with name, company, email, role, connection, url columns" as="textarea" rows={8} required value={csv} onChange={e=>setCsv(e.target.value)} placeholder="name,company,email,role,connection,url"/><Button type="submit" tone="primary" icon={Plus} loading={pending==='csv'}>Import contacts</Button></form>}
      {mode==='approve'&&active&&<><p>Send up to {active.steps.length} approved messages to {active.email}. The sequence stops on reply, bounce, or opt-out.</p><Button tone="primary" icon={Send} loading={pending==='start'} onClick={async()=>{if(await run('start','/outreach/'+active.id,'PATCH',{action:'start',approved:true},'Sequence approved and scheduled'))setMode('')}}>Approve and schedule</Button></>}
    </Modal>}
  </>
}
export function Workflows({data,run,pending}){
  const [form,setForm]=useState({name:'',steps:['Find matches'],minimum:75,limit:5,hours:24,enabled:false}),[runId,setRun]=useState(''),[replay,setReplay]=useState(null)
  const current=data.runs.find(r=>r.id===runId)||data.runs[0]
  useEffect(()=>{setReplay(null)},[current?.id])
  useEffect(()=>{
    if(replay===null || !current || replay>=current.events.length) return
    const elapsed=replay?Date.parse(current.events[replay].date)-Date.parse(current.events[replay-1].date):0
    const timer=setTimeout(()=>setReplay(replay+1),Math.max(440,Math.min(2200,elapsed)))
    return ()=>clearTimeout(timer)
  },[current?.id,replay])
  const prop=k=>({value:form[k],onChange:e=>setForm(x=>({...x,[k]:e.target.value}))})
  function openCanvas(){
    const nodes=form.steps.map((kind,index)=>({id:'step-'+index,kind,x:40+index*210,y:60}))
    const edges=nodes.slice(1).map((n,index)=>({source:nodes[index].id,target:n.id,sourceOnly:'',minimum:0}))
    setForm(v=>({...v,graph:{nodes,edges}}))
  }
  function move(i,delta){setForm(v=>{const steps=[...v.steps];[steps[i],steps[i+delta]]=[steps[i+delta],steps[i]];return {...v,steps}})}
  async function save(e){e.preventDefault();const item=await run('flow','/workflows','POST',form,'Workflow saved');if(item)setForm(item)}
  return <><Heading title="Workflows" description="Let steps you repeat run on their own."/>
    <div className="recipe-grid">{data.recipes.map((r,i)=><button key={r.name} onClick={()=>setForm({...r,enabled:false})}><span className={'stat-icon '+['lilac','amber','mint'][i]}>{i===0?<Search size={18}/>:i===1?<BriefcaseIcon/>:<Users size={18}/>}</span><strong>{r.name}</strong><small>{r.steps.join(' → ')}</small><ArrowUpRight size={16}/></button>)}</div>
    <div className="two-column"><Panel title="Build a workflow" detail="Pick a starting point above, or add steps yourself.">
      <Tabs label="Builder view" value={form.graph?'canvas':'steps'} onChange={id=>{if(id==='canvas'){if(!form.graph)openCanvas()}else if(form.graph)setForm(v=>({...v,graph:undefined,steps:v.graph.nodes.map(n=>n.kind)}))}} options={[['steps','Step list'],['canvas','Visual canvas']]}/>
      <form className="stack" onSubmit={save}><Field label="Workflow name" required {...prop('name')}/>
      {form.graph?<Suspense fallback={<p>Loading canvas…</p>}><WorkflowCanvas graph={form.graph} update={graph=>setForm(v=>({...v,graph}))} kinds={data.stepKinds} portals={data.portals}/></Suspense>:<><div className="workflow-nodes">{form.steps.map((s,i)=><div key={i} className="workflow-node"><span><GitBranch size={17}/>{s}</span><div><IconButton icon={ArrowUp} label="Move step up" disabled={!i} onClick={()=>move(i,-1)}/><IconButton icon={ArrowDown} label="Move step down" disabled={i===form.steps.length-1} onClick={()=>move(i,1)}/><IconButton icon={X} label="Remove step" onClick={()=>setForm(v=>({...v,steps:v.steps.filter((_,j)=>i!==j)}))}/></div></div>)}</div>
      <Field label="Add a step" as="select" value="" onChange={e=>{if(e.target.value)setForm(s=>({...s,steps:[...s.steps,e.target.value]}))}}><option value="">Choose a step</option>{data.stepKinds.filter(s=>!form.steps.includes(s)).map(v=><option key={v}>{v}</option>)}</Field></>}
      {(form.graph?.nodes.some(n=>n.kind==='Keep eligible sources')||!form.graph&&form.steps.includes('Keep eligible sources'))&&<fieldset className="source-branch"><legend>Sources allowed through this branch</legend><div className="chips">{['Manual',...data.portals].map(portal=><label className="check" key={portal}><input type="checkbox" checked={form.sources?.includes(portal)||false} onChange={e=>setForm(v=>({...v,sources:e.target.checked?[...v.sources||[],portal]:(v.sources||[]).filter(p=>p!==portal)}))}/>{portal}</label>)}</div><Hint>Leave the selection empty to include every source with an application link.</Hint></fieldset>}
      <Rows><Field label="Minimum match score" type="number" min="0" max="99" {...prop('minimum')}/><Field label="Jobs per run" type="number" min="1" max="15" {...prop('limit')}/><Field label="Run every (hours)" type="number" min="1" max="168" {...prop('hours')}/></Rows><label className="check"><input type="checkbox" checked={form.enabled} onChange={e=>setForm(v=>({...v,enabled:e.target.checked}))}/> Enable schedule</label><Button tone="primary" type="submit" icon={Check} loading={pending==='flow'}>Save workflow</Button></form>
      </Panel><div className="stack"><Panel title="Saved workflows">{data.workflows.length?data.workflows.map(w=><div className="settings-row" key={w.id}><span className="platform-dot"><Workflow size={16}/></span><div><strong>{w.name}</strong><small>{w.enabled?'Every '+w.hours+' hours':'Manual'} · Revision {w.revision}</small></div><Button onClick={()=>setForm(w)}>Edit</Button><Button icon={Play} loading={pending===w.id} onClick={async()=>{const result=await run(w.id,'/workflows/'+w.id+'/run','POST',{},'Workflow run recorded');if(result)setRun(result.id)}}>Run</Button></div>):<Empty title="No saved workflows" icon={Workflow}>Start with a recipe or build a workflow.</Empty>}</Panel>
      <Panel title="Run history">{data.runs.length?<><Field label="Replay an existing run" as="select" value={current?.id||''} onChange={e=>setRun(e.target.value)}>{data.runs.map(r=><option value={r.id} key={r.id}>{r.name} · {date(r.date)}</option>)}</Field><div className="meta-line"><Status value={current.status}/><Chip tone="muted">Revision {current.revision}</Chip><Button icon={Play} onClick={()=>setReplay(0)} disabled={!current.events.length}>Replay</Button>{replay!==null&&<Button icon={Pause} onClick={()=>setReplay(null)}>Show all steps</Button>}</div>
      {current.graph&&<Suspense fallback={<p>Loading run graph…</p>}><WorkflowCanvas graph={current.graph} readonly completed={current.events.slice(0,replay??current.events.length).map(e=>e.nodeId)}/></Suspense>}
      <div className="replay-strip" aria-label="Workflow progress">{current.steps.map((step,i)=><Chip key={i} tone={i<(replay??current.events.length)?'good':'muted'}>{step}</Chip>)}</div>
      <div className="timeline" aria-live="polite">{current.events.slice(0,replay??current.events.length).map((e,i)=><div key={e.date+i}><span/><div><strong>{e.step}</strong><small>{e.text} · {date(e.date)}</small></div></div>)}</div>{current.error&&<Hint>{current.error}</Hint>}</>:<Empty title="No runs yet" icon={GitBranch}>Run any saved workflow to see an event-by-event record.</Empty>}</Panel></div></div>
  </>
}
function BriefcaseIcon(){return <FileText size={18}/>}
// Signing in with your own Google account, instead of the access key.
function GoogleSignIn({data,run,pending,toast}){
  const [clientId,setClientId]=useState(''),[busy,setBusy]=useState(false)
  useEffect(()=>{
    const answer=takeGoogleAnswer('link')
    if(!answer)return
    const problem=googleProblem(answer)
    if(problem)toast(problem,true)
    else run('google','/cloud/google/link','POST',{clientId:answer.clientId,idToken:answer.idToken},'Done. You can sign in with Google from now on')
  },[])
  async function connect(event){
    event.preventDefault();setBusy(true)
    try{await openGoogle('link',clientId.trim())}catch(e){toast(e.message,true);setBusy(false)}
  }
  async function copy(){try{await navigator.clipboard.writeText(googleReturn);toast('Address copied')}catch{toast('Clipboard is unavailable',true)}}
  if(data.google)return <Panel title="Sign in with Google"><p>You sign in as <strong>{data.google.email}</strong>. Your access key keeps working as a spare, on <a className="text-link" href="/owner">{googleReturn}owner</a>. The sign-in page shows only Google.</p><div className="button-row"><Button loading={pending==='google-off'} onClick={()=>run('google-off','/cloud/google/link','DELETE',undefined,'Google sign-in is off. Use your access key')}>Turn off</Button></div></Panel>
  return <Panel title="Sign in with Google" detail="Use your Google account instead of the access key. You set this up once, and it is free."><form className="stack" onSubmit={connect}>
    <ol className="setup-steps"><li>Open <External href="https://console.cloud.google.com/auth/clients">Google’s page for sign-in</External> and create a client of the type “Web application”.</li>
      <li>Under “Authorized redirect URIs”, add this address: <span className="copy-line"><code>{googleReturn}</code><button type="button" className="text-button" onClick={copy}>Copy</button></span></li>
      <li>Copy the Client ID that Google shows, and paste it here.</li></ol>
    <Field label="Client ID" required value={clientId} onChange={e=>setClientId(e.target.value)} placeholder="…apps.googleusercontent.com" pattern="\s*[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com\s*" title="It ends with .apps.googleusercontent.com" autoComplete="off"/>
    <Button tone="primary" type="submit" loading={busy||pending==='google'}>Connect my Google account</Button></form></Panel>
}
const megabytes=bytes=>(bytes/1e6).toFixed(1)+' MB'
// The owner decides here whether other people can use this Job Point too.
function OtherPeople({data,toast}){
  const [report,setReport]=useState(null),[contact,setContact]=useState(''),[busy,setBusy]=useState(false)
  const show=next=>{setReport(next);setContact(next.contact)}
  useEffect(()=>{api('/people').then(show).catch(()=>{})},[])
  if(!report?.possible)return null
  async function save(open){
    setBusy(true)
    try{show(await api('/people','PATCH',{open,contact:contact.trim()}));toast(open?'Job Point is open. Share the address of this website':'Job Point is closed to new people')}catch(e){toast(e.message,true)}
    finally{setBusy(false)}
  }
  return <Panel title="Other people" detail="Let others use Job Point with their own Google account."><div className="chips"><Chip tone={report.open?'good':'muted'}>{report.open?'Open to new people':'Closed to new people'}</Chip><Chip tone="muted">{report.people} of {report.most} places used</Chip>{report.people>0&&<Chip tone="muted">{report.active} active this week</Chip>}</div>
    <p>Everybody gets a private Job Point of their own. They never see your jobs, resume or applications, and this page does not show you theirs.</p>
    {!data.google?<p><strong>First connect your own Google account above.</strong></p>:<form className="stack" onSubmit={event=>{event.preventDefault();save(true)}}>
      <Field label="E-mail address for their questions" type="email" required value={contact} onChange={e=>setContact(e.target.value)} placeholder="Everybody can see this address"/>
      <div className="button-row">{report.open?<><Button type="submit" loading={busy} disabled={contact.trim()===report.contact}>Save address</Button><Button loading={busy} type="button" onClick={()=>save(false)}>Close to new people</Button></>:<Button tone="primary" type="submit" loading={busy}>Open Job Point to others</Button>}</div>
      {report.open&&<p>People who already joined keep their Job Point when you close it. If Google tells somebody that Job Point is still being tested, press “Publish app” on <External href="https://console.cloud.google.com/auth/audience">Google’s Audience page</External>.</p>}</form>}
  </Panel>
}
function YourAccount({data,go,toast}){
  const [asking,setAsking]=useState(false),[busy,setBusy]=useState(false)
  async function remove(){
    setBusy(true)
    try{await api('/account','DELETE',{confirm:'delete'});accountDeleted()}catch(e){toast(e.message,true);setBusy(false)}
  }
  return <div className="your-account"><Heading title="Account"/>
    <Panel title="Your sign-in" detail={'You sign in with Google as '+data.account.email+'.'} action={<ShieldCheck size={22}/>}><p>Other people who use Job Point cannot see your data. <a className="text-link" href="/privacy">How your data is handled</a></p><div className="button-row"><Button onClick={signOutCloud}>Sign out</Button><Button onClick={()=>go('profile')}>Edit profile</Button></div></Panel>
    <p className="leave">Do you want to stop using Job Point? <button type="button" className="text-button danger" onClick={()=>setAsking(true)}>Delete my account</button></p>
    {asking&&<Modal title="Delete your account?" close={()=>setAsking(false)} footer={<><Button onClick={()=>setAsking(false)}>Keep my account</Button><Button tone="danger" loading={busy} onClick={remove}>Delete everything</Button></>}><p>Your profile, resume, saved jobs and applications are deleted at once. This cannot be undone. Applications that you already sent stay with the employers.</p><Download path="/export" className="text-link" onError={toast}>Download a copy first</Download></Modal>}
  </div>
}
function KeepDays({data,run,pending}){
  return <Panel title="Your job list" detail="Job Point keeps recent jobs that fit your roles. Jobs that you saved, applied to or made a resume for always stay."><Field label="Remove jobs that are older than" as="select" value={data.settings.keepDays??15} disabled={pending==='keep'} onChange={e=>run('keep','/settings','PATCH',{keepDays:Number(e.target.value)},'Saved')}><option value={7}>7 days</option><option value={15}>15 days</option><option value={30}>30 days</option><option value={60}>60 days</option><option value={0}>Never remove by age</option></Field></Panel>
}
export function Account({data,go,run,pending,toast}){
  if(data.account?.owner===false)return <YourAccount {...{data,go,run,pending,toast}}/>
  return <OwnerAccount {...{data,go,run,pending,toast}}/>
}
function OwnerAccount({data,go,run,pending,toast}){
  const [storage,setStorage]=useState(null)
  useEffect(()=>{api('/storage').then(setStorage).catch(()=>{})},[])
  return <><Heading title="Account" description="Your data, alerts and storage."/><div className="two-column">
    <Panel title="Your workspace" detail={data.profile.email||(data.cloud?'Private cloud account':'Local account on this computer')} action={<ShieldCheck size={22}/>}><div className="definition"><span>Plan</span><strong>Personal owner</strong><span>Storage</span><strong>{storage?(storage.backend==='postgres'?'Private cloud Postgres':data.cloud?'Private cloud SQLite':'Local SQLite')+' · workspace '+megabytes(storage.workspace):data.cloud?'Private cloud database':'Local database'}</strong>{storage?.database&&<><span>Database size</span><strong>{megabytes(storage.database)} in total · {megabytes(storage.workspaces)} for workspaces</strong></>}<span>Job catalog</span><strong>{data.jobs.filter(j=>!j.sample).length} live and imported jobs</strong></div><div className="button-row"><Download path="/export" className="button primary" onError={toast}><ArrowDownToLine size={16}/>Export workspace</Download><Button onClick={()=>go('profile')}>Edit profile</Button>{data.cloud&&<Button onClick={signOutCloud}>Sign out</Button>}{!isHosted&&!data.cloud&&!data.localHelper&&<a href="/hosted" className="button">Open hosted Job Point <ArrowUpRight size={16}/></a>}</div></Panel>
    {isCloud&&<GoogleSignIn {...{data,run,pending,toast}}/>}
    {isCloud&&<OtherPeople key={data.google?.email||''} {...{data,toast}}/>}
    <KeepDays {...{data,run,pending}}/>
    <Panel title="Notifications"><label className="check"><input type="checkbox" checked={data.settings.digest} disabled={!data.access.mail} onChange={e=>run('digest','/settings','PATCH',{digest:e.target.checked},'Email digest preference saved')}/> Send evening matches by email</label><p>Set the address under Integrations.</p><Button icon={Settings2} onClick={()=>go('integrations')}>Manage integrations</Button></Panel>
    {!isCloud&&!data.localHelper&&<Panel title="Invites" detail="Share codes for people you invite."><Button icon={Users} onClick={()=>go('invite')}>Open invites</Button></Panel>}
    {data.access.checkout&&<Panel title="Plan" detail="Everything is included in your personal workspace." action={<CreditCard size={20}/>}><p>{data.access.checkout?'You can support this project with a payment.':'There is nothing to pay.'}</p><Button disabled={!data.access.checkout} onClick={async()=>{const result=await api('/checkout');if(result.url)location.assign(result.url)}}>Open checkout</Button></Panel>}
    </div></>
}
export function Invite({data,run,pending,toast,go}){
  const [name,setName]=useState(''),[kind,setKind]=useState('Invite')
  return <><Heading title="Invites" description="Create a code and see who you shared it with."/><div className="two-column"><Panel title="Create a share code"><form className="stack" onSubmit={async e=>{e.preventDefault();if(await run('invite','/invites','POST',{name,kind},'Share code created'))setName('')}}><Field label="Name" required value={name} onChange={e=>setName(e.target.value)}/><Field label="Type" as="select" value={kind} onChange={e=>setKind(e.target.value)}><option>Invite</option><option>Affiliate</option></Field><Button icon={Plus} tone="primary" type="submit" loading={pending==='invite'}>Create code</Button></form></Panel><Panel title="Share codes">{data.invites.length?data.invites.map(i=><div className="settings-row" key={i.id}><span className="platform-dot"><Users size={16}/></span><div><strong>{i.name}</strong><small>{i.kind} · {i.code}</small></div><Button icon={Copy} onClick={async()=>{await navigator.clipboard.writeText(i.code);toast('Code copied')}}>Copy</Button></div>):<Empty title="No share codes yet" icon={Users}/>}</Panel></div></>
}
const steps=[['profile',FileText,'Add your resume','Job Point fills in your profile from it.'],['connect',Link2,'Connect your job boards','Add Job Point Helper to Chrome, then Naukri, Foundit and the others.'],['discover',Search,'Look at your jobs','The ones that fit you best have the highest number.'],['resume',Sparkles,'Tailor your resume, if you like','Fit it to one job and download the PDF.'],['applications',Send,'Apply, and follow it here','Job Point remembers where you applied and what comes next.']]
const answers=[
  ['When do new jobs arrive?','Every hour while Job Point is open, and each time you come back. “Get new jobs” on the Jobs page checks at once.'],
  ['What does the number on a job mean?','It says how well the job fits your profile, up to 99. Job title, skills, years of experience and place count. Open the job to see why.'],
  ['I see jobs that do not fit me. What can I do?','Open Profile, then “Jobs you want”, and correct the job titles and skills. Your list changes as soon as you save.'],
  ['Is anything sent without my OK?','Not unless you allow it. Nothing goes to an employer until you press the button for a job, or turn on auto-apply on Home. Auto-apply is off until you do.'],
  ['Why does a job say “Apply on site”?','That employer takes applications on its own website, so you finish there. Job Point asks you afterwards if you applied, so your list stays complete.'],
  ['How do I get jobs from Naukri, Foundit and the others?','They need your own account there. On a computer, open Boards, press “Download Helper” and follow the three steps. Then press Connect next to each board.'],
  ['How do I delete everything?','Open your menu at the top right, then Account, and choose “Delete my account”.']
]
// Help for the people who use somebody else's Job Point.
function YourHelp({data,run,pending,go,message,setMessage}){
  return <><Heading title="Help" description="Answers to common questions, and a way to ask your own."/><div className="two-column">
    <Panel title="Common questions"><div className="faq">{answers.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</div></Panel>
    <div className="stack"><Panel title="How Job Point works"><div className="help-links">{steps.map(([page,Icon,title,text])=><button key={page} onClick={()=>go(page)}><Icon size={20}/><span><strong>{title}</strong><small>{text}</small></span><ArrowRight size={18}/></button>)}</div></Panel>
    <Panel title="Ask a question or report a problem" detail="It goes to the person who runs Job Point, together with your e-mail address."><form className="stack" onSubmit={async e=>{e.preventDefault();if(await run('issue','/reports','POST',{message},'Sent. Thank you'))setMessage('')}}><Field label="Your message" as="textarea" rows={4} value={message} required onChange={e=>setMessage(e.target.value)}/><Button tone="primary" type="submit" loading={pending==='issue'}>Send</Button></form>{data.reports.map(r=><p className="hint" key={r.id}>{date(r.date)} · {r.message}</p>)}</Panel></div>
  </div></>
}
export function Help({data,run,pending,go}){
  const [message,setMessage]=useState(''),guest=data.account?.owner===false
  if(guest)return <YourHelp {...{data,run,pending,go,message,setMessage}}/>
  return <><Heading title="Help" description="Start here if you are not sure what to do next."/><div className="two-column">
    <Panel title="Getting started"><div className="help-links"><button onClick={()=>go('profile')}><FileText size={20}/><span><strong>Add your resume</strong><small>Job Point fills in your profile from it.</small></span><ArrowRight size={18}/></button><button onClick={()=>go('connect')}><Link2 size={20}/><span><strong>Connect your job boards</strong><small>New jobs then arrive every hour.</small></span><ArrowRight size={18}/></button><button onClick={()=>go('discover')}><Search size={20}/><span><strong>Pick a job and choose “Apply for me”</strong><small>Job Point sends it and shows the result.</small></span><ArrowRight size={18}/></button><button onClick={()=>go('applications')}><Send size={20}/><span><strong>Follow it under Applications</strong><small>Questions for you show up there and on Home.</small></span><ArrowRight size={18}/></button></div></Panel>
    <Panel title="Common questions"><div className="faq"><details><summary>How often do new jobs arrive?</summary><p>Every hour from every board and company page, while Chrome is open and your computer is awake. Job Point also checks when you open it. “Get new jobs” starts a check at once.</p></details><details><summary>Is anything sent without my OK?</summary><p>No. Job Point applies only to jobs where you choose “Apply for me” or approve a group.</p></details><details><summary>What does “Check if sent” mean?</summary><p>Job Point clicked Apply but the board showed no confirmation. Press “Check” to let Job Point look at the job again.</p></details><details><summary>Why does a job say “Apply on site”?</summary><p>That employer takes applications only on its own website, so you finish there.</p></details><details><summary>Must Chrome stay open?</summary><p>Yes, for hourly job checks and while an application is being sent.</p></details></div></Panel>
    <Panel title="Report a problem" detail="Saved with your workspace."><form className="stack" onSubmit={async e=>{e.preventDefault();if(await run('issue','/reports','POST',{message},'Report saved'))setMessage('')}}><Field label="What happened?" as="textarea" rows={5} value={message} required onChange={e=>setMessage(e.target.value)}/><Button tone="primary" type="submit" loading={pending==='issue'}>Save report</Button></form>{data.reports.map(r=><p className="hint" key={r.id}>{date(r.date)} · {r.message}</p>)}</Panel>
  </div></>
}
