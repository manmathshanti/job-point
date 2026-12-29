import { test,expect } from '@playwright/test'
import { helperVersion } from '../shared/helper-version.mjs'
import { applyOnBoard, readNaukriReceipt } from '../extension/application-agent.js'
import { maxPages, searchFeeds } from '../extension/board-feeds.js'

const packet={job:{title:'GenAI Engineer',company:'Fixture'},profile:{name:'Ada Example'},answers:[]}
test('the saved job must be identified before any apply click',async({page})=>{
  await page.setContent('<main><h1>Different job</h1><button onclick="window.clicked=true">Apply</button></main>')
  expect((await page.evaluate(applyOnBoard,packet)).state).toBe('Needs input')
  expect(await page.evaluate(()=>window.clicked)).toBeFalsy()
})
test('an inline screening step takes the user answer and waits for a delayed receipt',async({page})=>{
  const content=`<main><h1>GenAI Engineer</h1><button onclick="start()">Apply</button></main>
    <script>function start(){document.querySelector('button').outerHTML='<div role="dialog"><fieldset><legend>Can you travel?</legend><label><input name="travel" type="radio" value="yes" required>Yes</label><label><input name="travel" type="radio" value="no" required>No</label></fieldset><button onclick="send()">Submit</button></div>'}
    function send(){window.sent=(window.sent||0)+1;setTimeout(()=>document.body.innerHTML='Application submitted successfully',2600)}</script>`
  await page.setContent(content)
  const pause=await page.evaluate(applyOnBoard,packet)
  expect(pause).toMatchObject({state:'Needs input',questions:[{label:'Can you travel?',options:['Yes','No'],multiple:false}]})
  expect(await page.evaluate(()=>window.sent)).toBeUndefined()
  // The next run starts from the posting again, now with the answer.
  await page.reload();await page.setContent(content)
  const outcome=await page.evaluate(applyOnBoard,{...packet,answers:[{label:'Can you travel?',origin:'You',value:'No'}]})
  expect(outcome.state).toBe('Submitted')
  expect(await page.evaluate(()=>window.sent)).toBe(1)
})
test('searches follow the profile and preserve recommendation feeds',()=>{
  const roles='AI Engineer, ML Engineer, Gen AI Engineer, Agentic AI Engineer'
  for(const id of ['naukri','foundit']){
    const feeds=searchFeeds(id,roles).join(' ')
    for(const term of ['ai-engineer','machine-learning-engineer','generative-ai-engineer','agentic-ai-engineer'])expect(feeds).toContain('/'+term+'-jobs')
  }
  // These boards list nothing for full job titles. Four saved titles must not
  // crowd out the topic pages that do have listings.
  for(const id of ['hirist','iimjobs']){
    const feeds=searchFeeds(id,roles)
    expect(feeds.filter(url=>/engineer-jobs|\/k\/ai-ml-jobs/.test(url))).toEqual([])
    for(const topic of ['artificial-intelligence','machine-learning','generative-ai','agentic-ai'])expect(feeds.join(' ')).toContain('/k/'+topic+'-jobs')
  }
  expect(searchFeeds('naukri',roles)[0]).toContain('/mnjuser/recommendedjobs')
  expect(searchFeeds('naukri',roles).filter(url=>url.includes('jobAge=3')).length).toBeGreaterThan(3)
  expect(searchFeeds('iimjobs',roles)[0]).toBe('https://www.iimjobs.com/jobfeed')
  expect(searchFeeds('hirist',roles).slice(0,2)).toEqual(['https://www.hirist.com/c/ai-ml-jobs','https://www.hirist.com/c/ai-ml-jobs?page=2'])
  for(const id of ['naukri','foundit','hirist','iimjobs']){
    expect(searchFeeds(id,roles).length).toBeLessThanOrEqual(maxPages)
    expect(searchFeeds(id,'UX Designer').join(' ')).toContain('ux-designer-jobs')
    expect(searchFeeds(id,'UX Designer').join(' ')).not.toMatch(/ai-ml|machine-learning/)
  }
  expect(searchFeeds('instahyre','Gen AI Engineer')[0]).toContain('candidate/opportunities')
})
test('searches ask each board for the saved experience level',()=>{
  const roles='AI Engineer, ML Engineer'
  const rest=(id,years)=>searchFeeds(id,roles,years).filter(url=>!/recommendedjobs|jobfeed/.test(url))
  // One and a half years must still find jobs that ask for 2 to 5.
  for(const years of ['2','1.5']){
    for(const url of rest('naukri',years))expect(url).toMatch(/[?&]experience=2$/)
    for(const url of rest('foundit',years))expect(url).toMatch(/\?experienceRanges=0~3$/)
    for(const id of ['hirist','iimjobs'])for(const url of rest(id,years))expect(url).toMatch(/[?&]minexp=0&maxexp=3$/)
  }
  expect(rest('hirist','8')[1]).toBe('https://www.hirist.com/c/ai-ml-jobs?page=2&minexp=5&maxexp=9')
  // Personal feeds keep their own address, and the number of pages is the same.
  expect(searchFeeds('naukri',roles,'2')[0]).toBe('https://www.naukri.com/mnjuser/recommendedjobs')
  expect(searchFeeds('iimjobs',roles,'2')[0]).toBe('https://www.iimjobs.com/jobfeed')
  for(const id of ['naukri','foundit','hirist','iimjobs'])expect(searchFeeds(id,roles,'2')).toHaveLength(searchFeeds(id,roles).length)
  // Zero years is a real level. An empty or odd value is not.
  expect(rest('naukri','0')[0]).toContain('experience=0')
  for(const years of ['','  ','two',undefined,'-1']){
    for(const id of ['naukri','foundit','hirist'])expect(rest(id,years).join()).not.toMatch(/exp/)
    // IIM Jobs would otherwise filter by the experience in its own profile.
    for(const url of rest('iimjobs',years))expect(url).toMatch(/\?minexp=0&maxexp=30$/)
  }
})
test('profile filters unrelated roles and a single attempt locks across tabs until resolved',async({request,page})=>{
  const profile={name:'Example Candidate',email:'candidate@example.test',title:'AI Engineer',roles:'AI Engineer, Gen AI Engineer',skills:'Python, RAG',locations:'Pune'}
  expect((await request.patch('/api/profile',{data:profile})).ok()).toBeTruthy()
  const {code}=await (await request.post('/api/boards/instahyre/chrome-code')).json()
  const fixture={title:'GenAI Engineer',company:'Helper Fixture',location:'Pune',description:'Python RAG',date:new Date(Date.now()-3*3600000).toISOString()}
  const imported=await request.post('/api/chrome/import',{headers:{Origin:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},data:{
    code,url:'https://www.instahyre.com/candidate/opportunities/',snapshot:{scripts:[],links:[
      {...fixture,url:'https://www.instahyre.com/job-987601-genai-engineer/'},
      {...fixture,title:'Electrical Engineer',url:'https://www.instahyre.com/job-987602-electrical-engineer/'}
    ]}}})
  expect(imported.ok(),await imported.text()).toBeTruthy()
  const workspace=await (await request.get('/api/workspace')).json()
  const job=workspace.jobs.find(job=>job.company===fixture.company&&job.title===fixture.title)
  expect(job.match.score).toBeGreaterThanOrEqual(75)
  await page.goto('/?profile=1&role=all&age=all')
  await page.getByLabel('Filter jobs').fill('Helper Fixture')
  await expect(page.locator('.listing-card')).toHaveCount(1)
  await page.getByRole('button',{name:/^Filters/}).click()
  await page.getByRole('button',{name:'Past hour',exact:true}).click()
  await page.getByRole('button',{name:'Close dialog'}).click()
  await expect(page.locator('.listing-card')).toHaveCount(0)
  const today=page.getByRole('button',{name:/^New today/})
  await expect(today).toHaveText('New today 1')
  await today.click()
  await expect(page.locator('.listing-card')).toHaveCount(1)
  const start=async()=> (await request.post('/api/applications/start',{data:{jobId:job.id,approved:true,helper:true,protocol:2}})).json()
  const first=await start()
  expect(first.next).toBe('helper')
  expect((await start()).attempt).toBeUndefined()
  const finish=data=>request.post('/api/applications/'+first.appId+'/helper-result',{data})
  const result=await finish({attempt:first.attempt,state:'Needs input',questions:['Can you travel?','Can you travel?'],message:'Answer needed'})
  expect((await result.json()).questions).toEqual(['Can you travel?'])
  const next=await start()
  expect((await finish({attempt:first.attempt,state:'Submitted',receipt:'late result'})).ok()).toBeFalsy()
  expect((await (await finish({attempt:next.attempt,state:'Submitted'})).json()).state).toBe('Unconfirmed')
  expect((await start()).attempt).toBeUndefined()
  await page.reload()
  await page.getByLabel('Filter jobs').fill('Helper Fixture')
  let calls=0
  page.on('request',request=>{if(request.url().endsWith('/applications/start'))calls++})
  await page.getByRole('button',{name:'View application',exact:true}).click()
  await expect(page).toHaveURL(/applications/)
  expect(calls).toBe(0)
})

