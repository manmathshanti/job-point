import { readBoardPage } from './board-page.js'
import { applyPlaces, markPlaces } from './apply-places.js'
import { applyOnBoard, pageAfterApply, preparePage, readAppliedPage, readNaukriReceipt } from './application-agent.js'
import { appliedPages, opensCompanySite, readAppliedJobs } from './applied-jobs.js'
import { runUntilReplaced, uncoverPage } from './page-script.js'
import { searchFeeds } from './board-feeds.js'
import { reconnectPages, reloadWhenUpdated } from './self-update.js'
import { askLocalModel, localModel } from './local-model.js'

const boards={
  naukri:['naukri.com',/^\/(?:mnjuser\/.*(?:recommend|saved|job-alert).*|[^/]+-jobs(?:-\d+)?)\/?$/i],
  foundit:['foundit.in',/^\/(?:search(?:\/[^/]+)?|(?:seeker\/)?(?:recommended-jobs|recommended|job-recommendations))\/?$/i],
  instahyre:['instahyre.com',/^\/(?:candidates?(?:\/(?:dashboard|opportunities))?|search-jobs)\/?$/i],
  hirist:['hirist.com',/^\/(?:c\/[^/]+|k\/[^/]+|search(?:\/[^/]+)?|(?:jobseeker\/)?(?:recommended-jobs|recommended|jobs))\/?$/i],
  iimjobs:['iimjobs.com',/^\/(?:jobfeed|c\/[^/]+|k\/[^/]+|search(?:\/[^/]+)?|(?:jobseeker\/)?(?:recommended-jobs|recommended|jobs))\/?$/i]
}
// Individual posting routes. Result pages also link to categories, companies
// and courses, which must not use up the import's row limit.
const postingPaths={naukri:/^\/job-listings-/i,foundit:/^\/job\//i,instahyre:/^\/job-\d/i,hirist:/^\/j\//i,iimjobs:/^\/j\//i}
const boardNames={naukri:'Naukri',foundit:'Foundit',instahyre:'Instahyre',hirist:'Hirist',iimjobs:'IIM Jobs'}
const running=new Set()
const temporary=new Set()
const scans=new Map()
const applying=new Map()
// Tabs in which Job Point has clicked Apply, and the applications in progress.
const clicked=new Set(),active=new Set()
const alarmName='waypoint-board-refresh'
const boardStarts={naukri:'https://www.naukri.com/mnjuser/recommendedjobs',foundit:'https://www.foundit.in/search/ai-ml-jobs',instahyre:'https://www.instahyre.com/candidate/opportunities/',hirist:'https://www.hirist.com/c/ai-ml-jobs',iimjobs:'https://www.iimjobs.com/jobfeed'}
// Somebody who looks for other work than AI starts on a search for that work.
async function startPage(id){
  const {searchRoles,searchYears}=await chrome.storage.local.get(['searchRoles','searchYears'])
  const pages=searchFeeds(id,searchRoles,searchYears)
  return pages.some(url=>url.startsWith(boardStarts[id]))?boardStarts[id]:pages[0]||boardStarts[id]
}
const openBoard=(tabId,id)=>setTimeout(()=>void startPage(id).then(url=>chrome.tabs.update(tabId,{url})).catch(()=>{}),400)
const thisComputer='http://127.0.0.1:4317'
async function engineAddress(){
  const {engineUrl}=await chrome.storage.local.get('engineUrl')
  return /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(engineUrl||'')?engineUrl:thisComputer
}
// A board that refuses this browser keeps refusing while requests continue.
// Leave it alone for a while instead of asking again at the next refresh.
const pauseMs=3*3600000
const pausedMessage=(id,until)=>boardNames[id]+' is refusing this Chrome for now. Job Point will leave it alone until '+
  new Date(until).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})+'.'
// The free server has little memory, so boards upload one at a time. It can
// also restart. An import only adds what is missing, so repeating it is safe.
let uploads=Promise.resolve()
function upload(url,body,retry){
  const result=uploads.then(async()=>{
    for(const wait of retry?[6000,20000,0]:[0]){
      const response=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',signal:AbortSignal.timeout(30000),body}).catch(error=>{
        if(!wait||error.name==='TimeoutError')throw error
      })
      if(response&&(!wait||![502,503,504].includes(response.status)))return response
      await new Promise(resolve=>setTimeout(resolve,wait))
    }
  })
  uploads=result.catch(()=>{})
  return result
}

