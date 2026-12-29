import { test, expect } from '@playwright/test'
process.env.WAYPOINT_DB=':memory:'
const {match,getSkills,saysFullyRemote,viewJobs}=await import('../server/jobs.mjs')
const profile={title:'AI Engineer',roles:'AI Engineer, Generative AI Engineer',skills:'Python, GenAI, RAG',experience:'2',locations:'',workMode:'Any',resume:'Built LLM services.',history:'',company:'',exclusions:'',salary:''}
const job=(title,years)=>({title,company:'Example',description:'',location:'Pune',mode:'Unspecified',salary:'',years,skills:['Python','LLM','Generative AI','RAG'],posted:new Date().toISOString(),dateBasis:'Published'})

test('a role asking for two or more extra years is never a strong match and says why',()=>{
  const fit=match(job('AI Engineer','1-3 years'),profile)
  const stretch=match(job('AI Engineer','3-5 years'),profile)
  const senior=match(job('AI Engineer','5-8 years'),profile)
  expect(fit.score).toBeGreaterThanOrEqual(75)
  expect(stretch.score).toBeLessThan(fit.score)
  expect(senior.score).toBeLessThan(75)
  expect(senior.tier).toBe('Broader match')
  expect(senior.gaps.join(' ')).toContain('Requires 5-8 years')
  expect(match(job('AI Engineer','5-8 years'),{...profile,experience:''}).score).toBeGreaterThanOrEqual(75)
})

test('a posting that lists no experience stays below one that fits, and says so',()=>{
  const fit=match(job('AI Engineer','1-3 years'),profile)
  const unknown=match(job('AI Engineer',''),profile)
  expect(unknown.score).toBe(85)
  expect(unknown.score).toBeLessThan(fit.score)
  expect(unknown.limited).toContain('does not list the experience')
  expect(unknown.gaps.join(' ')).toContain('Experience not listed')
  // Without a saved level there is nothing to compare.
  expect(match(job('AI Engineer',''),{...profile,experience:''}).limited).toBeUndefined()
})

test('another profession with AI in its title is not a job for an engineer',()=>{
  const fits=(title,more)=>match(job(title,'1-3 years'),{...profile,...more}).relevant
  for(const title of ['Visual Designer - Generative AI','AI Video Creator & Editor','AI Animator','AI/ML Trainer','Trainers- Forward Deployed AI Engineer','AI & ML Faculty','Senior Product Manager - AI Products','AI Sales Specialist','Account Executive - AI Security'])expect(fits(title),title).toBe(false)
  for(const title of ['AI Product Engineer','Machine Learning Engineer, Video','AI Developer for Content Creators','GEN AI - Professional','AI Consultant','Lead Data Scientist - Generative AI'])expect(fits(title),title).toBe(true)
  // One target role without AI in its name used to let these in.
  const mixed={roles:'AI Engineer, Forward Deployed Engineer, Automation Engineer'}
  for(const title of ['Visual Designer - Generative AI','Marketing Manager - AI','Senior Product Manager - AI Products'])expect(fits(title,mixed),title).toBe(false)
  for(const title of ['Automation Engineer','Forward Deployed Engineer - AI','QA Automation Engineer','AI Engineer','EMT3_VM_Python_Gen_AI_Developer'])expect(fits(title,mixed),title).toBe(true)
  // Somebody who looks for that work gets it.
  expect(fits('Senior Product Manager - AI Products',{roles:'AI Engineer, AI Product Manager'})).toBe(true)
  expect(fits('AI/ML Trainer',{roles:'AI Trainer'})).toBe(true)
})

test('an internship is not recommended to someone who already works',()=>{
  const intern=match(job('Machine Learning Internship at Ahmedabad','0-1 years'),profile)
  expect(intern).toMatchObject({relevant:false,score:40})
  expect(intern.limited).toContain('internship')
  expect(intern.gaps.join(' ')).toContain('Internship')
  expect(match({...job('AI Engineer','1-3 years'),type:'Internship'},profile).relevant).toBe(false)
  // Not for a student, for someone who wants one, or for "Internal" and "International".
  expect(match(job('AI Engineer Intern',''),{...profile,experience:'0'}).relevant).toBe(true)
  expect(match(job('AI Engineer Intern',''),{...profile,roles:'AI Engineer Intern'}).relevant).toBe(true)
  expect(match(job('AI Engineer, Internal Tools, International','1-3 years'),profile).relevant).toBe(true)
})

test('a senior or lead role without stated years is not a strong match for a junior',()=>{
  const junior={...profile,experience:'1.5'}
  for(const title of ['Lead AI Engineer','Senior Generative AI Engineer']){
    const lead=match(job(title,''),junior)
    expect(lead.relevant).toBe(true)
    expect(lead.score).toBeLessThanOrEqual(74)
  }
  expect(match(job('Senior Generative AI Engineer',''),junior).limited).toContain('senior and lead roles')
  expect(match(job('Senior Generative AI Engineer','1-3 years'),junior).score).toBeGreaterThan(74)
  expect(match(job('Member of Technical Staff, AI Engineer',''),junior).score).toBeGreaterThan(74)
  expect(match(job('Senior Generative AI Engineer',''),{...profile,experience:'6'}).score).toBeGreaterThan(74)
})

test('the score breakdown adds up to the displayed score',()=>{
  for(const item of [job('AI Engineer','1-3 years'),job('Lead Data Scientist','4-8 years'),job('Head of AI','10-15 years')]){
    const result=match(item,profile)
    const total=result.factors.reduce((sum,row)=>sum+row.points,0)
    if(!result.limited)expect(Math.abs(total-result.score)).toBeLessThanOrEqual(3)
    else expect(result.score).toBeLessThanOrEqual(74)
  }
})

