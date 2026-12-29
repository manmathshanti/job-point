// Auto-apply: which jobs it takes, its limits, and one application from the
// switch on Home to the receipt. The job boards are stand-ins, so nothing here
// can reach a real employer.
import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { createServer } from 'node:net'
import { applyOnBoard } from '../extension/application-agent.js'
import { autoGap, autoPlan, topPay } from '../shared/auto-apply.mjs'
import { executablePath, openWithoutHelper } from './extension-browser.mjs'
import { boards, company, jobBoards, passOn, role } from './fixtures/job-boards.mjs'

const hour=3600000,now=Date.parse('2026-12-29T12:00:00Z'),ago=hours=>new Date(now-hours*hour).toISOString()
const job=(id,change={})=>({id,title:'AI Engineer '+id,company:'Company '+id,location:'Pune',mode:'On-site',salary:'',posted:ago(5),postingPrecision:'time',dateBasis:'Published',
  helperApply:true,browserApply:'Naukri',match:{score:80,relevant:true},...change})
const data=(jobs,change={})=>({settings:{autoApply:{on:true}},profile:{name:'Ada',email:'ada@example.test',locations:'Pune',salary:'12',workMode:'Any'},jobs,applications:[],hidden:[],...change})
const ids=(jobs,change)=>autoPlan(data(jobs,change),now).jobs.map(item=>item.id)
const app=(jobId,hours,change={})=>({jobId,status:'Submitted',autoAt:ago(hours),portal:{provider:'Naukri',state:'Submitted',updated:ago(hours)},...change})

test('auto-apply is off until you turn it on',()=>{
  expect(autoPlan(data([job('a')],{settings:{}}),now)).toMatchObject({on:false,limit:10,minimum:75,jobs:[],at:null,reason:'off'})
  expect(autoPlan(data([job('a')],{profile:{name:'',email:''}}),now)).toMatchObject({jobs:[],reason:'profile'})
})
test('remote jobs come first, then the newest, and only from the last 48 hours',()=>{
  expect(ids([job('old',{posted:ago(49)}),job('second',{posted:ago(47)}),job('first',{posted:ago(1)}),job('remote',{mode:'Remote',location:'India',posted:ago(40)}),
    job('undated',{dateBasis:'First seen'}),job('changed',{dateBasis:'Last updated'}),job('future',{posted:ago(-3)})])).toEqual(['remote','first','second'])
  const day=(id,date)=>job(id,{posted:date+'T00:00:00.000Z',postingPrecision:'day'})
  expect(ids([day('today','2026-12-29'),day('yesterday','2026-12-28'),day('before','2026-12-27')])).toEqual(['today','yesterday'])
})
test('a job that does not fit you is left out',()=>{
  const out={weak:{match:{score:74,relevant:true}},other:{match:{score:90,relevant:false}},away:{location:'Chennai'},us:{mode:'Remote',reach:'us'},site:{external:true},closed:{archived:true},
    example:{sample:true},unlinked:{helperApply:false},poor:{salary:'6-10 Lacs PA'}}
  expect(ids([...Object.entries(out).map(([id,change])=>job(id,change)),job('hid'),job('fits'),job('paid',{salary:'₹10–15 LPA',posted:ago(6)})],{hidden:['hid']})).toEqual(['fits','paid'])
  expect(ids([job('office'),job('home',{mode:'Remote'})],{profile:{...data([]).profile,workMode:'Remote'}})).toEqual(['home'])
  expect([topPay('₹12–22 LPA'),topPay('8-12.5 Lacs PA'),topPay('USD 120,000 a year'),topPay('')]).toEqual([22,12.5,null,null])
})
test('no opening gets a second application, also not from another board',()=>{
  const jobs=[job('sent'),job('twin',{title:'AI Engineer Sent',company:'COMPANY sent',browserApply:'Foundit'}),job('new')]
  for(const status of ['Submitted','Unconfirmed','Needs input'])expect(ids(jobs,{applications:[app('sent',30,{status})]}),status).toEqual(['new'])
})
test('it stops at the limit and leaves time between applications',()=>{
  const jobs=[job('next'),...Array.from({length:40},(_,index)=>job('n'+index,{posted:ago(60)}))]
  const plan=(count,hours,change,settings={})=>autoPlan(data(jobs,{settings:{autoApply:{on:true,...settings}},applications:Array.from({length:count},(_,index)=>app('n'+index,hours,change))}),now)
  expect(plan(9,3)).toMatchObject({sent:9,at:now,reason:''})
  expect(plan(10,3)).toMatchObject({sent:10,jobs:[],at:now+21*hour,reason:'limit'})
  expect(plan(10,3,{status:'Unconfirmed'})).toMatchObject({sent:10,reason:'limit'})
  expect(plan(10,25)).toMatchObject({sent:0,reason:''})
  expect(plan(3,3,{},{limit:3}).reason).toBe('limit')
  // Questions send nothing, but it does not open jobs without end either.
  const asked={status:'Needs input',portal:{provider:'Naukri',state:'Needs input',questions:['Can you travel?'],updated:ago(3)}}
  expect(plan(29,3,asked)).toMatchObject({sent:0,reason:''})
  expect(plan(30,3,asked)).toMatchObject({sent:0,jobs:[],reason:'tries'})
  expect(plan(1,0).at).toBe(now+autoGap)
  expect(plan(1,0,{helperAttempt:'x',status:'Unconfirmed'}).at).toBeGreaterThan(now+autoGap)
})
test('a board with a problem is left alone for a day',()=>{
  const failed=(id,hours,message)=>app(id,hours,{status:'Needs input',portal:{provider:'Naukri',state:'Needs input',message,updated:ago(hours)}})
  const paused=applications=>autoPlan(data([job('a'),job('b'),job('new'),job('other',{browserApply:'Foundit',posted:ago(9)})],{applications}),now)
  expect(paused([failed('a',2,'Sign in to Naukri in Chrome, then try again.')])).toMatchObject({paused:['Naukri'],jobs:[{id:'other'}]})
  expect(paused([failed('a',2,'Naukri did not finish loading.')]).paused).toEqual([])
  expect(paused([failed('a',2,'Naukri did not finish loading.'),failed('b',3,'Naukri did not finish loading.')]).paused).toEqual(['Naukri'])
  expect(paused([app('b',1),failed('a',2,'Sign in to Naukri in Chrome, then try again.')]).paused).toEqual([])
  expect(paused([failed('a',25,'Sign in to Naukri in Chrome, then try again.')]).paused).toEqual([])
})
test('auto-apply never lets the AI model answer an employer',async({page})=>{
  let asked=0
  await page.route('http://127.0.0.1:11434/**',route=>{asked++;return route.fulfill({contentType:'application/json',body:JSON.stringify({choices:[{message:{content:JSON.stringify({answer:'I built Python services.',evidence:'Built Python services'})}}]})})})
  const packet={job:{title:'AI Engineer',company:'Example'},profile:{name:'Ada Example',resume:'Built Python services'},answers:[]}
  const form=()=>page.setContent(`<main><h1>AI Engineer</h1><button onclick="this.outerHTML='<form role=dialog><label>Describe the work you are most proud of<textarea required></textarea></label><button type=button onclick=window.sent=true>Submit</button></form>'">Apply</button></main>`)
  await form()
  expect(await page.evaluate(applyOnBoard,{...packet,auto:true})).toMatchObject({state:'Needs input',questions:[{label:'Describe the work you are most proud of'}]})
  expect(asked).toBe(0)
  expect(await page.evaluate(()=>window.sent)).toBeUndefined()
  // The same question does reach the model when you press the button yourself.
  await page.reload();await form()
  await page.evaluate(applyOnBoard,{...packet,limit:15000})
  expect(asked).toBe(1)
})

