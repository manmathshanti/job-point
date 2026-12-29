// The questions a board asks, from the Helper's report to the saved answer.
// Only the Helper's side of the page messages is stood in for here.
import { test, expect } from '@playwright/test'
import { helperVersion } from '../shared/helper-version.mjs'

test('answer choices, limits and details from the posting reach the workspace',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Example Candidate',email:'candidate@example.test',title:'AI Engineer',roles:'AI Engineer',skills:'Python, RAG',locations:'Pune'}})
  const {code}=await (await request.post('/api/boards/hirist/chrome-code')).json()
  const imported=await request.post('/api/chrome/import',{headers:{Origin:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},data:{code,url:'https://www.hirist.com/c/ai-ml-jobs',snapshot:{scripts:[],links:[
    {url:'https://www.hirist.com/j/ai-engineer-choices-1711111',title:'AI Engineer - Choices',company:'Company not listed',location:'Pune',description:'Python RAG',date:new Date().toISOString()}]}}})
  expect(imported.ok(),await imported.text()).toBeTruthy()
  await page.addInitScript(helperVersion=>{
    window.packets=[]
    window.addEventListener('message',event=>{
      const {source,type,nonce,packet}=event.data||{}
      if(source!=='waypoint')return
      const reply=payload=>window.postMessage({source:'waypoint-helper',nonce,ok:true,...payload},location.origin)
      if(type==='WAYPOINT_HELPER_PING')reply({type:'READY',protocol:2,version:helperVersion})
      if(type==='BOARD_STATUS')reply({type:'CONNECT_RESULT',connected:true})
      if(type==='AUTO_APPLY'){
        window.packets.push(packet.answers)
        reply({type:'AUTO_APPLY_RESULT',listing:{company:'Choices Limited',years:'2-4 years'},...(window.packets.length>1?{state:'Submitted',receipt:'Choices receipt 1',message:'Confirmed'}:{state:'Needs input',message:'The recruiter asks 4 questions that need your answers.',questions:[
          {label:'Work from the Pune office?',options:['Yes','No'],multiple:false},{label:'Tools you have used',options:['LangChain','CrewAI','AutoGen'],multiple:true},
          {label:'Years of experience in C++?',number:true},{label:'One line about you',limit:20,options:['Skip this question'],multiple:true}]})})
      }
    })
  },helperVersion)
  const workspace=await (await request.get('/api/workspace')).json()
  const job=workspace.jobs.find(item=>item.title==='AI Engineer - Choices')
  await page.goto('/?age=all&role=all')
  await page.getByLabel('Filter jobs').fill('Choices')
  await page.getByRole('button',{name:'Apply for me',exact:true}).click()
  const form=page.locator('.helper-questions')
  await form.getByLabel('Work from the Pune office?').selectOption('Yes')
  await form.getByRole('checkbox',{name:'LangChain'}).check()
  await form.getByRole('checkbox',{name:'AutoGen'}).check()
  await form.getByLabel('Years of experience in C++?').fill('2')
  await form.getByLabel('One line about you').fill('I build careful software for people')
  await expect(form.getByLabel('One line about you')).toHaveValue('I build careful soft')
  await page.screenshot({path:'test-results/helper-questions.png',fullPage:true})
  await form.getByRole('button',{name:'Save answers and continue applying'}).click()
  await expect(page.locator('.browser-apply-banner')).toContainText('Application sent')
  const sent=await page.evaluate(()=>window.packets[1].filter(item=>item.origin==='You').map(item=>[item.label,item.value]))
  expect(Object.fromEntries(sent)).toEqual({'Work from the Pune office?':'Yes','Tools you have used':'LangChain\nAutoGen','Years of experience in C++?':'2','One line about you':'I build careful soft'})
  const after=await (await request.get('/api/workspace')).json()
  expect(after.jobs.find(item=>item.id===job.id)).toMatchObject({company:'Choices Limited',years:'2-4 years'})
  const app=after.applications.find(item=>item.jobId===job.id)
  expect(app).toMatchObject({status:'Submitted',receipt:'Choices receipt 1'})
  // The board's choices stay with the question after it was answered.
  expect(app.questions.find(item=>item.label==='Tools you have used')).toMatchObject({options:['LangChain','CrewAI','AutoGen'],multiple:true,value:'LangChain\nAutoGen'})
})
