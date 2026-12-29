import { test, expect } from '@playwright/test'
test('a saved message disappears once its problem is solved',async({page})=>{
  await page.goto('/')
  const result=await page.evaluate(async()=>{
    const {currentPortal}=await import('/src/helper.js')
    const profile={name:'Ada Example',email:'ada@example.test'},job={browserApply:'Naukri'}
    const boards=status=>[{name:'Naukri',status}]
    const app=(state,message,status='Needs input')=>({status,portal:{state,message}})
    const shown=(data,item)=>currentPortal(data,item,job)?.message||null
    const connect=app('Connection needed','Connect Naukri directly to Job Point to finish this application.')
    const named=app('Needs input','Save your name and email in your profile to continue this application.')
    const other=app('Needs input','One question')
    return [shown({profile,boards:boards('connected')},connect),shown({profile,boards:boards('')},connect),shown({profile,boards:[]},named),shown({profile:{},boards:[]},named),shown({profile,boards:boards('connected')},other)]
  })
  expect(result).toEqual([null,'Connect Naukri directly to Job Point to finish this application.',null,'Save your name and email in your profile to continue this application.','One question'])
})
test('the queue does not repeat a message that no longer applies',async({page,request})=>{
  await request.patch('/api/profile',{data:{name:'Ada Example',title:'AI Engineer',roles:'AI Engineer',email:'ada@example.test'}})
  const job=await (await request.post('/api/jobs',{data:{title:'Outdated message engineer',company:'Example',location:'Pune',url:'https://www.naukri.com/job-listings-outdated-message-121226000991',description:'Python'}})).json()
  const [app]=await (await request.post('/api/applications',{data:{jobId:job.id}})).json()
  const message='Connect Naukri directly to Job Point to finish this application.'
  let status=''
  await page.route('**/api/workspace*',async route=>{
    const data=await (await request.get('/api/workspace')).json()
    Object.assign(data.applications.find(item=>item.id===app.id),{status:'Queued',portal:{state:'Connection needed',message}})
    data.boards.find(board=>board.name==='Naukri').status=status
    await route.fulfill({json:data})
  })
  const row=page.locator('.dialog-list button',{hasText:'Outdated message engineer'})
  await page.goto('/applications?id='+app.id)
  await expect(row).toContainText(message)
  status='connected'
  await page.reload()
  await expect(row).toBeVisible()
  await expect(row).not.toContainText(message)
})
