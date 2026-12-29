import React,{useEffect,useMemo,useRef,useState} from 'react'
import { createRoot } from 'react-dom/client'
import { withinWindow } from '../shared/job-discovery.mjs'
import { ArrowRight, Bell, BriefcaseBusiness, Building2, Check, CircleHelp, FileText, House, Inbox, Layers, LayoutGrid, Link2, LogOut, Puzzle, Search, Send, Settings2, UserRound, Users, Workflow, X, Zap } from 'lucide-react'
import '@fontsource-variable/newsreader/wght.css'
import '@fontsource-variable/figtree/wght.css'
import './app.css'
import { api, age, Button, Empty, Field, GoogleMark, IconButton, Logo, Mark, Modal, properName } from './ui'
import { beenHere, googleProblem, googleSetup, hostedPermission, isHosted, isCloud, localOrigin, needsHostedConnection, openGoogle, signInCloud, signInWithGoogle, signOutCloud, takeGoogleAnswer } from './hosted'
import { autoPlan, autoSettings } from '../shared/auto-apply.mjs'
import { applyJob, checkApplication, nextCheck, nextLook, saveKeptResults } from './helper'
import { appliedSummary } from './applied'
import { Home } from './home'
import { Discover, Companies, JobForm } from './discover'
import { isNew, tidy } from './progress'
import { Applications, InboxPage, Profile, ResumeStudio } from './workspace'
import { Outreach, Workflows, Integrations, Account, Help, Invite } from './extensions'
import { Connections } from './connections'

