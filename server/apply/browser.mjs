import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { chromium } from 'playwright'
import { lookup } from 'node:dns/promises'
import ipaddr from 'ipaddr.js'
import { isOwner } from '../person.mjs'

const sourcePath=resolve(dirname(process.env.WAYPOINT_DB && process.env.WAYPOINT_DB!==':memory:' ? process.env.WAYPOINT_DB : 'data/waypoint.sqlite'),'application-browser')
const cloudMode=process.env.WAYPOINT_CLOUD==='1'
let opening
let active
const addressCache=new Map()
async function publicRequest(value){
  try{
    const url=new URL(value)
    if(!['http:','https:'].includes(url.protocol))return ['data:','blob:','about:'].includes(url.protocol)
    const host=url.hostname.replace(/^\[|\]$/g,'')
    if(ipaddr.isValid(host))return ipaddr.process(host).range()==='unicast'
    const cached=addressCache.get(host)
    if(cached&&cached.expires>Date.now())return cached.allowed
    const addresses=await lookup(host,{all:true})
    const allowed=addresses.length>0&&addresses.every(item=>ipaddr.process(item.address).range()==='unicast')
    addressCache.set(host,{allowed,expires:Date.now()+30000})
    if(addressCache.size>1000)addressCache.delete(addressCache.keys().next().value)
    return allowed
  }catch{return false}
}

// This browser holds the owner's own sign-ins, so it is for nobody else.
export function currentBrowser(){return isOwner()?active:undefined}
export const closeBrowser=()=>active?.close()

export async function applicationBrowser(){
  if(!isOwner())throw Error('Job Point cannot fill in this form for you. Open the posting and apply there.')
  if(process.env.WAYPOINT_BROWSER_ENABLED==='0')throw Error('Automatic browser actions are unavailable on this engine. Open the posting in your current browser profile.')
  if(!opening)opening=(async()=>{
    await mkdir(sourcePath,{recursive:true,mode:0o700})
    const chrome=await chromium.launchPersistentContext(sourcePath,cloudMode?{
      channel:'chromium',headless:process.env.WAYPOINT_CLOUD_HEADLESS==='1',viewport:{width:1280,height:800},acceptDownloads:false,chromiumSandbox:true,serviceWorkers:'block'
    }:{channel:'chrome',headless:true,viewport:{width:1280,height:800},acceptDownloads:false})
    if(cloudMode)await chrome.route('**/*',async route=>{
      if(await publicRequest(route.request().url()))await route.continue().catch(()=>{})
      else await route.abort('blockedbyclient').catch(()=>{})
    })
    active=chrome
    chrome.once('close',()=>{opening=undefined;active=undefined})
    return chrome
  })().catch(error=>{
    opening=undefined
    if(cloudMode)console.error('Cloud Chromium launch failed:',error.message.split('\n')[0])
    throw Error(cloudMode?'The cloud browser could not start. Check the worker installation and retry.':'Job Point could not start its embedded browser session. Install Google Chrome and retry. '+error.message.split('\n')[0])
  })
  return opening
}
