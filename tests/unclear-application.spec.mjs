// The Helper can click Apply and still get no clear answer. Job Point then looks
// on the board by itself, so that nobody has to press "Check on Naukri".
import { test, expect } from '@playwright/test'

const fakeHelper=answers=>{
  window.sent=[]
  window.addEventListener('message',event=>{
    const {source,type,nonce}=event.data||{}
    if(source!=='waypoint')return
    window.sent.push(type)
    const reply=payload=>window.postMessage({source:'waypoint-helper',nonce,ok:true,...payload},location.origin)
    if(type==='WAYPOINT_HELPER_PING')reply({type:'READY',protocol:2,version:'9.0.0'})
    if(type==='BOARD_STATUS')reply({type:'CONNECT_RESULT',connected:true})
    if(type==='AUTO_APPLY')reply({type:'AUTO_APPLY_RESULT',...answers.apply})
    if(type==='CHECK_APPLICATION')reply({type:'CONNECT_RESULT',...answers.check})
  })
}
const unclear={state:'Unconfirmed',clicked:true,message:'Naukri opened another page after Apply, and Job Point found no answer there.'}
const applied={state:'Submitted',receipt:'Shown on the posting: Applied'}
async function setup(request,id){
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer',email:'ada@example.test'}})
  const {code}=await (await request.post('/api/boards/naukri/chrome-code')).json()
  const url='https://www.naukri.com/job-listings-ai-engineer-'+id
  await request.post('/api/chrome/import',{headers:{Origin:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},data:{code,url:'https://www.naukri.com/mnjuser/recommendedjobs',snapshot:{scripts:[],links:[{url,title:'AI Engineer',company:'Unclear '+id,location:'Pune',date:new Date().toISOString()}]}}})
  const workspace=async()=>(await request.get('/api/workspace')).json()
  const job=(await workspace()).jobs.find(item=>item.url===url)
  const [{id:appId}]=await (await request.post('/api/applications',{data:{jobId:job.id}})).json()
  return {job,appId,app:async()=>(await workspace()).applications.find(item=>item.id===appId)}
}
const checks=page=>page.evaluate(()=>window.sent.filter(type=>type==='CHECK_APPLICATION').length)

test('an unclear result is looked up at once and shown as sent',async({page,request})=>{
  const {appId,app}=await setup(request,'121226000861')
  await page.addInitScript(fakeHelper,{apply:unclear,check:applied})
  await page.goto('/applications?id='+appId)
  await page.getByRole('button',{name:'Apply for me'}).click()
  await expect(page.locator('.browser-apply-banner')).toContainText('Application sent')
  await expect(page.getByRole('button',{name:'Check on Naukri'})).toHaveCount(0)
  expect(await checks(page)).toBe(1)
  const saved=await app()
  expect(saved).toMatchObject({status:'Submitted',receipt:'Shown on the posting: Applied'})
  // Each step is written down once.
  expect(saved.events.filter(event=>event.text.includes('found no answer there'))).toHaveLength(1)
})
test('an unclear application from before is looked up when Job Point opens',async({page,request})=>{
  const {job,appId,app}=await setup(request,'121226000862')
  const begun=await (await request.post('/api/applications/start',{data:{jobId:job.id,approved:true,helper:true,protocol:2}})).json()
  await request.post('/api/applications/'+appId+'/helper-result',{data:{attempt:begun.attempt,...unclear}})
  await page.addInitScript(fakeHelper,{check:applied})
  await page.goto('/')
  await expect(page.getByText('Your application to Unclear 121226000862 was sent.')).toBeVisible({timeout:15000})
  expect((await app()).status).toBe('Submitted')
  expect(await page.evaluate(()=>window.sent.includes('AUTO_APPLY'))).toBe(false)
})
test('a check that settles nothing is not repeated at once',async({page,request})=>{
  const {job,appId,app}=await setup(request,'121226000863')
  const begun=await (await request.post('/api/applications/start',{data:{jobId:job.id,approved:true,helper:true,protocol:2}})).json()
  await request.post('/api/applications/'+appId+'/helper-result',{data:{attempt:begun.attempt,...unclear}})
  await page.addInitScript(fakeHelper,{check:{state:'Ready',message:'Found one Apply control for this posting.'}})
  await page.goto('/applications?id='+appId)
  await expect.poll(()=>checks(page),{timeout:15000}).toBe(1)
  await expect(page.locator('.apply-panel')).toContainText('do not apply again yet')
  await expect(page.locator('.apply-panel')).toContainText(/Job Point looks on Naukri again by itself at \d{1,2}:\d\d/)
  await page.waitForTimeout(5000)
  expect(await checks(page)).toBe(1)
  expect((await app()).status).toBe('Unconfirmed')
})
test('checks follow within minutes, after ten minutes and an hour, and then stop',async({page,request})=>{
  await setup(request,'121226000864')
  await page.goto('/')
  const times=await page.evaluate(async()=>{
    const {checkTime,nextCheck,nextLook}=await import('/src/helper.js')
    const at=minutes=>new Date(Date.UTC(2026,11,23,10)+minutes*60000).toISOString(),minutes=time=>time===null?null:(time-Date.parse(at(0)))/60000
    const job={id:'j',browserApply:'Naukri'},data={boards:[{id:'naukri',name:'Naukri',connectionMode:'chrome-profile',status:'connected'}],jobs:[job]}
    const app=(checks,extra)=>({id:'a',jobId:'j',status:'Unconfirmed',clickedAt:at(0),events:[{date:at(-30),text:'Naukri · Checked the posting.'},{date:at(0),text:'Naukri · No answer'},...Array.from({length:checks},(_,index)=>({date:at(index+1),text:'Naukri · Still offers Apply. It can take a few minutes.'}))],...extra})
    return {
      waits:[0,1,2,3,4,5,6].map(count=>minutes(checkTime(data,app(count),job))),
      // The next look is never sooner than the page allows.
      later:minutes(checkTime(data,app(0),job,Date.parse(at(11)))),
      pauses:[true,false].map(worked=>Math.round((nextLook(worked)-Date.now())/6000)/10),
      // Nothing came back at all, so it may still be running for five minutes.
      running:minutes(checkTime(data,app(0,{clickedAt:undefined,helperAttempt:'x',portal:{updated:at(0)}}),job)),
      others:[app(0,{status:'Submitted'}),app(0,{sample:true})].map(item=>checkTime(data,item,job)),
      unconnected:checkTime({...data,boards:[]},app(0),job),
      next:nextCheck({...data,applications:[app(1),{...app(0),id:'b'},{...app(0),id:'c',status:'Submitted'}]},new Map())?.app.id
    }
  })
  expect(times).toEqual({waits:[0,2,5,10.5,25,60,null],later:11,pauses:[1.5,10],running:5.5,others:[null,null],unconnected:null,next:'b'})
})
