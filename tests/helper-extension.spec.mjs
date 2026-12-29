// Loads the real extension in Chromium and syncs with the real API. Only the
// job board pages are fixtures.
import { test, expect } from '@playwright/test'
import { executablePath, openHelper } from './extension-browser.mjs'

const listing=(id,title,age)=>`<a href="/j/example-${id}?ref=kp_prm&jobPos=${Math.random()}">Example ${id} - ${title}<br>1 - 3 yrs<br>Pune<br>Posted ${age}<br>Python</a>`
test('the installed Helper reads every feed once per posting and reports its coverage',async({request,baseURL})=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  // Two complete scans in real time take about 25 seconds on an idle computer.
  test.setTimeout(120000)
  const visited=[],levels=new Set()
  const {context,close,worker:start}=await openHelper(baseURL,({hostname,pathname,search})=>{
    // The live site sends the saved profile to the Helper.
    if(hostname==='localhost')return '<h1>Job Point</h1>'
    if(!hostname.endsWith('iimjobs.com')||pathname==='/favicon.ico')return
    // Real boards keep ads and trackers loading long after the results show.
    if(pathname==='/never-finishes.png')return null
    visited.push(pathname)
    if(pathname.startsWith('/k/'))levels.add(search)
    // A board can replace a results page while the Helper is still reading it.
    if(pathname==='/k/agentic-ai-jobs'){
      if(visited.filter(path=>path===pathname).length===1)return '<h1>Jobs</h1><script>setTimeout(()=>location.reload(),2200)</script>'
      return '<h1>Jobs</h1>'+listing(1750004,'Agentic AI Engineer','today')
    }
    const jobs=pathname==='/k/machine-learning-jobs'?[listing(1750001,'AI Engineer','today'),listing(1750002,'ML Engineer','1 week ago')]:
      pathname==='/k/generative-ai-jobs'?[listing(1750001,'AI Engineer','today'),listing(1750003,'Accountant','2 days ago')]:[]
    if(!jobs.length)return '<h1>Sorry, No result found</h1>'
    // The live site adds its cards well after the document has loaded.
    return `<title>Topic Jobs, 494 Job Vacancies</title><h1>Jobs</h1><a href="/c/finance-jobs">Finance</a><section></section><img src="/never-finishes.png"><script>setTimeout(()=>{document.querySelector('section').innerHTML=${JSON.stringify(jobs.join(''))}},1500)</script>`
  })
  try{
    const worker=await start()
    await request.patch('/api/profile',{data:{name:'Ada Example',email:'ada@example.test',title:'AI Engineer',roles:'AI Engineer, ML Engineer',skills:'Python'}})
    const {code}=await (await request.post('/api/boards/iimjobs/chrome-code')).json()
    const pair=await request.post('/api/chrome/import',{headers:{Origin:'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'},data:{code,url:'https://www.iimjobs.com/jobfeed',snapshot:{links:[],scripts:[]}}})
    const {token}=await pair.json()
    await worker.evaluate(([engineUrl,token])=>chrome.storage.local.set({engineUrl,'waypoint-board-iimjobs':token}),[baseURL,token])
    const site=await context.newPage()
    await site.goto('http://localhost:4317/')
    await site.evaluate(()=>postMessage({source:'waypoint',type:'SET_SEARCH_ROLES',roles:'AI Engineer, ML Engineer, Gen AI Engineer, Agentic AI Engineer',years:'1.5'},location.origin))
    await expect.poll(()=>worker.evaluate(()=>chrome.storage.local.get('searchYears'))).toEqual({searchYears:'1.5'})
    const popup=await context.newPage()
    await popup.goto('chrome-extension://'+new URL(worker.url()).host+'/popup.html')
    const result=await popup.evaluate(()=>chrome.runtime.sendMessage({type:'sync-connected-board',board:'iimjobs'}))
    // The accountant job is read and left out.
    expect(result).toMatchObject({ok:true,found:4,added:3,dated:4,relevant:3,total:494})
    expect(result.warning).toBeUndefined()
    expect(result.pages).toBeGreaterThanOrEqual(5)
    expect(visited.filter(path=>/engineer-jobs/.test(path))).toEqual([])
    expect([...levels]).toEqual(['?minexp=0&maxexp=3'])
    const again=await popup.evaluate(()=>chrome.runtime.sendMessage({type:'sync-connected-board',board:'iimjobs'}))
    expect(again).toMatchObject({ok:true,found:4,added:0})
    const {jobs}=await (await request.get('/api/workspace')).json()
    expect(jobs.find(job=>job.url==='https://www.iimjobs.com/j/example-1750001')).toMatchObject({title:'AI Engineer',company:'Example 1750001',location:'Pune',years:'1-3 years'})
    // Its private scan tab is closed again.
    expect(context.pages().filter(page=>page.url().includes('iimjobs.com'))).toHaveLength(0)
  }finally{
    await close()
  }
})
