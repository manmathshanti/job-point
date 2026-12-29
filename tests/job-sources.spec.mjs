// Job lists that need no sign-in. The answers below have the fields that the
// live services returned on 23 December 2026. No test reaches the network.
import { test, expect } from '@playwright/test'
import { hackerNewsRow } from '../server/job-sources.mjs'
import { isFreelance, openTo, reachOf } from '../shared/job-discovery.mjs'
import { alertLinks, alertSubject } from '../server/job-alerts.mjs'
import { experienceFromDescription, postingLabel } from '../shared/job-discovery.mjs'
import { helperVersion } from '../shared/helper-version.mjs'

const recent=days=>new Date(Date.now()-days*86400000).toISOString()
const comment=(text,extra={})=>({objectID:'50720001',parent_id:50716606,created_at:recent(3),comment_text:text,...extra})

test('open job lists are read, filtered to your roles and kept up to date',async()=>{
  const {change,read}=await import('../server/store.mjs'),{refresh,viewJobs}=await import('../server/jobs.mjs')
  const original=structuredClone(read()),realFetch=globalThis.fetch
  const calls=[],released=recent(1)
  let edited=false,closed=false,down=false
  const greenhouse=[
    {id:910001,title:'AI Engineer',location:{name:'Pune, India'},absolute_url:'https://careers.example.com/910001',first_published:recent(2),updated_at:recent(2)},
    {id:910002,title:'AI Engineer',location:{name:'Tokyo, Japan'},absolute_url:'https://careers.example.com/910002',first_published:recent(2),updated_at:recent(2)},
    {id:910003,title:'Payroll Specialist',location:{name:'Pune, India'},absolute_url:'https://careers.example.com/910003',first_published:recent(2),updated_at:recent(2)}
  ]
  const himalayas=(name,company,extra={})=>({title:name,companyName:company,employmentType:'Full Time',minSalary:2000000,maxSalary:3000000,currency:'INR',salaryPeriod:'annual',locationRestrictions:['India'],description:'<p>Build RAG with Python.</p>',
    pubDate:Math.floor(Date.now()/1000)-86400,expiryDate:Math.floor(Date.now()/1000)+86400*20,applicationLink:'https://himalayas.app/companies/x/jobs/'+encodeURIComponent(company)+'?utm_source=api',guid:'https://himalayas.app/companies/x/jobs/'+encodeURIComponent(company),...extra})
  globalThis.fetch=async address=>{
    const url=new URL(address)
    calls.push(url.pathname)
    if(url.hostname==='boards-api.greenhouse.io'){
      if(down)return new Response('',{status:503})
      const id=url.pathname.match(/\/jobs\/(\d+)$/)?.[1]
      if(id)return Response.json({content:edited?'&lt;p&gt;Now at least 3 years of experience with Python.&lt;/p&gt;':'&lt;p&gt;1-2 years of experience with Python and RAG.&lt;/p&gt;'})
      return Response.json({jobs:(closed?greenhouse.slice(1):greenhouse).map(job=>edited?{...job,updated_at:recent(0)}:job)})
    }
    if(url.hostname==='api.smartrecruiters.com'){
      if(/postings\/\d+$/.test(url.pathname))return Response.json({postingUrl:'https://jobs.smartrecruiters.com/Example/920001-ai-engineer',jobAd:{sections:{jobDescription:{text:'<p>Build agents.</p>'},qualifications:{text:'<p>2 years of experience</p>'}}}})
      return Response.json({totalFound:2,content:[{id:'920001',name:'AI Engineer',releasedDate:released,location:{city:'pune',country:'in',hybrid:true},typeOfEmployment:{label:'Full-time'}},{id:'920002',name:'Store Manager',releasedDate:released,location:{city:'Pune',country:'in'}}]})
    }
    if(url.hostname==='himalayas.app'){
      const abroad=url.searchParams.get('country')!=='IN'
      return Response.json({jobs:url.searchParams.get('page')==='1'&&!abroad?[himalayas('Generative AI Engineer','Remote Example'),himalayas('AI Engineer','Own Page'),himalayas('AI Engineer','Expired Example',{expiryDate:1})]:[]})
    }
    if(url.hostname==='hn.algolia.com'){
      if(url.pathname.endsWith('/search_by_date'))return Response.json({hits:[{objectID:'50716606',title:'Ask HN: Who is hiring? (December 2026)'}]})
      return Response.json({nbPages:1,hits:[comment('Forum Example | AI Engineer | REMOTE (India) | ₹12–22 LPA | Full-time<p>We build with RAG.'),comment('A reply | AI Engineer | Remote (India)',{objectID:'50720002',parent_id:50720001})]})
    }
    throw Error('Unexpected request to '+url.hostname)
  }
  const source=(type,slug,company,extra={focused:true})=>({id:type.toLowerCase()+':'+slug,type,slug,company,enabled:true,...extra})
  const again=()=>change(state=>{for(const result of state.lastSync.results)result.date=recent(1)})
  const list=()=>viewJobs(read()).filter(job=>!job.sample&&!job.archived)
  try{
    change(state=>{
      Object.assign(state.profile,{demo:false,roles:'AI Engineer, Generative AI Engineer',skills:'Python, RAG',experience:'1.5',locations:'Pune, Remote'})
      state.sources=[source('Greenhouse','ownpage','Own Page'),source('SmartRecruiters','Example','Smart Example'),source('Himalayas','india','Himalayas'),source('HackerNews','who-is-hiring','Hacker News')]
      state.jobs=[];state.applications=[];state.saved=[];state.resumes=[];state.lastSync=null
    })
    const first=await refresh()
    expect(first.results.map(result=>result.error).filter(Boolean)).toEqual([])
    expect(first.left).toBe(0)
    // Other countries, other roles, a closed job and a copy of an employer's own posting stay out.
    expect(list().map(job=>job.company+' · '+job.source).sort()).toEqual(['Forum Example · Hacker News','Own Page · Greenhouse','Remote Example · Himalayas','Smart Example · SmartRecruiters'])
    const by=name=>list().find(job=>job.company===name)
    expect(by('Own Page')).toMatchObject({location:'Pune, India',years:'1–2 years',url:'https://careers.example.com/910001'})
    expect(by('Smart Example')).toMatchObject({location:'Pune, India',mode:'Hybrid',years:'2 years',url:'https://jobs.smartrecruiters.com/Example/920001-ai-engineer'})
    expect(by('Remote Example')).toMatchObject({location:'India',mode:'Remote',salary:'₹20–30 LPA',url:'https://himalayas.app/companies/x/jobs/Remote%20Example?utm_source=api'})
    expect(by('Forum Example')).toMatchObject({mode:'Remote',salary:'₹12–22 LPA',url:'https://news.ycombinator.com/item?id=50720001'})
    // A second check right away asks nobody. A later one reads only what changed.
    calls.length=0
    await refresh()
    expect(calls).toEqual([])
    again()
    await refresh()
    expect(calls.filter(path=>/\/jobs\/\d+$|postings\/\d+$/.test(path))).toEqual([])
    expect(by('Own Page').years).toBe('1–2 years')
    edited=true;again()
    await refresh()
    expect(by('Own Page').years).toMatch(/3 years/)
    // A company that does not answer keeps its jobs. A job it removed goes away.
    down=true;again()
    expect((await refresh()).results.find(result=>result.id==='greenhouse:ownpage').error).toBe('HTTP 503')
    expect(by('Own Page')).toBeTruthy()
    down=false;closed=true;again()
    await refresh()
    expect(by('Own Page')?.source).toBe('Himalayas')
    // New roles are looked up at once.
    calls.length=0
    change(state=>{state.profile.roles='Payroll Specialist'})
    await refresh()
    expect(calls).toContain('/v1/boards/ownpage/jobs')
    expect(list().some(job=>job.title==='Payroll Specialist')).toBe(true)
  }finally{
    globalThis.fetch=realFetch
    change(state=>{for(const key of Object.keys(state))delete state[key];Object.assign(state,original)})
  }
})
test('Hacker News posts count only when people in India or remote US people can take the job',()=>{
  expect(hackerNewsRow(comment('Acme (https:&#x2F;&#x2F;acme.example) | Senior ML Engineer | Remote (Worldwide) | Full-time'))).toMatchObject({company:'Acme',title:'Senior ML Engineer',location:'Worldwide',mode:'Remote',type:'Full-time'})
  expect(hackerNewsRow(comment('Acme | Backend Engineer | Bengaluru | ONSITE'))).toMatchObject({location:'India',mode:'On-site'})
  expect(hackerNewsRow(comment('Acme | ML Engineer | Remote (US or Canada)'))).toMatchObject({location:'United States',mode:'Remote'})
  expect(hackerNewsRow(comment('Acme | ML Engineer | Remote (US or Canada)'),false)).toBeNull()
  for(const text of ['Acme | ML Engineer | New York, USA | Onsite','Acme | ML Engineer | Remote','Acme | ML Engineer | London | Hybrid','Just a comment without a format'])expect(hackerNewsRow(comment(text)),text).toBeNull()
})
test('years an employer has been in business are not asked of you',()=>{
  expect(experienceFromDescription('With 47 years of experience, we lead the market.')).toBeNull()
  expect(experienceFromDescription('With 47 years of experience, we lead. You have 2 years of experience.')).toMatchObject({years:'2 years'})
  expect(postingLabel({dateBasis:'Last updated',posted:recent(4)})).toBe('Updated 4 days ago')
})
test('LinkedIn and Cutshort alert emails become clean job links',()=>{
  expect(alertSubject('“AI Engineer”: Acme - AI Engineer and more','LinkedIn Job Alerts <jobalerts-noreply@linkedin.com>')).toBe(true)
  expect(alertSubject('“AI Engineer”: Acme - AI Engineer and more','jobalerts-noreply@example.com')).toBe(false)
  expect(alertLinks('<a href="https://www.linkedin.com/comm/jobs/view/4012345678/?trackingId=abc&amp;midToken=xyz&amp;otpToken=secret">AI Engineer</a><a href="https://www.linkedin.com/comm/feed/?midToken=x">Feed</a><a href="https://cutshort.io/job/AI-Engineer-Pune-Acme-AbC123">AI Engineer at Acme</a>','')).toEqual([
    {provider:'LinkedIn',url:'https://www.linkedin.com/jobs/view/4012345678/',title:'AI Engineer'},{provider:'Cutshort',url:'https://cutshort.io/job/AI-Engineer-Pune-Acme-AbC123',title:'AI Engineer at Acme'}])
})
const rss=items=>'<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Jobs</title>'+items.join('')+'</channel></rss>'
const wwr=(title,region,{type='Full-Time',country='',text='Build RAG with Python.',id=title}={})=>`<item><media:content url="https://logos.example.com/a.gif" type="image/png"/><title>${title}</title><region>${region}</region><country>${country}</country><type>${type}</type><description>&lt;p&gt;${text}&lt;/p&gt;</description><pubDate>${new Date(Date.now()-864e5).toUTCString()}</pubDate><guid>https://weworkremotely.com/remote-jobs/${encodeURIComponent(id)}</guid><link>https://weworkremotely.com/remote-jobs/${encodeURIComponent(id)}</link></item>`
test('remote boards bring worldwide, US and freelance jobs, and leave out the rest',async()=>{
  const {change,read}=await import('../server/store.mjs'),{chooseUsRemote,refresh,viewJobs}=await import('../server/jobs.mjs')
  const original=structuredClone(read()),realFetch=globalThis.fetch,asked=[]
  const long='Our story. '.repeat(700)
  globalThis.fetch=async address=>{
    const url=new URL(address);asked.push(url)
    if(url.hostname==='weworkremotely.com')return new Response(url.pathname==='/remote-jobs.rss'?rss([
      wwr('World Example: AI Engineer','Anywhere in the World',{type:'Contract'}),
      wwr('Listed Example: AI Engineer','Anywhere in the World',{country:'Germany, Spain, and United States of America'}),
      wwr('States Example: AI Engineer','USA Only',{text:long+'You must be authorized to work in the United States. 2+ years of experience with Python.'}),
      wwr('Citizen Example: AI Engineer','USA Only',{text:long+'U.S. citizenship is required.'}),
      wwr('Europe Example: AI Engineer','Europe Only'),wwr('Title Example: AI Engineer | Spain | Remote','Anywhere in the World'),wwr('Other Example: Payroll Manager','Anywhere in the World')
    ]):rss([]))
    if(url.hostname==='remoteok.com')return Response.json([{legal:'Please link back.'},
      {id:'1',position:'AI Engineer',company:'Ok States',location:'US Only',salary_min:120000,salary_max:150000,description:'Python',date:recent(1),url:'https://remoteOK.com/remote-jobs/1',company_logo:'javascript:alert(1)'},
      {id:'2',position:'AI Engineer',company:'Ok Asia',location:'Asia',description:'Python',date:recent(1),url:'https://remoteOK.com/remote-jobs/2',company_logo:'https://logos.example.com/ok.png'},
      {id:'3',position:'AI Engineer',company:'Ok Britain',location:'UK Only',description:'Python',date:recent(1),url:'https://remoteOK.com/remote-jobs/3'},
      {id:'4',position:'AI Engineer',company:'Ok Old',location:'Worldwide',description:'Python',date:recent(900),url:'https://remoteOK.com/remote-jobs/4'}])
    if(url.hostname==='jobicy.com')return Response.json({jobs:url.searchParams.get('industry')==='data-science'?[
      {id:7,jobTitle:'AI Engineer &amp; Builder',companyName:'Jobicy Example',jobGeo:'APAC',jobType:['Freelance'],jobDescription:'<p>Python</p>',pubDate:recent(1),url:'https://jobicy.com/jobs/7'},
      {id:8,jobTitle:'AI Engineer',companyName:'World Example',jobGeo:'Anywhere',jobType:['Full-Time'],jobDescription:'<p>Python</p>',pubDate:recent(1),url:'https://jobicy.com/jobs/8'}]:[]})
    if(url.hostname==='www.realworkfromanywhere.com')return new Response(rss(['<item><title><![CDATA[AI Engineer at Real Example]]></title><description><![CDATA[<p>Python</p>]]></description><link>https://www.realworkfromanywhere.com/jobs/9</link><guid>https://www.realworkfromanywhere.com/jobs/9</guid><pubDate>'+new Date(Date.now()-864e5).toUTCString()+'</pubDate><author><![CDATA[Real Example]]></author></item>']))
    if(url.hostname==='himalayas.app')return Response.json({jobs:url.searchParams.get('country')==='US'&&url.searchParams.get('page')==='1'?[{title:'AI Engineer',companyName:'Mountain States',employmentType:'Contractor',locationRestrictions:['Canada','United States'],description:'<p>Python</p>',pubDate:Date.now()/1000-3600,applicationLink:'https://himalayas.app/jobs/m',guid:'https://himalayas.app/jobs/m'}]:[]})
    throw Error('Unexpected request to '+url.hostname)
  }
  const source=type=>({id:type.toLowerCase()+':remote-jobs',type,slug:'remote-jobs',company:type,enabled:true,focused:true})
  const list=()=>viewJobs(read()).filter(job=>!job.sample&&!job.archived),by=name=>list().find(job=>job.company===name)
  try{
    change(state=>{
      Object.assign(state.profile,{demo:false,roles:'AI Engineer',skills:'Python, RAG',experience:'1.5',locations:'Pune, Remote'})
      state.sources=['Himalayas','WeWorkRemotely','RemoteOK','Jobicy','RealWork'].map(source)
      state.jobs=[];state.applications=[];state.saved=[];state.resumes=[];state.lastSync=null
    })
    const result=await refresh()
    // Copies on two boards and adverts from years ago do not count as new.
    expect(by('Ok Old')).toBeUndefined()
    expect(read().lastSync.results.reduce((sum,result)=>sum+result.added,0)).toBe(list().length)
    expect(result.results.map(row=>row.error).filter(Boolean)).toEqual([])
    expect(result.results.find(row=>row.id==='weworkremotely:remote-jobs')).toMatchObject({total:7,count:2,added:2})
    expect(list().map(job=>job.company+' · '+job.source+' · '+job.reach).sort()).toEqual(['Jobicy Example · Jobicy · world','Mountain States · Himalayas · us','Ok Asia · Remote OK · world','Ok States · Remote OK · us','Real Example · Real Work From Anywhere · world','States Example · We Work Remotely · us','World Example · We Work Remotely · world'])
    // The link goes to the job on the board itself, and only web pictures count as logos.
    expect(by('World Example')).toMatchObject({location:'Worldwide',mode:'Remote',freelance:true,url:'https://weworkremotely.com/remote-jobs/World%20Example%3A%20AI%20Engineer',logo:'https://logos.example.com/a.gif'})
    expect(by('Ok States')).toMatchObject({salary:'USD 120,000–150,000 a year',freelance:false})
    expect(by('Ok States').logo).toBeUndefined()
    expect(by('Jobicy Example')).toMatchObject({title:'AI Engineer & Builder',freelance:true})
    expect(by('Mountain States')).toMatchObject({location:'United States',freelance:true})
    // US jobs are never strong matches. Work rights and years are read from the
    // whole text, although only its start is kept.
    expect(by('Ok States').match.score).toBeLessThanOrEqual(69)
    expect(by('Ok States').match.good).not.toContain('Within your preferred locations')
    expect(by('Ok States').match.gaps[0]).toMatch(/live in the US/)
    expect(by('States Example').description.length).toBeLessThanOrEqual(5000)
    expect(by('States Example').years).toMatch(/2/)
    expect(by('States Example').match).toMatchObject({permit:true})
    expect(by('States Example').match.score).toBeLessThanOrEqual(49)
    // These boards ask for few requests.
    asked.length=0
    await refresh()
    expect(asked).toEqual([])
    // Off and on again brings the US jobs back at once.
    const us=()=>list().filter(job=>job.reach==='us').map(job=>job.company).sort(),everyUs=us()
    expect(everyUs.length).toBeGreaterThan(2)
    change(state=>chooseUsRemote(state,false))
    expect(us()).toEqual([])
    change(state=>chooseUsRemote(state,true))
    await refresh()
    expect(us()).toEqual(everyUs)
    asked.length=0
    // Without US jobs, none are asked for or kept. A job you applied to stays.
    change(state=>{state.applications=[{id:'us-app',jobId:by('Ok States').id,status:'Submitted',events:[]}];chooseUsRemote(state,false)})
    expect(list().filter(job=>job.reach==='us').map(job=>job.company)).toEqual(['Ok States'])
    await refresh()
    expect(asked.filter(url=>url.hostname==='himalayas.app'&&url.searchParams.get('country')==='US')).toEqual([])
    expect(list().filter(job=>job.reach==='us')).toEqual([])
  }finally{
    globalThis.fetch=realFetch
    change(state=>{for(const key of Object.keys(state))delete state[key];Object.assign(state,original)})
  }
})
test('Get new jobs says what every board brought, and a paused board says when it is tried again',async({page})=>{
  // A stand-in for the Helper: Naukri answers and Foundit refuses.
  await page.addInitScript(version=>addEventListener('message',event=>{
    if(event.data?.source!=='waypoint'||!event.data.nonce)return
    const {type,nonce}=event.data,answer=body=>postMessage({source:'waypoint-helper',nonce,...body},location.origin)
    if(type==='WAYPOINT_HELPER_PING')answer({type:'READY',version,protocol:2})
    if(type==='BOARD_STATUS')answer({ok:true,connected:true})
    if(type==='SYNC_ALL_BOARDS')answer({ok:true,results:[{board:'naukri',ok:true,added:7,found:202,relevant:134},{board:'foundit',ok:false,error:'Foundit is refusing this Chrome for now. Job Point will leave it alone until 23:59.'}]})
  }),helperVersion)
  // Jobicy was read 20 minutes ago and may not be asked again yet.
  const earlier=new Date(Date.now()-20*60000).toISOString(),posts=[]
  let read=null
  await page.route('**/api/workspace',async route=>{
    const response=await route.fetch(),data=await response.json()
    await route.fulfill({response,json:{...data,cloud:true,boardConnectionMethod:'',lastSync:read,boards:data.boards.map(board=>['naukri','foundit'].includes(board.id)?{...board,status:'connected',connectionMode:'chrome-profile'}:board)}})
  })
  await page.route('**/api/refresh',async route=>{
    const {sources}=await (await page.request.get('/api/workspace')).json(),id=type=>sources.find(source=>source.type===type).id,date=new Date().toISOString()
    posts.push(route.request().postDataJSON())
    await route.fulfill({json:{date,recent:12,results:[{id:id('Jobicy'),date:read?earlier:date,count:19,total:273,added:19},{id:id('RemoteOK'),date,error:'Did not answer'},{id:id('HackerNews'),date,count:10,total:80,added:1}]}})
  })
  await page.goto('/connect')
  await expect(page.getByText('Job Point Helper '+helperVersion+' is working')).toBeVisible()
  await page.getByRole('button',{name:'Get new jobs'}).click()
  const report=page.getByRole('status',{name:'Board refresh results'})
  await expect(report.getByRole('listitem').filter({hasText:'Naukri'})).toContainText('7 new of 202 read134 fit your profile')
  await expect(report.getByRole('listitem').filter({hasText:'Jobicy'})).toContainText('19 new of 273 read19 fit your profile')
  await expect(report.getByRole('listitem').filter({hasText:'Remote OK'})).toContainText('did not answer')
  await expect(report.getByRole('listitem').filter({hasText:'Foundit'})).toContainText('tries again after 23:59')
  expect(posts).toEqual([{connected:true,asked:true}])
  const {sources}=await (await page.request.get('/api/workspace')).json()
  read={date:earlier,results:[{id:sources.find(source=>source.type==='Jobicy').id,date:earlier,count:19,added:0}]}
  await page.reload()
  await page.getByRole('button',{name:'Get new jobs'}).click()
  await expect(report.getByRole('listitem').filter({hasText:'Jobicy'})).toContainText(/19 jobsChecked 20m ago\. It allows one check an hour, so the next one is at \d{1,2}:\d\d [ap]m/i)
  await expect(page.getByRole('article',{name:'Foundit'})).toContainText('tries again after 23:59')
  await expect(page.getByRole('article',{name:'Naukri'})).not.toContainText('tries again')
})

