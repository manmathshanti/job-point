// The boards' own proof of an application: Foundit's dated steps on the
// posting, and each board's list of applied jobs. The markup follows the live
// pages of 22 December 2026. A local server answers every outside address.
import { test, expect } from '@playwright/test'
import { engineHost } from './engine-host.mjs'
import { executablePath, openPlainHelper } from './extension-browser.mjs'

const jobs={
  sent:['foundit','https://www.foundit.in/job/python-ai-engineer-example-india-70410001'],
  before:['foundit','https://www.foundit.in/job/python-ai-engineer-example-india-70410002'],
  site:['foundit','https://www.foundit.in/job/python-ai-engineer-example-india-70410003'],
  listed:['hirist','https://www.hirist.com/j/python-ai-engineer-1710001'],
  company:['naukri','https://www.naukri.com/job-listings-python-ai-engineer-example-221226710001']
}
const note=`const note=kind=>fetch('/note?kind='+kind)`
const react=`const put=(el,props)=>{el['__reactFiber$x1']={memoizedProps:{},return:{memoizedProps:props}}}`
const steps=`<section class="application-status" aria-label="Your application status"><h2 class="application-status__title">Your application status</h2><p class="application-status__label">Applied <span class="application-status__date">(22 Dec 2026)</span></p><p class="application-status__label">Application sent <span class="application-status__date">(22 Dec 2026)</span></p><p class="application-status__label">Recruiter response(awaited)</p></section>`
// Foundit's page data says "no quick apply" for this job although it has the
// button, exactly like the posting that Job Point could not confirm.
const foundit=(id,status,after)=>`<title>Python AI Engineer - Example</title><div id="jdPageHeader" class="jobMainInfoCard"><h1>Python AI Engineer</h1><p>Example</p><div id="applyJobDiv">${status}</div></div><div id="steps"></div><div id="global"></div>
  <script>self.data="{\\"jobId\\":\\"python-ai-engineer-example-india-${id}\\",\\"quickApplyJob\\":0}"</script><script>${note}
  const applied=text=>document.querySelector('#applyJobDiv').innerHTML='<div class="job-applied-status"><span class="job-applied-status__text">'+text+'</span></div>'
  ${after}</script>`
const pages={
  sent:foundit(70410001,'<button id="applyBtn">Quick Apply</button>',`document.querySelector('#applyBtn').onclick=async()=>{await note('click')
    document.querySelector('#global').innerHTML='<div data-portal="global-ui-modal"><div><h3>Job Application</h3></div></div>'
    setTimeout(()=>{document.querySelector('#global').innerHTML='';applied('Applied just now')},5500)
    setTimeout(()=>{document.querySelector('#steps').innerHTML=${JSON.stringify(steps)}},7000)}`),
  before:foundit(70410002,'<div class="job-applied-status"><span class="job-applied-status__text">Applied 9 minutes ago</span></div>',`setTimeout(()=>{document.querySelector('#steps').innerHTML=${JSON.stringify(steps)}},1500)`),
  site:foundit(70410003,'<div class="job-applied-status"><span class="job-applied-status__text">This job is posted on the external site</span></div>',''),
  listed:`<title>Python AI Engineer</title><div><h1>Python AI Engineer</h1><div id="state"><button>Apply</button></div></div><script>${note};document.querySelector('button').onclick=async()=>{await note('click');document.querySelector('#state').textContent='One moment'}</script>`,
  company:`<main><section><h1>Python AI Engineer</h1><div class="styles_jhc__apply-button-container__5Bqnb"><div class="already-applied">Applied</div></div></section></main><script>${react};setTimeout(()=>put(document.querySelector('.already-applied'),{jobDetails:{jobId:'221226710001',applyRedirectUrl:'https://careers.example.com/1'}}),500)</script>`
}
const history=`<div class="jdTupleContainer">Python AI Engineer</div><script>${react};put(document.querySelector('.jdTupleContainer'),{applyDetails:{jobId:'221226710009',jobTitle:'Python AI Engineer',company:'By hand',location:'Pune',status:[{statusValue:'Applied',dateTime:'2026-12-22 16:45:07'}]}})</script>`
const infoEdge=`<div><p>Python AI Engineer (1-3 yrs)</p></div><script>${react};put(document.querySelector('p'),{jobDetail:{id:1710001,title:'Python AI Engineer (1-3 yrs)',jobUrl:'https://www.hirist.com/j/python-ai-engineer-1710001'},recruiterDetail:{organisationName:'Example'},applicationDate:1797850000000})</script>`
// Foundit streams its list hidden and uncovers it in an animation frame, which a
// background tab never gets. Without line breaks, words of a hidden part touch.
const streamed=`<main><div id="B:2"></div></main><div hidden id="S:2"><div class="job-card"><h2 class="jobCardTitle"><a href="/job/python-ai-engineer-example-india-70410009">Python AI Engineer</a></h2><span class="jobCardCompany">Example</span><div>Large Language Models</div><span class="card-body__applied-status-text">Application Sent 57 minutes ago</span><label>Applied 57 minutes ago</label></div></div>
  <script>window.$RB=[[document.getElementById('B:2'),document.getElementById('S:2')]];window.$RV=list=>{window.$RT=performance.now();for(const [to,from] of list){to.replaceChildren(...from.childNodes);from.remove();fetch('/uncovered')}list.length=0};requestAnimationFrame(window.$RV.bind(null,window.$RB))</script>`
