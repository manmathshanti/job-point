// The AI on the owner's computer: summaries, drafts and written answers.
import { test, expect } from '@playwright/test'
import { applyOnBoard } from '../extension/application-agent.js'
import { executablePath, openHelper } from './extension-browser.mjs'

const posting='You will build retrieval services for our support team in Pune. '+'We care about clear writing and steady work. '.repeat(14)+'You must have 3+ years of experience with Python. Night shifts are required twice a month.'
const point=(text,quote)=>({text,quote})

test('a summary keeps only the lines that quote the posting',async({request})=>{
  const {id}=await (await request.post('/api/jobs',{data:{title:'AI Engineer',company:'Summary Example',location:'Pune',url:'https://careers.example.com/summary-1',description:posting}})).json()
  const ask=async body=>(await request.post('/api/jobs/'+id+'/brief',{data:body})).json()
  // The hosted engine has no model. It says so, or hands its question to the page.
  expect(await ask({})).toEqual({brief:null,model:null})
  const {needsModel}=await ask({localModel:true})
  expect(needsModel.messages[0]).toMatchObject({role:'system'})
  expect(needsModel.messages[1].content).toContain('Night shifts are required')
  expect(needsModel.format.required).toEqual(['work','must','watch'])
  const content=JSON.stringify({work:point('Build retrieval services for the support team.','build retrieval services for our support team'),
    must:[point('3+ years of Python','3+ years of experience with Python'),point('5 years of Python','3+ years of experience with Python'),point('Know Kubernetes','experience with Kubernetes')],
    watch:[point('Night shifts twice a month','Night shifts are required twice a month'),point('Night shifts twice a month','Night shifts are required'),point('Pays well','')]})
  expect(await ask({modelAnswer:{content,model:'example-model'}})).toEqual({model:'example-model',brief:{work:'Build retrieval services for the support team.',must:['3+ years of Python'],watch:['Night shifts twice a month']}})
  expect((await ask({modelAnswer:{content:'not JSON',model:'example-model'}})).brief).toBeNull()
})
test('a resume edit from the page goes through the same checks as one from the server',async({request})=>{
  const text='Ada Example\nEXPERIENCE\nBuilt a Python service for 40 teams at Example Ltd.'
  const send=body=>request.post('/api/resume/suggest',{data:{text,request:'Make it shorter',...body}})
  expect((await (await send({})).json()).error).toContain('Start Ollama')
  expect((await (await send({localModel:true})).json()).needsModel.messages[1].content).toContain('Make it shorter')
  const good=await (await send({modelAnswer:{content:'Ada Example\nEXPERIENCE\nBuilt a Python service for 40 teams.',model:'example-model'}})).json()
  expect(good).toMatchObject({model:'example-model'})
  expect((await (await send({modelAnswer:{content:'Ada Example\nEXPERIENCE\nBuilt a Python service for 90 teams.',model:'example-model'}})).json()).error).toContain('numbers')
})

test('a long posting is summed up once on its page',async({page,request})=>{
  const {id}=await (await request.post('/api/jobs',{data:{title:'Search Engineer',company:'Page Example',location:'Pune',url:'https://careers.example.com/summary-2',description:posting}})).json()
  let asked=0
  await page.route('**/api/jobs/*/brief',route=>{asked++;return route.fulfill({json:{model:'example-model',brief:{work:'Build retrieval services.',must:['3+ years of Python'],watch:['Night shifts twice a month']}}})})
  await page.goto('/jobs?role=all&age=all&job='+id)
  const brief=page.getByRole('region',{name:'In short'})
  await expect(brief).toContainText('Build retrieval services.')
  await expect(brief.getByRole('listitem')).toHaveText(['3+ years of Python','Night shifts twice a month'])
  await page.reload()
  await expect(brief).toContainText('Build retrieval services.')
  expect(asked).toBe(1)
})

