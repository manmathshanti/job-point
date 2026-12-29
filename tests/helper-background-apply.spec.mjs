// Hirist and IIM Jobs act on Apply only after the next animation frame, which
// Chrome never runs in a background tab. Found with a live application on
// 22 December 2026. Every outside address is answered by a local server.
import { test, expect } from '@playwright/test'
import { executablePath, openPlainHelper } from './extension-browser.mjs'

const title='AI Engineer - Research Domain',path='/j/ai-engineer-research-domain-1690285'
const run=async(page,job={title,company:'Company not listed',url:'https://www.hirist.com'+path})=>page(job=>new Promise(resolve=>{
  const nonce=crypto.randomUUID()
  setTimeout(()=>resolve({state:'No answer from the Helper'}),65000)
  addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)resolve(event.data)})
  postMessage({source:'waypoint',type:'AUTO_APPLY',nonce,board:'hirist',packet:{applicationId:'app-1',job,profile:{name:'Ada Example'},answers:[]}},location.origin)
}),job)
async function board(confirmation,{replacesPage=false}={}){
  const seen=[]
  let applied=0
  const helper=await openPlainHelper(({hostname,pathname,searchParams})=>{
    if(hostname==='localhost')return '<h1>Job Point</h1>'
    if(hostname!=='www.hirist.com')return
    if(pathname==='/apply'){applied++;seen.push(searchParams.get('visibility'));return 'ok'}
    if(replacesPage&&pathname==='/job/applied')return '<title>Job Applied</title><script>setTimeout(()=>{document.body.innerHTML="<p>Your application has been submitted successfully!</p>"},700)</script>'
    if(pathname!==path)return
    return `<title>${title}</title><div><div><h1>${title}</h1><p>Example</p></div><div>${applied?'<button>Applied</button>':'<button id="apply">Apply</button>'}<button>Save</button></div></div>
      <h2>Job Description</h2><p>Evaluate models.</p><script>
      const afterPaint=run=>requestAnimationFrame(()=>setTimeout(run,0))
      document.querySelector('#apply')?.addEventListener('click',()=>afterPaint(async()=>{
        await fetch('/apply?visibility='+document.visibilityState).then(response=>response.text())
        if(${replacesPage})return location.assign('${confirmation}')
        history.pushState({},'','${confirmation}')
        document.body.innerHTML='<p>Your application has been submitted successfully!</p><h2>Similar jobs</h2>'
      }))</script>`
  })
  await helper.evaluate(()=>chrome.storage.local.set({'waypoint-board-hirist':'ab'.repeat(24)}))
  return {...helper,seen,count:()=>applied}
}
test.beforeEach(()=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  test.setTimeout(90000)
})
test('Auto-apply works in a background tab on boards that wait for a frame',async()=>{
  const {open,close,seen,count}=await board('/job/applied?jobId=1690285')
  try{
    const result=await run(await open('http://localhost:4317/'))
    expect(result).toMatchObject({ok:true,state:'Submitted',receipt:expect.stringMatching(/application has been submitted/i)})
    expect(count()).toBe(1)
    // The tab stayed in the background the whole time.
    expect(seen).toEqual(['hidden'])
  }finally{await close()}
})
test('a confirmation for another job ID is not a receipt for this one',async()=>{
  const {open,close,count}=await board('/job/applied?jobId=1690999')
  try{
    const result=await run(await open('http://localhost:4317/'))
    // The posting itself is then read again, and that status is the proof.
    expect(result).toMatchObject({ok:true,state:'Submitted',receipt:'Shown on the posting: Applied'})
    expect(count()).toBe(1)
  }finally{await close()}
})
// Seen live on Hirist: the whole page is replaced, which ends the first script.
test('the confirmation is read when the board replaces the page after Apply',async()=>{
  const {open,close,seen,count}=await board('/job/applied?jobId=1690285&ref=search',{replacesPage:true})
  try{
    const result=await run(await open('http://localhost:4317/'))
    expect(result).toMatchObject({ok:true,state:'Submitted',receipt:'application has been submitted successfully'})
    expect(count()).toBe(1)
    expect(seen).toEqual(['hidden'])
  }finally{await close()}
})
// Chrome may freeze a replaced page for its Back button instead of closing it.
// A script on it then never answers, although the application was received.
test('a page that Chrome freezes cannot keep the Helper waiting',async()=>{
  const {evaluate,close}=await openPlainHelper(({hostname})=>hostname==='www.hirist.com'?'<h1>Job</h1><p>text</p>':undefined)
  try{
    const result=await evaluate(async()=>{
      const {runUntilReplaced}=await import(chrome.runtime.getURL('page-script.js'))
      const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
      const slow=pause(9000).then(()=>'no answer')
      const page=async()=>{
        const tab=await chrome.tabs.create({url:'https://www.hirist.com/j/job-1',active:false})
        while((await chrome.tabs.get(tab.id)).status!=='complete')await pause(100)
        return tab.id
      }
      const script=replace=>({args:[replace],func:async replace=>{
        await new Promise(resolve=>setTimeout(resolve,200))
        if(replace)location.assign('/job/applied');else history.pushState({},'','/job/applied')
        for(let i=0;i<(replace?60:3);i++)await new Promise(resolve=>setTimeout(resolve,250))
        return 'finished'
      }})
      const [plain,guarded,sameDocument]=await Promise.all([
        page().then(tabId=>Promise.race([chrome.scripting.executeScript({target:{tabId},...script(true)}).then(()=>'answered',()=>'failed'),slow])),
        page().then(tabId=>Promise.race([runUntilReplaced(tabId,script(true)),slow])),
        page().then(tabId=>Promise.race([runUntilReplaced(tabId,script(false)),slow]))
      ])
      return {plain,guarded,sameDocument:sameDocument?.result}
    })
    // The first value shows that this really is the case where Chrome is silent.
    expect(result).toEqual({plain:'no answer',guarded:null,sameDocument:'finished'})
  }finally{await close()}
})