let signedIn=false,uncovered=0,helper,page,clicks=0,saved=[],refuse=false,refused=0
const site=({hostname,pathname},body)=>{
  if(hostname==='localhost')return '<h1>Job Point</h1>'
  if(hostname===engineHost){
    if(pathname!=='/api/chrome/applied')return {status:404,body:'{}'}
    const sent=JSON.parse(body)
    saved.push(sent)
    return {headers:{'Content-Type':'application/json'},body:JSON.stringify({listed:sent.jobs.length,updated:sent.jobs.length,added:0,external:0,asked:0,seen:0,changed:sent.jobs.length})}
  }
  if(pathname==='/note'){clicks++;return 'ok'}
  if(pathname==='/myapply/historypage')return history
  if(pathname==='/applied-jobs'&&refuse){refused++;return {status:403,body:'<title>Access Denied</title><h1>Access Denied</h1>'}}
  if(pathname==='/applied-jobs')return infoEdge
  if(pathname==='/uncovered'){uncovered++;return 'ok'}
  if(pathname==='/seeker/dashboard')return signedIn?streamed:'<form><input type="email"><input type="password"></form>'
  const name=Object.keys(jobs).find(name=>new URL(jobs[name][1]).hostname===hostname&&new URL(jobs[name][1]).pathname===pathname)
  return pages[name]
}
const ask=(target,type,payload)=>target((type,payload)=>new Promise(resolve=>{
  const nonce=crypto.randomUUID()
  setTimeout(()=>resolve({state:'No answer from the Helper'}),100000)
  addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)resolve(event.data)})
  postMessage({source:'waypoint',type,nonce,...payload},location.origin)
}),type,payload)
const packet=name=>({board:jobs[name][0],packet:{applicationId:'app-'+name,job:{title:'Python AI Engineer',company:'Example',url:jobs[name][1]},profile:{name:'Ada Example'},answers:[]}})

