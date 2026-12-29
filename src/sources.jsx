// Where jobs come from besides the boards you sign in to, and what they are
// matched against.
import React,{useState} from 'react'
import { ArrowUpRight, Plus } from 'lucide-react'
import { listed } from './progress'
import { amount, Button, Logo } from './ui'
import { openBoards } from '../shared/open-boards.mjs'

const words=value=>String(value||'').split(',').map(part=>part.trim()).filter(Boolean)
const rolesOf=profile=>words(profile.roles||profile.title)

// Says in one line why these jobs are shown.
export function Basis({profile,go}){
  const roles=rolesOf(profile)
  if(profile.demo||!roles.length)return null
  const skills=words(profile.skills).length,years=String(profile.experience||'').match(/\d+(?:\.\d+)?/)?.[0],places=words(profile.locations)
  const parts=[
    roles.length>2?roles[0]+' and '+(roles.length-1)+' more roles':listed(roles),
    skills>0&&amount(skills)+(skills===1?' skill':' skills'),
    years&&years+(years==='1'?' year':' years')+' of experience',
    places.length>0&&places.slice(0,4).join(' or ')
  ].filter(Boolean)
  return <p className="basis">Matched to your profile: {parts.join(', ')}. <button className="text-button" onClick={()=>go('profile')}>Change</button></p>
}

// Everything Job Point reads without a sign-in: the open boards, and one entry
// for each employer whose own job page it checks.
export function openLists(data){
  const results=new Map((data.lastSync?.results||[]).map(result=>[result.id,result])),counts=new Map()
  for(const job of data.jobs)if(!job.sample&&!job.archived)counts.set(job.sourceId,(counts.get(job.sourceId)||0)+1)
  const boards=data.sources.filter(source=>openBoards[source.type]).map(source=>({...openBoards[source.type],type:source.type,id:source.id,on:source.enabled,jobs:counts.get(source.id)||0,last:results.get(source.id)}))
    .sort((a,b)=>Object.keys(openBoards).indexOf(a.type)-Object.keys(openBoards).indexOf(b.type))
  const companies=new Map()
  for(const source of data.sources.filter(source=>source.enabled&&!openBoards[source.type])){
    const company=companies.get(source.company)||{name:source.company,jobs:0,failed:false,waiting:false}
    company.jobs+=counts.get(source.id)||0
    company.failed||=Boolean(results.get(source.id)?.error)
    company.waiting||=!results.has(source.id)
    companies.set(source.company,company)
  }
  const pages=[...companies.values()].sort((a,b)=>b.jobs-a.jobs||a.name.localeCompare(b.name))
  return {boards,pages,pageJobs:pages.reduce((total,page)=>total+page.jobs,0)}
}
export function CompanyPages({pages,go,choose=true}){
  const [all,setAll]=useState(false)
  if(!pages.length)return null
  const hiring=pages.filter(page=>page.jobs>0),failed=pages.filter(page=>page.failed),waiting=pages.filter(page=>page.waiting&&!page.failed)
  const quiet=pages.filter(page=>!page.jobs&&!page.failed&&!page.waiting)
  return <section className="company-pages" id="companies" aria-labelledby="company-pages">
    <header className="section-head"><div><h2 id="company-pages">Company career pages</h2><p>Straight from {pages.length} employers, with no job board in between.</p></div>{choose&&<Button onClick={()=>go('integrations')}>Choose companies</Button>}</header>
    <ul className="company-wall">{(all?hiring:hiring.slice(0,20)).map(page=><li key={page.name}><button onClick={()=>go('company',{name:page.name})} aria-label={page.name+', '+page.jobs+(page.jobs===1?' job':' jobs')}><Logo company={page.name} size="small"/><span>{page.name}</span><b>{amount(page.jobs)}</b></button></li>)}
      {hiring.length>20&&<li><button className="more" onClick={()=>setAll(!all)}>{all?'Show fewer':'Show '+(hiring.length-20)+' more'}</button></li>}</ul>
    {(quiet.length>0||failed.length>0||waiting.length>0)&&<details className="plain-details"><summary>{quiet.length+failed.length+waiting.length} more companies without a job for you right now</summary>
      {quiet.length>0&&<p><strong>Nothing for your roles:</strong> {listed(quiet.map(page=>page.name))}.</p>}
      {failed.length>0&&<p><strong>Did not answer last time:</strong> {listed(failed.map(page=>page.name))}. Job Point tries again by itself.</p>}
      {waiting.length>0&&<p><strong>Read next:</strong> {listed(waiting.map(page=>page.name))}.</p>}</details>}
  </section>
}