// An engine of its own, because other tests leave jobs and boards behind.
async function engine(folder){
  const reservation=createServer().listen(0,'127.0.0.1')
  await new Promise(resolve=>reservation.once('listening',resolve))
  const port=reservation.address().port
  await new Promise(resolve=>reservation.close(resolve))
  const child=spawn(process.execPath,['server/index.mjs','--dev'],{stdio:'inherit',env:{...process.env,PORT:String(port),WAYPOINT_BOARD_MODE:'helper',WAYPOINT_DB:':memory:',WAYPOINT_VITE_CACHE:folder,
    WAYPOINT_BACKGROUND_TASKS:'0',WAYPOINT_HOURLY_LISTS:'0',WAYPOINT_DISABLE_HMR:'1',WAYPOINT_BROWSER_ENABLED:'0'}})
  const address='http://127.0.0.1:'+port
  const call=async(path,method='GET',body,headers={})=>{
    const reply=await fetch(address+'/api'+path,{method,headers:{...(body?{'Content-Type':'application/json'}:{}),...headers},body:body&&JSON.stringify(body)})
    return {status:reply.status,...await reply.json()}
  }
  await expect.poll(()=>fetch(address+'/api/health').then(reply=>reply.status,()=>0),{timeout:20000}).toBe(200)
  return {port,call,stop:()=>child.kill('SIGTERM')}
}
const profile={title:role,roles:role,name:'Mina Demo',email:'mina@example.test',phone:'9000000000',skills:'SEO, Google Ads',experience:'3',locations:'Pune',notice:'30 days',resume:'SEO and Google Ads for three products.'}