test.describe.configure({mode:'serial'})
test.beforeAll(async()=>{
  if(!executablePath)return
  helper=await openPlainHelper(site)
  await helper.evaluate(()=>chrome.storage.local.set(Object.fromEntries(['hirist','naukri','foundit'].map(name=>['waypoint-board-'+name,'ab'.repeat(24)]))))
  page=await helper.open('http://localhost:4317/')
})
test.afterAll(()=>helper?.close())
test.beforeEach(()=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  test.setTimeout(150000)
  clicks=0;saved=[]
})
test('Foundit: “Applied just now” and its dated steps are the receipt',async()=>{
  expect(await ask(page,'AUTO_APPLY',packet('sent'))).toMatchObject({ok:true,state:'Submitted',clicked:true,receipt:expect.stringMatching(/Application sent \(22 Dec 2026\)|Applied just now/)})
  expect(clicks).toBe(1)
  const checks=await Promise.all([ask(page,'CHECK_APPLICATION',packet('before')),ask(page,'CHECK_APPLICATION',packet('site'))])
  expect(checks[0]).toMatchObject({ok:true,state:'Submitted',receipt:'Shown on Foundit: Application sent (22 Dec 2026)'})
  expect(checks[1]).toMatchObject({ok:true,state:'Needs input',external:true,message:expect.stringContaining('its own website')})
  expect(clicks).toBe(1)
})
test('Naukri: “Applied” on a job that only links to the employer is no receipt',async()=>{
  for(const type of ['CHECK_APPLICATION','AUTO_APPLY'])expect(await ask(page,type,packet('company'))).toMatchObject({ok:true,state:'Needs input',external:true,message:expect.stringContaining('its own website')})
  expect(clicks).toBe(0)
})
test('an application without a receipt is looked up in the board’s own list',async()=>{
  expect(await ask(page,'AUTO_APPLY',packet('listed'))).toMatchObject({ok:true,state:'Submitted',clicked:true,receipt:'Listed under your applied jobs on Hirist'})
  expect(clicks).toBe(1)
})
test('applied jobs are collected from every board, and again after you visited one',async()=>{
  const answer=await ask(page,'SYNC_APPLIED',{all:true})
  const by=Object.fromEntries(answer.results.map(result=>[result.board,result]))
  expect(Object.keys(by).sort()).toEqual(['foundit','hirist','naukri'])
  expect(by.naukri).toMatchObject({ok:true,updated:1})
  expect(by.foundit).toMatchObject({ok:false,error:'Sign in to Foundit in Chrome, then check again.'})
  expect(saved.find(item=>item.board==='naukri').jobs).toEqual([expect.objectContaining({id:'221226710009',company:'By hand',external:false})])
  signedIn=true
  expect((await ask(page,'SYNC_APPLIED',{all:true})).results.find(result=>result.board==='foundit')).toMatchObject({ok:true,updated:1})
  expect(uncovered).toBe(1)
  expect(saved.find(item=>item.board==='foundit').jobs).toEqual([expect.objectContaining({id:'70410009',title:'Python AI Engineer',company:'Example',external:false})])
  saved=[]
  // Without a visit to a board, opening Job Point reads nothing.
  await helper.open('http://localhost:4317/')
  await new Promise(resolve=>setTimeout(resolve,1500))
  expect(saved).toEqual([])
  await helper.evaluate(()=>chrome.storage.local.remove('waypoint-applied-hirist'))
  await helper.open(jobs.listed[1])
  await new Promise(resolve=>setTimeout(resolve,1000))
  const back=await helper.open('http://localhost:4317/')
  await back(()=>addEventListener('message',event=>{if(event.data?.type==='APPLICATIONS_CHANGED')window.changed=event.data.results}))
  await expect.poll(()=>saved.length,{timeout:30000}).toBe(1)
  await expect.poll(()=>back(()=>window.changed?.[0]?.name)).toBe('Hirist')
  expect(saved[0]).toMatchObject({board:'hirist',jobs:[{id:'1710001',external:false}]})
  // A board that refuses the browser is left alone, also for this list.
  refuse=true
  for(let i=0;i<2;i++){
    const {results}=await ask(page,'SYNC_APPLIED',{all:true})
    expect(results.find(result=>result.board==='hirist')).toMatchObject({ok:false,error:expect.stringContaining('leave it alone until')})
  }
  expect(refused).toBe(1)
})
