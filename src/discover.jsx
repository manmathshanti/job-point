import React,{useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react'
import { JobText } from './job-text'
import { JobBrief } from './job-brief'
import { ArrowLeft, ArrowRight, ArrowUpRight, Bookmark, Building2, Check, CircleAlert, Clipboard, Clock3, EyeOff, FileText, Globe2, House, MapPin, Plus, RefreshCw, Search, Send, Share2, SlidersHorizontal, Sparkles, Users, Wallet, X } from 'lucide-react'
import { useBoardStatus } from './board-status'
import { Source } from './board-mark'
import { useGetJobs } from './get-jobs'
import { abroadOnly, boardNames, closeFit, companyPages, jobViews, newestFirst, openTab, shownViews, viewCounts } from './job-views'
import { canAutoApply } from './helper'
import { Basis, MoreSites } from './sources'
import { ApplyOnSite } from './applied'
import { listed } from './progress'
import { age, amount, Button, Chip, Choices, Empty, External, Field, Heading, IconButton, Logo, Match, MatchDial, Modal, Notice, Panel, Rows, Status, Tabs } from './ui'
import { openBoards } from '../shared/open-boards.mjs'
import { DAY, aiSpecialties, categories, cities, experienceRange, matchesAiSpecialty, matchesCity, matchesExperience, matchesRole, postingLabel, windows, withinWindow } from '../shared/job-discovery.mjs'

const fields=['title','company','location','url','source','mode','salary','years','skills','description']
export function JobForm({run,pending,go,close,data,toast,prefill}){
  const [input,setInput]=useState({ source:'Manual',mode:'Unspecified',...prefill })
  const [applied,setApplied]=useState(prefill?.applied===true)
  const [csv,setCsv]=useState(''),[rejected,setRejected]=useState([])
  const prop=key=>({value:input[key]||'',onChange:e=>setInput(x=>({...x,[key]:e.target.value}))})
  async function paste(){
    try {
      const captured=JSON.parse(await navigator.clipboard.readText())
      if(typeof captured?.title!=='string' || typeof captured?.company!=='string') throw Error()
      setInput(x=>({...x,...Object.fromEntries(fields.filter(k=>typeof captured[k]==='string').map(k=>[k,captured[k]]))}))
      toast('Listing imported. Review and add it.')
    } catch { toast('Copy a job with the Helper first, or type the details below.',true) }
  }
  async function submit(e){
    e.preventDefault()
    if(applied){
      const saved=await run('import','/applications/applied','POST',{job:input},'Saved as sent')
      if(saved){close();go('applications',{id:saved.id})}
      return
    }
    const result=await run('import','/jobs','POST',input,'Job added to your workspace')
    if(result){close();go('discover',{job:result.id,feed:'live'})}
  }
  return <div className="stack"><form onSubmit={submit} className="stack"><Button type="button" icon={Clipboard} onClick={paste}>Paste a job copied by the Helper</Button>
    <Rows><Field label="Job title" required {...prop('title')}/><Field label="Company" required {...prop('company')}/></Rows>
    <Field label="Original job link" placeholder="https://…" type="url" {...prop('url')}/>
    <Rows><Field label="Location" placeholder="Bengaluru" {...prop('location')}/><Field label="Work mode" as="select" {...prop('mode')}>{['Unspecified','Remote','Hybrid','On-site'].map(v=><option key={v}>{v}</option>)}</Field>
    <Field label="Source" as="select" {...prop('source')}>{['Manual',...data.portals].map(v=><option key={v}>{v}</option>)}</Field><Field label="Compensation" placeholder="₹25–35 LPA" {...prop('salary')}/>
    <Field label="Experience" placeholder="3–5 years" {...prop('years')}/><Field label="Skills" placeholder="React, TypeScript" {...prop('skills')}/></Rows>
    <Field as="textarea" rows="5" label="Job description" placeholder="Paste the responsibilities and requirements." {...prop('description')}/>
    <label className="check"><input type="checkbox" checked={applied} onChange={e=>setApplied(e.target.checked)}/> I already applied to this job</label>
    <Button tone="primary" icon={Plus} type="submit" loading={pending==='import'}>{applied?'Save as sent':'Add job'}</Button>
  </form><details className="plain-details"><summary>Add many jobs from a CSV file</summary>
    <form className="stack" onSubmit={async e=>{e.preventDefault();const result=await run('jobs-csv','/jobs/bulk','POST',{csv},r=>r.imported+' jobs imported · '+r.rejected.length+' skipped')
      if(result){setRejected(result.rejected);if(!result.rejected.length){close();go('discover',{feed:'live'})}}
    }}>
      <Field as="textarea" rows={5} label="CSV with title, company, location, url, source, and description columns" value={csv} onChange={e=>setCsv(e.target.value)} placeholder="title,company,location,url,source,description" required/>
      {rejected.map(r=><p key={r.row}>Row {r.row} · {r.message}</p>)}
      <Button type="submit" loading={pending==='jobs-csv'}>Import jobs</Button>
    </form>
  </details></div>
}

const experienceOptions=[['','Any'],['0:1','Up to 1 year'],['1:3','1–3 years'],['3:6','3–6 years'],['6:100','6+ years']]
const windowNames=Object.fromEntries(windows.map(([value,name])=>[value,value==='all'?'Any time':name]))
const plainFilter={mode:'',minimum:'',showHidden:false,sort:''}
const preferredRole=profile=>!profile.demo&&/\b(ai|ml|machine learning|data scien|generative)\b/i.test(profile.roles||profile.title)?'ai':''

// The one way to start an application, from any list of jobs.
export function useApply({data,run,go,applying,applyJobs,pending},helper){
  const byJob=useMemo(()=>new Map(data.applications.map(app=>[app.jobId,app])),[data.applications])
  async function apply(job){
    const existing=byJob.get(job.id)
    if(existing){go('applications',{id:existing.id});return}
    if(!job.browserApply||job.sample){
      const added=await run('apply-'+job.id,'/applications','POST',{jobId:job.id},'Application added')
      if(added?.[0])go('applications',{id:added[0].id})
      return
    }
    const [result]=await applyJobs([job])||[]
    if(!result?.appId)return
    if(result.next==='connect')go('connect',{board:result.board,application:result.appId})
    else if(result.next==='profile')go('profile',{application:result.appId})
    else if(result.state!=='Submitted')go('applications',{id:result.appId})
  }
  return {apply,byJob,pending:applying?'apply-'+applying.id:pending,manual:job=>!canAutoApply(data,job,helper)&&!job.sample}
}
// Boards write places, years and job types in many ways. Show them in one.
const workStyle=/^(hybrid|remote|on-?site)\s+-\s+/i
function placeText(location,short){
  const text=String(location||'').replace(workStyle,'').replace(/\s*\(All Areas\)/gi,'').trim()
  if(!text||/^unspecified$/i.test(text))return 'Location not given'
  if(/^(?:worldwide|asia)$/i.test(text))return /asia/i.test(text)?'Anywhere in Asia':'Anywhere in the world'
  if(!short)return text
  if(!text.includes(' · ')&&/,\s*India\b/i.test(text))return text.split(/\s*,\s*/).filter((part,index,all)=>!/^India$/i.test(part)&&all.indexOf(part)===index).slice(0,2).join(', ')||'India'
  const several=text.includes(' · ')
  const names=[...new Set(several?text.split(' · ').map(part=>part.split(',')[0].trim()):text.split(/\s*,\s*/))]
  if(!several&&names.length<4)return text
  return names.slice(0,2).join(', ')+(names.length>2?' +'+(names.length-2)+' more':'')
}
const yearsLabel=years=>years.replace(/\bYrs?\b/i,'years').replace(/(\d)\s*-\s*(?=\d)/,'$1–')
const typeName=type=>/full.?time/i.test(type)?'Full-time':/part.?time/i.test(type)?'Part-time':/intern/i.test(type)?'Internship':/contract/i.test(type)?'Contract':type
function RoleFacts({job,showUnlisted=false,short=false}){
  const years=experienceRange(job.years)?yearsLabel(job.years):''
  const style=String(job.location||'').match(workStyle)?.[1]
  const mode=job.mode&&job.mode!=='Unspecified'?job.mode:style?style[0].toUpperCase()+style.slice(1).toLowerCase():''
  const type=job.type&&job.type!=='Unspecified'?typeName(job.type):''
  return <ul className="role-facts">
    <li title={short?placeText(job.location):undefined}>{job.reach==='world'?<Globe2 size={16}/>:<MapPin size={16}/>}{placeText(job.location,short)}</li>
    {(years||showUnlisted)&&<li><Clock3 size={16}/><span>{years?years+(job.experienceBasis==='skill'?' in required skills':''):'Experience unlisted'}</span></li>}
    {job.salary&&<li><Wallet size={16}/>{job.salary}</li>}
    {mode&&mode!==job.location&&<li><House size={16}/>{mode}</li>}
    {type&&!(short&&type==='Full-time')&&<li>{type}</li>}
  </ul>
}
function ApplyAction({job,app,manualApply,pending,onClick,reload}){
  if(job.url&&manualApply&&!app)return <ApplyOnSite job={job} reload={reload}/>
  return <Button tone={app?'':'primary'} icon={app?ArrowRight:Send} loading={pending==='apply-'+job.id} onClick={onClick}>{app?'View application':job.sample?'Try application':job.browserApply?'Apply for me':'Start application'}</Button>
}
export function JobCard({job,reload,manualApply,select,save,saved,batch,toggle,checked,apply,pending,app,showUnlisted,inUs=false}){
  const fresh=!job.sample&&withinWindow(job,DAY)
  const {matched,permit}=job.match
  const caution=permit?job.reach==='gulf'?'Does not sponsor a work permit':'Asks for the right to work in the US':!inUs&&job.reach==='us'?'Meant for people who live in the US':!inUs&&job.reach==='gulf'?'Meant for people who live in the Gulf':''
  return <article className={'listing-card'+(checked?' chosen':'')}>
    <div className="listing-card-top"><Logo company={job.company} src={job.logo}/><div><strong>{job.company}</strong><small className={fresh?'fresh':''}>{postingLabel(job)}</small></div>
      {batch?<input type="checkbox" checked={checked} onChange={toggle} aria-label={'Select '+job.title}/>:!job.sample&&<MatchDial score={job.match.score}/>}
    </div>
    <h3><button className="listing-title" onClick={select}>{job.title}</button></h3>
    <RoleFacts job={job} short showUnlisted={showUnlisted}/>
    <div className="listing-fit">{caution&&<p className="caution"><CircleAlert size={16}/>{caution}</p>}{matched.length>0&&<p>You know {listed(matched.slice(0,3))}</p>}<p className="from">{job.sample?'Example':<>From <Source name={job.source}/></>}{app&&<Status value={app.status}/>}</p></div>
    <div className="listing-card-actions"><ApplyAction {...{job,app,manualApply,pending,reload}} onClick={apply}/><Button className="quiet-button" onClick={select}>View details</Button><IconButton icon={Bookmark} label={saved?'Remove saved job':'Save job'} active={saved} onClick={save}/></div>
  </article>
}

// Descriptions arrive as plain text. Show their headings and lists as such.
function Description({text}){
  const blocks=[]
  for(const raw of text.replace(/\r/g,'').split('\n')){
    const line=raw.trim(),bullet=line.match(/^(?:[•●▪◦*·–-]|\d{1,2}[.)])\s+(.*)/)
    if(!line)continue
    if(bullet){if(blocks.at(-1)?.list)blocks.at(-1).list.push(bullet[1]);else blocks.push({list:[bullet[1]]})}
    else if(line.length<70&&/:$/.test(line))blocks.push({title:line.slice(0,-1)})
    else blocks.push({text:line})
  }
  return <div className="full-description">{blocks.map((block,index)=>block.list?<ul key={index}>{block.list.map((line,i)=><li key={i}>{line}</li>)}</ul>:block.title?<h3 key={index}>{block.title}</h3>:<p key={index}>{block.text}</p>)}</div>
}
function JobDetail({job,data,place,run,go,pending,toast,closeDetail,apply,reload}){
  const app=data.applications.find(a=>a.jobId===job.id)
  const saved=data.saved.includes(job.id)
  const {match}=job
  async function share(){
    try{await navigator.clipboard.writeText(job.url||location.href);toast('Job link copied')}catch{toast('Could not copy the link',true)}
  }
  return <section className="role-details" aria-label="Selected job">
    <button className="back-link" onClick={closeDetail}><ArrowLeft size={18}/>Back to jobs</button>
    <header className="card role-head">
      <div className="role-employer"><Logo company={job.company} size="large" src={job.logo}/><div><button className="text-button" onClick={()=>go('company',{name:job.company})}>{job.company}</button><small>{postingLabel(job)} · {job.sample?'Example job':<>From <Source name={job.source}/></>}</small></div></div>
      <h1>{job.title}</h1>
      <RoleFacts job={job}/>
      <div className="role-actions">
        <ApplyAction job={job} app={app} manualApply={job.manualApply} pending={pending} onClick={apply} reload={reload}/>
        <Button icon={FileText} onClick={()=>go('resume',{job:job.id})}>Tailor resume</Button>
        <span><IconButton label={saved?'Remove saved job':'Save job'} icon={Bookmark} active={saved} onClick={()=>run('save','/jobs/'+job.id+'/save','POST',{},r=>r.active?'Job saved':'Removed from saved jobs')}/>
        <IconButton label="Copy job link" icon={Share2} onClick={share}/>
        <IconButton label="Hide job" icon={EyeOff} onClick={async()=>{if(await run('hide','/jobs/'+job.id+'/hide','POST',{},r=>r.active?'Job hidden':'Job restored'))closeDetail()}}/></span>
      </div>
      {!app&&!job.sample&&<p className="role-status">Already applied to this job? <button type="button" className="text-button" disabled={pending==='applied'} onClick={()=>run('applied','/applications/applied','POST',{jobId:job.id},'Saved as sent')}>Mark it as sent</button></p>}
      {app&&<p className="role-status"><Status value={app.status}/> You already added this job to your applications.</p>}
    </header>
    <div className="role-grid">
      <section className="card role-description"><h2>About the role</h2><JobBrief job={job}/><JobText job={job}>{text=><><Description text={text}/>{job.shortened&&<p className="text-goes-on">The posting goes on. Open the original to read the rest.</p>}</>}</JobText>{job.url&&<External className="button" href={job.url}>View original posting</External>}</section>
      <aside className="card role-fit" aria-label="How you match">
        <div className="fit-score"><span className="match-dial large" style={{'--score':match.score}} role="img" aria-label={match.score+' percent profile match'}><strong>{match.score}%</strong></span><div><h2>{match.score>=75&&match.tier!=='Strong match'?'Good match':match.tier}</h2><p>Compared with your profile</p></div></div>
        {match.good?.length?<div><h3>Why it fits</h3><ul className="fit-list good">{match.good.map(line=><li key={line}><Check size={17}/>{line}</li>)}</ul></div>:<p>Few points of your profile match this job.</p>}
        {match.gaps?.length>0&&<div><h3>Check before you apply</h3><ul className="fit-list gaps">{match.gaps.map(line=><li key={line}><CircleAlert size={17}/>{line}</li>)}</ul></div>}
        {job.skills.length>0&&<div><h3>Skills they ask for</h3><div className="chips">{job.skills.map(skill=><Chip key={skill} tone={match.matched.includes(skill)?'good':'muted'}>{match.matched.includes(skill)&&<Check size={14}/>}{skill}</Chip>)}</div></div>}
        {match.factors?.length>0&&<details className="plain-details score-breakdown"><summary>How this score is made</summary><ul>{match.factors.map(row=><li key={row.label}><span>{row.label}</span><strong>{row.max?row.points+' of '+row.max:row.points>0?'+'+row.points:row.points}</strong></li>)}</ul>{match.limited&&<p>{match.limited}</p>}</details>}
      </aside>
    </div>
    <SimilarJobs job={job} data={data} open={id=>go('discover',{...place.query,job:id})}/>
  </section>
}
// Other openings with the most words in common in their title.
const titleWords=title=>new Set(title.toLowerCase().match(/[a-z]{2,}/g)?.filter(word=>!/^(?:and|for|the|with|of|in|to|remote|india|senior|junior|lead)$/.test(word))||[])
function SimilarJobs({job,data,open}){
  const similar=useMemo(()=>{
    const hidden=new Set(data.hidden),applied=new Set(data.applications.map(app=>app.jobId)),mine=titleWords(job.title)
    if(!mine.size)return []
    return data.jobs.filter(other=>other.id!==job.id&&!other.sample===!job.sample&&!other.archived&&other.match.relevant!==false&&abroadOnly(other)===abroadOnly(job)&&(!abroadOnly(job)||other.reach===job.reach)&&!hidden.has(other.id)&&!applied.has(other.id)&&!(other.company===job.company&&other.title===job.title))
      .map(other=>{const words=titleWords(other.title);return {other,shared:[...words].filter(word=>mine.has(word)).length/Math.max(words.size,mine.size,1)}})
      .filter(item=>item.shared>=0.34).sort((a,b)=>b.shared-a.shared||b.other.match.score-a.other.match.score).slice(0,4).map(item=>item.other)
  },[job.id,data])
  if(!similar.length)return null
  return <section className="card similar" aria-labelledby="similar-jobs"><header className="section-head"><h2 id="similar-jobs">Similar jobs</h2></header>
    <div className="dialog-list">{similar.map(other=><button key={other.id} onClick={()=>open(other.id)}><Logo company={other.company} src={other.logo}/><span><strong>{other.title}</strong><small>{other.company} · {placeText(other.location,true)}</small></span>{!other.sample&&<MatchDial score={other.match.score}/>}<ArrowRight size={18}/></button>)}</div>
  </section>
}

