// A board that answers late. On 28 December 2026 Hirist received two applications
// but took minutes to say so: the postings came up without Apply or "Applied",
// or still offered Apply. A local server answers every outside address.
import { test, expect } from '@playwright/test'
import { executablePath, openPlainHelper } from './extension-browser.mjs'

const ids={slowPage:1720001,lateStatus:1720002,oldPage:1720003,open:1720004,spinner:1720005,silent:1720006,lateList:1720007}
const url=name=>'https://www.hirist.com/j/ai-engineer-'+ids[name]
const title='<h1>AI Engineer</h1>',button='<button id="apply">Apply</button>',applied='<button disabled>Applied</button>'
const box=(name,inner,script='')=>`<title>AI Engineer - Example | hirist.com</title><div id="top"><div><div id="name">${inner}</div></div></div><script>
  const top_=document.querySelector('#top>div'),click=()=>fetch('/note?${name}')
  ${script}</script>`
// The click is accepted, and the announcement follows after this many seconds.
const announce=(name,seconds,busy)=>box(name,title+button,`document.querySelector('#apply').onclick=event=>requestAnimationFrame(async()=>{
  await click();${busy?`event.target.disabled=true;event.target.innerHTML='<svg role="progressbar" width="20" height="20"></svg>'`:''}
  setTimeout(()=>dispatchEvent(new CustomEvent('jobseeker:apply-success',{detail:{jobId:${ids[name]}},cancelable:true})),${seconds*1000})})`)
let clicks=[],lists=0,helper,page
const pages=({hostname,pathname,search})=>{
  if(hostname==='localhost')return '<h1>Job Point</h1>'
  if(hostname!=='www.hirist.com')return
  if(pathname==='/note'){clicks.push(search.slice(1));return 'ok'}
  if(pathname==='/applied-jobs'){
    lists++
    const listed=['oldPage',...(clicks.includes('lateList')?['lateList']:[])]
    return `${listed.map(name=>`<div><p id="${name}">AI Engineer (1-3 yrs)</p></div>`).join('')}<script>
      const put=(el,props)=>{el['__reactFiber$x1']={memoizedProps:{},return:{memoizedProps:props}}}
      ${listed.map(name=>`put(document.querySelector('#${name}'),{jobDetail:{id:${ids[name]},title:'AI Engineer (1-3 yrs)',jobUrl:'${url(name)}'},recruiterDetail:{organisationName:'Example'},applicationDate:1798437000000})`).join(';')}</script>`
  }
  const name=Object.keys(ids).find(name=>pathname===new URL(url(name)).pathname)
  return {
    slowPage:box('slowPage','',`setTimeout(()=>{top_.innerHTML='${title}${applied}'},10000)`),
    lateStatus:box('lateStatus',title,`setTimeout(()=>{top_.innerHTML='${title}${applied}'},7000)`),
    oldPage:box('oldPage',title+button),open:box('open',title+button),
    spinner:announce('spinner',35,true),silent:announce('silent',21,false),
    lateList:announce('lateList',3600,false)
  }[name]
}
const ask=(type,name)=>page((type,packet)=>new Promise(resolve=>{
  const nonce=crypto.randomUUID()
  setTimeout(()=>resolve({state:'No answer from the Helper'}),130000)
  addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)resolve(event.data)})
  postMessage({source:'waypoint',type,nonce,board:'hirist',packet},location.origin)
}),type,{applicationId:'app-'+name,job:{title:'AI Engineer',company:'Example',url:url(name)},profile:{name:'Ada Example'},answers:[]})

test.beforeAll(async()=>{
  if(!executablePath)return
  helper=await openPlainHelper(pages)
  await helper.evaluate(()=>chrome.storage.local.set({'waypoint-board-hirist':'ab'.repeat(24)}))
  page=await helper.open('http://localhost:4317/')
})
test.afterAll(()=>helper?.close())
test.beforeEach(()=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  test.setTimeout(170000)
})
test('a slow board is given time before and after Apply, and its own list settles an old page',async()=>{
  const [slowPage,lateStatus,oldPage,open,spinner,silent,lateList]=await Promise.all([
    ...['slowPage','lateStatus','oldPage','open'].map(name=>ask('CHECK_APPLICATION',name)),
    ...['spinner','silent','lateList'].map(name=>ask('AUTO_APPLY',name))
  ])
  // The title, or the status next to it, comes late.
  for(const result of [slowPage,lateStatus])expect(result).toMatchObject({ok:true,state:'Submitted',receipt:'Shown on the posting: Applied'})
  // The posting still offers Apply, but the board lists the application.
  expect(oldPage).toMatchObject({ok:true,state:'Submitted',receipt:'Listed under your applied jobs on Hirist'})
  // Neither says that it was sent.
  expect(open).toMatchObject({ok:true,state:'Ready'})
  // The confirmation comes half a minute after the click.
  for(const [name,result] of Object.entries({spinner,silent}))expect(result,name).toMatchObject({ok:true,state:'Submitted',clicked:true,receipt:expect.stringContaining(String(ids[name]))})
  // It never comes, and the posting offers Apply again. The list has it.
  expect(lateList).toMatchObject({ok:true,state:'Submitted',clicked:true,receipt:'Listed under your applied jobs on Hirist'})
  expect(clicks.sort()).toEqual(['lateList','silent','spinner'])
  expect(lists).toBeGreaterThan(2)
})
