// Employer career sites on Workday, Working Nomads, and remote jobs in the
// Gulf. The answers have the fields that the live services returned on
// 29 December 2026. No test reaches the network.
import { test, expect } from '@playwright/test'
import { openTo, reachOf } from '../shared/job-discovery.mjs'
import { forgetPause, pace, postedDay, workdayFilters, workdaySlug } from '../server/workday.mjs'

const recent=days=>new Date(Date.now()-days*86400000).toISOString()
const facets=[
  {facetParameter:'locationMainGroup',values:[
    {facetParameter:'locationCountry',descriptor:'Country',values:[{descriptor:'India',id:'in',count:5},{descriptor:'United States of America',id:'us',count:9},{descriptor:'United Arab Emirates',id:'ae',count:2}]},
    {facetParameter:'locations',descriptor:'Locations',values:[{descriptor:'Bengaluru',id:'blr'},{descriptor:'Alabama - Remote',id:'al'},{descriptor:'Canada - Remote',id:'ca'}]}]},
  {facetParameter:'remoteType',values:[{descriptor:'Remote',id:'r'},{descriptor:'Hybrid Remote',id:'h'},{descriptor:'Not Remote',id:'n'}]}]
async function withWorkspace(sources,answer,work){
  const {change,read}=await import('../server/store.mjs'),jobs=await import('../server/jobs.mjs')
  const original=structuredClone(read()),realFetch=globalThis.fetch,gap=pace.gap
  globalThis.fetch=async(address,options)=>answer(new URL(address),options)
  pace.gap=0;forgetPause()
  try{
    change(state=>{
      Object.assign(state.profile,{demo:false,roles:'AI Engineer',skills:'Python, RAG',experience:'3',locations:'Pune, Remote'})
      Object.assign(state,{sources:sources.map(([type,slug,company])=>({id:type.toLowerCase()+':'+slug,type,slug,company,enabled:true,focused:true})),jobs:[],applications:[],saved:[],resumes:[],lastSync:null})
      delete state.settings.usRemote;delete state.settings.gulfRemote
    })
    await work({...jobs,change,read,list:()=>jobs.viewJobs(read()).filter(job=>!job.sample&&!job.archived),
      later:()=>change(state=>{for(const result of state.lastSync.results)result.date=recent(1)})})
  }finally{
    globalThis.fetch=realFetch;pace.gap=gap;forgetPause()
    change(state=>{for(const key of Object.keys(state))delete state[key];Object.assign(state,original)})
  }
}

test('a Workday address, its dates and its filters are read the way employers write them',()=>{
  for(const [address,slug] of [
    ['https://adobe.wd5.myworkdayjobs.com/en-US/external_experienced','adobe.wd5/external_experienced'],
    ['adobe.wd5.myworkdayjobs.com/external_experienced/job/Pune/AI-Engineer_R1','adobe.wd5/external_experienced'],
    ['https://adobe.wd5.myworkdayjobs.com/',''],['https://myworkdayjobs.com.example.com/x',''],['https://adobe.wd5.myworkdayjobs.com.evil.example/x',''],['not an address','']
  ])expect(workdaySlug(address),address).toBe(slug)
  const now=Date.UTC(2026,11,29,8)
  for(const [text,day] of [['Posted Today','2026-12-29'],['Posted Yesterday','2026-12-28'],['Posted 3 Days Ago','2026-12-26'],['Posted 30+ Days Ago','2026-11-29'],['',''],[undefined,'']])expect(postedDay(text,now)).toBe(day)
  expect(workdayFilters(facets)).toEqual({home:{locationCountry:['in']},us:{remoteType:['r'],locationCountry:['us']},gulf:{remoteType:['r'],locationCountry:['ae']}})
  // Some have no country and no remote filter, only a list of offices.
  expect(workdayFilters([{facetParameter:'locations',values:[{descriptor:'Pune, India',id:'1'},{descriptor:'Remote California',id:'2'},{descriptor:'Remote Canada',id:'3'},{descriptor:'Dubai',id:'4'}]}])).toEqual({home:{locations:['1']},us:{locations:['2']},gulf:null})
})

