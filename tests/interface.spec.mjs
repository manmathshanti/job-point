// The parts of the interface that every page depends on.
import { test, expect } from '@playwright/test'
import { helperVersion } from '../shared/helper-version.mjs'

const helper=version=>window.addEventListener('message',event=>{
  const {source,type,nonce}=event.data||{}
  if(source!=='waypoint')return
  const reply=payload=>window.postMessage({source:'waypoint-helper',nonce,ok:true,...payload},location.origin)
  if(type==='WAYPOINT_HELPER_PING')reply({type:'READY',protocol:2,version})
  if(type==='BOARD_STATUS')reply({type:'CONNECT_RESULT',connected:true})
})

test('Home lists what needs the user and opens the right application',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer',skills:'Python, RAG',email:'ada@example.test'}})
  const add=async(title,number)=>{
    const job=await (await request.post('/api/jobs',{data:{title,company:'Home Fixture',location:'Pune',url:'https://www.naukri.com/job-listings-home-'+number,description:'Python RAG',posted:new Date().toISOString()}})).json()
    const [app]=await (await request.post('/api/applications',{data:{jobId:job.id}})).json()
    return app.id
  }
  const asked=await add('Home question engineer','121226000881'),unsure=await add('Home unsure engineer','121226000882'),gone=await add('Home closed engineer','121226000883')
  await page.route('**/api/workspace*',async route=>{
    const data=await (await request.get('/api/workspace')).json(),app=id=>data.applications.find(item=>item.id===id)
    data.applications=[asked,unsure,gone].map(app)
    Object.assign(app(asked),{status:'Needs input',portal:{state:'Needs input',message:'One question'},questions:[{id:'q1',label:'Notice period?',required:true,value:''}]})
    Object.assign(app(unsure),{status:'Unconfirmed',portal:{state:'Unconfirmed',message:'No confirmation was shown.'}})
    Object.assign(app(gone),{status:'Needs input',portal:{state:'Unavailable',message:'This job is closed.'}})
    await route.fulfill({json:data})
  })
  await page.addInitScript(helper,helperVersion)
  await page.goto('/')
  const home=page.getByRole('main')
  await expect(home).toContainText('Was this application sent?')
  await expect(home).toContainText('Answer 1 question')
  await expect(home).not.toContainText('Home closed engineer at')
  await home.getByRole('button',{name:/^Answer/}).click()
  await expect(page).toHaveURL(new RegExp('/applications\\?.*id='+asked))
  await expect(page.getByRole('heading',{name:'Home question engineer'})).toBeVisible()
  await page.getByRole('button',{name:'Closed',exact:true}).click()
  await expect(page.locator('.dialog-list button')).toHaveCount(1)
  await expect(page.locator('.dialog-list button')).toContainText('Home closed engineer')
})

test('Home search and the Filters panel lead to the same list',async({page,request})=>{
  for(const [title,location] of [['Panel AI Engineer','Hyderabad'],['Panel ML Engineer','Pune']]){
    const made=await request.post('/api/jobs',{data:{title,company:'Panel Fixture',location,years:'1–3 years',description:'Python RAG machine learning',posted:new Date().toISOString(),url:'https://fixture.example/jobs/'+title.toLowerCase().replaceAll(' ','-')}})
    expect(made.ok()).toBe(true)
  }
  await page.goto('/')
  await page.getByRole('main').getByPlaceholder('Role, skill or company').fill('Panel')
  await page.getByRole('button',{name:'Find jobs'}).click()
  await expect(page).toHaveURL(/\/jobs\?/)
  await expect(page.locator('.listing-card')).toHaveCount(2)
  const open=page.getByRole('button',{name:/^Filters/})
  await open.click()
  const panel=page.getByRole('dialog',{name:'Filters'})
  await panel.getByRole('button',{name:'Pune',exact:true}).click()
  await panel.getByRole('button',{name:'Show 1 job',exact:true}).click()
  await expect(panel).toHaveCount(0)
  await expect(page.locator('.listing-card')).toHaveCount(1)
  await expect(page.getByRole('heading',{name:'Panel ML Engineer'})).toBeVisible()
  await open.click()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(open).toBeFocused()
})

