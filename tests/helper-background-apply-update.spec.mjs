// The Helper starts a newer version of itself from its own folder, and pages
// that are already open keep working without a reload.
import { test, expect } from '@playwright/test'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { executablePath, openPlainHelper } from './extension-browser.mjs'
import { helperVersion } from '../shared/helper-version.mjs'

test('a newer version in the folder starts by itself, but never during an application',async()=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  test.setTimeout(120000)
  let opened=0
  const {open,evaluate,close,extension}=await openPlainHelper(({hostname,pathname})=>{
    if(hostname==='localhost'){if(pathname==='/')opened++;return '<h1>Job Point</h1>'}
    // This posting never finishes, so the application stays in progress.
    if(hostname==='www.hirist.com')return null
  })
  try{
    // Chrome starts an unpacked extension again only while Developer mode is on,
    // as it is in the Chrome where the Helper was installed.
    const settings=await open('chrome://extensions/')
    await settings(()=>chrome.developerPrivate.updateProfileConfiguration({inDeveloperMode:true}))
    await evaluate(()=>chrome.storage.local.set({'waypoint-board-hirist':'ab'.repeat(24)}))
    const page=await open('http://localhost:4317/')
    const version=()=>page(()=>new Promise(resolve=>{
      const nonce=crypto.randomUUID(),replies=[]
      addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)replies.push(event.data.version)})
      postMessage({source:'waypoint',type:'WAYPOINT_HELPER_PING',nonce},location.origin)
      setTimeout(()=>resolve(replies),400)
    }))
    expect(await version()).toEqual([helperVersion])
    await page(()=>{
      const nonce=crypto.randomUUID()
      addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)window.outcome=event.data})
      postMessage({source:'waypoint',type:'AUTO_APPLY',nonce,board:'hirist',packet:{applicationId:'app-1',job:{title:'AI Engineer',company:'Example',url:'https://www.hirist.com/j/ai-engineer-1700009'},profile:{},answers:[]}},location.origin)
    })
    const file=join(extension,'manifest.json')
    writeFileSync(file,JSON.stringify({...JSON.parse(readFileSync(file,'utf8')),version:'99.0.0'}))
    await evaluate(()=>chrome.runtime.sendMessage({type:'waypoint-page-opened'}).catch(()=>{}))
    await new Promise(resolve=>setTimeout(resolve,3000))
    expect(await version()).toEqual([helperVersion])
    // Once the application has ended, the new version starts and answers alone.
    await expect.poll(()=>page(()=>window.outcome?.state),{timeout:60000}).toBe('Needs input')
    await expect.poll(version,{timeout:45000}).toEqual(['99.0.0'])
    expect(opened).toBe(1)
  }finally{await close()}
})
