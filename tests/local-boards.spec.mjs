// Job Point on somebody's own computer: no sign-in, no website and no server
// elsewhere. From the first visit to a sent application, with the real engine
// and the real Helper from its folder. Only the job boards are stand-ins.
import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { executablePath, openWithoutHelper } from './extension-browser.mjs'
import { boards, company, jobBoards, passOn, role } from './fixtures/job-boards.mjs'

const site='http://localhost:4317',hosts=new Set()
const {seen,answer:boardAnswer}=jobBoards()
let child,port,folder,helper
async function start(){
  child=spawn(process.execPath,['server/index.mjs','--dev'],{stdio:'inherit',env:{...process.env,PORT:String(port),WAYPOINT_BOARD_MODE:'helper',WAYPOINT_DB:join(folder,'waypoint.sqlite'),WAYPOINT_VITE_CACHE:join(folder,'vite'),
    WAYPOINT_BACKGROUND_TASKS:'0',WAYPOINT_HOURLY_LISTS:'0',WAYPOINT_DISABLE_HMR:'1',WAYPOINT_BROWSER_ENABLED:'0'}})
  await expect.poll(()=>fetch('http://127.0.0.1:'+port+'/api/health').then(reply=>reply.status,()=>0),{timeout:20000}).toBe(200)
}
const stop=()=>new Promise(resolve=>{child.once('exit',resolve);child.kill('SIGTERM')})
test.beforeAll(async({},info)=>{
  folder=info.outputPath('local')
  // The public version already has the Helper for localhost in its folder.
  helper=existsSync('deploy/public-copy.mjs')?(await import('../deploy/public-copy.mjs')).localHelperFiles(join(folder,'helper')):'extension'
  const reservation=createServer().listen(0,'127.0.0.1')
  await new Promise(resolve=>reservation.once('listening',resolve))
  port=reservation.address().port
  await new Promise(resolve=>reservation.close(resolve))
  await start()
})
test.afterAll(()=>{child?.kill('SIGTERM')})
async function answer(url,body,request){
  hosts.add(url.hostname)
  if(url.port!=='4317')return boardAnswer(url)
  const {origin,referer:_referer}=request.headers
  return passOn(port,url,body,request,origin?.endsWith(':4317')?{origin:origin.replace(':4317',':'+port)}:{})
}
const call=(path,method='GET',body)=>fetch('http://127.0.0.1:'+port+'/api'+path,{method,headers:body?{'Content-Type':'application/json'}:{},body:body&&JSON.stringify(body)}).then(reply=>reply.json())

test('on your own computer you connect the same boards and apply, without any website',async()=>{
  test.skip(!executablePath,'No Chromium build is installed. Run: npx playwright install chromium')
  test.setTimeout(110000)
  const {context,close,add}=await openWithoutHelper(answer),problems=[]
  try{
    const page=await context.newPage()
    // The development server has no live reload here.
    page.on('pageerror',error=>/^WebSocket closed/.test(error.message)||problems.push(error.message))
    await page.goto(site+'/')
    await expect(page.getByRole('heading',{name:'Welcome to Job Point'})).toBeVisible({timeout:20000})
    expect((await call('/workspace')).jobs).toEqual([])
    await page.getByRole('button',{name:'Get Job Point Helper'}).click()
    const card=page.getByRole('region',{name:'Job Point Helper',exact:true})
    await expect(card.locator('code')).toHaveText(/[\\/]extension$/)
    await expect(page.getByRole('link',{name:/Download/})).toHaveCount(0)
    await add(helper)
    await expect(page.getByText(/^Job Point Helper [\d.]+ is working$/)).toBeVisible({timeout:20000})

    const accounts=page.getByRole('group',{name:'Job board accounts'}),board=name=>accounts.getByRole('article',{name,exact:true})
    const connect=name=>board(name).getByRole('button',{name:'Connect '+name+' in this Chrome profile'})
    await connect('Naukri').click()
    await page.getByRole('dialog',{name:'First, say which jobs you want'}).getByRole('button',{name:'Fill in my profile'}).click()
    await expect(page.getByRole('heading',{name:'Your profile'})).toBeVisible()
    // A job title alone is enough to find jobs. Applying needs a name as well.
    expect((await call('/profile','PATCH',{title:role,roles:role})).demo).toBe(false)
    await call('/profile','PATCH',{name:'Mina Demo',email:'mina@example.test',phone:'9000000000',skills:'SEO, Google Ads',experience:'3',locations:'Pune',notice:'30 days',resume:'SEO and Google Ads for three products.'})

    const status=async id=>(await call('/workspace')).boards.find(item=>item.id===id).status
    for(const [id,{name}] of Object.entries(boards)){
      await page.goto(site+'/connect')
      await connect(name).click()
      await page.waitForURL(url=>url.hostname.includes(id))
      await expect.poll(()=>status(id),{timeout:20000}).toBe('connected')
    }
    expect(seen.visited.join(' ')).not.toContain('ai-ml')
    const found=(await call('/workspace')).jobs
    expect(found.map(job=>job.company).sort()).toEqual(Object.values(boards).map(({name})=>company(name)).sort())

    // The computer was off for a while. The boards stay connected.
    await stop()
    await start()
    await page.goto(site+'/connect')
    await expect(page.getByText('5 of 5 connected.')).toBeVisible()
    await board('Naukri').getByRole('button',{name:'Sync Naukri now'}).click()
    await expect(page.getByText(/^Checked \d pages?\. Found 1 listings?/)).toBeVisible({timeout:45000})

    // The other name of this computer works as well.
    await page.goto('http://127.0.0.1:4317/jobs?job='+found.find(job=>job.source==='Hirist').id)
    await page.getByRole('button',{name:/^Apply for me/}).first().click()
    await expect.poll(async()=>(await call('/workspace')).applications.map(app=>app.status),{timeout:60000}).toEqual(['Submitted'])
    expect(seen.applied).toBe(1)
    expect([...hosts].filter(host=>/vercel|sslip|amazonaws/.test(host))).toEqual([])
    expect(problems).toEqual([])
  }finally{await close()}
})