// These sites do not let other apps collect their jobs, so Job Point only opens
// a search there that is already filled in.
export function searchLinks(profile){
  const roles=rolesOf(profile),role=roles[0]||'AI Engineer',place=words(profile.locations).find(name=>!/^remote$/i.test(name))||'India'
  const ai=/\b(?:ai|ml|machine learning|llm|genai|artificial intelligence|data scien)/i.test(roles.join(' ')||role)
  const query=values=>new URLSearchParams(values).toString()
  const linkedin=values=>'https://www.linkedin.com/jobs/search/?'+query({keywords:roles.slice(0,4).map(name=>'"'+name+'"').join(' OR ')||role,...values})
  return {
    india:['Jobs in India',[
      ['LinkedIn','Posted in the last 24 hours',linkedin({location:'India',f_TPR:'r86400'})],
      ['Indeed',role+' in '+place,'https://in.indeed.com/jobs?'+query({q:role,l:place,sort:'date'})],
      ['Glassdoor','With salaries and reviews','https://www.glassdoor.co.in/Job/jobs.htm?'+query({'sc.keyword':role})],
      ['Wellfound','Startup jobs in India',ai?'https://wellfound.com/role/l/ai-engineer/india':'https://wellfound.com/location/india'],
      ['Cutshort',ai?'AI jobs at Indian startups':'Jobs at Indian startups',ai?'https://cutshort.io/jobs/artificial-intelligence-ai-jobs':'https://cutshort.io/jobs'],
      ['Y Combinator','Its startups in India','https://www.ycombinator.com/jobs/location/india']
    ]],
    freelance:['Freelance projects',[
      ['Upwork','Newest projects first','https://www.upwork.com/nx/search/jobs/?'+query({q:role,sort:'recency'})],
      ['Freelancer','Projects you can bid on','https://www.freelancer.com/jobs/?'+query({keyword:role})],
      ['Contra','Independent work, posted by clients','https://contra.com/opportunities'],
      ['Toptal','Freelance network with a screening','https://www.toptal.com/talent/apply'],
      ['Braintrust','Contract and freelance jobs','https://app.usebraintrust.com/jobs/'],
      ['micro1','Remote AI projects','https://www.micro1.ai/experts/opportunities']
    ]],
    us:['US and worldwide remote',[
      ['LinkedIn, US remote','Posted in the last 7 days',linkedin({location:'United States',f_WT:'2',f_TPR:'r604800'})],
      ['Turing','Remote jobs with US companies','https://www.turing.com/jobs'],
      ['Arc','Remote developer jobs',ai?'https://arc.dev/remote-jobs/ai':'https://arc.dev/remote-jobs'],
      ['Uplers','Remote jobs for people in India','https://platform.uplers.com/talent/all-opportunities'],
      ['Crossover','Full-time remote jobs','https://www.crossover.com/jobs'],
      ['Y Combinator, remote','Remote jobs at its startups','https://www.ycombinator.com/jobs/location/remote']
    ]],
    gulf:['Jobs in Dubai and the Gulf',[
      ['LinkedIn, UAE remote','Posted in the last 7 days',linkedin({location:'United Arab Emirates',f_WT:'2',f_TPR:'r604800'})],
      ['LinkedIn, Dubai','All jobs, last 24 hours',linkedin({location:'Dubai, United Arab Emirates',f_TPR:'r86400'})],
      ['Naukrigulf','From the makers of Naukri','https://www.naukrigulf.com/'],
      ['Bayt','The largest job site in the Gulf','https://www.bayt.com/en/uae/jobs/'],
      ['GulfTalent','Jobs for professionals','https://www.gulftalent.com/uae/jobs'],
      ['Indeed, UAE',role+' in Dubai','https://ae.indeed.com/jobs?'+query({q:role,l:'Dubai',sort:'date'})]
    ]]
  }
}
const Links=({links})=><ul className="link-list">{links.map(([name,text,href])=><li key={name}><a href={href} target="_blank" rel="noreferrer"><Logo company={name} size="small"/><span><strong>{name}</strong><small>{text}</small></span><ArrowUpRight size={18}/></a></li>)}</ul>
export function SearchElsewhere({data,show}){
  return <section className="elsewhere" aria-labelledby="elsewhere">
    <header className="section-head"><div><h2 id="elsewhere">Search these too</h2><p>Their rules don’t let other apps collect jobs, so each link opens a search there, filled in for you where the site allows it.</p></div></header>
    <div className="link-groups">{Object.values(searchLinks(data.profile)).map(([title,links])=><section className="card" key={title} aria-label={title}><h3>{title}</h3><Links links={links}/></section>)}</div>
    <div className="elsewhere-foot"><p>Applied to a job on one of them? Add it, and it shows up under Applications.</p><Button icon={Plus} onClick={()=>show('job',{applied:true})}>Add one you sent</Button></div>
  </section>
}
// The group that belongs to a tab on the Jobs page.
export function MoreSites({profile,group}){
  const [title,links]=searchLinks(profile)[group]
  return <section className="card more-sites" aria-label={'More sites for '+title.toLowerCase()}><header className="section-head"><div><h2>More places for {title.replace(/^[A-Z](?=[a-z])/,letter=>letter.toLowerCase())}</h2><p>Job Point can’t collect jobs from these sites, but they are worth a look.</p></div></header><Links links={links}/></section>
}
