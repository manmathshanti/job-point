// Applications made outside Job Point: on a board by hand, or on an employer's
// own website. The pages below keep the shape of the boards' real lists.
import { test, expect } from '@playwright/test'
import { appliedPages, opensCompanySite, readAppliedJobs } from '../extension/applied-jobs.js'

const react=`const put=(el,props,depth=3)=>{let node={memoizedProps:props,return:null};for(let i=0;i<depth;i++)node={memoizedProps:{children:i},return:node};el['__reactFiber$x1']=node}`
// Naukri shows ten and loads more once the end of the list is on screen. The
// Helper's tab is never on screen, so nothing here reacts to scrolling.
const naukri=total=>`<div class="applyHistoryListContainer" style="height:200px;overflow:auto"><div class="jdTuplesContainer"></div></div><script>${react}
  const list=document.querySelector('.jdTuplesContainer'),all=[...Array(${total})].map((_,i)=>({jobId:String(221226500000+i),jobTitle:'AI Engineer '+i,company:'Example & Co',location:'Pune',isCrawled:i===1,
    status:i===2?[{statusValue:'Applied',dateTime:'2026-12-22 16:45:07'},{statusValue:'Application Sent',dateTime:'2026-12-22 16:46:07'},{statusValue:'Resume Viewed',dateTime:'2026-12-22 18:00:00'}]:[{statusValue:'Applied',dateTime:'2026-12-22 16:45:07'}]}))
  const link=document.createElement('a');link.className='loadMoreLnk';link.id='loadMoreLnk'
  let shown=0
  const more=()=>{for(const job of all.slice(shown,shown+10)){const el=document.createElement('div');el.className='jdTupleContainer';el.style.height='60px';el.textContent=job.jobTitle;put(el,{applyDetails:job});list.append(el)}shown+=10;list.append(link)}
  put(link,{loadMore:()=>setTimeout(more,300),pageNo:1})
  setTimeout(more,700)</script>`
const foundit=`<main><div class="cards">${[
  ['ai-engineer-python-example-pune-70402095','AI Engineer – Python','Example Networks','Application Sent 15 minutes ago'],
  ['ai-engineer-archer-pune-70381960','AI Engineer','ARCHER','This job was posted on the external site 1 day ago']
].map(([slug,title,company,status])=>`<div><div class="job-card"><h2 class="jobCardTitle"><a href="/job/${slug}?searchId=1"><span>${title}</span></a></h2><span class="jobCardCompany"><a href="/search/${company}-jobs">${company}</a></span>
  <div class="jobCardLocation"><span>Pune</span></div><span class="card-body__applied-status-text">${status}</span><label>Applied 15 minutes ago</label><button>Check Status</button></div></div>`).join('')}</div></main>`
const instahyre=`<div class="employer-job-name">Example - AI Engineer</div><div class="employer-job-name">Other - ML Engineer</div><script>
  const rows=[{interview_status:1,reviewed_at:'2026-12-20T10:00:00Z',employer:{company_name:'Example'},job:{id:471437,title:'AI Engineer',hiring_company_name:'Practus',opportunity_url:'/job-471437-ai-engineer-at-practus-pune/',locations:'Pune, Mumbai'}},
    {interview_status:0,job:{id:471438,title:'ML Engineer',opportunity_url:'/job-471438-ml-engineer-at-other-pune/'}}]
  window.angular={element:el=>({scope:()=>({opp:rows[[...document.querySelectorAll('.employer-job-name')].indexOf(el)]})})}</script>`
const infoEdge=`<div><p>AI Engineer (1-3 yrs)</p><span>Applied</span></div><script>${react}
  put(document.querySelector('p'),{jobDetail:{id:1690393,title:'AI Engineer (1-3 yrs)',location:[{name:'Pune'},{name:'Remote'}],jobUrl:location.origin+'/j/ai-engineer-1-3-yrs-1690393?ref=applied'},recruiterDetail:{organisationName:'Example'},applicationDate:1797850000000},22)</script>`