const primary=[['home','Home',House],['discover','Jobs',BriefcaseBusiness],['applications','Applications',Send],['connect','Boards',Link2],['profile','Profile',UserRound]]
const more=[
  ['Tools',[['resume','Resume studio','Fit your resume to one job',FileText],['inbox','Inbox','Replies from recruiters',Inbox],['outreach','Referrals','People who can introduce you',Users],['companies','Companies','Every employer in your list',Building2],['workflows','Workflows','Steps that run on their own',Workflow]]],
  ['Settings',[['integrations','Integrations','Mail, AI model and job sources',Layers],['account','Account','Export, storage and alerts',Settings2],['help','Help','Guides and problem reports',CircleHelp]]]
]
// Tools that only the owner can use. Other people get the short menu below.
const ownerPages=['inbox','outreach','workflows','integrations','invite']
const personal=[['resume','Tailor your resume','Fit it to one job',FileText],['help','Help','Answers, and a way to ask',CircleHelp],['account','Account','Your sign-in and your data',Settings2]]
const pathFor=id=>id==='home'?'/':id==='discover'?'/jobs':'/'+id
function current(){
  const u=new URL(window.location.href)
  let name=u.pathname.slice(1)
  // The access key is a spare for the owner. Nobody else needs to know about it.
  if(['try','home'].includes(name)||name==='welcome'&&!isCloud||['owner','signin'].includes(name)&&!needsHostedConnection()){history.replaceState(history.state,'','/');name=''}
  // Links that were saved before Home existed open the job list with their filters.
  if(name==='jobs'||!name&&u.search)name='discover'
  if(name==='tracker')name='applications'
  return {name:name||'home',query:Object.fromEntries(u.searchParams)}
}
function App(){
  const [place,setPlace]=useState(current),[data,setData]=useState(null),[error,setError]=useState(''),[toast,setToast]=useState(null),[pending,setPending]=useState(''),[modal,setModal]=useState(''),[menu,setMenu]=useState(false)
  const [search,setSearch]=useState(''),[prefill,setPrefill]=useState(null)
  const [hostedOpening,setHostedOpening]=useState(false)
  // The whole workspace is several megabytes. Load it only when it has changed.
  const revision=useRef('')
  const load=async()=>{
    const next=await api('/workspace'+(revision.current?'?since='+revision.current:''))
    if(next.unchanged&&next.revision===revision.current)return
    revision.current=next.revision||''
    setData(tidy(next))
  }
  const automaticRefresh=useRef(false),[finding,setFinding]=useState(false)
  useEffect(()=>{
    if(!import.meta.env.PROD||!data||!['home','discover'].includes(place.name)||place.query.job||place.query.feed==='sample'||automaticRefresh.current)return
    // Somebody new first says which jobs they want.
    if(isNew(data))return
    automaticRefresh.current=true
    // lastSync.date also moves when only a job board was checked.
    const listsChecked=Math.max(0,...(data.lastSync?.results||[]).map(result=>Date.parse(result.date||'')||0))
    if(Date.now()-listsChecked<20*60000)return
    if(listsChecked){api('/refresh','POST',{}).then(load).catch(()=>{});return}
    // The first time, the lists are read in several rounds. Show what is there.
    setFinding(true)
    void (async()=>{
      try{
        for(let round=0;round<8;round++){
          const {left}=await api('/refresh','POST',{})
          await load()
          if(!left)break
          await new Promise(done=>setTimeout(done,4000))
        }
      }catch{/* The hourly check tries again. */}
      setFinding(false)
    })()
  },[data,place.name,place.query.job,place.query.feed])
  function openHosted(){
    setHostedOpening(true);setError('')
    load().catch(e=>setError(e.message)).finally(()=>setHostedOpening(false))
  }
  useEffect(()=>{
    const answer=isCloud?takeGoogleAnswer('signin'):null
    if(answer){
      const problem=googleProblem(answer)
      if(problem)setError(problem)
      else{
        setHostedOpening(true)
        signInWithGoogle(answer).then(openHosted).catch(e=>{setError(e.message);setHostedOpening(false)})
      }
    }else if(place.name!=='hosted'&&!needsHostedConnection()){
      if(isHosted)hostedPermission().then(permission=>{if(permission==='granted')openHosted()})
      else load().catch(e=>setError(e.message))
    }
    const ev=()=>setPlace(current());window.addEventListener('popstate',ev);return()=>window.removeEventListener('popstate',ev)
  },[])
  useEffect(()=>{
    const linked=data?.boards?.some(b=>b.status==='connected'),shown=['home','discover'].includes(place.name)
    if(!data||data.boardConnectionMethod==='profile-links'||place.name!=='connect'&&!shown)return
    // Without a board there is nothing to follow closely. An open page still
    // asks now and then, which also keeps the hourly job check going.
    const often=place.name==='connect'||linked
    if(!often&&!isCloud&&!data.localHelper)return
    // Cloud workspace responses include the full job and application state. Keep
    // board status fresh without pulling the whole workspace from Postgres every
    // few seconds (which quickly uses up the free transfer allowance).
    const timer=setInterval(()=>load().catch(()=>{}),often?30000:5*60000)
    return ()=>clearInterval(timer)
  },[Boolean(data),place.name,data?.boards?.some(b=>b.status==='connected')])
  // An old link to a tool of the owner leads other people Home.
  useEffect(()=>{if(data&&(place.name==='signin'||data.account?.owner===false&&ownerPages.includes(place.name))){history.replaceState({},'','/');setPlace(current())}},[data,place.name])
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),4200);return()=>clearTimeout(timer)},[toast])
  useEffect(()=>{const fn=e=>{if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();setModal('search')}};window.addEventListener('keydown',fn);return()=>window.removeEventListener('keydown',fn)},[])
  function go(name,query={}){
    const params=new URLSearchParams(Object.entries(query).filter(([,v])=>v))
    const url=pathFor(name)+(params.size?'?'+params:'')
    if(url!==location.pathname+location.search) history.pushState({},'',url)
    setPlace({name,query});setModal('');setMenu(false);window.scrollTo({top:0,behavior:'instant'})
  }
  async function run(key,path,method='POST',body,message=''){
    setPending(key)
    try {
      const result=await api(path,method,body)
      if(method!=='GET') await load()
      const feedback=typeof message==='function'?message(result):message
      if(feedback)setToast({message:feedback})
      return result
    } catch(e) {setToast({message:e.message,error:true});return null}
    finally {setPending('')}
  }
  // The Helper found applications that you made on a board by yourself.
  useEffect(()=>{
    const changed=event=>{
      if(event.source!==window||event.origin!==location.origin||event.data?.source!=='waypoint-helper'||event.data.type!=='APPLICATIONS_CHANGED')return
      load().then(()=>{const message=appliedSummary(event.data.results);if(message)setToast({message})}).catch(()=>{})
    }
    window.addEventListener('message',changed)
    return ()=>window.removeEventListener('message',changed)
  },[])
  const activeRun=useRef(false)
  const [applying,setApplying]=useState(null)
  // Results that could not be saved earlier are added once Job Point answers.
  const opened=Boolean(data)
  useEffect(()=>{if(opened&&!activeRun.current)void saveKeptResults().then(saved=>saved&&load()).catch(()=>{})},[opened])
  useEffect(()=>{
    if(!applying)return
    const warn=event=>{event.preventDefault();event.returnValue=''}
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[applying])
  async function applyJobs(jobs,answers={},{auto=false}={}){
    if(activeRun.current||!jobs.length||jobs.length>5)return
    activeRun.current=true
    const results=[]
    try{
      for(const job of jobs){
        setApplying({id:job.id,company:job.company,index:results.length+1,total:jobs.length,auto})
        try{
          const outcome=await applyJob(data,job,answers,{auto})
          results.push({jobId:job.id,...outcome})
        }catch(error){
          results.push({jobId:job.id,state:'Check application',message:error.message})
        }
      }
      await load().catch(()=>setToast({message:'Reload Applications to see the latest result.',error:true}))
      if(auto&&results[0].appId)setToast({message:'Auto-apply, '+(jobs[0].company||jobs[0].title)+': '+results[0].message})
      if(!auto&&jobs.length===1&&results[0].message)setToast({message:results[0].message,error:!results[0].appId})
      return results
    }finally{activeRun.current=false;setApplying(null)}
  }
  // Looks up unclear applications on their board, one at a time.
  const [checking,setChecking]=useState(''),looks=useRef(new Map())
  const unclear=data&&!applying&&!checking?nextCheck(data,looks.current):null
  useEffect(()=>{
    if(!unclear)return
    const {app,job,at}=unclear
    const timer=setTimeout(async()=>{
      looks.current.set(app.id,nextLook(false))
      setChecking(app.id)
      try{
        const result=await checkApplication(data,app,job)
        looks.current.set(app.id,nextLook(true))
        await load()
        const name=job.company&&job.company!=='Company not listed'?job.company:job.title
        if(result.status==='Submitted')setToast({message:'Your application to '+name+' was sent. '+result.message})
        else if(result.status==='Needs input')setToast({message:name+': '+result.message})
      }catch{/* It is tried again in ten minutes. */}
      finally{setChecking('')}
    },Math.max(3000,at-Date.now()))
    return ()=>clearTimeout(timer)
  },[unclear?.app.id,unclear?.at])
  // Auto-apply, one job at a time. The server decides again before each one.
  // The wait can be long, so use the profile and answers of that moment.
  const applyNow=useRef(null)
  applyNow.current=applyJobs
  const autoOn=Boolean(data)&&autoSettings(data.settings).on
  const [now,setNow]=useState(Date.now),[autoHold,setAutoHold]=useState(null)
  useEffect(()=>{
    if(!autoOn){setAutoHold(null);return}
    const timer=setInterval(()=>{load().catch(()=>{});setNow(Date.now())},60000)
    return ()=>clearInterval(timer)
  },[autoOn])
  const auto=useMemo(()=>autoOn?autoPlan(data,now):null,[autoOn,data,now])
  const autoJob=!applying&&!checking&&auto?.at&&auto.jobs[0]||null,autoAt=autoJob?Math.max(auto.at,autoHold?.until||0):0
  useEffect(()=>{
    if(!autoJob)return
    const timer=setTimeout(async()=>{
      const [result]=await applyNow.current([autoJob],{},{auto:true})||[]
      // Nothing was started, for example because Chrome has no Helper.
      setAutoHold(result&&!result.appId?{until:Date.now()+10*60000,problem:result.message}:null)
    },Math.max(5000,autoAt-Date.now()))
    return ()=>clearTimeout(timer)
  },[autoJob?.id,autoAt])
  const context={data,place,finding,applying,applyJobs,checking,auto:autoHold,reload:load,go,run,pending,show:(name,fields=null)=>{setPrefill(fields);setModal(name)},toast:(message,error=false)=>setToast({message,error})}
  if(place.name==='hosted'&&!isHosted)return <HostedLinkPage/>
  const signedIn=!needsHostedConnection()
  if(isCloud&&!data)return <CloudConnection byKey={place.name==='owner'} error={error} opening={hostedOpening} retry={()=>{setPlace(current());openHosted()}} onError={setError}/>
  if(isHosted&&!data)return <HostedConnection error={error} opening={hostedOpening} retry={openHosted}/>
  if(!data)return <div className="boot"><Mark size={48}/><h1>Job Point</h1><p>{error||'Opening your workspace…'}</p>{error&&<Button onClick={()=>location.reload()}>Reload</Button>}</div>
  const notifications=data.notices.filter(n=>!n.seen).length
  const newInbox=data.inbox.filter(n=>!n.seen).length
  const searchMatches=data.jobs.filter(j=>!j.archived && (withinWindow(j)||data.saved.includes(j.id)) && (j.title+' '+j.company+' '+j.skills.join(' ')).toLowerCase().includes(search.toLowerCase())).slice(0,6)
  const guest=data.account?.owner===false
  const screen={
    home:<Home {...context}/>,connect:<Connections key={place.query.board||'boards'} {...context}/>,discover:<Discover key="jobs" {...context}/>,saved:<Discover key="saved" {...context} savedOnly/>,applications:<Applications {...context}/>,inbox:<InboxPage {...context}/>,profile:<Profile {...context}/>,resume:<ResumeStudio {...context}/>,companies:<Companies {...context}/>,company:<Companies {...context}/>,outreach:<Outreach {...context}/>,workflows:<Workflows {...context}/>,integrations:<Integrations {...context}/>,account:<Account {...context}/>,help:<Help {...context}/>,invite:<Invite {...context}/>
  }
  const shownPage=guest&&ownerPages.includes(place.name)||!screen[place.name]?'home':place.name
  const navId=shownPage==='saved'?'discover':shownPage
  const follow=id=>event=>{if(event.metaKey||event.ctrlKey)return;event.preventDefault();go(id)}
  const tab=([id,label,Icon])=><a key={id} href={pathFor(id)} aria-current={id===navId?'page':undefined} onClick={follow(id)}><Icon size={20} aria-hidden="true"/><span>{label}</span></a>
  const inMore=more.some(([,links])=>links.some(([id])=>id===navId))
  const toggleMenu=()=>setMenu(!menu)
  const inPersonal=personal.some(([id])=>id===navId)
  const moreProps={type:'button','aria-expanded':menu,'aria-current':inMore?'page':undefined,onClick:toggleMenu}
  return <div className="workbench" onKeyDown={event=>{if(event.key==='Escape')setMenu(false)}}>
    <a className="skip" href="#main">Skip to content</a>
    <header className="topbar"><div>
      <a className="brand" href="/" onClick={follow('home')} aria-label="Job Point home"><Mark size={34}/><span>Job Point</span></a>
      <nav className="topbar-tabs" aria-label="Main navigation">{primary.map(tab)}{!guest&&<button {...moreProps}><LayoutGrid size={20} aria-hidden="true"/><span>More</span>{newInbox>0&&<i className="unread" aria-hidden="true"/>}</button>}</nav>
      <div className="topbar-actions">
        <IconButton label="Search jobs" icon={Search} onClick={()=>{setMenu(false);setModal('search')}}/>
        <IconButton icon={Bell} label={notifications?'Notifications, '+notifications+' unread':'Notifications'} onClick={()=>{setMenu(false);setModal('notices')}} active={notifications>0}/>
        {guest&&<button type="button" className="me" aria-label="Your menu" aria-expanded={menu} aria-current={inPersonal?'page':undefined} onClick={toggleMenu}><Initial data={data}/></button>}
      </div>
    </div></header>
    <nav className="bottombar" aria-label="Main navigation">{guest?primary.map(tab):<>{primary.slice(0,4).map(tab)}<button {...moreProps} aria-current={inMore||navId==='profile'?'page':undefined}><LayoutGrid size={20} aria-hidden="true"/><span>More</span>{newInbox>0&&<i className="unread" aria-hidden="true"/>}</button></>}</nav>
    {menu&&guest&&<><button className="menu-shade" aria-label="Close menu" onClick={()=>setMenu(false)}/><div className="more-menu my-menu" role="group" aria-label="Your menu">
      <div className="who"><Initial data={data}/><span><strong>{nameOf(data)}</strong><small>{data.account.email}</small></span></div>
      <a href="/connect?setup=helper" aria-label="Job Point Helper" onClick={event=>{if(event.metaKey||event.ctrlKey)return;event.preventDefault();go('connect',{setup:'helper'})}}><Puzzle size={20}/><span><strong>Job Point Helper</strong><small>Download it and connect your boards</small></span></a>
      {personal.map(([id,label,text,Icon])=><a key={id} href={pathFor(id)} aria-label={label} aria-current={id===navId?'page':undefined} onClick={follow(id)}><Icon size={20}/><span><strong>{label}</strong><small>{text}</small></span></a>)}
      <button type="button" onClick={signOutCloud}><LogOut size={20}/><span><strong>Sign out</strong></span></button>
    </div></>}
    {menu&&!guest&&<><button className="menu-shade" aria-label="Close menu" onClick={()=>setMenu(false)}/><div className="more-menu">
      <a className="more-profile" href="/profile" onClick={follow('profile')}><UserRound size={20}/><span><strong>Profile</strong></span></a>
      {more.map(([title,links])=><section key={title} aria-label={title}><h2>{title}</h2>{links.map(([id,label,text,Icon])=><a key={id} href={pathFor(id)} aria-label={label} aria-current={id===navId?'page':undefined} onClick={follow(id)}><Icon size={20}/><span><strong>{label}</strong><small>{text}</small></span>{id==='inbox'&&newInbox>0&&<b>{newInbox}</b>}</a>)}</section>)}
    </div></>}
    {applying&&<div className="apply-progress" role="status"><Zap size={18}/><span><strong>Applying to {applying.company}{applying.total>1?' ('+applying.index+' of '+applying.total+')':''}</strong> Keep this tab open until it finishes.</span></div>}
    <main id="main" className={'content page-'+shownPage} tabIndex={-1}><PageGuard key={shownPage}>{screen[shownPage]}</PageGuard></main>
    {modal==='job'&&<Modal title="Add a job" close={()=>setModal('')}><JobForm {...context} prefill={prefill} close={()=>setModal('')}/></Modal>}
    {modal==='search'&&<Modal title="Search jobs" close={()=>setModal('')}><Field label="Job title, company, or skill" placeholder="Search jobs…" value={search} onChange={e=>setSearch(e.target.value)} autoFocus/><div className="dialog-list">{searchMatches.map(j=><button key={j.id} onClick={()=>{go('discover',{job:j.id,feed:j.sample?'sample':'live'});setSearch('')}}><Logo company={j.company}/><span><strong>{j.title}</strong><small>{j.company} · {j.location}</small></span><ArrowRight size={15}/></button>)}{!searchMatches.length&&<Empty title="No matching jobs"/>}</div></Modal>}
    {modal==='notices'&&<Modal title="Notifications" close={()=>setModal('')}><div className="dialog-list">{data.notices.map(n=><div className="notice" key={n.id}><span className="notice-icon"><Bell size={15}/></span><div><strong>{n.title}</strong><p>{n.text}</p><small>{age(n.date)}</small></div></div>)}{!data.notices.length&&<Empty title="You’re caught up" icon={Bell}>{guest?'News about your applications appears here.':'Application and workflow updates will appear here.'}</Empty>}</div>{notifications>0&&<Button onClick={()=>run('notices','/notices/read', 'POST',{},'Notifications marked read')}>Mark all as read</Button>}</Modal>}
    {toast&&<div className={'toast '+(toast.error?'error':'')} role={toast.error?'alert':'status'}>{toast.error?<CircleHelp size={18}/>:<Check size={18}/>}<span>{toast.message}</span><IconButton label="Dismiss notification" icon={X} onClick={()=>setToast(null)}/></div>}
  </div>
}

