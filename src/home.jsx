import React,{useMemo,useState} from 'react'
import { ArrowRight, BriefcaseBusiness, Building2, Check, CircleHelp, Flag, Globe2, Handshake, ClipboardCheck, FileUp, Link2, Mail, MapPin, MessageCircleQuestion, Puzzle, Search, Send, UserRound } from 'lucide-react'
import { BoardMark } from './board-mark'
import { useBoardStatus } from './board-status'
import { JobCard, useApply } from './discover'
import { AutoApply } from './auto-apply'
import { Basis, openLists } from './sources'
import { closeFit, jobViews, newestFirst, openTab, shownViews, viewCounts } from './job-views'
import { actionsFor, groupOf, isNew, listed, stageGroups } from './progress'
import { amount, age, Button, Empty, properName } from './ui'
import { DAY, cities, withinWindow } from '../shared/job-discovery.mjs'

const icons={helper:Puzzle,check:CircleHelp,answer:MessageCircleQuestion,board:Link2,send:Send,mail:Mail,profile:UserRound}
const viewIcons={you:BriefcaseBusiness,world:Globe2,us:Flag,gulf:Building2,freelance:Handshake}
const greeting=hour=>hour<5||hour>=17?'Good evening':hour<12?'Good morning':'Good afternoon'
const shown=5