test('a Workday site brings its jobs in India and its remote jobs abroad, with few questions',async()=>{
  const asked=[],post=(path,title,extra={})=>({title,externalPath:'/job/'+path,locationsText:'2 Locations',postedOn:'Posted Yesterday',timeType:'Full time',...extra})
  await withWorkspace([['Workday','acme.wd5/Careers','Acme']],async(url,options)=>{
    expect(url.hostname).toBe('acme.wd5.myworkdayjobs.com')
    const body=options.body&&JSON.parse(options.body);asked.push(body?.appliedFacets||url.pathname)
    if(!body)return Response.json({jobPostingInfo:{jobDescription:'<p>Build RAG with Python. 2-4 years of experience.</p>'}})
    expect(url.pathname).toBe('/wday/cxs/acme/Careers/jobs')
    const {locationCountry:[country]=[]}=body.appliedFacets
    return Response.json({total:1,facets,jobPostings:country==='in'?[post('Pune/AI-Engineer_R1','AI Engineer'),post('Pune/Payroll_R2','Payroll Specialist')]:country==='us'?[post('US/AI-Engineer_R3','AI Engineer')]:country==='ae'?[post('Dubai/AI-Engineer_R4','AI Engineer')]:[]})
  },async({refresh,list,later})=>{
    const {results}=await refresh()
    expect(results[0].error).toBeUndefined()
    expect(list().map(job=>job.reach+' · '+job.location).sort()).toEqual(['gulf · Remote, United Arab Emirates','home · India','us · Remote, United States'])
    const job=list().find(item=>item.reach==='home')
    expect(job).toMatchObject({title:'AI Engineer',company:'Acme',source:'Workday',type:'Full time',years:'2–4 years',dateBasis:'Published',postingPrecision:'day',url:'https://acme.wd5.myworkdayjobs.com/Careers/job/Pune/AI-Engineer_R1'})
    // The filters and the texts of known jobs are not asked for again.
    expect(asked).toHaveLength(7)
    asked.length=0;later();await refresh()
    expect(asked).toEqual([{locationCountry:['in']},{remoteType:['r'],locationCountry:['us']},{remoteType:['r'],locationCountry:['ae']}])
    expect(list().find(item=>item.reach==='home').posted).toBe(job.posted)
    // Not even the button may ask more than once an hour.
    asked.length=0;await refresh({asked:true})
    expect(asked).toEqual([])
  })
})

test('when Workday says it is too much, every Workday site is left alone and keeps its jobs',async()=>{
  let refuse=false;const asked=[]
  await withWorkspace([['Workday','acme.wd5/Careers','Acme'],['Workday','other.wd3/Jobs','Other']],async(url,options)=>{
    asked.push(url.hostname)
    if(refuse)return new Response('',{status:429})
    if(!options.body)return Response.json({jobPostingInfo:{jobDescription:'Python'}})
    return Response.json({facets,jobPostings:JSON.parse(options.body).appliedFacets.locationCountry?.[0]==='in'?[{title:'AI Engineer',externalPath:'/job/Pune/AI_'+url.hostname.split('.')[0],locationsText:'Pune, India',postedOn:'Posted Today'}]:[]})
  },async({refresh,list,later})=>{
    await refresh()
    expect(list().map(job=>job.company).sort()).toEqual(['Acme','Other'])
    refuse=true;asked.length=0;later()
    const {results}=await refresh()
    expect(asked).toHaveLength(1)
    expect(results.map(result=>result.error)).toEqual(Array(2).fill('Workday asked for a break. Job Point tries again within an hour.'))
    expect(list().map(job=>job.company).sort()).toEqual(['Acme','Other'])
    await refresh({asked:true})
    expect(asked).toHaveLength(1)
  })
})