test('common names for the same skill are recognized',()=>{
  expect(getSkills('Large Language Models, GenAI, retrieval augmented generation')).toEqual(expect.arrayContaining(['LLM','Generative AI','RAG']))
  expect(match(job('AI Engineer','1-3 years'),profile).missing).toEqual([])
})
test('everyday words are not skills, and the skills with those names still are',()=>{
  for(const text of ['You will go above and beyond, excel in a fast-paced team, spark new ideas and work with the rest of the company.','Go above and beyond. Excel in your role. React quickly to incidents.','Own our Go-to-market plan and go live on time.','We react to feedback and rest on weekends.','• Go beyond the brief\n• Excel at writing'])
    expect(getSkills(text),text).toEqual([])
  const found=[['Experience with Go, REST and Excel.',['Go','REST','Excel']],['python, go, react, spark',['Python','Go','React','Spark']],['Go developer who builds RESTful services',['Go','REST']],['Golang and rest apis',['Go','REST','REST APIs']],
    ['Strong MS excel and Apache spark',['Excel','Spark']],['Built apps in React and react native',['React']],['Skills:\nGo\nExcel\nReact.js',['Go','Excel','React']],['Services in Go and Java',['Go','Java']]]
  for(const [text,skills] of found)expect(getSkills(text).sort(),text).toEqual([...skills].sort())
})
test('card facts run together are not shown as a description',()=>{
  const job={id:'1',title:'AI Engineer',company:'Example',location:'Remote',years:'1-4 Yrs',salary:'Not disclosed',source:'Naukri',skills:[],posted:'',description:'1-4 YrsNot disclosedRemote'}
  const [facts,real]=viewJobs({profile:{title:'AI Engineer'},jobs:[job,{...job,id:'2',description:'1-4 Yrs Remote. Build retrieval systems.'}]})
  expect(facts).toMatchObject({description:'',salary:''})
  expect(real.description).toContain('Build retrieval systems')
})
test('a posting that says it is fully remote fits a remote preference',()=>{
  for(const text of ['Why join:\n- Stock ownership alongside salary\n- Fully remote within India','Location: Remote','This is a 100% remote role working with US clients.','Permanent work from home'])
    expect(saysFullyRemote(text),text).toBe(true)
  for(const text of ['Secure remote access and VPN','This role is not fully remote.','Fully remote for the first 3 months','Hybrid, not a fully remote role','Fully remote in the US','Fully remote (US only)','Remote-friendly environment','Work with remote teams','Worked asynchronously as part of a fully-remote, distributed team','We are a fully remote company',''])
    expect(saysFullyRemote(text),text).toBe(false)
  const profile={title:'AI Engineer',roles:'AI Engineer',skills:'Python, LangChain',locations:'Mumbai, Remote',experience:'1.5'}
  const job={id:'1',title:'AI Engineer - LLM Agents',company:'Example',location:'Anywhere in India/Multiple Locations',mode:'Unspecified',salary:'',years:'1-3 years',experienceBasis:'listing',skills:['Python','LangChain'],posted:'',description:'Build agents.\n- Fully remote within India'}
  const view=(changes={})=>viewJobs({profile,jobs:[{...job,...changes}]})[0]
  expect(view()).toMatchObject({mode:'Remote',match:{local:true,tier:'Strong match'}})
  expect(view().match.good).toContain('Fully remote, according to the posting')
  expect(view({location:'Work From Home',description:''})).toMatchObject({mode:'Remote',match:{local:true,tier:'Strong match'}})
  // A stated work mode always wins over the text.
  expect(view({mode:'On-site'})).toMatchObject({mode:'On-site',match:{local:false}})
})
test('a "May work from home" label is shown as a possibility, not as remote',()=>{
  const profile={title:'AI Engineer',roles:'AI Engineer',skills:'Python',locations:'Mumbai, Remote',experience:'3'}
  const job={id:'1',title:'AI Engineer',company:'Example',location:'Bangalore May work from home',mode:'Unspecified',salary:'',years:'3-6 years',experienceBasis:'listing',skills:['Python'],posted:'',description:''}
  const [labelled,plain]=viewJobs({profile,jobs:[job,{...job,id:'2',location:'Bangalore'}]})
  expect(labelled).toMatchObject({location:'Bangalore',mode:'Unspecified',match:{local:false,tier:'Broader match'}})
  expect(labelled.match.gaps).toContain('Outside your preferred locations · the board says it may allow work from home')
  expect(labelled.match.score-plain.match.score).toBe(16)
  expect(plain.match.gaps).toContain('Outside your preferred locations')
  // A posting without a place is not outside the wanted places.
  expect(viewJobs({profile,jobs:[{...job,location:'Unspecified'}]})[0].match.gaps).toContain('Location not listed · check the posting')
})
test('LLM as a law degree is not an AI role',()=>{
  const profile={title:'AI Engineer',roles:'AI Engineer, GenAI Engineer',skills:'Python, LLM',locations:'Pune',experience:'1.5'}
  const at=title=>viewJobs({profile,jobs:[{id:'1',title,company:'Example',location:'Pune/Maharashtra',mode:'Unspecified',salary:'',years:'1-3 years',experienceBasis:'listing',skills:['LLM'],posted:'',description:''}]})[0].match
  for(const title of ['Senior Associate - Legal - LLB/LLM','Senior Associate - Indirect Taxation - LLB/LLM','Legal Counsel (LLM)'])
    expect(at(title),title).toMatchObject({relevant:false,tier:'Broader match'})
  for(const title of ['LLM Engineer','Legal AI Engineer - LLM','GenAI Developer - LLM/RAG'])expect(at(title).relevant,title).toBe(true)
})
