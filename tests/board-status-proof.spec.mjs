// Markup copied from signed-in postings on 22 December 2026, with the employer
// names and job IDs replaced.
import { test, expect } from '@playwright/test'
import { applyOnBoard } from '../extension/application-agent.js'
import { helperVersion } from '../shared/helper-version.mjs'

const packet={job:{title:'AI Engineer',company:'Example'},profile:{name:'Ada Example'},answers:[]}
const watch='<script>document.addEventListener("click",()=>{window.clicks=(window.clicks||0)+1},true)</script>'
const naukri=(status,similar='')=>`<main><div><section id="job_header"><div><h1 class="jd-header-title">AI Engineer</h1></div><div class="jhc__bottom"><div class="apply-button-container">${status}</div></div></section>
  <section class="sticky" style="display:none"><div><span id="already-applied">Applied</span></div></section></div>${similar}</main>${watch}`
const instahyre=status=>`<div class="container"><div id="floating-header"><div class="floating-header-left-section"><div class="profile-info"><h1>AI Engineer</h1><h2 class="company-name">at Example</h2></div></div>
  <div class="apply-button"><div><div class="text-center application-sent">${status}</div></div></div></div><h2>Job Description</h2><p>Applied machine learning in production.</p></div>${watch}`
const card=(id,title)=>`<div class="jobCard"><a href="https://www.foundit.in/job/${id}"><span>${title}</span></a><div class="jobCard__footer"><button id="applyBtn">Apply Now</button></div></div>`
const foundit=(status,cards)=>`<div id="jobDetailContainer"><div id="jdPageHeader"><div><h1 id="jdPageTitle">AI Engineer</h1></div><div id="applyJobDiv">${status}</div></div><h2>Job Description</h2><div class="slick-list">${cards}</div></div>${watch}`
const open=async(page,url,body)=>{
  await page.route(url,route=>route.fulfill({contentType:'text/html',body}))
  await page.goto(url)
}
const clicks=page=>page.evaluate(()=>window.clicks||0)