test('the engine checks every rule again and refuses an old or pushy page',async({},info)=>{
  const {call,stop}=await engine(info.outputPath('vite'))
  try{
    await call('/profile','PATCH',profile)
    const {code}=await call('/boards/hirist/chrome-code','POST',{})
    const link=(id,name,hours)=>({url:'https://www.hirist.com/j/digital-marketing-manager-'+id,title:role,company:name,location:'Pune',years:'2-5 years',description:'SEO and Google Ads',date:new Date(Date.now()-hours*hour).toISOString()})
    await call('/chrome/import','POST',{code,url:'https://www.hirist.com/c/ai-ml-jobs',snapshot:{scripts:[],links:[link(1800001,'One',1),link(1800002,'Two',2),link(1800003,'Late',60)]}},{Origin:'chrome-extension://'+'a'.repeat(32)})
    const {jobs}=await call('/workspace'),find=name=>jobs.find(item=>item.company===name)
    const start=(name,change={})=>call('/applications/start','POST',{jobId:find(name).id,approved:true,helper:true,protocol:2,auto:true,...change})
    expect((await start('One')).error).toContain('Auto-apply is off')
    expect((await call('/settings','PATCH',{autoApply:{on:true}})).error).toContain('Approve')
    const settings=await call('/settings','PATCH',{autoApply:{on:true,approved:true,limit:500,minimum:1}})
    expect(settings.autoApply).toEqual({on:true,limit:10,minimum:75})
    expect((await start('Late')).error).toContain('may not apply')
    expect((await call('/workspace')).applications).toEqual([])
    const first=await start('One')
    expect(first).toMatchObject({next:'helper'})
    // Another one right away, from a second tab, has to wait.
    expect((await start('Two')).error).toContain('may not apply')
    await call('/applications/'+first.appId+'/helper-result','POST',{attempt:first.attempt,state:'Submitted',receipt:'Hirist receipt',message:'Confirmed'})
    expect((await start('Two')).error).toContain('may not apply')
    const after=await call('/workspace')
    expect(after.applications).toHaveLength(1)
    expect(after.applications[0]).toMatchObject({status:'Submitted',autoAt:expect.any(String)})
    expect(after.notices[0]).toMatchObject({title:'Auto-apply sent an application'})
    // You can still apply yourself at any time.
    expect(await start('Two',{auto:false})).toMatchObject({next:'helper'})
    expect((await call('/settings','PATCH',{autoApply:{on:false}})).autoApply).toEqual({on:false,limit:10,minimum:75})
  }finally{stop()}
})
test('turned on from Home, it applies by itself and shows what it did',async({},info)=>{
  test.skip(!executablePath,'No Chromium build is installed. Run: npx playwright install chromium')
  test.setTimeout(110000)
  const {port,call,stop}=await engine(info.outputPath('vite')),{seen,answer}=jobBoards()
  const {context,close,add}=await openWithoutHelper((url,body,request)=>{
    if(url.port!=='4317')return answer(url)
    const {origin}=request.headers
    return passOn(port,url,body,request,origin?.endsWith(':4317')?{origin:origin.replace(':4317',':'+port)}:{})
  })
  try{
    await call('/profile','PATCH',profile)
    await add('extension')
    const page=await context.newPage(),card=page.getByRole('region',{name:'Auto-apply',exact:true})
    await page.goto('http://localhost:4317/connect')
    await page.getByRole('button',{name:'Connect Hirist in this Chrome profile'}).click({timeout:20000})
    await expect.poll(async()=>(await call('/workspace')).jobs.map(item=>item.company),{timeout:40000}).toEqual([company('Hirist')])
    await page.goto('http://localhost:4317/')
    await expect(card).toContainText('Off')
    await card.getByRole('button',{name:'Set up auto-apply'}).click()
    const dialog=page.getByRole('dialog',{name:'Turn on auto-apply?'}),confirm=dialog.getByRole('button',{name:'Turn on auto-apply'})
    await expect(confirm).toBeDisabled()
    await page.screenshot({path:'test-results/auto-apply-dialog.png'})
    expect(seen.applied).toBe(0)
    await dialog.getByRole('checkbox').check()
    await confirm.click()
    await expect(card).toContainText('0 of 10 sent in the last 24 hours')
    await expect(card).toContainText('Next: '+role)
    await expect.poll(async()=>(await call('/workspace')).applications.map(item=>item.status),{timeout:60000}).toEqual(['Submitted'])
    await expect(card).toContainText('1 of 10 sent in the last 24 hours',{timeout:15000})
    await expect(card).toContainText('No new job fits right now')
    await page.screenshot({path:'test-results/auto-apply-card.png'})
    await card.getByRole('button',{name:'Turn off'}).click()
    await expect(card.getByRole('button',{name:'Set up auto-apply'})).toBeVisible()
    expect(seen.applied).toBe(1)
    expect(boards.hirist.job).toContain('1555555')
  }finally{await close();stop()}
})
