// Seen live on Naukri on 23 December 2026: the application was sent, but its tab
// had been opened by the owner. The Helper never moves a tab that is in use, so
// it skipped both checks after the click and called the result unclear.
// Every outside address is answered by a local server.
import { test, expect } from '@playwright/test'
import { executablePath, openPlainHelper } from './extension-browser.mjs'

const title='AI/ML Engineer | LLM & RAG Specialist | Python'
const ids={watched:'231226000001',closed:'231226000002',early:'231226000003',named:'231226000004'}
const path=name=>'/job-listings-ai-ml-engineer-example-'+ids[name]
const nameOf=text=>Object.keys(ids).find(name=>text.includes(ids[name]))
let helper,page,clicks
const pages=({hostname,pathname,search})=>{
  if(hostname==='localhost')return '<h1>Job Point</h1>'
  if(hostname!=='www.naukri.com')return
  if(pathname==='/clicked'){clicks.push(nameOf(search));return 'ok'}
  const name=nameOf(pathname+search)
  if(pathname==='/myapply/saveApply')return name==='named'?
    // The message arrives late and shortens the title. The address names the job.
    '<h1>Naukri</h1><div id="late"></div><script>setTimeout(()=>{document.querySelector("#late").innerHTML="<p>Applied to</p><p>AI/ML Engineer | LLM…</p>"},1500)</script>':
    '<h1>Naukri</h1><p>Jobs you may like</p>'
  if(!name)return '<h1>Naukri</h1>'
  return `<main><section><h1>${title}</h1><div>${clicks.includes(name)&&name!=='named'?'<span>Applied</span>':'<button id="apply-button">Apply</button>'}</div></section></main>
    <script>const button=document.querySelector('#apply-button')
    // Naukri's own page data says that this job takes applications on Naukri.
    if(button)button.__reactFiber$test={memoizedProps:{jobDetails:{jobId:'${ids[name]}'}}}
    button?.addEventListener('click',async()=>{await fetch('/clicked?${ids[name]}');location.href='/myapply/saveApply?strJobsarr=${ids[name]}'})</script>`
}
const apply=name=>page((id,job)=>new Promise(resolve=>{
  const nonce=crypto.randomUUID()
  setTimeout(()=>resolve({state:'No answer from the Helper'}),80000)
  addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)resolve(event.data)})
  postMessage({source:'waypoint',type:'AUTO_APPLY',nonce,board:'naukri',packet:{applicationId:id,job,profile:{name:'Ada Example'},answers:[]}},location.origin)
}),'app-'+name,{title,company:'Example',url:'https://www.naukri.com'+path(name)})
// Finds the tab of one job on one page, then opens or closes it like a person.
const act=(name,where,action)=>helper.evaluate(async(id,where,action)=>{
  for(let tick=0;tick<240;tick++,await new Promise(resolve=>setTimeout(resolve,80))){
    const tab=(await chrome.tabs.query({})).find(tab=>tab.url?.includes(where)&&tab.url.includes(id))
    if(!tab)continue
    if(action==='open')await chrome.tabs.update(tab.id,{active:true})
    else await chrome.tabs.remove(tab.id)
    return tab.id
  }
},ids[name],where,action)
const tabs=()=>helper.evaluate(async()=>(await chrome.tabs.query({})).filter(tab=>tab.url?.includes('naukri.com')).map(tab=>({id:tab.id,active:tab.active,path:new URL(tab.url).pathname})))

test.describe.configure({mode:'serial'})
test.beforeAll(async()=>{
  if(!executablePath)return
  helper=await openPlainHelper(pages)
  await helper.evaluate(()=>chrome.storage.local.set({'waypoint-board-naukri':'ab'.repeat(24)}))
  page=await helper.open('http://localhost:4317/')
})
test.afterAll(()=>helper?.close())
test.beforeEach(()=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  test.setTimeout(120000)
  clicks=[]
})
test('an application is confirmed while you look at its tab, or after you closed it',async()=>{
  const [watched,seen,closed,gone]=await Promise.all([
    apply('watched'),act('watched','/job-listings-','open'),
    apply('closed'),act('closed','/myapply/saveApply','close')
  ])
  expect(seen).toBeTruthy();expect(gone).toBeTruthy()
  for(const result of [watched,closed])expect(result).toMatchObject({ok:true,state:'Submitted',receipt:'Shown on the posting: Applied',clicked:true})
  expect(clicks.sort()).toEqual(['closed','watched'])
  // Your tab stays open on the page that you were reading. The Helper's own are gone.
  expect(await tabs()).toEqual([{id:seen,active:true,path:'/myapply/saveApply'}])
  await helper.evaluate(id=>chrome.tabs.remove(id),seen)
})
test('a tab that is closed before the click sends nothing and says so',async()=>{
  const [result]=await Promise.all([apply('early'),act('early','/job-listings-','close')])
  expect(result).toMatchObject({ok:false,clicked:false,error:expect.stringMatching(/tab was closed/)})
  expect(clicks).toEqual([])
  expect(await tabs()).toEqual([])
})
test('Naukri’s confirmation counts when its address names this job and the text comes late',async()=>{
  expect(await apply('named')).toMatchObject({ok:true,state:'Submitted',receipt:'Naukri confirmed application to '+title,clicked:true})
  expect(clicks).toEqual(['named'])
})