test('a message draft that mixes up the people or adds a claim is not used',async({request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',email:'ada@example.test',title:'AI Engineer',roles:'AI Engineer',skills:'Python, RAG'}})
  const job=await (await request.post('/api/jobs',{data:{title:'AI Engineer',company:'Draft Example',location:'Pune',url:'https://careers.example.com/draft-1',description:posting}})).json()
  const contact=await (await request.post('/api/contacts',{data:{name:'Maya Lead',company:'Draft Example',email:'maya@draft.example',role:'Engineering Manager'}})).json()
  const draft=async content=>(await request.post('/api/outreach/draft',{data:{contactId:contact.id,jobId:job.id,tone:'Direct',playbook:'Role pitch',ai:true,modelAnswer:{content,model:'example-model'}}})).json()
  const good=await draft('Hi Maya,\nI would like to work on the **AI Engineer** role at Draft Example. I use Python every day. Who is the right person to ask?\nThanks,\nAda Example')
  expect(good).toMatchObject({model:'example-model',body:'Hi Maya,\n\nI would like to work on the AI Engineer role at Draft Example. I use Python every day. Who is the right person to ask?\n\nThanks,\nAda Example'})
  for(const text of [
    'Hi, I’m Maya Ada Example, AI Engineer at Draft Example. My expertise lies in Python.',
    'Hi Maya,\nI’m an AI Engineer at Draft Example and would like to talk.\nThanks,\nAda Example',
    'Hi Maya,\nI led 12 teams and want to join Draft Example.\nThanks,\nAda Example',
    'Hi Maya,\nI know Kubernetes well and want to join Draft Example.\nThanks,\nAda Example',
    'Hi Maya,\nI want to join Draft Example as [role].\nThanks,\nAda Example'
  ])expect((await draft(text)).model,text).toBe('Template')
})

test('a suggested reply never makes up a date, a salary or something you sent',async()=>{
  const {replySuggestions}=await import('../server/comms.mjs')
  const {withVisitorModel}=await import('../server/visitor-model.mjs')
  const message={subject:'AI Engineer',body:'Thanks for applying. Can we talk on Tuesday for 30 minutes? What is your notice period?'}
  const replies=content=>withVisitorModel({modelAnswer:{content:JSON.stringify(content),model:'example-model'}},()=>replySuggestions({name:'Ada Example'},message,{name:'Rohan Shah'},true))
  const good=await replies({thanks:'Hi Rohan, Thank you for the **invitation** to talk for 30 minutes.',question:'Who will join the call on Tuesday?',brief:'Thank you, I will send my notice period.'})
  expect(good.map(item=>item.text)).toEqual(['Hi Rohan,\n\nThank you for the invitation to talk for 30 minutes.\n\nBest,\nAda Example','Hi Rohan,\n\nWho will join the call on Tuesday?\n\nBest,\nAda Example','Hi Rohan,\n\nThank you, I will send my notice period.\n\nAda Example'])
  const plain=(await replySuggestions({name:'Ada Example'},message,{name:'Rohan Shah'},false)).map(item=>item.text)
  for(const text of ['I’m available on Tuesday for the call.','Can we talk on Friday instead?','My notice period is short, thank you.','I have attached my updated resume.','I can start in 15 days from now.','Please see [your calendar link] for a time.','Tuesday works well for me, thank you.'])
    expect((await replies({thanks:text,question:text,brief:text})).map(item=>item.text),text).toEqual(plain)
})

const packet={job:{title:'AI Engineer',company:'Example AI',description:'Kubernetes and Python.'},profile:{name:'Ada Example',email:'ada@example.test',skills:'Python, PyTorch',history:'Built a search service with FastAPI.\nServed 2,000 questions a day.'},answers:[],resumeText:''}
const claims=[
  ['a claim about a tool that is not in the resume','I have run Kubernetes in production.','Built a search service with FastAPI.','Needs input'],
  ['a number that is not in the resume','I built a search service that served 9,000 questions a day.','Built a search service with FastAPI.','Needs input'],
  ['two quoted lines that are both in the resume','I built a search service with FastAPI that served 2,000 questions a day.','Built a search service with FastAPI.\nServed 2,000 questions a day.','Submitted']
]
for(const [name,answer,evidence,state] of claims)test('a written answer in a form: '+name,async({page})=>{
  await page.route('http://127.0.0.1:11434/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify({choices:[{message:{content:JSON.stringify({answer,evidence})}}]})}))
  await page.setContent(`<main><h1>AI Engineer</h1><label for="why">Describe a project you are proud of</label><textarea id="why" required></textarea><button onclick="document.querySelector('main').innerHTML='<h1>Thank you for applying</h1>'">Apply now</button></main>`)
  expect((await page.evaluate(applyOnBoard,packet)).state).toBe(state)
})

test('the Helper lets only Job Point use the model on this computer',async({baseURL})=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  const {context,close,worker:start}=await openHelper(baseURL,()=>'<h1>Job Point</h1>')
  try{
    const worker=await start()
    // Stands in for Ollama, which sends its answer in pieces.
    await worker.evaluate(()=>{
      const real=globalThis.fetch
      globalThis.asked=[]
      globalThis.fetch=async(url,options)=>{
        if(!String(url).startsWith('http://127.0.0.1:11434'))return real(url,options)
        if(String(url).endsWith('/api/tags'))return Response.json({models:[{name:'qwen2.5:1.5b'},{name:'qwen3-vl:4b-instruct'}]})
        globalThis.asked.push(JSON.parse(options.body))
        const parts=[{message:{content:'{"ok"'}},{message:{content:':true}'}},{message:{content:''},done:true,done_reason:'stop'}].map(part=>JSON.stringify(part)+'\n').join('')
        return new Response(new ReadableStream({start(stream){const bytes=new TextEncoder().encode(parts);stream.enqueue(bytes.slice(0,20));stream.enqueue(bytes.slice(20));stream.close()}}))
      }
    })
    const ask=(page,request)=>page.evaluate(request=>new Promise(resolve=>{
      const nonce=crypto.randomUUID(),timer=setTimeout(()=>resolve('no answer'),2500)
      addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce){clearTimeout(timer);resolve(event.data)}})
      postMessage({source:'waypoint',type:'LOCAL_MODEL',nonce,request},location.origin)
    }),request)
    const site=await context.newPage()
    await site.goto('http://localhost:4317/')
    expect(await ask(site)).toMatchObject({ok:true,model:'qwen3-vl:4b-instruct'})
    const messages=[{role:'user',content:'Hello'}]
    expect(await ask(site,{messages,format:'json',maxTokens:99999})).toMatchObject({ok:true,content:'{"ok":true}',model:'qwen3-vl:4b-instruct'})
    const [sent]=await worker.evaluate(()=>globalThis.asked)
    expect(sent).toMatchObject({model:'qwen3-vl:4b-instruct',messages,format:'json',options:{num_ctx:8192,num_predict:1600}})
    expect(await ask(site,{messages:[{role:'user',content:'x'.repeat(70000)}]})).toMatchObject({ok:false})
    const other=await context.newPage()
    await other.goto('https://elsewhere.example/')
    expect(await ask(other,{messages})).toBe('no answer')
    expect(await worker.evaluate(()=>globalThis.asked.length)).toBe(1)
  }finally{await close()}
})