test('places and job types are read the way boards write them',()=>{
  for(const [place,open] of [['Remote (US only)','United States'],['Anywhere in the US','United States'],['Anywhere in the World','Worldwide'],['Remote, anywhere','Worldwide'],['Bengaluru, India','India'],['APAC','Asia'],['Australia',''],['Contact us','']])expect(openTo(place),place).toBe(open)
  expect(reachOf({location:'San Francisco, United States',mode:'On-site'})).toBe('')
  expect(reachOf({location:'Remote - US',mode:'Unspecified'})).toBe('us')
  for(const [job,free] of [[{type:'Contractor'},true],[{type:'Full-time',title:'Freelance ML Engineer'},true],[{type:'Full-time',title:'Contract Manager'},false],[{type:'Full-time',title:'Smart Contract Engineer'},false],[{type:'Full-time',title:'AI Engineer'},false]])expect(isFreelance(job),JSON.stringify(job)).toBe(free)
})
test('Boards shows every board as its own card and searches the others',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer, Data Scientist',skills:'Python, RAG',experience:'1.5',locations:'Pune, Remote'}})
  await page.goto('/connect')
  // Every board is on the first screen, and again as a card with its controls.
  const wall=page.getByRole('region',{name:'Job boards',exact:true})
  for(const name of ['Naukri','Foundit','Instahyre','Hirist','IIM Jobs','Himalayas','We Work Remotely','Remote OK','Jobicy','Real Work From Anywhere','Hacker News','Working Nomads'])await expect(wall.getByRole('button',{name:new RegExp('^'+name)})).toBeInViewport()
  const open=page.getByRole('region',{name:'Remote and freelance boards'})
  await expect(open.getByRole('article')).toHaveCount(7)
  await expect(open.getByRole('link',{name:'Open We Work Remotely'})).toHaveAttribute('href','https://weworkremotely.com/')
  const jobicy=open.getByRole('article',{name:'Jobicy'})
  await jobicy.getByRole('button',{name:'Turn off Jobicy'}).click()
  await expect(jobicy.getByRole('button',{name:'Turn on Jobicy'})).toBeVisible()
  const state=await request.get('/api/workspace').then(response=>response.json())
  expect(state.sources.find(source=>source.type==='Jobicy').enabled).toBe(false)
  await request.patch('/api/sources/'+encodeURIComponent(state.sources.find(source=>source.type==='Jobicy').id),{data:{enabled:true}})
  await expect(page.getByRole('region',{name:'Company career pages'})).toContainText(/Straight from \d+ employers/)
  const search=page.getByRole('region',{name:'Search these too'})
  await expect(search.getByRole('region',{name:'Jobs in India'}).getByRole('link')).toHaveText([/LinkedIn/,/Indeed/,/Glassdoor/,/Wellfound/,/Cutshort/,/Y Combinator/])
  await expect(search.getByRole('region',{name:'Freelance projects'}).getByRole('link')).toHaveText([/Upwork/,/Freelancer/,/Contra/,/Toptal/,/Braintrust/,/micro1/])
  const linkedin=new URL(await search.getByRole('link',{name:'LinkedIn Posted in the last 24 hours'}).getAttribute('href'))
  expect(linkedin.searchParams.get('keywords')).toBe('"AI Engineer" OR "Data Scientist"')
  const upwork=new URL(await search.getByRole('link',{name:/Upwork/}).getAttribute('href'))
  expect(upwork.searchParams.get('q')).toBe('AI Engineer')
  await search.getByRole('button',{name:'Add one you sent'}).click()
  await expect(page.getByLabel('I already applied to this job')).toBeChecked()
  await page.goto('/jobs?profile=1&role=all&age=all')
  await expect(page.getByText('Matched to your profile: AI Engineer and Data Scientist, 2 skills, 1.5 years of experience, Pune or Remote.')).toBeVisible()
  await page.getByRole('button',{name:'Change',exact:true}).click()
  await expect(page).toHaveURL(/\/profile/)
})
test('worldwide, US and freelance jobs have their own tabs, and going back keeps your place',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer',skills:'Python, RAG',experience:'1.5',locations:'Pune, Remote'}})
  const add=(company,location,extra={})=>request.post('/api/jobs',{data:{title:'AI Engineer',company,location,mode:'Remote',description:'Python RAG',posted:new Date().toISOString(),source:'Jobicy',url:'https://fixture.example/tabs/'+company.toLowerCase().replaceAll(' ','-'),...extra}})
  const ids=[]
  for(const args of [['Tab World','Worldwide'],['Tab States','United States'],['Tab Rights','United States',{description:'Python. Must be authorized to work in the United States.'}],['Tab Pune','Pune, India',{title:'Freelance AI Engineer'}]]){
    const made=await add(...args);expect(made.ok()).toBe(true);ids.push((await made.json()).id)
  }
  const card=name=>page.locator('.listing-card',{hasText:name}),tab=name=>page.getByRole('navigation',{name:'Job views'}).getByRole('button',{name,exact:true})
  await page.goto('/')
  await page.getByRole('navigation',{name:'Kinds of jobs'}).getByRole('button',{name:/US remote/}).click()
  await expect(page.getByRole('heading',{name:'US remote jobs'})).toBeVisible()
  await expect(card('Tab States')).toBeVisible()
  await expect(card('Tab Rights')).toContainText('Asks for the right to work in the US')
  await expect(card('Tab World')).toHaveCount(0)
  await expect(page.getByRole('region',{name:'Ask before you apply'})).toBeVisible()
  await expect(page.getByRole('region',{name:/^More sites for/}).getByRole('link',{name:/Turing/})).toBeVisible()
  await tab('Worldwide').click()
  await expect(card('Tab World')).toContainText('Anywhere in the world')
  await expect(card('Tab World')).toContainText(/From J?Jobicy/)
  await expect(card('Tab States')).toHaveCount(0)
  await tab('Freelance').click()
  await expect(card('Tab Pune')).toBeVisible()
  await expect(page.getByRole('link',{name:/Upwork/})).toBeVisible()
  await tab('For you').click()
  await expect(card('Tab States')).toHaveCount(0)
  // The filter for one board can be shared as a link.
  await page.goto('/jobs?source=Jobicy&role=all&age=all')
  await expect(page.getByRole('heading',{name:'Jobs on Jobicy'})).toBeVisible()
  await expect(card('Tab States')).toContainText('Meant for people who live in the US')
  await page.setViewportSize({width:390,height:600})
  await card('Tab Rights').getByRole('button',{name:'View details'}).scrollIntoViewIfNeeded()
  const before=await page.evaluate(()=>scrollY)
  expect(before).toBeGreaterThan(100)
  await card('Tab Rights').getByRole('button',{name:'View details'}).click()
  await expect(page.getByRole('region',{name:'Similar jobs'})).toBeVisible()
  await page.getByRole('button',{name:'Back to jobs'}).click()
  await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(before-60)
  // Switched off, US jobs and their tab are gone.
  await page.goto('/connect')
  await page.getByRole('switch',{name:'Include remote jobs meant for people in the US'}).uncheck({force:true})
  await expect(page.getByText('US-only jobs are hidden')).toBeVisible()
  await page.goto('/jobs?profile=1&role=all&age=all')
  await expect(tab('Worldwide')).toBeVisible()
  await expect(tab('US remote')).toHaveCount(0)
  const left=await request.get('/api/workspace').then(response=>response.json())
  expect(left.jobs.filter(job=>ids.includes(job.id)).map(job=>job.company).sort()).toEqual(['Tab Pune','Tab World'])
  await request.patch('/api/settings',{data:{usRemote:true}})
})
