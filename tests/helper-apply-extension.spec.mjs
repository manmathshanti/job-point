// Runs the real extension against fixture postings through the same page
// messages that the live site uses. Nothing here reaches a real job board.
import { test, expect } from '@playwright/test'
import { executablePath, openHelper } from './extension-browser.mjs'

const site='http://localhost:4317/'
const url=id=>'https://www.naukri.com/job-listings-ai-engineer-example-'+id
const posting=(status,extra='')=>`<header>Hi, Ada</header><main><section id="job_header"><div><h1>AI Engineer</h1></div><div id="status">${status}</div></section></main>${extra}`
const apply='<button id="apply-button" onclick="fetch(\'/clicked\'+location.pathname)">Apply</button>'
const applied='<span id="already-applied">Applied</span>'
test('the installed Helper checks and confirms applications on the exact posting',async({baseURL})=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  test.setTimeout(120000)
  const clicked=[]
  const {context,close,worker:start}=await openHelper(baseURL,({hostname,pathname})=>{
    if(hostname==='localhost')return '<h1>Job Point</h1>'
    if(hostname!=='www.naukri.com'||pathname==='/favicon.ico')return
    if(pathname.startsWith('/clicked')){clicked.push(pathname);return 'ok'}
    const id=pathname.split('-').at(-1)
    if(id==='expired')return {status:302,headers:{Location:'/ai-engineer-jobs-in-pune?expJD=true'}}
    return {
      applied:posting(applied),
      open:posting(apply),
      late:posting(apply,`<script>setTimeout(()=>{document.querySelector('#status').innerHTML='${applied}'},3200)</script>`),
      signedout:posting(apply).replace('Hi, Ada','<a href="/login">Login</a>'),
      // The board accepts the click but shows no message Job Point knows.
      quiet:clicked.some(path=>path.endsWith('-quiet'))?posting(applied):posting(apply)
    }[id]||'<h1>AI Engineer Jobs</h1><button>Apply</button>'
  })
  try{
    await (await start()).evaluate(()=>chrome.storage.local.set({'waypoint-board-naukri':'example-token'}))
    const page=await context.newPage()
    await page.goto(site)
    const send=(type,id)=>page.evaluate(([type,url,id])=>new Promise(resolve=>{
      const nonce=crypto.randomUUID()
      addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)resolve(event.data)})
      postMessage({source:'waypoint',type,nonce,board:'naukri',packet:{applicationId:'example-'+id,job:{title:'AI Engineer',company:'Example',url},profile:{name:'Ada Example'},answers:[]}},location.origin)
    }),[type,url(id),id])
    const [done,open,late,signedOut,expired]=await Promise.all(['applied','open','late','signedout','expired'].map(id=>send('CHECK_APPLICATION',id)))
    expect(done).toMatchObject({ok:true,state:'Submitted',receipt:'Shown on the posting: Applied'})
    expect(open).toMatchObject({ok:true,state:'Ready'})
    expect(late).toMatchObject({ok:true,state:'Submitted'})
    expect(signedOut).toMatchObject({ok:true,state:'Needs input',message:expect.stringContaining('Sign in')})
    expect(expired).toMatchObject({ok:true,state:'Unavailable',message:expect.stringContaining('expired')})
    expect(clicked).toEqual([])
    const [quiet,unclear,closed]=await Promise.all(['quiet','open','expired'].map(id=>send('AUTO_APPLY',id)))
    // Each open posting is clicked once. Then the reopened posting proves the
    // outcome, or it stays unconfirmed because the board still offers Apply.
    expect(clicked.sort()).toEqual(['open','quiet'].map(id=>'/clicked'+new URL(url(id)).pathname))
    expect(quiet).toMatchObject({ok:true,type:'AUTO_APPLY_RESULT',state:'Submitted',receipt:'Shown on the posting: Applied'})
    expect(unclear).toMatchObject({ok:true,state:'Unconfirmed'})
    expect(closed).toMatchObject({ok:true,state:'Unavailable'})
    expect(context.pages().filter(item=>item.url().includes('naukri.com'))).toHaveLength(0)
  }finally{await close()}
})