test('every page fits a phone and is reachable from the bottom bar',async({browser,request},info)=>{
  const context=await browser.newContext({baseURL:info.project.use.baseURL,viewport:{width:360,height:740},isMobile:true,hasTouch:true})
  // The widest card is one you already applied to: "View application".
  const job=await (await request.post('/api/jobs',{data:{title:'Phone AI Engineer',company:'Phone Fixture',location:'Pune',description:'Python RAG',posted:new Date().toISOString(),url:'https://fixture.example/jobs/phone'}})).json()
  await request.post('/api/applications',{data:{jobId:job.id}})
  const page=await context.newPage(),errors=[]
  page.on('pageerror',error=>!/WebSocket/.test(error.message)&&errors.push(error.message))
  await page.goto('/')
  const bar=page.locator('.bottombar')
  await expect(bar).toBeVisible()
  for(const name of ['Jobs','Applications','Boards','Home'])await bar.getByRole('link',{name,exact:true}).click()
  const more=bar.getByRole('button',{name:'More'})
  await more.click()
  await expect(page.getByRole('link',{name:'Resume studio'})).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('link',{name:'Resume studio'})).toHaveCount(0)
  await more.click()
  await page.getByRole('link',{name:'Profile'}).click()
  await expect(page.getByRole('heading',{name:'Your profile'})).toBeVisible()
  for(const path of ['/','/jobs','/jobs?feed=sample','/applications','/connect','/profile','/resume','/inbox','/companies','/outreach','/workflows','/integrations','/account','/help']){
    await page.goto(path)
    await expect(page.getByRole('main').getByRole('heading',{level:1})).toBeVisible()
    const wide=await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)
    expect(wide,path+' scrolls sideways').toBeLessThanOrEqual(0)
  }
  expect(errors).toEqual([])
  await context.close()
})

test('untidy board data and older checks still read correctly',async({page})=>{
  await page.goto('/')
  const result=await page.evaluate(async()=>{
    const {tidy,shownStatus,queueFor,reasonFor,actionsFor}=await import('/src/progress.js')
    const job=(id,browserApply,company='Acme')=>({id,title:'Role '+id,company,browserApply,match:{blocked:false}})
    const app=(id,portal,text)=>({id:'app-'+id,jobId:id,status:'Needs input',portal,questions:[],events:text?[{text}]:[]})
    const data=tidy({profile:{name:'Ada Example',email:'ada@example.test'},cloud:false,inbox:[],boards:[{id:'foundit',name:'Foundit',status:'connected',connectionMode:'chrome-profile'}],
      jobs:[job('site','Foundit'),job('form','Ashby'),job('mail','Foundit','jobs-123@example.test')],
      applications:[app('site',{state:'Apply on job board',message:'Job Point Helper will apply from your signed-in Chrome profile.'},'Foundit · Checked the posting. This employer takes applications on its own website.'),
        app('form',{state:'Needs input',message:'Save your name and email in your profile to continue this application.'})]})
    const board={helper:{installed:true,protocol:2,links:{foundit:true}},isConnected:()=>true}
    const [site,form]=data.applications
    return {site:[shownStatus(data,site),reasonFor(data,site,data.jobs[0]),actionsFor(data,board)[0].title],form:shownStatus(data,form),ready:queueFor(data,board).ready.map(item=>item.app.id),company:data.jobs[2].company}
  })
  expect(result).toEqual({site:['Needs input','This employer takes applications on its own website.','Apply on the employer’s website'],form:'Queued',ready:['app-form'],company:'Company not listed'})
})

test('job cards shorten long places and correct impossible experience',async({page,request})=>{
  const add=async(title,location,years)=>expect((await request.post('/api/jobs',{data:{title,location,years,company:'Card Fixture',description:'Python RAG',posted:new Date().toISOString(),url:'https://fixture.example/jobs/'+title.toLowerCase().replaceAll(' ','-')}})).ok()).toBe(true)
  await add('Cardtest many cities','Hybrid - Hyderabad, Pune, Mumbai (All Areas), Bengaluru, Chennai','2-5 Yrs')
  await add('Cardtest one city','Pune, Maharashtra, India, Maharashtra','58 years')
  await page.goto('/jobs?role=all&age=all&q=Cardtest')
  const many=page.locator('.listing-card',{hasText:'many cities'}),one=page.locator('.listing-card',{hasText:'one city'})
  await expect(many).toContainText('Hyderabad, Pune +3 more')
  await expect(many).toContainText('2–5 years')
  await expect(many).toContainText('Hybrid')
  await expect(one).toContainText('Pune, Maharashtra')
  await expect(one).not.toContainText('58 years')
})