function boardFor(raw){
  try{
    const url=new URL(raw)
    if(url.protocol!=='https:')return null
    // Keep recognizing the board during its login redirect and post-login
    // landing page. The server still validates that the final page is a feed,
    // profile, or job before accepting the connection.
    return Object.keys(boards).find(id=>url.hostname.replace(/^www\./,'')===boards[id][0])||null
  }catch{return null}
}
// ---- The boards' own lists of the jobs you applied to ----
const siteMessage='This employer takes applications on its own website. Open the original posting to apply there. Nothing was submitted.'
const listing=new Map()
// A board that refuses this browser is left alone for a few hours, whatever was
// being read at the time.
async function pausedUntil(id){
  const {['waypoint-paused-'+id]:until}=await chrome.storage.local.get('waypoint-paused-'+id)
  return Number(until)>Date.now()?Number(until):0
}
async function pauseBoard(id){
  const until=Date.now()+pauseMs,message=pausedMessage(id,until)
  await chrome.storage.local.set({['waypoint-paused-'+id]:until,['waypoint-last-'+id]:{message,at:Date.now(),ok:false}})
  return message
}
async function readAppliedList(tabId,id,options){
  const until=await pausedUntil(id)
  if(until)return {rows:[],refused:pausedMessage(id,until)}
  await chrome.tabs.update(tabId,{url:appliedPages[id]})
  await new Promise(resolve=>setTimeout(resolve,600))
  // The list can be complete while the page is still loading its ads.
  await waitForPage(tabId,18000)
  const path=value=>new URL(value).pathname.replace(/\/$/,'')
  const {url,title}=await chrome.tabs.get(tabId)
  if(/^access denied|^(?:403 )?forbidden/i.test(String(title||'').trim()))return {rows:[],refused:await pauseBoard(id)}
  if(boardFor(url)!==id||path(url)!==path(appliedPages[id]))return {rows:[],signedOut:true}
  await uncoverPage(tabId)
  const [page]=await chrome.scripting.executeScript({target:{tabId},world:'MAIN',func:readAppliedJobs,args:[{board:id,...options}]}).catch(()=>[])
  return page?.result||null
}
async function saveApplied(id,rows){
  const {['waypoint-board-'+id]:token}=await chrome.storage.local.get('waypoint-board-'+id)
  if(!token)return null
  const response=await upload(await engineAddress()+'/api/chrome/applied',JSON.stringify({board:id,token,jobs:rows}),true)
  const outcome=await response.json().catch(()=>null)
  if(!response.ok)throw Error(outcome?.error||'Job Point could not save your '+boardNames[id]+' applications.')
  await chrome.storage.local.set({['waypoint-applied-'+id]:Date.now()})
  return outcome
}
// Naukri can list hundreds of applications. Read many of them the first time
// and only the newest ones after that.
async function appliedFrom(tabId,id,{time=45000,all=false}={}){
  const {['waypoint-applied-'+id]:last}=await chrome.storage.local.get('waypoint-applied-'+id)
  const page=await readAppliedList(tabId,id,{limit:last&&!all?40:150,time})
  if(!page)return {ok:false,error:'Your applications on '+boardNames[id]+' did not load. Try again.'}
  if(page.refused)return {ok:false,error:page.refused}
  if(page.signedOut)return {ok:false,error:'Sign in to '+boardNames[id]+' in Chrome, then check again.'}
  if(!page.rows.length)return {ok:true,listed:0,updated:0,added:0}
  return {ok:true,listed:page.rows.length,...await saveApplied(id,page.rows)}
}
// Reads one board's list in a private tab, at most once at a time.
function syncApplied(id,options={}){
  if(!listing.has(id))listing.set(id,(async()=>{
    const saved=await chrome.storage.local.get('waypoint-board-'+id),until=await pausedUntil(id)
    if(!saved['waypoint-board-'+id])return null
    if(until)return {ok:false,error:pausedMessage(id,until)}
    if(!await chrome.permissions.contains({origins:['https://www.'+boards[id][0]+'/*']}))return {ok:false,error:'Allow Job Point Helper to read '+boardNames[id]+' in Chrome first.'}
    const tab=await chrome.tabs.create({url:'about:blank',active:false})
    temporary.add(tab.id)
    try{return await appliedFrom(tab.id,id,options)}
    catch(error){return {ok:false,error:error.message||'Could not read your applications on '+boardNames[id]+'.'}}
    finally{
      const latest=await chrome.tabs.get(tab.id).catch(()=>null)
      if(latest&&!latest.active)await chrome.tabs.remove(tab.id).catch(()=>{})
      temporary.delete(tab.id)
    }
  })().finally(()=>listing.delete(id)))
  return listing.get(id)
}
async function syncAllApplied(ids=Object.keys(boards),options){
  return (await Promise.all(ids.map(async id=>{
    const result=await syncApplied(id,options)
    return result?{board:id,name:boardNames[id],...result}:null
  }))).filter(Boolean)
}
// You opened a posting on a board yourself, so you may have applied there. Look
// at that board's list once you are back in Job Point.
async function noteVisit(tab){
  const id=boardFor(tab.url)
  if(!id||temporary.has(tab.id)||applying.has(tab.id)||!postingPaths[id].test(new URL(tab.url).pathname))return
  await chrome.storage.session.set({['visited-'+id]:Date.now()})
}
async function checkVisited(){
  const ids=Object.keys(boards)
  const [visits,saved]=await Promise.all([chrome.storage.session.get(ids.map(id=>'visited-'+id)),chrome.storage.local.get(ids.map(id=>'waypoint-applied-'+id))])
  const due=ids.filter(id=>visits['visited-'+id]&&Date.now()-(saved['waypoint-applied-'+id]||0)>45000)
  if(!due.length)return []
  await chrome.storage.session.remove(due.map(id=>'visited-'+id))
  return syncAllApplied(due)
}
// Tracking parameters differ between searches for the same posting.
function postingUrl(raw,id){
  try{
    const url=new URL(raw)
    return url.hostname.replace(/^www\./,'')===boards[id][0]&&postingPaths[id].test(url.pathname)?url.origin+url.pathname:''
  }catch{return ''}
}
// Which jobs on this page are applied for on the employer's website. Without an
// answer the jobs are still imported, only without that mark.
const placesOn=(tabId,step)=>Promise.race([
  new Promise(resolve=>setTimeout(resolve,4000)),
  chrome.scripting.executeScript({target:{tabId},world:'MAIN',injectImmediately:true,func:applyPlaces,args:[step]}).then(([page])=>page?.result,()=>null)
])
const showsPlaces=id=>['naukri','foundit'].includes(id)
async function sync(tab,refresh=false,manual=false,snapshot=null){
  if(!snapshot&&(temporary.has(tab.id)||applying.has(tab.id)))return
  const id=boardFor(tab.url)
  if(!id||running.has(tab.id)||!snapshot&&tab.status!=='complete')return
  const tokenKey='waypoint-board-'+id
  const pairKey='waypoint-pair-'+id
  const autoKey='waypoint-auto-'+id
  const stored=await chrome.storage.local.get([tokenKey,pairKey,autoKey])
  const pairing=stored[pairKey]
  if(!pairing&&(!stored[tokenKey]||!manual&&!stored[autoKey]))return {ok:false,error:'This board is not connected in Job Point Helper.'}
  const origin=new URL(tab.url).origin+'/*'
  if(!await chrome.permissions.contains({origins:[origin]}))return {ok:false,permissionRequired:true,error:'Allow Job Point Helper to read '+boardNames[id]+' in Chrome before syncing.'}
  running.add(tab.id)
  try{
    // A scheduled refresh only reloads inactive results tabs. Navigation and
    // activation are left to the user, including all application forms.
    if(refresh&&!tab.active){await chrome.tabs.reload(tab.id);return {ok:true,message:'Refreshing the open '+boardNames[id]+' results tab.'}}
    if(!snapshot){const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readBoardPage,args:[tab.url]});snapshot=result?.result;if(showsPlaces(id))markPlaces(snapshot,await placesOn(tab.id,'finish'))}
    if(!snapshot)return {ok:false,error:'Could not read the open '+boardNames[id]+' tab. Reload it and try again.'}
    if(snapshot.signIn)return {ok:false,error:'Sign in to '+boardNames[id]+' in this Chrome profile, then sync again.'}
    if(snapshot.blocked)return {ok:false,error:boardNames[id]+' blocked this browser request. Open its normal results page and try again.'}
    // A pairing code works once, so only a linked board may send again.
    const response=await upload(await engineAddress()+'/api/chrome/import',JSON.stringify({url:tab.url,code:pairing||'',token:pairing?'':stored[tokenKey],snapshot}),!pairing)
    const outcome=await response.json().catch(()=>({error:'Job Point returned an unreadable response ('+response.status+').'}))
    if(response.ok){
      const updates={['waypoint-last-'+id]:{message:outcome.message||'Board connected.',at:Date.now(),ok:true}}
      if(pairing&&outcome.token){updates[tokenKey]=outcome.token;updates[autoKey]=true}
      await chrome.storage.local.set(updates)
      if(pairing&&outcome.token)await chrome.storage.local.remove(pairKey)
      return {ok:true,message:outcome.message||'Board synced.',added:Number(outcome.added)||0,found:Number(outcome.found)||0,
        ...Object.fromEntries(['dated','relevant'].filter(key=>Number.isFinite(outcome[key])).map(key=>[key,outcome[key]]))}
    }else if(pairing){
      await chrome.storage.local.set({['waypoint-last-'+id]:{message:outcome.error||'Finish signing in to '+id+' and reload the page to complete connection.',at:Date.now(),ok:false}})
      return {ok:false,error:outcome.error||'Finish signing in to '+boardNames[id]+' and sync again.'}
    }else if(/reconnect this board/i.test(outcome.error||''))await chrome.storage.local.remove([tokenKey,autoKey])
    return {ok:false,error:outcome.error||'Job Point could not sync '+boardNames[id]+'.'}
  }catch(error){
    if(pairing)await chrome.storage.local.set({['waypoint-last-'+id]:{message:'Job Point could not finish connecting. Reload this signed-in board tab to retry.',at:Date.now(),ok:false}}).catch(()=>{})
    return {ok:false,error:error.message||'Job Point could not read this board tab.'}
  }
  finally{running.delete(tab.id)}
}
function syncOpenBoard(id){
  return scan(id,true)
}
function scan(id,manual){
  if(!scans.has(id))scans.set(id,syncTemporaryBoard(id,manual).finally(()=>scans.delete(id)))
  return scans.get(id)
}
async function syncTemporaryBoard(id,manual=false){
  const saved=await chrome.storage.local.get(['waypoint-board-'+id,'waypoint-auto-'+id,'waypoint-scanned-'+id,'searchRoles','searchYears'])
  if(!saved['waypoint-board-'+id]||!manual&&saved['waypoint-auto-'+id]!==true)return null
  const until=await pausedUntil(id)
  if(until)return manual?{ok:false,error:pausedMessage(id,until)}:null
  // The timer rings more often than a board should be read.
  if(!manual&&Math.abs(Date.now()-(Number(saved['waypoint-scanned-'+id])||0))<57*60000)return null
  await chrome.storage.local.set({['waypoint-scanned-'+id]:Date.now()})
  let tab,source
  const snapshots=[],errors=[]
  let signedOut=0
  const started=Date.now(),deadline=started+115000
  try{
    const urls=searchFeeds(id,saved.searchRoles,saved.searchYears)
    // Only navigate our private scan tab. Never reload or close a user's results.
    tab=await chrome.tabs.create({url:'about:blank',active:false})
    temporary.add(tab.id)
    for(const url of urls){
      if(Date.now()>deadline){errors.push('Some searches timed out.');break}
      try{
        if((await chrome.tabs.get(tab.id)).active){errors.push('Search stopped because its tab is in use.');break}
        await chrome.tabs.update(tab.id,{url})
        const loaded=await waitForListings(tab.id,url,id,Math.min(20000,deadline-Date.now()))
        if(!loaded){errors.push('A results page timed out.');continue}
        // Without listings yet, allow for a sign-in redirect before reading.
        if(loaded!=='listings')await new Promise(resolve=>setTimeout(resolve,900))
        // A board can replace a page while it is being read, for example after
        // checking the browser. Wait for the new page and read it once more.
        let latest,page,redirected=false
        for(let attempt=0;attempt<2&&!page&&!redirected;attempt++){
          if(attempt){
            await new Promise(resolve=>setTimeout(resolve,1000))
            if(!await waitForListings(tab.id,url,id,Math.min(15000,deadline-Date.now())))break
          }
          latest=await chrome.tabs.get(tab.id)
          redirected=boardFor(latest.url)!==id||!boards[id][1].test(new URL(latest.url).pathname)
          if(redirected)break
          await uncoverPage(tab.id)
          if(showsPlaces(id))await placesOn(tab.id,'start')
          const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:readBoardPage,args:[latest.url,true]}).catch(error=>{
            if(attempt)throw error
            return []
          })
          page=result?.result
          if(page&&showsPlaces(id))markPlaces(page,await placesOn(tab.id,'finish'))
        }
        if(redirected){
          // One personal page can need a new sign-in while the public searches
          // still work. Stop only when a second page redirects as well.
          errors.push('Open '+boardNames[id]+' to check your sign-in and results page.')
          if(++signedOut>1)break
          continue
        }
        if(!page){errors.push('A results page kept changing while loading: '+new URL(url).pathname);continue}
        if(page.denied){
          errors.unshift(await pauseBoard(id))
          break
        }
        if(page.signIn||page.blocked){errors.push(page.signIn?'Sign in again on '+boardNames[id]+'.':'Complete the board verification in Chrome.');break}
        snapshots.push(page)
        source=latest
      }catch(error){errors.push(error.message)}
    }
    if(!source)return {ok:false,error:errors[0]||'No results page could be read.'}
    const byUrl=new Map(),scripts=new Set()
    for(const page of snapshots){
      for(const script of page.scripts||[])scripts.add(script)
      for(const row of page.links||[]){
        const url=postingUrl(row.url,id)
        if(!url)continue
        const prior=byUrl.get(url)
        if(!prior)byUrl.set(url,{...row,url})
        else for(const [key,value] of Object.entries(row))if(value&&!prior[key])prior[key]=value
      }
    }
    const links=[...byUrl.values()].sort((a,b)=>Number(!!b.company)-Number(!!a.company)).slice(0,400)
    const result=await sync(source,false,manual,{...snapshots[0],links,scripts:[...scripts].slice(0,16),scan:true})
    if(!result?.ok)return result||{ok:false,error:'Board sync interrupted. Try again.'}
    const total=Math.max(0,...snapshots.map(page=>Number(page.total)||0))
    const warning=errors[0]||(!result.found?'No readable listings on these pages.':undefined)
    // The same tab then reads which of these jobs you applied to yourself.
    const applied=(await chrome.tabs.get(tab.id)).active?null:await appliedFrom(tab.id,id,{time:Math.max(12000,Math.min(45000,started+140000-Date.now()))}).catch(()=>null)
    const changed=(applied?.updated||0)+(applied?.added||0)
    return {...result,pages:snapshots.length,...(total?{total}:{}),...(applied?{applied}:{}),warning,message:'Checked '+snapshots.length+' pages. Found '+result.found+' listings, added '+result.added+'.'+(changed?' Recorded '+changed+(changed===1?' application':' applications')+' you made there.':'')}
  }catch(error){
    return {ok:false,error:error.message||'Could not read '+boardNames[id]+'.'}
  }finally{
    if(tab?.id){
      const latest=await chrome.tabs.get(tab.id).catch(()=>null)
      if(latest&&!latest.active&&(latest.url==='about:blank'||boardFor(latest.url)===id))await chrome.tabs.remove(tab.id).catch(()=>{})
      temporary.delete(tab.id)
    }
  }
}
async function refreshAll(refresh,manual=false,roles){
  if(typeof roles==='string')await chrome.storage.local.set({searchRoles:roles.slice(0,400)})
  return (await Promise.all(Object.keys(boards).map(async id=>{
    const result=await scan(id,manual)
    return result?{board:id,...result}:null
  }))).filter(Boolean)
}
// Result cards appear long before a board's ads and trackers finish loading.
// Continue once the requested page shows a posting, or when it is complete.
async function waitForListings(tabId,url,id,timeoutMs){
  const target=new URL(url),deadline=Date.now()+timeoutMs
  while(Date.now()<deadline){
    await new Promise(resolve=>setTimeout(resolve,400))
    const tab=await chrome.tabs.get(tabId)
    // tab.url keeps the previous page until this navigation commits.
    if(tab.pendingUrl||tab.url==='about:blank')continue
    if(tab.status==='complete')return 'complete'
    const [found]=await chrome.scripting.executeScript({target:{tabId},injectImmediately:true,args:[target.pathname+target.search,postingPaths[id].source],func:(wanted,pattern)=>
      location.pathname+location.search===wanted&&[...document.links].some(link=>new RegExp(pattern,'i').test(link.pathname))
    }).catch(()=>[])
    if(found?.result)return 'listings'
  }
  return null
}
function waitForTab(tabId,timeoutMs){
  return new Promise(resolve=>{
    let done=false
    const finish=loaded=>{if(done)return;done=true;clearTimeout(timer);chrome.tabs.onUpdated.removeListener(onUpdated);resolve(loaded)}
    const onUpdated=(id,change,tab)=>{if(id===tabId&&change.status==='complete')finish(tab)}
    const timer=setTimeout(()=>finish(null),timeoutMs)
    chrome.tabs.onUpdated.addListener(onUpdated)
    chrome.tabs.get(tabId).then(tab=>{if(tab.status==='complete')finish(tab)}).catch(()=>finish(null))
  })
}
async function ensureAlarm(){
  // Look often, and read a board once its last check is an hour old. One timer
  // for the whole hour lost up to an hour after each start or update.
  if((await chrome.alarms.get(alarmName))?.periodInMinutes!==10)await chrome.alarms.create(alarmName,{delayInMinutes:1,periodInMinutes:10})
  const keys=Object.keys(boards).flatMap(id=>['waypoint-board-'+id,'waypoint-auto-'+id])
  const saved=await chrome.storage.local.get(keys)
  const enable={}
  for(const id of Object.keys(boards)){
    if(!saved['waypoint-board-'+id]||saved['waypoint-auto-'+id]!==undefined)continue
    const domain=boards[id][0]
    const origins=['https://'+domain+'/*','https://www.'+domain+'/*']
    if(await chrome.permissions.contains({origins}))enable['waypoint-auto-'+id]=true
  }
  if(Object.keys(enable).length)await chrome.storage.local.set(enable)
}
// Applies to one posting in a hidden tab of its own, or only reads its status.
// Every run starts from the posting. When the recruiter asks something new, the
// tab is closed and nothing is sent. Your saved answers complete the next run.
async function runApplication(board,packet,checkOnly){
  const id=String(packet?.applicationId||'')
  // Two requests for the same application must never both click Apply.
  if(active.has(id))throw Object.assign(Error('This application is already running.'),{clicked:null})
  active.add(id)
  try{return await visitPosting(board,packet,checkOnly)}finally{active.delete(id)}
}
async function visitPosting(board,packet,checkOnly){
  // Job Point stops listening after four minutes, so always answer before that.
  const end=Date.now()+215000,left=()=>end-Date.now()
  const name=boardNames[board]
  // Nothing was clicked yet when one of these is returned.
  const needsInput=message=>({ok:true,state:'Needs input',message})
  const jobUrl=new URL(packet?.job?.url||'')
  if(boardFor(jobUrl.href)!==board||jobUrl.pathname==='/')throw Error('This posting is not a supported job page for '+name+'.')
  if(!/[a-z0-9]/i.test(packet.applicationId||''))throw Error('Job Point did not provide an application ID. Reopen the application from your workspace.')
  const tokenKey='waypoint-board-'+board
  if(!(await chrome.storage.local.get(tokenKey))[tokenKey])return needsInput('Connect '+name+' in Job Point Helper before applying.')
  const origins=['https://'+boards[board][0]+'/*','https://www.'+boards[board][0]+'/*']
  if(!await chrome.permissions.contains({origins}))return needsInput('Allow Job Point Helper to access '+name+' in Chrome, then retry.')
  const jobId=jobUrl.pathname.match(/-(\d+)\/?$/)?.[1]||''
  const samePosting=raw=>{
    if(boardFor(raw)!==board)return false
    const path=new URL(raw).pathname.replace(/\/$/,'')
    const expected=jobUrl.pathname.replace(/\/$/,'')
    if(path===expected)return true
    // Boards replace the readable part with their current one. The ID stays.
    const id=expected.match(/^\/job-(\d+)-/)?.[1]
    if(board==='instahyre')return Boolean(id)&&path.startsWith('/job-'+id+'-')
    return jobId.length>=5&&path.startsWith({naukri:'/job-listings-',foundit:'/job/',hirist:'/j/',iimjobs:'/j/'}[board])&&path.endsWith('-'+jobId)
  }
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  const tab=await chrome.tabs.create({url:jobUrl.href,active:false})
  applying.set(tab.id,board)
  const elsewhere={state:'Needs input',external:true,message:siteMessage}
  // You may be looking at this tab, or you closed it. What the board says after
  // the click is then read in another hidden tab, and yours stays as it is.
  const opened=[tab.id]
  const own=()=>chrome.tabs.get(tab.id).catch(()=>null)
  const hiddenTab=async()=>{
    const last=await chrome.tabs.get(opened.at(-1)).catch(()=>null)
    if(last&&!last.active)return last.id
    const {id}=await chrome.tabs.create({url:'about:blank',active:false})
    applying.set(id,board);opened.push(id)
    return id
  }
  // The board's own list settles what a posting does not say.
  const listedId=jobUrl.pathname.match(/^\/job-(\d+)-/)?.[1]||jobId
  const fromList=async()=>{
    const page=await hiddenTab().then(id=>readAppliedList(id,board,{limit:board==='naukri'?40:100,wanted:listedId,time:15000})).catch(()=>null)
    const row=page?.rows.find(item=>item.id===listedId)
    return !row?null:row.external?elsewhere:{state:'Submitted',receipt:'Listed under your applied jobs on '+name,message:name+' lists this job under your applied jobs.'}
  }
  const read=async(id=tab.id)=>{
    await uncoverPage(id)
    return (await runUntilReplaced(id,{func:applyOnBoard,args:[{job:packet.job,probe:true}]},30000))?.result
  }
  // Some boards show Apply first and replace it once your history has loaded.
  // Trust an open Apply button only if it is still there.
  const readSettled=async id=>{
    const status=await read(id)
    if(status?.state!=='Ready')return status
    await pause(3000)
    return await read(id)||status
  }
  // Opens the posting once more and reads the status that the board shows now.
  const readAgain=async()=>{
    const id=await hiddenTab()
    await chrome.tabs.update(id,{url:jobUrl.href})
    await pause(600)
    if(!await waitForPage(id,20000))return null
    await pause(1800)
    return samePosting((await chrome.tabs.get(id)).url)?readSettled(id):null
  }
  const act=async extra=>{
    await uncoverPage(tab.id)
    await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:preparePage}).catch(()=>{})
    const limit=Math.max(15000,Math.min(85000,left()-45000))
    return (await runUntilReplaced(tab.id,{func:applyOnBoard,args:[{...packet,...extra,limit}]},limit+15000))?.result
  }
  try{
    if(!await waitForPage(tab.id,35000))return needsInput(name+' did not finish loading. Try again.')
    await pause(1800)
    const landed=(await chrome.tabs.get(tab.id)).url
    if(!samePosting(landed)){
      // Naukri sends an expired posting to a search page with this marker.
      if(board==='naukri'&&boardFor(landed)===board&&new URL(landed).searchParams.get('expJD')==='true')return {ok:true,state:'Unavailable',message:'Naukri says this job has expired. Nothing was submitted.'}
      const detour=boardFor(landed)===board&&pageAfterApply(name,landed,jobId)
      return detour?.state?{ok:true,...detour}:needsInput('The board redirected to another page. Check your sign-in and the original posting.')
    }
    // Naukri's page data can arrive late, so look for it while reading.
    const companySite=board==='naukri'?chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:opensCompanySite,args:[jobId]}).then(([page])=>page?.result===true).catch(()=>false):false
    if(checkOnly){
      let status=await readSettled()
      if(await companySite)return {ok:true,...(status?.listing?{listing:status.listing}:{}),...elsewhere}
      // A posting can offer Apply for minutes after the board has received your
      // application, so an open Apply button is no proof against its own list.
      if(!['Submitted','Unavailable'].includes(status?.state)&&!status?.external){
        const listed=await fromList()
        if(listed&&(status?.state!=='Ready'||listed.state==='Submitted'))status={...(status?.listing?{listing:status.listing}:{}),...listed}
      }
      return {ok:true,...(status||{state:'Needs input',message:'Job Point could not read this posting. Try again.'})}
    }
    // Read the posting first. The board can replace it as soon as Job Point
    // clicks, and the employer's name and experience are only shown there.
    const before=await read(),listing=before?.listing
    if(before?.state==='Ready')await pause(3000)
    if(await companySite)return {ok:true,...(listing?{listing}:{}),...elsewhere}
    // No answer often means that Apply worked and the board opened another
    // page. Find out below instead of losing the result.
    let result=await act({})
    // The page changed by itself before Job Point clicked. Start again once, from
    // a fresh copy, so that the first script cannot still be running in it.
    if(!result&&!clicked.has(tab.id)&&left()>75000&&!(await chrome.tabs.get(tab.id)).active){
      await chrome.tabs.update(tab.id,{url:jobUrl.href})
      await pause(600)
      const again=await waitForPage(tab.id,20000)&&samePosting((await chrome.tabs.get(tab.id)).url)
      if(again)await pause(1800)
      if(again&&!clicked.has(tab.id))result=await act({})
    }
    if(!result&&!clicked.has(tab.id))return needsInput(name+' changed the page before Job Point could click Apply. Nothing was sent. Try again.')
    // Hirist and IIM Jobs ask the recruiter's questions on a page of its own.
    for(let step=0;!result&&step<3&&left()>75000;step++){
      const page=await waitForTab(tab.id,15000)||await own()
      const next=page&&boardFor(page.url)===board&&pageAfterApply(name,page.url,jobId)
      if(next?.state)result=next
      if(next!=='questions')break
      await pause(1200)
      result=await act({screening:true})
    }
    const unclear=()=>!result||['Unconfirmed','Already applied'].includes(result.state)
    // Naukri can replace the entire document on Apply. Only read its receipt on
    // the exact confirmation route. Never click a second time.
    if(unclear()&&['naukri','hirist','iimjobs'].includes(board)){
      const page=await waitForTab(tab.id,8000)
      if(page&&boardFor(page.url)===board){
        const proof=board!=='naukri'?(await runUntilReplaced(tab.id,{func:readAppliedPage,args:[jobId]},10000))?.result:
          new URL(page.url).pathname==='/myapply/saveApply'?(await runUntilReplaced(tab.id,{func:readNaukriReceipt,args:[packet.job.title,jobId]},10000))?.result:null
        if(proof)result=proof
      }
    }
    // The click may have worked without a message Job Point knows. Open the same
    // posting once more and read the status that the board now shows.
    if(unclear()&&left()>40000){
      await pause(1500)
      const status=await readAgain().catch(()=>null)
      const said=result?.notice?name+' said: “'+result.notice+'”. ':''
      // Only a clear refusal explains why the board still offers Apply. After
      // any other message it may just be slow to show the application.
      const refused=/\b(?:something went wrong|try again|unable to|could ?n(?:o|['’])t|cannot|can['’]t|failed to|not eligible|an? (?:\w+ )?error|(?:complete|update|verify) your (?:\w+ )?(?:profile|details|registration|account|email|mobile|phone|number|resume|cv|functional area)|(?:daily|application|apply) limit)\b/i.test(result?.notice||'')
      const reason=result?.gate?result.gate+' ':refused?said:''
      if(status?.state==='Submitted')result={...result,...status,message:'The board now shows this job as applied.'}
      else if(status?.state==='Ready'&&reason)result={...result,state:'Needs input',message:reason+name+' still offers Apply for this job, so it was probably not sent.'}
      // A board can take a while to update, so this stays unconfirmed.
      else if(status?.state==='Ready')result={...result,state:'Unconfirmed',message:said+'Apply was clicked, but '+name+' still offers Apply for this job. It can take a few minutes to show a new application, so do not apply again yet.'}
      else if(said)result={...result,message:said+'Check '+name+' before retrying.'}
    }
    if(unclear()&&left()>30000){
      const listed=await fromList()
      if(listed)result={...result,...listed,...(listed.external?{message:name+' says that this employer takes applications on its own website. Open the original posting to apply there.'}:{})}
    }
    if(result)result.clicked=clicked.has(tab.id)
    return {ok:true,...(listing?{listing}:{}),...(result||{state:'Unconfirmed',clicked:clicked.has(tab.id),message:name+' opened another page after Apply, and Job Point found no answer there. Check '+name+' before you try again.'})}
  }catch(error){
    const closed=/^No tab with id/i.test(error?.message||'')
    throw Object.assign(closed?Error('The '+name+' tab was closed before Job Point had finished.'):error,{clicked:clicked.has(tab.id)})
  }finally{
    clicked.delete(tab.id)
    for(const id of opened){
      applying.delete(id)
      const latest=await chrome.tabs.get(id).catch(()=>null)
      if(latest&&!latest.active)await chrome.tabs.remove(id).catch(()=>{})
    }
  }
}
// Ads and trackers can keep a posting "loading" for a very long time.
async function waitForPage(tabId,timeoutMs){
  if(await waitForTab(tabId,Math.min(15000,timeoutMs)))return true
  for(const end=Date.now()+timeoutMs-15000;Date.now()<end;){
    const tab=await chrome.tabs.get(tabId)
    const [page]=tab.pendingUrl?[]:await chrome.scripting.executeScript({target:{tabId},injectImmediately:true,func:()=>document.readyState!=='loading'&&Boolean(document.querySelector('h1'))}).catch(()=>[])
    if(tab.status==='complete'||page?.result)return true
    await new Promise(resolve=>setTimeout(resolve,500))
  }
  return false
}
// A new version can only start while nothing else is running. Queued
// applications follow each other closely, so wait a moment after each one.
let lastRun=0
const updateIfIdle=()=>reloadWhenUpdated(()=>!active.size&&!applying.size&&!scans.size&&!listing.size&&!running.size&&Date.now()-lastRun>20000)
const updateSoon=()=>{lastRun=Date.now();setTimeout(updateIfIdle,21000)}
const updateAlarm='waypoint-helper-update'
void chrome.alarms.get(updateAlarm).then(alarm=>alarm||chrome.alarms.create(updateAlarm,{periodInMinutes:2}))
void updateIfIdle()
chrome.runtime.onInstalled.addListener(details=>{void ensureAlarm();void reconnectPages(details)})
chrome.runtime.onStartup.addListener(()=>void ensureAlarm())
chrome.alarms.onAlarm.addListener(alarm=>{
  if(alarm.name===alarmName)void refreshAll(true).finally(updateSoon)
  if(alarm.name===updateAlarm)void updateIfIdle()
})
// The hidden application tab waits here, because Chrome slows its own timers.
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id)return
  if(message?.type==='waypoint-page-opened')void updateIfIdle()
  if(!applying.has(sender.tab?.id))return
  if(message.type==='waypoint-clicked'){clicked.add(sender.tab.id);respond(true);return}
  if(message.type!=='waypoint-wait')return
  setTimeout(()=>respond(true),Math.min(10000,Number(message.ms)||0))
  return true
})
chrome.tabs.onUpdated.addListener((tabId,change,tab)=>{if(change.status==='complete'){void sync(tab);void noteVisit(tab).catch(()=>{})}})
chrome.tabs.onActivated.addListener(async({tabId})=>{const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});if(tab?.id===tabId)void sync(tab)})
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(sender.id!==chrome.runtime.id||message?.type!=='sync-connected-board'||!boardStarts[message.board])return
  void syncOpenBoard(message.board).then(respond).catch(error=>respond({ok:false,error:error.message||'Job Point could not sync this board.'}))
  return true
})
chrome.runtime.onMessage.addListener((message,sender)=>{
  if(sender.id===chrome.runtime.id&&message?.type==='sync-open-boards')void refreshAll(false,true)
})
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(['waypoint-page-shown','waypoint-sync-applied'].includes(message?.type)&&/^http:\/\/(?:localhost|127\.0\.0\.1):4317\//.test(sender.url||'')&&sender.tab?.id){
    void (message.type==='waypoint-page-shown'?checkVisited():syncAllApplied(undefined,{all:message.all===true})).then(results=>respond({ok:results.some(result=>result.ok),results}))
      .catch(error=>respond({ok:false,error:error.message||'Job Point Helper could not read your applications.'})).finally(updateSoon)
    return true
  }
  if(message?.type==='waypoint-sync-all-boards'&&/^http:\/\/(?:localhost|127\.0\.0\.1):4317\//.test(sender.url||'')&&sender.tab?.id){
    void refreshAll(false,true,message.roles).then(results=>respond({ok:results.some(result=>result.ok),results})).catch(error=>respond({ok:false,error:error.message||'Job Point Helper could not sync the connected boards.'}))
    return true
  }
  if(!['waypoint-connect-board','waypoint-open-board','waypoint-board-status','waypoint-sync-board','waypoint-auto-apply','waypoint-check-application'].includes(message?.type)||!/^http:\/\/(?:localhost|127\.0\.0\.1):4317\//.test(sender.url||'')||!sender.tab?.id)return
  const {board,code}=message
  if(!boardStarts[board]){respond({ok:false,error:'Unknown job board.'});return}
  if(message.type==='waypoint-auto-apply'||message.type==='waypoint-check-application'){
    void runApplication(board,message.packet,message.type==='waypoint-check-application').then(respond)
      .catch(error=>respond({ok:false,error:error.message||'Job Point could not run this application.',clicked:error.clicked===undefined?false:error.clicked})).finally(updateSoon)
    return true
  }
  if(message.type==='waypoint-board-status'){
    void chrome.storage.local.get('waypoint-board-'+board).then(async saved=>respond({ok:true,connected:Boolean(saved['waypoint-board-'+board]),permissionRequired:!await chrome.permissions.contains({origins:['https://www.'+boards[board][0]+'/*']})})).catch(()=>respond({ok:false,connected:false}))
    return true
  }
  if(message.type==='waypoint-sync-board'){
    void syncOpenBoard(board).then(respond).catch(error=>respond({ok:false,error:error.message||'Job Point could not sync this board.'}))
    return true
  }
  if(message.type==='waypoint-connect-board'&&!/^[A-F0-9]{16}$/.test(code||'')){respond({ok:false,error:'Invalid board connection request.'});return}
  if(message.type==='waypoint-connect-board'){
    const domain=boards[board][0]
    const origins=['https://'+domain+'/*','https://www.'+domain+'/*']
    void chrome.permissions.contains({origins}).then(granted=>{
      if(!granted){respond({ok:false,permissionRequired:true,error:'Open Job Point Helper from the Chrome toolbar and choose Connect for '+board+'. Chrome will ask once for permission, then finish linking after sign-in.'});return}
      return chrome.storage.local.set({['waypoint-pair-'+board]:code,engineUrl:thisComputer}).then(()=>{
        respond({ok:true})
        openBoard(sender.tab.id,board)
      })
    }).catch(()=>respond({ok:false,error:'Could not prepare the board sign-in.'}))
    return true
  }
  respond({ok:true})
  openBoard(sender.tab.id,board)
  return true
})