// The first visit of somebody new: one thing to do, and what comes after it.
function Welcome({data,go}){
  return <div className="home welcome"><section className="hero" aria-label="Welcome"><h1>Welcome to Job Point</h1><p>Add your resume, and Job Point finds jobs that fit it.</p>
    <div className="button-row"><Button onClick={()=>go('profile',{section:'resume'})} icon={FileUp}>Add your resume</Button><button className="text-button" onClick={()=>go('profile',{section:'wants'})}>I have no resume at hand</button></div></section>
    <section className="card" aria-labelledby="what-next"><h2 id="what-next">What happens then</h2><ol className="steps">
      <li><strong>You check your profile</strong><p>Job Point fills it in from your resume. You correct it and save.</p></li>
      <li><strong>Your jobs arrive</strong><p>Job Point reads {data.sources.filter(source=>source.enabled).length} job lists and puts the ones that fit you first. New jobs come in every hour while you use it.</p></li>
      <li><strong>You connect your job boards</strong><p>Do you have an account on {listed(data.boards.map(item=>item.name)).replace(/ and (?=[^,]*$)/,' or ')}? Add Job Point Helper to Chrome on a computer, and their jobs come here too.</p><Button icon={Puzzle} onClick={()=>go('connect',{setup:'helper'})}>Get Job Point Helper</Button></li></ol></section>
  </div>
}
export function Home(props){
  const {data,go,run,finding}=props
  const guest=data.account?.owner===false
  const board=useBoardStatus(data)
  const {apply,pending,byJob,manual}=useApply(props,board.helper)
  const [text,setText]=useState(''),[city,setCity]=useState(''),[all,setAll]=useState(false)
  const actions=useMemo(()=>actionsFor(data,board),[data,board.helper,board.isConnected])
  const {matches,strong}=useMemo(()=>{
    const hidden=new Set(data.hidden),applied=new Set(data.applications.map(app=>app.jobId))
    const open=data.jobs.filter(job=>!job.sample&&!job.archived&&!hidden.has(job.id)&&!applied.has(job.id)&&job.match.relevant!==false)
    const strong=open.filter(job=>job.match.score>=75)
    if(strong.length)return {matches:strong.sort(newestFirst),strong:true}
    // Few lists have jobs for some professions. Then the next best is worth a look.
    return {matches:open.filter(jobViews.you.has).sort((a,b)=>Number(closeFit(b))-Number(closeFit(a))||newestFirst(a,b)),strong:false}
  },[data])
  const fresh=matches.filter(job=>withinWindow(job,DAY)).length
  const first=data.profile.demo?'':properName(data.profile.name).split(' ')[0]
  const applications=data.applications.filter(app=>!app.sample)
  const count=stage=>applications.filter(app=>groupOf(data,app)===stage).length
  const views=shownViews(data)
  const now=new Date(),counts=useMemo(()=>viewCounts(data),[data]),lists=useMemo(()=>openLists(data),[data])
  if(isNew(data))return <Welcome data={data} go={go}/>
  // Not every profession has freelance or US jobs. An empty tile helps nobody.
  const kinds=guest?views.filter(id=>id==='you'||counts[id]>0):views
  return <div className="home">
    <section className="hero" aria-label="Find jobs">
      <p className="hero-date">{new Intl.DateTimeFormat('en-IN',{weekday:'long',day:'numeric',month:'long'}).format(now)}</p>
      <h1>{greeting(now.getHours())}{first?', '+first:''}</h1>
      <p>{matches.length?<><strong>{amount(matches.length)} {matches.length===1?'job fits':'jobs fit'} {strong?'you well':'your roles'}</strong>{fresh?' and '+amount(fresh)+' came in today.':'.'}</>:finding?'Job Point is looking through the job lists for you. The first jobs show up here in about a minute.':'Search for a role, or connect your job boards to fill your list.'}</p>
      <form className="hero-search" role="search" onSubmit={event=>{event.preventDefault();go('discover',{q:text.trim(),city,role:'all',age:'all'})}}>
        <label><Search size={20}/><input aria-label="Role, skill or company" placeholder="Role, skill or company" value={text} onChange={event=>setText(event.target.value)}/></label>
        <label><MapPin size={20}/><select aria-label="City" value={city} onChange={event=>setCity(event.target.value)}><option value="">Any city</option>{cities.map(name=><option key={name}>{name}</option>)}</select></label>
        <Button type="submit">Find jobs</Button>
      </form>
    </section>
    {kinds.length>1&&<nav className="explore" aria-label="Kinds of jobs">{kinds.map(id=>{const Icon=viewIcons[id];return <button key={id} data-view={id} onClick={()=>go('discover',openTab(id))}><span className="explore-icon"><Icon size={22}/></span><span><strong>{jobViews[id].name}</strong><small>{jobViews[id].about}</small></span><b>{amount(counts[id])}</b></button>})}</nav>}
    <div className="home-grid">
      <div className="home-main">
        <section aria-labelledby="needs-you">
          <header className="section-head"><h2 id="needs-you">Needs you{actions.length>0&&<b>{actions.length}</b>}</h2></header>
          {actions.length?<ul className="todo">{(all?actions:actions.slice(0,shown)).map(({id,kind,title,text,button,to})=>{const Icon=icons[kind];return <li key={id} className={kind}><span className="todo-icon"><Icon size={20}/></span><div><strong>{title}</strong><p>{text}</p></div><Button tone={id===actions[0].id?'primary':''} onClick={()=>go(...to)}>{button}</Button></li>})}</ul>:
            <div className="all-clear"><span><ClipboardCheck size={24}/></span><div><strong>Nothing needs you right now</strong><p>Questions, replies and applications to approve will show up here.</p></div></div>}
          {actions.length>shown&&<button className="text-button" onClick={()=>setAll(!all)}>{all?'Show fewer':'Show all '+actions.length}</button>}
        </section>
        <section aria-labelledby="best-matches">
          <header className="section-head"><h2 id="best-matches">{strong||!matches.length?'Best matches, newest first':'Jobs for your roles'}</h2>{matches.length>0&&<button className="text-button" onClick={()=>go('discover',strong?{profile:'1',strong:'1',age:'all'}:openTab('you'))}>See all {amount(matches.length)} <ArrowRight size={16}/></button>}</header>
          <Basis profile={data.profile} go={go}/>
          {matches.length?<div className="listing-grid">{matches.slice(0,6).map(job=><JobCard key={job.id} reload={props.reload} job={job} manualApply={manual(job)} select={()=>go('discover',{job:job.id})} save={()=>run('save','/jobs/'+job.id+'/save','POST',{},r=>r.active?'Job saved':'Removed from saved jobs')} saved={data.saved.includes(job.id)} apply={()=>apply(job)} pending={pending} app={byJob.get(job.id)}/>)}</div>:
            finding?<div className="card" role="status"><Empty icon={Search} title="Looking for your jobs…"><p>Job Point reads many job lists and keeps what fits your profile. You can look around meanwhile.</p></Empty></div>:
            <div className="card"><Empty icon={Search} title="No strong matches yet"><p>Connect a job board or add more skills to your profile.</p><Button onClick={()=>go('discover',{role:'all',age:'all'})}>Browse all jobs</Button></Empty></div>}
        </section>
      </div>
      <aside className="home-side">
        <AutoApply {...props}/>
        <section className="card" aria-labelledby="home-applications">
          <header className="section-head"><h2 id="home-applications">Your applications</h2></header>
          {guest&&!applications.length?<p className="soon">When you apply to a job, you can follow it here.</p>:<ul className="stage-list">{stageGroups.filter(([id])=>id!=='closed').map(([id,label])=><li key={id}><button data-stage={id} onClick={()=>go('applications',{stage:id})}><span>{label}</span><strong>{count(id)}</strong></button></li>)}</ul>}
          {(!guest||applications.length>0)&&<Button onClick={()=>go('applications')}>Open applications</Button>}
        </section>
        <section className="card" aria-labelledby="home-boards">
          <header className="section-head"><h2 id="home-boards">Job boards</h2></header>
          <ul className="board-list">{data.boards.map(item=>{const linked=board.isConnected(item);return <li key={item.id}><BoardMark id={item.id}/><span>{item.name}</span><small className={linked?'on':''}>{board.helper.checking?'Checking…':linked?<><Check size={15}/> Connected</>:'Not connected'}</small></li>})}
            {guest&&lists.pageJobs>0&&<li><span className="board-mark pages"><Building2 size={18}/></span><span>Company pages</span><small className="on">{amount(lists.pageJobs)} {lists.pageJobs===1?'job':'jobs'}</small></li>}
            {lists.boards.filter(item=>item.on).map(item=><li key={item.id}><BoardMark id={item.type}/><span>{item.name}</span><small className="on">{amount(item.jobs)} {item.jobs===1?'job':'jobs'}</small></li>)}</ul>
          <Button onClick={()=>go('connect')}>Manage boards</Button>
          {data.lastSync?.date&&<p className="quiet">Jobs last checked {age(data.lastSync.date).toLowerCase()}</p>}
        </section>
      </aside>
    </div>
  </div>
}