const nameOf=data=>data.profile.demo?'Your Job Point':properName(data.profile.name)||'Your Job Point'
const Initial=({data})=><i className="initial" aria-hidden="true">{((data.profile.demo?'':data.profile.name.trim())||data.account.email||'W').slice(0,1).toUpperCase()}</i>

// A mistake on one page must not empty the whole site.
class PageGuard extends React.Component{
  state={failed:false}
  static getDerivedStateFromError(){return {failed:true}}
  componentDidCatch(error){console.error(error)}
  render(){return this.state.failed?<div className="card"><Empty icon={CircleHelp} title="This page did not open"><p>Your data is safe. Reload the page, or choose another one above.</p><Button tone="primary" onClick={()=>location.reload()}>Reload</Button></Empty></div>:this.props.children}
}
function HostedConnection({error,opening,retry}){
  const needsLink=needsHostedConnection()
  return <main className="boot hosted-boot"><section className="hosted-card"><Mark size={46}/><p className="hosted-name">Job Point</p><h1>{needsLink?'Connect your workspace':'Open your workspace'}</h1><p>{needsLink?'Access your jobs, resume and applications through this hosted site. Start Job Point on this computer and link your browser once.':'Allow Job Point to reach the private job engine running on this computer.'}</p>{error&&<div role="status" className="hosted-status">{error}</div>}<div className="button-row">{!needsLink&&<Button tone="primary" icon={ArrowRight} loading={opening} onClick={retry}>{error?'Try again':'Allow local workspace access'}</Button>}<a className={'button'+(needsLink?' primary':'')} href={localOrigin+'/hosted'}>{needsLink?'Connect local workspace':'Create a new link'} <ArrowRight size={16}/></a></div><small>Chrome may ask for permission to reach Job Point on your computer.</small></section></main>
}