// Chrome stops an idle worker after 30 seconds, and a long answer takes longer.
async function askModel(request){
  const awake=setInterval(()=>void chrome.runtime.getPlatformInfo(),20000)
  try{return await askLocalModel(request)}finally{clearInterval(awake)}
}
const readable=(messages,limit)=>Array.isArray(messages)&&messages.length>0&&messages.length<=6&&
  messages.every(item=>['system','user','assistant'].includes(item?.role)&&typeof item.content==='string')&&JSON.stringify(messages).length<=limit
// Only an active Job Point application tab can request a draft. The endpoint
// and the models stay fixed, and no board credentials are sent to the model.
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.type!=='waypoint-draft'||sender.id!==chrome.runtime.id||!sender.tab?.id||
    !applying.has(sender.tab.id)||applying.get(sender.tab.id)!==boardFor(sender.url))return
  const messages=message.payload?.messages
  if(!readable(messages,32000)){respond(null);return}
  void askModel({messages,maxTokens:320,format:'json',timeout:40000}).then(respond,()=>respond(null))
  return true
})
// The Job Point website asks for summaries and drafts. Without a request it only
// wants to know which model would answer.
chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(message?.type!=='waypoint-local-model'||sender.id!==chrome.runtime.id||!sender.tab?.id||!/^http:\/\/(?:localhost|127\.0\.0\.1):4317\//.test(sender.url||''))return
  const {messages,maxTokens,format}=message.request||{}
  if(message.request&&!readable(messages,60000)){respond({ok:false,error:'This text is too long for the model.'});return}
  void (message.request?askModel({messages,format,maxTokens:Math.min(1600,Math.max(50,Number(maxTokens)||400)),timeout:120000}):localModel().then(model=>model?{model}:null))
    .then(answer=>respond(answer?{ok:true,...answer}:{ok:false,error:'No local AI model answered.'}),()=>respond({ok:false,error:'No local AI model answered.'}))
  return true
})