test('an unrelated dialog and external submit destination cannot receive an application',async({page})=>{
  for(const content of [
    '<div role="dialog"><h2>Other post</h2><input><button>Submit</button></div>',
    '<form action="https://elsewhere.example"><button>Apply</button></form>'
  ]){
    await page.setContent('<main><h1>GenAI Engineer</h1>'+content+'</main><script>document.onclick=event=>{event.preventDefault();window.clicked=true}</script>')
    expect((await page.evaluate(applyOnBoard,packet)).state).toBe('Needs input')
    expect(await page.evaluate(()=>window.clicked)).toBeFalsy()
  }
})

test('Naukri redirect confirmation must identify the requested role',async({page})=>{
  await page.route('https://www.naukri.com/myapply/saveApply',route=>route.fulfill({contentType:'text/html',body:'<main>Applied to “GenAI Engineer”</main><div>Frontend Engineer</div>'}))
  await page.goto('https://www.naukri.com/myapply/saveApply')
  expect(await page.evaluate(readNaukriReceipt,'Frontend Engineer')).toBeNull()
  expect(await page.evaluate(readNaukriReceipt,'GenAI Engineer')).toMatchObject({state:'Submitted'})
})

test('Auto-apply from a card pauses in Job Point, resumes once and persists the receipt',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Test User',title:'AI Engineer',roles:'AI Engineer',email:'test@example.test'}})
  const {code}=await (await request.post('/api/boards/naukri/chrome-code')).json()
  const imported=await request.post('/api/chrome/import',{headers:{Origin:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},data:{
    code,url:'https://www.naukri.com/mnjuser/recommendedjobs',snapshot:{scripts:[],links:[
      {url:'https://www.naukri.com/job-listings-ai-engineer-fake-112345678901',title:'AI Engineer',company:'Flow Example',location:'Pune',date:new Date().toISOString()}
    ]}}})
  expect(imported.ok(),await imported.text()).toBeTruthy()
  // Stand in only for Chrome's message bridge. All UI and API calls are real
  // against the isolated test workspace. Never visit a job site.
  await page.addInitScript(helperVersion=>{
    window.attempts=0
    window.addEventListener('message',event=>{
      const {source,type,nonce,packet}=event.data||{}
      if(source!=='waypoint')return
      const reply=payload=>window.postMessage({source:'waypoint-helper',nonce,ok:true,...payload},location.origin)
      if(type==='WAYPOINT_HELPER_PING')reply({type:'READY',protocol:2,version:helperVersion})
      if(type==='BOARD_STATUS')reply({type:'CONNECT_RESULT',connected:true})
      if(type==='AUTO_APPLY'){
        window.attempts++
        const answered=packet.answers.some(a=>a.label==='Can you travel locally?'&&a.value==='Yes')
        reply({type:'AUTO_APPLY_RESULT',...(answered?
          {state:'Submitted',receipt:'Test receipt 8765',message:'Confirmed by test board'}:
          {state:'Needs input',questions:['Can you travel locally?'],message:'One question'})})
      }
    })
  },helperVersion)
  await page.goto('/?profile=1&age=all')
  await page.getByLabel('Filter jobs').fill('Flow Example')
  await page.getByRole('button',{name:'Apply for me',exact:true}).click({timeout:5000})
  await expect(page).toHaveURL(/applications/)
  await page.getByLabel('Can you travel locally?').fill('Yes',{timeout:4000})
  await page.getByRole('button',{name:'Save answers and continue applying'}).click()
  await expect(page.locator('.browser-apply-banner')).toContainText('Application sent')
  expect(await page.evaluate(()=>window.attempts)).toBe(2)
  const data=await (await request.get('/api/workspace')).json()
  expect(data.applications.find(a=>a.receipt==='Test receipt 8765')?.status).toBe('Submitted')
})