async function open(page,url,body){
  await page.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><title>Applied jobs</title>'+body}))
  await page.goto(url)
}
const read=(page,options)=>page.evaluate(readAppliedJobs,options)

test('Naukri: more than the first ten are read, and employer-website jobs are told apart',async({page})=>{
  await open(page,appliedPages.naukri,naukri(34))
  const {rows,signedOut}=await read(page,{board:'naukri',limit:25})
  expect(signedOut).toBe(false)
  expect(rows).toHaveLength(25)
  expect(rows[0]).toEqual({id:'221226500000',url:'https://www.naukri.com/job-listings-ai-engineer-0-example-co-221226500000',title:'AI Engineer 0',company:'Example & Co',location:'Pune',at:'2026-12-22T11:15:07.000Z',external:false,seen:''})
  expect(rows[1]).toMatchObject({external:true})
  expect(rows[2]).toMatchObject({external:false,seen:'Resume Viewed'})
  await open(page,appliedPages.naukri,naukri(34))
  const found=(await read(page,{board:'naukri',limit:40,wanted:'221226500012'})).rows
  expect(found).toHaveLength(20)
})
test('Foundit, Instahyre, Hirist and IIM Jobs: every entry is read with its own ID',async({page})=>{
  await open(page,appliedPages.foundit,foundit)
  const cards=(await read(page,{board:'foundit'})).rows
  expect(cards).toEqual([
    {id:'70402095',url:'https://www.foundit.in/job/ai-engineer-python-example-pune-70402095',title:'AI Engineer – Python',company:'Example Networks',location:'Pune',at:expect.any(String),external:false,seen:''},
    {id:'70381960',url:'https://www.foundit.in/job/ai-engineer-archer-pune-70381960',title:'AI Engineer',company:'ARCHER',location:'Pune',at:expect.any(String),external:true,seen:''}])
  expect(Math.round((Date.now()-Date.parse(cards[0].at))/60000)).toBe(15)
  await open(page,appliedPages.instahyre,instahyre)
  // Only the one with an application, never an opportunity you have not answered.
  expect((await read(page,{board:'instahyre'})).rows).toEqual([{id:'471437',url:'https://www.instahyre.com/job-471437-ai-engineer-at-practus-pune/',title:'AI Engineer',company:'Practus',location:'Pune, Mumbai',at:'2026-12-20T10:00:00.000Z',external:false,seen:''}])
  for(const board of ['hirist','iimjobs']){
    await open(page,appliedPages[board],infoEdge)
    expect((await read(page,{board})).rows).toEqual([{id:'1690393',url:'https://www.'+board+'.com/j/ai-engineer-1-3-yrs-1690393',title:'AI Engineer',company:'Example',location:'Pune, Remote',at:new Date(1797850000000).toISOString(),external:false,seen:''}])
  }
})
test('an empty list and a sign-in page are not mistaken for each other',async({page})=>{
  await open(page,appliedPages.iimjobs,'<h2>No Applied Jobs!</h2>')
  expect(await read(page,{board:'iimjobs'})).toEqual({rows:[],signedOut:false})
  await open(page,appliedPages.foundit,'<form><input type="email"><input type="password"></form>')
  expect(await read(page,{board:'foundit'})).toEqual({rows:[],signedOut:true})
})
test('Naukri says where a posting takes applications',async({page})=>{
  const posting=job=>`<div class="already-applied">Applied</div><script>${react}
    setTimeout(()=>put(document.querySelector('.already-applied'),{jobDetails:${JSON.stringify(job)}}),600)</script>`
  await open(page,'https://www.naukri.com/job-listings-x-221226504627',posting({jobId:'221226504627',applyRedirectUrl:'https://careers.example.com/1'}))
  expect(await page.evaluate(opensCompanySite,'221226504627')).toBe(true)
  await open(page,'https://www.naukri.com/job-listings-x-181226014730',posting({jobId:'181226014730'}))
  expect(await page.evaluate(opensCompanySite,'181226014730')).toBe(false)
})