export function Discover(props){
  const {data,place,run,go,show,savedOnly,applying,applyJobs}=props
  const query=place.query
  const personalized=!data.profile.demo&&Boolean(data.profile.roles||data.profile.title||data.profile.skills)
  // Worldwide, US and freelance jobs each have a tab of their own.
  const reach=!savedOnly&&query.feed!=='sample'&&query.reach!=='you'&&jobViews[query.reach]?query.reach:''
  const profileMode=!savedOnly&&!reach&&query.feed!=='sample'&&(query.profile==='1'||(personalized&&!Object.values(query).some(Boolean)))
  const role=(profileMode||reach)&&!query.role?'':query.role==='all'?'':query.role??(savedOnly||query.feed==='sample'?'':preferredRole(data.profile))
  const specialty=role==='ai'?(query.specialty||''):''
  const city=query.city||''
  const liveFeed=query.feed!=='sample'
  const freshMode=!savedOnly&&query.fresh==='1'
  const [filter,setFilter]=useState(plainFilter)
  const [filterOpen,setFilterOpen]=useState(false)
  const [search,setSearch]=useState(query.q||'')
  const [limit,setLimit]=useState(12)
  const [batch,setBatch]=useState(false)
  const [selected,setSelected]=useState([])
  const [batchReview,setBatchReview]=useState(null)
  const [autoResult,setAutoResult]=useState(null)
  const [autoConfirmed,setAutoConfirmed]=useState(false)
  const [time,setTime]=useState(Date.now)
  const span=windows.find(item=>item[0]===(query.age||(profileMode||reach?'all':'8d')))||windows.find(item=>item[0]==='8d')
  const {count:connected,isConnected,helper}=useBoardStatus(data)
  const {step,getJobs,report}=useGetJobs(props,isConnected)
  const source=query.source||'',sort=filter.sort||'date'
  const {apply,byJob:appByJob,pending,manual:needsManualApply}=useApply(props,helper)
  const counts=useMemo(()=>viewCounts(data),[data]),working=connected+data.sources.filter(item=>item.enabled&&openBoards[item.type]).length
  const openJob=data.jobs.find(job=>job.id===query.job)
  const route=savedOnly?'saved':'discover'
  // Opening a job and coming back leaves the list as it was.
  const spot=useRef(0)
  useLayoutEffect(()=>{if(!query.job&&spot.current){window.scrollTo(0,spot.current);spot.current=0}},[query.job])
  function update(next){
    if('job' in next)spot.current=next.job&&!query.job?window.scrollY:spot.current
    else setLimit(12)
    go(route,{...query,...(profileMode?{profile:'1'}:{}),...('age' in next?{fresh:''}:{}),...next,...(next.role===''?{role:'all'}:{})})
  }
  // Views start clean, so that an old filter never hides jobs without a reason.
  function open(next){setSearch('');setFilter(plainFilter);setLimit(12);go('discover',next)}
  useEffect(()=>{
    const timer=setInterval(()=>setTime(Date.now()),60000)
    return ()=>clearInterval(timer)
  },[])
  const activeJobs=useMemo(()=>data.jobs.filter(job=>{
    if(savedOnly)return data.saved.includes(job.id)
    if(job.archived||data.hidden.includes(job.id)!==filter.showHidden||(!job.sample)!==liveFeed)return false
    return reach?jobViews[reach].has(job):!profileMode||jobViews.you.has(job)
  }),[data,savedOnly,filter.showHidden,liveFeed,profileMode,reach])
  const strong=job=>job.match.score>=75
  // Tabs about your profile show the jobs close to it first, newest on top.
  const byProfile=(profileMode||Boolean(reach))&&sort==='date'
  const auto=job=>canAutoApply(data,job,helper)&&!appByJob.has(job.id)
  const pool=useMemo(()=>activeJobs.filter(job=>{
    if(!matchesCity(job,city)||!matchesRole(job,role)||!matchesAiSpecialty(job,specialty))return false
    if(filter.mode&&job.mode!==filter.mode||filter.minimum&&job.match.score<Number(filter.minimum))return false
    return !search||[job.title,job.company,job.location,...job.skills].join(' ').toLowerCase().includes(search.trim().toLowerCase())
  }).sort((a,b)=>{
    // US-only jobs share one highest score, so compare what is under it.
    if(sort==='score')return b.match.score-a.match.score||(reach?(b.match.points||0)-(a.match.points||0):0)||newestFirst(a,b)
    return (byProfile?Number(closeFit(b))-Number(closeFit(a)):0)||newestFirst(a,b)
  }),[activeJobs,city,role,specialty,filter,sort,search,byProfile,reach])
  const includeUnlisted=query.unlisted==='1'
  const rangeMatches=job=>matchesExperience(job,query.exp)
  const boards=boardNames(data)
  const inSource=job=>!source||(source===companyPages?!boards.includes(job.source)&&job.source!=='Manual':job.source===source)
  const inTime=job=>{
    if(savedOnly||!liveFeed)return true
    if(freshMode)return withinWindow(job,DAY,time)
    const hasDate=['Published','Posted'].includes(job.dateBasis)&&Number.isFinite(Date.parse(job.posted))
    return span[0]==='all'||!hasDate||withinWindow(job,span[2],time)
  }
  const eligible=pool.filter(job=>rangeMatches(job)||includeUnlisted&&!experienceRange(job.years))
  const candidates=pool.filter(job=>(!query.strong||strong(job))&&(!query.auto||auto(job)))
  const eligibleJobs=eligible.filter(job=>(!query.strong||strong(job))&&(!query.auto||auto(job)))
  const inExperience=candidates.filter(job=>inTime(job)&&inSource(job)&&rangeMatches(job))
  const unlisted=query.exp?candidates.filter(job=>inTime(job)&&inSource(job)&&!experienceRange(job.years)):[]
  const allSources=eligibleJobs.filter(inTime)
  const visible=allSources.filter(inSource)
  // What each quick choice would show together with the other filters.
  const inView=eligible.filter(job=>inTime(job)&&inSource(job))
  const strongCount=inView.filter(job=>strong(job)&&(!query.auto||auto(job))).length
  const autoCount=inView.filter(job=>auto(job)&&(!query.strong||strong(job))).length
  const freshCount=eligibleJobs.filter(job=>inSource(job)&&withinWindow(job,DAY,time)).length
  const further=byProfile?visible.findIndex(job=>!closeFit(job)):-1
  const selectedJobs=visible.filter(job=>selected.includes(job.id))
  const supported=selectedJobs.length>0&&selectedJobs.length<=5&&selectedJobs.every(auto)
  const toggle=id=>setSelected(value=>value.includes(id)?value.filter(v=>v!==id):[...value,id])
  async function queueBatch(auto){
    if(auto){
      const results=await applyJobs(batchReview)
      if(!results)return
      setAutoResult(results)
    }else{
      const added=await run('batch','/applications','POST',{jobIds:selectedJobs.map(j=>j.id)})
      if(!added)return
      go('applications',{stage:'ready'})
    }
    setBatchReview(null)
    setBatch(false)
    setSelected([])
  }
  if(openJob){const selectedJob={...openJob,manualApply:needsManualApply(openJob)};return <JobDetail job={selectedJob} {...props} pending={pending} closeDetail={()=>update({job:''})} apply={()=>apply(selectedJob)}/>}
  const roleLabel=role?categories.find(([key])=>key===role)?.[1]:''
  const place_=city?(city==='Remote'?'':' in '+city):''
  const title=savedOnly?'Saved jobs':!liveFeed?'Example jobs':freshMode?'New today':reach?jobViews[reach].title:profileMode?'Jobs for you':source?(source===companyPages?'Jobs on company pages':'Jobs on '+source):(city==='Remote'?'Remote ':'')+(roleLabel?roleLabel+' jobs':city==='Remote'?'jobs':'All jobs')+place_
  const setFresh=on=>update(on?{fresh:'1',age:'24h',previousAge:span[0]}:{fresh:'',age:query.previousAge||(profileMode||reach?'all':'8d'),previousAge:''})
  // Every active filter is listed above the results and can be removed there.
  const active=[
    role&&[roleLabel,()=>update({role:'',specialty:''})],
    specialty&&[aiSpecialties.find(([id])=>id===specialty)?.[1],()=>update({specialty:''})],
    city&&[city,()=>update({city:''})],
    query.exp&&[experienceOptions.find(([id])=>id===query.exp)?.[1]||'Experience',()=>update({exp:'',unlisted:''})],
    !savedOnly&&liveFeed&&!freshMode&&span[0]!=='all'&&[(span[0]==='1h'?'Past hour':'Last '+windowNames[span[0]]),()=>update({age:'all'})],
    source&&[source,()=>update({source:''})],
    filter.mode&&[filter.mode,()=>setFilter({...filter,mode:''})],
    filter.minimum&&[filter.minimum+'% or higher',()=>setFilter({...filter,minimum:''})],
    filter.showHidden&&['Hidden jobs',()=>setFilter({...filter,showHidden:false})]
  ].filter(Boolean)
  const clear=()=>savedOnly?(setSearch(''),setFilter(plainFilter),go('saved')):open(reach?openTab(reach):profileMode?openTab('you'):{role:'all',age:'all'})
  const cityOptions=['','Delhi NCR','Noida','Mumbai','Pune','Bengaluru','Hyderabad','Remote']
  const view=savedOnly?'saved':!liveFeed?'':reach||(profileMode?'you':'all')
  return <div className="jobs">
    <header className="page-head"><div><h1>{title}</h1><p>{savedOnly?'Your shortlist, ready when you are.':!liveFeed?'Made-up jobs to try Job Point with.':<>Collected from {working} job {working===1?'board':'boards'} and employer sites{data.lastSync?.date&&', checked '+age(data.lastSync.date).toLowerCase()}.</>}</p></div>
      <div className="head-actions">{!savedOnly&&<Button icon={RefreshCw} onClick={getJobs} loading={!!step}>{step||'Get new jobs'}</Button>}<Button icon={Plus} onClick={()=>show('job')}>Add a job</Button></div></header>
    {report}
    <Tabs label="Job views" className="job-tabs" value={view} onChange={id=>id==='saved'?go('saved'):open(id==='all'?{role:'all',age:'8d'}:openTab(id))} options={[...shownViews(data).filter(id=>id!=='you'||personalized||profileMode).map(id=>[id,jobViews[id].name,counts[id]]),['all','All jobs'],['saved','Saved',data.saved.length]]}/>
    {['you','world','freelance'].includes(view)&&<Basis profile={data.profile} go={go}/>}
    {view==='us'&&<Notice tone="warn" icon={Globe2} title="Ask before you apply">Most of these employers want somebody who lives in the US. Ask if they hire from India, and which hours you would work.</Notice>}
    {view==='gulf'&&<Notice tone="warn" icon={Globe2} title="Ask before you apply">Most of these employers want somebody who lives in the Gulf. Ask if they hire from India, or if they sponsor a visa.</Notice>}
    <section className="job-search" role="search" aria-label="Search jobs">
      <label><Search size={20}/><input aria-label="Filter jobs" placeholder="Role, skill or company" value={search} onChange={e=>{setSearch(e.target.value);setLimit(12)}}/>{search&&<IconButton icon={X} label="Clear search" onClick={()=>setSearch('')}/>}</label>
      <label className="job-search-city"><MapPin size={20}/><select aria-label="City" value={city} onChange={e=>update({city:e.target.value})}><option value="">Any city</option>{[...new Set([...cities,...(city?[city]:[])])].map(name=><option key={name}>{name}</option>)}</select></label>
      <Button icon={SlidersHorizontal} onClick={()=>setFilterOpen(true)}>Filters{active.length>0&&<b>{active.length}</b>}</Button>
    </section>
    {!savedOnly&&liveFeed&&<div className="quick" role="group" aria-label="Quick filters">
      <button type="button" aria-pressed={freshMode} onClick={()=>setFresh(!freshMode)}><Clock3 size={17}/>New today <b>{amount(freshCount)}</b></button>
      {(!reach||strongCount>0||query.strong)&&<button type="button" aria-pressed={!!query.strong} onClick={()=>update({strong:query.strong?'':'1'})}><Sparkles size={17}/>Strong matches <b>{amount(strongCount)}</b></button>}
      {(!reach||autoCount>0||query.auto)&&<button type="button" aria-pressed={!!query.auto} onClick={()=>update({auto:query.auto?'':'1'})}><Send size={17}/>Job Point can apply <b>{amount(autoCount)}</b></button>}
    </div>}
    <div className="results-bar">
      <p role="note"><strong>{amount(visible.length)} {visible.length===1?'job':'jobs'}</strong></p>
      {active.length>0&&<div className="active-filters">{active.map(([name,remove])=><button key={name} type="button" aria-label={'Remove filter '+name} onClick={remove}>{name}<X size={15}/></button>)}<button type="button" className="text-button" onClick={clear}>Clear all</button></div>}
      <div className="results-tools">{visible.length>0&&<button className="text-button" aria-label={batch?'Cancel':'Select several'} onClick={()=>{setBatch(!batch);setSelected([])}}>{batch?'Cancel':<>Select<span className="wide"> several</span></>}</button>}
        <label className="sort"><span>Sort</span><select aria-label="Sort jobs" value={sort} onChange={e=>setFilter({...filter,sort:e.target.value})}><option value="date">Newest first</option><option value="score">Best match first</option></select></label></div>
    </div>
    {unlisted.length>0&&<div className="experience-coverage"><span>{inExperience.length} {inExperience.length===1?'job matches':'jobs match'} this experience. {unlisted.length} {unlisted.length===1?'does':'do'} not say.</span><button type="button" className="text-button" aria-pressed={includeUnlisted} onClick={()=>update({unlisted:includeUnlisted?'':'1'})}>{includeUnlisted?'Hide them':'Show them too'}</button></div>}
    {visible.length?<div className="listing-grid">{visible.slice(0,limit).map((job,index)=><React.Fragment key={job.id}>{index>0&&index===further&&<header className="listing-divide"><h2>Less close to your profile</h2><p>These ask for more experience or for other skills.</p></header>}<JobCard reload={props.reload} job={job} manualApply={needsManualApply(job)} select={()=>update({job:job.id})} save={()=>run('save','/jobs/'+job.id+'/save','POST',{},r=>r.active?'Job saved':'Removed from saved jobs')} saved={data.saved.includes(job.id)} batch={batch} toggle={()=>toggle(job.id)} checked={selected.includes(job.id)} apply={()=>apply(job)} pending={pending} app={appByJob.get(job.id)} showUnlisted={includeUnlisted} inUs={reach==='us'||reach==='gulf'}/></React.Fragment>)}</div>:
      liveFeed&&!savedOnly&&!data.jobs.some(job=>!job.sample&&!job.archived)?<div className="card"><Empty icon={Search} title="No jobs here yet"><p>Connect a job board and Job Point adds its new jobs every hour.</p><Button tone="primary" onClick={()=>go('connect')}>Connect job boards</Button></Empty></div>:
      <div className="card"><Empty icon={savedOnly?Bookmark:Search} title={savedOnly?'No saved jobs yet':'No jobs match these filters'}><p>{savedOnly?'Tap the bookmark on any job to keep it here.':'Try another city, or clear the filters to see everything.'}</p>{savedOnly?<Button tone="primary" onClick={()=>go('discover')}>Find jobs</Button>:<Button tone="primary" onClick={clear}>Clear filters</Button>}</Empty></div>}
    {visible.length>limit&&<div className="more-results"><Button onClick={()=>setLimit(n=>n+12)}>Show more jobs</Button><small>{limit} of {amount(visible.length)}</small></div>}
    {['world','us','gulf','freelance'].includes(view)&&<MoreSites profile={data.profile} group={view==='world'?'us':view}/>}
    {batch&&<div className="batch-bar" role="region" aria-label="Selected jobs"><span><strong>{selectedJobs.length} selected</strong>{selectedJobs.length>0&&!supported&&<small>To apply together, pick up to 5 jobs that say “Apply for me”.</small>}</span><Button disabled={!selectedJobs.length||pending==='batch'} onClick={()=>queueBatch(false)}>Add to applications</Button><Button tone="primary" icon={Send} disabled={!supported} onClick={()=>{setAutoConfirmed(false);setBatchReview(selectedJobs)}}>Apply for me</Button></div>}
    {batchReview&&<ApproveJobs jobs={batchReview} applying={applying} approved={autoConfirmed} setApproved={setAutoConfirmed} close={()=>{if(!applying)setBatchReview(null)}} send={()=>queueBatch(true)}/>}
    {autoResult&&<ApplyResults data={data} results={autoResult} close={()=>setAutoResult(null)} open={id=>{setAutoResult(null);go('applications',{id})}}/>}
    {filterOpen&&<Modal className="drawer" title="Filters" close={()=>setFilterOpen(false)} footer={<><Button onClick={clear} disabled={!active.length}>Clear all</Button><Button tone="primary" onClick={()=>setFilterOpen(false)}>Show {amount(visible.length)} {visible.length===1?'job':'jobs'}</Button></>}>
      <Choices label="Kind of work" options={categories} value={role} onChange={id=>update({role:id,specialty:'',job:''})}/>
      {role==='ai'&&<Choices label="AI specialty" options={aiSpecialties.map(([id,name])=>[id,id?name:'Any'])} value={specialty} onChange={id=>update({specialty:id})}/>}
      <Choices label="City" options={cityOptions.map(name=>[name,name||'Any city'])} value={city} onChange={name=>update({city:name})}/>
      {!savedOnly&&liveFeed&&<Choices label="Posted" className="publication-filters" options={windows.map(([id])=>[id,windowNames[id]])} value={span[0]} onChange={id=>update({age:id})}/>}
      <Choices label="Experience they ask for" options={experienceOptions} value={query.exp||''} onChange={id=>update({exp:id,unlisted:''})}/>
      <Choices label="Where you work" options={['','Remote','Hybrid','On-site'].map(mode=>[mode,mode||'Any'])} value={filter.mode} onChange={mode=>setFilter({...filter,mode})}/>
      <Choices label="Job board" options={[['','All'],...boards.map(name=>[name,name,allSources.filter(job=>job.source===name).length]).filter(([name,,count])=>count||name===source||data.boards.some(board=>board.name===name)),[companyPages,companyPages,allSources.filter(job=>!boards.includes(job.source)&&job.source!=='Manual').length]]} value={source} onChange={name=>update({source:name})}/>
      <details className="plain-details"><summary>More options</summary><Rows>
        <Field label="Other source" as="select" value={source===companyPages?'':source} onChange={e=>update({source:e.target.value})}>{['',...data.portals,'Manual'].map(source=><option key={source} value={source}>{source||'All sources'}</option>)}</Field>
        <Field label="Lowest match (%)" type="number" min="0" max="99" value={filter.minimum} onChange={e=>setFilter({...filter,minimum:e.target.value})}/></Rows>
        <label className="check"><input type="checkbox" checked={filter.showHidden} onChange={e=>setFilter({...filter,showHidden:e.target.checked})}/> Show jobs I have hidden</label>
        <label className="check"><input type="checkbox" checked={!liveFeed} onChange={e=>update({feed:e.target.checked?'sample':'live'})}/> Show example jobs instead</label>
      </details>
    </Modal>}
  </div>
}
// The same two dialogs serve the job list and the application queue.
export function ApproveJobs({jobs,applying,approved,setApproved,close,send}){
  return <Modal title={'Apply to '+jobs.length+(jobs.length===1?' job?':' jobs?')} close={close} footer={<><Button disabled={!!applying} onClick={close}>Not now</Button><Button tone="primary" icon={Send} loading={!!applying} disabled={!approved} onClick={send}>Send {jobs.length===1?'application':'applications'}</Button></>}>
    <p>Job Point fills in each form with your saved resume and board profile, then sends it. It stops and asks you if a form needs an answer it does not have.</p>
    <ul className="batch-review-list">{jobs.map(job=><li key={job.id}><Logo company={job.company}/><div><strong>{job.title}</strong><small>{job.company} · {job.browserApply}</small></div><Match job={job}/></li>)}</ul>
    <label className="check"><input type="checkbox" checked={approved} onChange={e=>setApproved(e.target.checked)}/> Yes, apply to {jobs.length===1?'this job':'these jobs'} for me</label>
  </Modal>
}
export function ApplyResults({data,results,close,open}){
  const sent=results.filter(result=>result.state==='Submitted').length
  return <Modal title={sent===results.length?(sent===1?'Application sent':'All '+sent+' applications sent'):sent+' of '+results.length+' applications sent'} close={close} footer={<Button tone="primary" onClick={close}>Done</Button>}>
    <ul className="batch-review-list">{results.map(result=>{const job=data.jobs.find(job=>job.id===result.jobId);return <li key={result.jobId}><Logo company={job?.company}/><div><strong>{job?.title}</strong><small>{result.message}</small></div>{result.state==='Submitted'?<Status value="Submitted"/>:result.appId&&<Button onClick={()=>open(result.appId)}>Open</Button>}</li>})}</ul>
  </Modal>
}
export function Companies({data,place,go}){
  const [search,setSearch]=useState(''),[location,setLocation]=useState('')
  const company=place.query.name,guest=data.account?.owner===false
  const listings=data.jobs.filter(j=>!j.archived&&withinWindow(j))
  const names=[...new Set(listings.map(j=>j.company))].sort((a,b)=>a.localeCompare(b))
  const results=names.filter(c=>c.toLowerCase().includes(search.toLowerCase()))
  const letters=[...new Set(results.map(c=>c.slice(0,1).toUpperCase()))]
  if(company){
    const jobs=listings.filter(j=>j.company===company)
    const example=jobs[0]||data.jobs.find(job=>job.company===company)
    const cities=[...new Set(jobs.map(j=>j.location))].sort()
    const filtered=location?jobs.filter(j=>j.location===location):jobs
    return <><button className="back-link" onClick={()=>go('companies')}><ArrowLeft size={18}/>All companies</button><header className="page-head company-head"><Logo company={company} size="large"/><div><h1>{company}</h1><p>{[example?.industry,example?.size&&example.size+' employees',example?.employerType].filter(Boolean).join(' · ')||jobs.length+' open '+(jobs.length===1?'job':'jobs')+' in your list'}</p></div>{!guest&&<div className="head-actions"><Button icon={Users} onClick={()=>go('outreach',{company})}>Find someone who works there</Button></div>}</header>
      <Panel title="Open jobs" action={cities.length>1&&<Field label="Location" as="select" value={location} onChange={e=>setLocation(e.target.value)}><option value="">All locations</option>{cities.map(l=><option key={l}>{l}</option>)}</Field>}>{filtered.length?<div className="dialog-list">{filtered.map(j=><button key={j.id} onClick={()=>go('discover',{job:j.id,feed:j.sample?'sample':'live'})}><span><strong>{j.title}</strong><small>{j.location} · {j.sample?'Example':'From '+j.source}</small></span>{!j.sample&&<Match job={j}/>}<ArrowRight size={18}/></button>)}</div>:<Empty title="No open jobs right now" icon={Building2}/>}</Panel></>
  }
  return <><Heading title="Companies" description="Every employer with an open job in your list."/>
    <label className="job-search solo"><Search size={20}/><input aria-label="Find a company" placeholder="Find a company" value={search} onChange={e=>setSearch(e.target.value)}/></label>
    <div className="letter-list">{letters.map(l=><a key={l} href={'#letter-'+l}>{l}</a>)}</div>
    {letters.map(l=><section className="company-group" key={l} id={'letter-'+l}><h2>{l}</h2><div className="company-grid">{results.filter(c=>c[0].toUpperCase()===l).map(c=>{const count=listings.filter(j=>j.company===c).length;return <button key={c} onClick={()=>go('company',{name:c})}><Logo company={c}/><span><strong>{c}</strong><small>{count} open {count===1?'job':'jobs'}</small></span><ArrowRight size={17}/></button>})}</div></section>)}
    {!results.length&&<div className="card"><Empty title="No company with that name" icon={Building2}/></div>}</>
}