test('a posting that the board marks as applied is recorded without applying again',async({page})=>{
  await open(page,'https://www.naukri.com/job-listings-ai-engineer-example-1',naukri('<span id="already-applied">Applied</span>'))
  for(const extra of [{},{probe:true}])expect(await page.evaluate(applyOnBoard,{...packet,...extra})).toMatchObject({state:'Submitted',receipt:'Shown on the posting: Applied'})
  await open(page,'https://www.instahyre.com/job-1-ai-engineer-at-example/',instahyre('<button disabled>Application sent!</button><div>on December 21, 2026</div>'))
  expect(await page.evaluate(applyOnBoard,packet)).toMatchObject({state:'Submitted',receipt:'Shown on the posting: Application sent! on December 21, 2026'})
  expect(await clicks(page)).toBe(0)
})
test('an applied label counts only for the saved job',async({page})=>{
  // Still open, while a similar job and a menu entry say Applied.
  const similar='<div class="similar"><a href="https://www.naukri.com/job-listings-ml-engineer-other-2">ML Engineer</a><span>Applied</span></div><div><span>Applied</span></div>'
  await open(page,'https://www.naukri.com/job-listings-ai-engineer-example-1',naukri('<button id="apply-button">Apply</button>',similar))
  expect(await page.evaluate(applyOnBoard,{...packet,probe:true})).toMatchObject({state:'Ready',control:'Apply'})
  // A different job's page never counts.
  await open(page,'https://www.naukri.com/job-listings-ai-engineer-example-3',naukri('<span>Applied</span>').replace('AI Engineer</h1>','Data Engineer</h1>'))
  expect((await page.evaluate(applyOnBoard,packet)).state).toBe('Needs input')
  expect(await clicks(page)).toBe(0)
})
test('the status that replaces Apply after a click is the receipt',async({page})=>{
  await open(page,'https://www.instahyre.com/job-1-ai-engineer-at-example/',instahyre(`<button onclick="setTimeout(()=>{this.parentElement.innerHTML='<button disabled>Application sent!</button>'},600)">Apply</button>`))
  expect(await page.evaluate(applyOnBoard,packet)).toMatchObject({state:'Submitted',receipt:'Application sent!'})
  expect(await clicks(page)).toBe(1)
})
test('a similar job never lends its Apply button to a job on an external site',async({page})=>{
  const note='<div class="job-applied-status"><span class="job-applied-status__text">This job is posted on the external site</span></div>'
  for(const cards of [card(2,'ML Engineer'),card(2,'ML Engineer')+card(3,'Data Engineer')]){
    await open(page,'https://www.foundit.in/job/ai-engineer-example-1',foundit(note,cards))
    expect(await page.evaluate(applyOnBoard,packet)).toMatchObject({state:'Needs input',message:expect.stringContaining('its own website')})
    await page.setContent(foundit('',cards))
    expect((await page.evaluate(applyOnBoard,packet)).state).toBe('Needs input')
    expect(await clicks(page)).toBe(0)
  }
})
test('Check on the board settles an unconfirmed application without applying',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer',email:'ada@example.test'}})
  const {code}=await (await request.post('/api/boards/naukri/chrome-code')).json()
  const row=(id,company)=>({url:'https://www.naukri.com/job-listings-ai-engineer-'+id,title:'AI Engineer',company,location:'Pune',date:new Date().toISOString()})
  await request.post('/api/chrome/import',{headers:{Origin:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},data:{code,url:'https://www.naukri.com/mnjuser/recommendedjobs',snapshot:{scripts:[],links:[row('121226000971','Check Applied'),row('121226000972','Check Open')]}}})
  const workspace=async()=>(await request.get('/api/workspace')).json()
  const start=async company=>{
    const job=(await workspace()).jobs.find(job=>job.company===company)
    const begun=await (await request.post('/api/applications/start',{data:{jobId:job.id,approved:true,helper:true,protocol:2}})).json()
    return {job,...begun}
  }
  const check=(id,data)=>request.post('/api/applications/'+id+'/board-check',{data})
  const first=await start('Check Applied')
  // An attempt that may still be running cannot be settled by a check.
  expect((await check(first.appId,{state:'Ready'})).ok()).toBe(false)
  await request.post('/api/applications/'+first.appId+'/helper-result',{data:{attempt:first.attempt,state:'Unconfirmed',message:'No receipt'}})
  const second=await start('Check Open')
  await request.post('/api/applications/'+second.appId+'/helper-result',{data:{attempt:second.attempt,state:'Unconfirmed',message:'No receipt',clicked:false}})
  // Proof is required before anything counts as submitted.
  await check(first.appId,{state:'Submitted',receipt:''})
  expect((await workspace()).applications.find(app=>app.id===first.appId).status).toBe('Unconfirmed')
  // 2.3.1 is the first version that can check. It stays enough after later releases.
  await page.addInitScript(()=>{
    window.sent=[]
    addEventListener('message',event=>{
      const {source,type,nonce,packet}=event.data||{}
      if(source!=='waypoint')return
      window.sent.push(type)
      const reply=payload=>postMessage({source:'waypoint-helper',nonce,ok:true,...payload},location.origin)
      if(type==='WAYPOINT_HELPER_PING')reply({type:'READY',protocol:2,version:window.oldHelper?'2.3.0':'2.3.1'})
      if(type==='CHECK_APPLICATION')reply({type:'CONNECT_RESULT',...(packet.job.company==='Check Applied'?{state:'Submitted',receipt:'Shown on the posting: Applied'}:{state:'Ready',message:'Found one Apply control for this posting.'})})
    })
  })
  await page.goto('/applications?id='+first.appId)
  await page.evaluate(()=>{window.oldHelper=true})
  await page.getByRole('button',{name:'Check on Naukri'}).click()
  await expect(page.getByText('Update Job Point Helper to '+helperVersion)).toBeVisible()
  expect(await page.evaluate(()=>window.sent.includes('CHECK_APPLICATION'))).toBe(false)
  await page.evaluate(()=>{window.oldHelper=false})
  await page.getByRole('button',{name:'Check on Naukri'}).click()
  await expect(page.locator('.browser-apply-banner')).toContainText('Application sent')
  await page.goto('/applications?id='+second.appId)
  await page.getByRole('button',{name:'Check on Naukri'}).click()
  await expect(page.locator('.browser-apply-banner')).toContainText('still offers Apply')
  expect(await page.evaluate(()=>window.sent.includes('AUTO_APPLY'))).toBe(false)
  const {applications}=await workspace()
  expect(applications.find(app=>app.id===first.appId)).toMatchObject({status:'Submitted',receipt:'Shown on the posting: Applied'})
  expect(applications.find(app=>app.id===second.appId).status).toBe('Needs input')
  // A posting that only links to the employer's form stops offering Auto-apply.
  await check(second.appId,{state:'Needs input',message:'This employer takes applications on its own website.'})
  await page.reload()
  const panel=page.locator('.apply-panel')
  await expect(panel.getByRole('link',{name:'Apply on site'})).toHaveAttribute('href',second.job.url)
  await expect(panel).toContainText('takes applications on its own website')
  await expect(panel.getByRole('button',{name:/apply for me|try again/i})).toHaveCount(0)
  // Importing the listing again keeps that, and a later Apply button clears it.
  const saved=async()=>(await workspace()).jobs.find(job=>job.id===second.job.id)
  const again=await request.post('/api/jobs',{data:{url:second.job.url,title:second.job.title,company:second.job.company,location:'Pune',description:'A longer description of this role.'}})
  expect(again.ok()).toBe(true)
  expect(await (await request.get('/api/jobs/'+second.job.id+'/text')).json()).toEqual({text:'A longer description of this role.'})
  expect((await saved()).external).toBe(true)
  await check(second.appId,{state:'Ready'})
  expect((await saved()).external).toBeUndefined()
})