// Google asks for its own mark and colours on this button.
function CloudConnection({byKey,error,opening,retry,onError}){
  // Google is the only way in that people see. The access key has its own
  // address, /owner, and shows up while Google is not set up yet.
  const [key,setKey]=useState(''),[busy,setBusy]=useState(''),[setup,setSetup]=useState(null),[down,setDown]=useState(false)
  const needsAuth=needsHostedConnection()
  const ask=()=>{setDown(false);return googleSetup().then(setSetup).catch(()=>setDown(true))}
  useEffect(()=>{if(needsAuth)ask()},[needsAuth])
  async function connect(event){
    event.preventDefault();setBusy('key');onError('')
    try{await signInCloud(key.trim());setKey('');retry()}catch(e){onError(e.message)}finally{setBusy('')}
  }
  async function withGoogle(){
    setBusy('google');onError('')
    try{await openGoogle('signin')}catch(e){onError(e.message);setBusy('')}
  }
  const open=setup?.open===true,withKey=byKey||setup&&!setup.clientId
  const checking=needsAuth&&(opening||!setup&&!down&&!byKey)
  // Somebody who comes for the first time reads what Job Point is.
  const welcome=needsAuth&&open&&!withKey&&!checking&&!beenHere()
  const text=welcome?'Job Point brings new jobs from many job boards together and shows the ones that fit your resume first.':!needsAuth?'This takes a moment.':checking?'One moment…':withKey?'Enter your access key to see your jobs and applications.':down?'Job Point does not answer right now. Please try again in a minute.':'Sign in to see your jobs and applications.'
  return <main className="boot hosted-boot"><section className="hosted-card"><Mark size={46}/><p className="hosted-name">Job Point</p><h1>{welcome?'Find jobs that fit you':needsAuth?'Welcome back':'Opening your workspace'}</h1><p>{text}</p>{error&&<div role="status" className="hosted-status">{error}</div>}
    {!needsAuth?<Button tone="primary" onClick={retry} loading={opening}>Open workspace</Button>:checking?null:<div className="stack" style={{width:'100%'}}>
      {withKey?<form className="stack" onSubmit={connect}><Field label="Access key" type="password" autoComplete="current-password" value={key} onChange={e=>setKey(e.target.value)} required/><Button tone="primary" icon={ArrowRight} type="submit" loading={busy==='key'}>Sign in</Button></form>:
        down?<Button tone="primary" onClick={ask}>Try again</Button>:
        <button type="button" className="button google-button" disabled={!!busy} onClick={withGoogle}><GoogleMark/><span>Continue with Google</span></button>}
      {open&&!withKey&&<p className="hosted-note">You get a private space of your own, and you can delete it at any time. <a href="/privacy">How your data is handled</a></p>}
      {!withKey&&<a className="text-link" href="/welcome">See how Job Point works</a>}
    </div>}
  </section></main>
}

function HostedLinkPage(){
  const [error,setError]=useState(''),[pending,setPending]=useState(false)
  async function link(){
    setPending(true)
    try{const result=await api('/hosted/link');location.assign(result.url)}catch(e){setError(e.message);setPending(false)}
  }
  return <main className="boot hosted-boot"><section className="hosted-card"><Mark size={46}/><p className="hosted-name">Job Point</p><h1>Link this browser</h1><p>Use your hosted Job Point page to access the workspace running on this computer.</p>{error&&<div role="status" className="hosted-status">{error}</div>}<div className="button-row"><Button tone="primary" icon={ArrowRight} loading={pending} onClick={link}>Open hosted Job Point</Button><a className="button" href="/">Local jobs</a></div></section></main>
}
createRoot(document.getElementById('root')).render(<App/>)