test('jobs for the Gulf are recognised, capped, and gone when switched off',async()=>{
  for(const [place,open] of [['Dubai, United Arab Emirates; Remote Roles - EMEA','United Arab Emirates'],['Singapore, UAE, UK','United Arab Emirates'],['MENA','Middle East'],['Gulf Shores, Alabama',''],['UAE, USA','United States'],['Mumbai, Dubai','India']])expect(openTo(place),place).toBe(open)
  expect(reachOf({location:'Dubai',mode:'On-site'})).toBe('')
  expect(reachOf({location:'Dubai',mode:'Remote'})).toBe('gulf')
  const hosts=[]
  await withWorkspace([['WorkingNomads','remote-jobs','Working Nomads'],['Jobicy','remote-jobs','Jobicy'],['Greenhouse','bigcoin','Big Coin']],async url=>{
    hosts.push(url.hostname+url.search)
    if(url.hostname==='www.workingnomads.com')return Response.json([['Nomad Asia','Europe, APAC, Middle East, USA'],['Nomad Dubai','Dubai'],['Nomad Berlin','Germany']].map(([company_name,location],index)=>({url:'https://www.workingnomads.com/job/go/'+index+'/',title:'AI Engineer',description:'<p>Python</p>',company_name,location,pub_date:recent(1)})))
    if(url.hostname==='jobicy.com')return Response.json({jobs:url.search.includes('geo=uae')?[['Jobicy Gulf','Python'],['Jobicy Citizens','Python. This role is for UAE Nationals only.']].map(([companyName,jobDescription],id)=>({id,jobTitle:'AI Engineer',companyName,jobGeo:'UAE',jobDescription,pubDate:recent(1),url:'https://jobicy.com/jobs/'+id})):[]})
    if(/\/jobs\/\d+$/.test(url.pathname))return Response.json({content:'Python'})
    return Response.json({jobs:[{id:1,title:'AI Engineer - Remote',location:{name:'United Arab Emirates'},absolute_url:'https://careers.example.com/1',first_published:recent(1),updated_at:recent(1)},{id:2,title:'AI Engineer, Office',location:{name:'Dubai'},absolute_url:'https://careers.example.com/2',first_published:recent(1),updated_at:recent(1)}]})
  },async({refresh,list,later,change,chooseGulfRemote})=>{
    const {results}=await refresh()
    expect(results.map(result=>result.error).filter(Boolean)).toEqual([])
    expect(list().map(job=>job.company+' · '+job.reach).sort()).toEqual(['Big Coin · gulf','Jobicy Gulf · gulf','Nomad Asia · world','Nomad Dubai · gulf'])
    const {match}=list().find(job=>job.company==='Jobicy Gulf')
    expect(match.score).toBeLessThanOrEqual(69)
    expect(match.gaps[0]).toMatch(/live in the Gulf/)
    change(state=>chooseGulfRemote(state,false))
    expect(list().map(job=>job.company)).toEqual(['Nomad Asia'])
    hosts.length=0;later();await refresh()
    expect(hosts.filter(address=>address.includes('geo=uae'))).toEqual([])
    expect(list().map(job=>job.company)).toEqual(['Nomad Asia'])
  })
})

test('Dubai has its own tab, links and switch, and a Workday company can be added by its address',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer',skills:'Python, RAG',experience:'1.5',locations:'Pune, Remote'}})
  const made=await request.post('/api/jobs',{data:{title:'AI Engineer',company:'Tab Dubai',location:'Dubai, United Arab Emirates',mode:'Remote',description:'Python RAG',posted:new Date().toISOString(),source:'Jobicy',url:'https://fixture.example/gulf/1'}})
  expect(made.ok()).toBe(true)
  await page.goto('/')
  await page.getByRole('navigation',{name:'Kinds of jobs'}).getByRole('button',{name:/Dubai & Gulf/}).click()
  await expect(page.getByRole('heading',{name:'Remote jobs in Dubai and the Gulf'})).toBeVisible()
  await expect(page.locator('.listing-card',{hasText:'Tab Dubai'})).toBeVisible()
  await expect(page.getByRole('region',{name:'Ask before you apply'})).toContainText('sponsor a visa')
  await expect(page.getByRole('region',{name:/^More sites for/}).getByRole('link',{name:/Naukrigulf/})).toBeVisible()
  await page.goto('/connect')
  await page.getByRole('switch',{name:'Include remote jobs meant for people in Dubai and the Gulf'}).uncheck({force:true})
  await expect(page.getByText('Gulf-only jobs are hidden')).toBeVisible()
  await page.goto('/jobs?profile=1&role=all&age=all')
  const tabs=page.getByRole('navigation',{name:'Job views'})
  await expect(tabs.getByRole('button',{name:'US remote',exact:true})).toBeVisible()
  await expect(tabs.getByRole('button',{name:'Dubai & Gulf',exact:true})).toHaveCount(0)
  await request.patch('/api/settings',{data:{gulfRemote:true}})
  await page.goto('/integrations')
  await page.getByLabel('Board type').selectOption('Workday')
  await page.getByLabel('Address of its Workday career page').fill('https://acme.wd5.myworkdayjobs.com/en-US/Careers')
  await page.getByLabel('Company or feed name').fill('Acme Example')
  await page.getByRole('button',{name:'Add source'}).click()
  await expect(page.getByText('Career board added')).toBeVisible()
  const {sources}=await (await request.get('/api/workspace')).json(),added=sources.find(source=>source.company==='Acme Example')
  expect(added).toMatchObject({id:'workday:acme.wd5/Careers',type:'Workday',slug:'acme.wd5/Careers'})
  expect((await request.patch('/api/sources/'+encodeURIComponent(added.id),{data:{enabled:false}})).ok()).toBe(true)
  expect((await request.post('/api/sources',{data:{type:'Workday',company:'Bad',slug:'https://example.com/jobs'}})).status()).toBe(400)
})