const headers={Origin:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}
const days=count=>new Date(Date.now()-count*864e5).toISOString()
const naukriUrl=(name,id)=>'https://www.naukri.com/job-listings-'+name+'-'+id
test('a board’s list marks known jobs as sent, adds recent ones and keeps your own status',async({request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer',email:'ada@example.test'}})
  const {code}=await (await request.post('/api/boards/naukri/chrome-code')).json()
  const link=(name,id)=>({url:naukriUrl(name,id),title:'AI Engineer '+name,company:'List '+name,location:'Pune',date:new Date().toISOString()})
  const {token}=await (await request.post('/api/chrome/import',{headers,data:{code,url:'https://www.naukri.com/mnjuser/recommendedjobs',snapshot:{scripts:[],links:[link('queued','221226700001'),link('external','221226700002'),link('interview','221226700003'),link('untouched','221226700004')]}}})).json()
  const workspace=async()=>(await request.get('/api/workspace')).json()
  const start=await workspace(),jobFor=(data,id)=>data.jobs.find(job=>job.url.endsWith('-'+id)),appFor=(data,id)=>data.applications.find(app=>app.jobId===jobFor(data,id)?.id)
  await request.post('/api/applications',{data:{jobIds:['221226700001','221226700002','221226700003'].map(id=>jobFor(start,id).id)}})
  await request.patch('/api/applications/'+appFor(await workspace(),'221226700003').id,{data:{status:'Interview'}})
  const row=(name,id,more={})=>({id,url:naukriUrl(name,id),title:'AI Engineer '+name,company:'List '+name,location:'Pune',at:days(2),external:false,seen:'',...more})
  const send=(jobs,extra={})=>request.post('/api/chrome/applied',{headers,data:{board:'naukri',token,jobs,...extra}})
  expect((await send([],{token:'ab'.repeat(24)})).status()).toBe(400)
  const jobs=[
    // The board can write the same posting's address in another way.
    row('renamed-by-the-board','221226700001'),row('external','221226700002',{external:true}),row('interview','221226700003',{seen:'Resume Viewed'}),row('untouched','221226700004'),
    row('by-hand','221226700005',{seen:'Application Viewed',at:days(3)}),row('long-ago','221226700006',{at:days(60)}),row('site','221226700007',{external:true}),row('old-site','221226700008',{external:true,at:days(40)}),
    // An address of another board, or one that does not carry this ID, proves nothing.
    {...row('wrong','221226700009'),url:'https://www.foundit.in/job/wrong-221226700009'},{...row('wrong','221226700010'),id:'221226700011'}
  ]
  const result=await (await send(jobs)).json()
  expect(result).toMatchObject({listed:8,updated:1,added:2,external:1,asked:1,seen:2,changed:7})
  const data=await workspace()
  expect(appFor(data,'221226700001')).toMatchObject({status:'Submitted',receipt:'Listed under your applied jobs on Naukri',sentAt:jobs[0].at})
  expect(appFor(data,'221226700002')).toMatchObject({status:'Needs input',receipt:'',portal:{message:expect.stringContaining('its own website')}})
  expect(jobFor(data,'221226700002').external).toBe(true)
  expect(appFor(data,'221226700003')).toMatchObject({status:'Interview',viewed:'Resume Viewed'})
  expect(appFor(data,'221226700004')).toMatchObject({status:'Submitted'})
  expect(jobFor(data,'221226700004').archived).toBeFalsy()
  expect(appFor(data,'221226700005')).toMatchObject({status:'Submitted',viewed:'Application Viewed',created:jobs[4].at})
  expect(appFor(data,'221226700005').events.every(event=>event.date===jobs[4].at)).toBe(true)
  expect(jobFor(data,'221226700005')).toMatchObject({archived:true,company:'List by-hand'})
  for(const id of ['221226700006','221226700007','221226700008','221226700009'])expect(jobFor(data,id)).toBeUndefined()
  expect(data.visits).toEqual([expect.objectContaining({title:'AI Engineer site',company:'List site',source:'Naukri'})])
  expect(data.notices[0]).toMatchObject({title:'3 applications found on Naukri'})
  // Reading the same list again changes nothing.
  expect(await (await send(jobs)).json()).toMatchObject({updated:0,added:0,external:0,asked:0,seen:0,changed:0})
  expect((await workspace()).applications).toHaveLength(data.applications.length)
  // The full posting replaces the short record while the job is still open.
  await request.post('/api/chrome/import',{headers,data:{token,url:'https://www.naukri.com/mnjuser/recommendedjobs',snapshot:{scripts:[],links:[link('by-hand','221226700005')]}}})
  const later=await workspace()
  expect(jobFor(later,'221226700005').archived).toBeFalsy()
  expect(appFor(later,'221226700005').status).toBe('Submitted')
})
test('you are asked about employer websites, and your answer is recorded as yours',async({page,request})=>{
  const added=await (await request.post('/api/jobs',{data:{title:'Platform AI Engineer',company:'Career Page Co',location:'Pune',url:'https://careers.example.com/jobs/77',description:'Python'}})).json()
  await page.goto('/jobs?job='+added.id)
  await page.context().route('https://careers.example.com/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Employer form</h1>'}))
  // Nothing is asked until you leave for the employer's website.
  await page.evaluate(()=>{document.body.insertAdjacentHTML('beforeend','<i id="kept"></i>')})
  await request.post('/api/applications/opened',{data:{jobId:added.id}})
  await page.goto('/applications')
  const question=page.getByRole('region',{name:/Did you apply to/}).getByRole('listitem').filter({hasText:'Platform AI Engineer'})
  await expect(question).toBeVisible()
  await page.goto('/')
  await expect(page.locator('.todo')).toContainText(/Did you apply to/)
  await page.goto('/applications')
  await question.getByRole('button',{name:'Yes, I applied to Platform AI Engineer'}).click()
  await expect(question).toHaveCount(0)
  const data=await (await request.get('/api/workspace')).json()
  const app=data.applications.find(item=>item.jobId===added.id)
  expect(app).toMatchObject({status:'Submitted',receipt:'You told Job Point that you applied on the employer’s website'})
  // "No" is remembered as well.
  const other=await (await request.post('/api/jobs',{data:{title:'Unfinished form',company:'Career Page Co',location:'Pune',url:'https://careers.example.com/jobs/78',description:'Python'}})).json()
  await request.post('/api/applications/opened',{data:{jobId:other.id}})
  await page.reload()
  await page.getByRole('button',{name:'No, I did not apply to Unfinished form'}).click()
  await expect(page.getByText('Unfinished form')).toHaveCount(0)
  expect((await (await request.get('/api/workspace')).json()).applications.some(item=>item.jobId===other.id)).toBe(false)
  // A long list can be answered at once.
  for(let i=0;i<6;i++){
    const job=await (await request.post('/api/jobs',{data:{title:'Only looked '+i,company:'Career Page Co',location:'Pune',url:'https://careers.example.com/jobs/9'+i,description:'Python'}})).json()
    await request.post('/api/applications/opened',{data:{jobId:job.id}})
  }
  await page.reload()
  await page.getByRole('button',{name:/^No to all \d+$/}).click()
  await expect(page.getByRole('region',{name:/Did you apply to/})).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading',{name:'Applications',exact:true})).toBeVisible()
  await expect(page.getByRole('region',{name:/Did you apply to/})).toHaveCount(0)
})
test('an application from any other site can be added as sent',async({page})=>{
  await page.goto('/applications')
  await page.getByRole('button',{name:'Add one you sent'}).click()
  const dialog=page.getByRole('dialog',{name:'Add a job'})
  await expect(dialog.getByRole('checkbox',{name:'I already applied to this job'})).toBeChecked()
  await dialog.getByLabel('Job title').fill('LinkedIn AI Engineer')
  await dialog.getByLabel('Company',{exact:true}).fill('Found on LinkedIn')
  await dialog.getByLabel('Original job link').fill('https://www.linkedin.com/jobs/view/4000000001/')
  await dialog.getByRole('button',{name:'Save as sent'}).click()
  await expect(page.locator('.app-head')).toContainText('LinkedIn AI Engineer')
  await expect(page.locator('.app-head')).toContainText('Sent')
})
