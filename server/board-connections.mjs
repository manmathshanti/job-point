import { createHash, randomBytes } from 'node:crypto'
import { applicationBrowser, currentBrowser } from './apply/browser.mjs'
import { recordAppliedJobs } from './apply/applied.mjs'
import { applicationTarget, sameApplication } from './apply/targets.mjs'
import { change, now, read } from './store.mjs'
import { mine } from './person.mjs'
import { forgetHelper, helperOwner, rememberHelper } from './people.mjs'
import { employerOnly, importJobBatch, roleFit, unwanted } from './jobs.mjs'
import { isPast } from './job-key.mjs'
import { parsePublication, published } from '../shared/job-discovery.mjs'
import { completeListing, listingCandidates, postingFromSnapshot, readBoardPage } from './board-listings.mjs'

const boards=[
  {id:'naukri',name:'Naukri',domain:'naukri.com',start:'https://www.naukri.com/nlogin/login',account:/^\/mnjuser(?:[/#]|$)/i, feed:/^\/(?:mnjuser\/(?:.*(?:recommend|saved|job-alert).*)|[^/]+-jobs(?:-\d+)?)\/?$/i,search:term=>'/'+term+'-jobs'},
  {id:'foundit',name:'Foundit',domain:'foundit.in',start:'https://www.foundit.in/',feed:/^\/(?:search(?:\/[^/]+)?|(?:seeker\/)?(?:recommended-jobs|recommended|job-recommendations))\/?$/i,search:term=>'/search/'+term+'-jobs',account:/^\/(?:seeker\/)?(?:dashboard|profile|my-applications)(?:[/#]|$)/i},
  {id:'instahyre',name:'Instahyre',domain:'instahyre.com',start:'https://www.instahyre.com/',account:/^\/candidates?(?:\/(?:profile|dashboard|activity|opportunities))?\/?$/i,feed:/^\/(?:candidates?(?:\/(?:dashboard|opportunities))?|search-jobs)\/?$/i},
  {id:'hirist',name:'Hirist',domain:'hirist.com',start:'https://www.hirist.com/',feed:/^\/(?:c\/[^/]+|k\/[^/]+|search(?:\/[^/]+)?|(?:jobseeker\/)?(?:recommended-jobs|recommended|jobs))\/?$/i,search:term=>'/k/'+term+'-jobs',account:/^\/(?:jobseeker\/)?(?:dashboard|profile|my-applications)(?:[/#]|$)/i},
  {id:'iimjobs',name:'IIM Jobs',domain:'iimjobs.com',start:'https://www.iimjobs.com/jobfeed',feed:/^\/(?:jobfeed|c\/[^/]+|k\/[^/]+|search(?:\/[^/]+)?|(?:jobseeker\/)?(?:recommended-jobs|recommended|jobs))\/?$/i,search:()=>'/jobfeed',account:/^\/(?:jobseeker\/)?(?:dashboard|profile|my-applications)(?:[/#]|$)/i}
]
const refreshMs=60*60*1000
const pages=new Map()
const checking=new Map()
const readers=new WeakSet()
const lastAttempts=new Map()
const chromePairing=new Map()
const pairLifetime=10*60*1000
const localTokenHash=token=>createHash('sha256').update(token).digest('hex')
const recommendations=/^(?:recommended jobs|recommended for you|jobs for you|jobs matching your profile|match(?:ing|ed) jobs|(?:matching |my )?opportunities|new jobs|suggested jobs)$/i
const operations=new Set()
const connecting=new Map()
const signOut=/^(?:sign\s*out|log\s*out|logoff)$/i
const signIn=/^(?:(?:candidate|job ?seeker)(?:’s|'s)? )?(?:sign\s*in|log\s*in)(?: as (?:a )?(?:candidate|job ?seeker))?$/i
const accountControl=/^(?:my profile|my applications|candidate dashboard|edit profile|view profile|profile settings)$/i
const roles=(page,pattern)=>page.getByRole('button',{name:pattern}).or(page.getByRole('link',{name:pattern})).or(page.getByRole('menuitem',{name:pattern})).filter({visible:true})

function boardFor(id){
  const board=boards.find(b=>b.id===id)
  if(!board)throw Error('Choose a supported job board.')
  return board
}
function inBoard(board,value){
  try {
    const url=new URL(value)
    return url.protocol==='https:' && !url.username && !url.password && !url.port && (url.hostname===board.domain || url.hostname==='www.'+board.domain)
  } catch {return false}
}
function visiblePages(browser,board){
  return (browser?.pages()||[]).filter(page=>inBoard(board,page.url()))
}
async function isConnected(board,page){
  if(!inBoard(board,page.url()))return false
  const url=new URL(page.url())
  const challenge=page.locator('input[type=password],input[autocomplete=one-time-code],iframe[title*=captcha i]').filter({visible:true})
  if(await challenge.count())return false
  if(await roles(page,signOut).count())return true
  return board.account.test(url.pathname) && await roles(page,accountControl).count()>0
}
async function connectionBlocked(page){
  return await page.getByRole('heading',{name:/^(?:access denied|forbidden|request blocked)$/i}).filter({visible:true}).count()>0
}
function rememberBlocked(board){
  return change(state=>stateFor(board,state,'restricted',board.name+' returned Access Denied to this browser session. No connection was verified.',{connectionMode:'waypoint',sync:null}))
}
function stateFor(board,state,status,message,extra={}){
  const byBoard=state.boardConnections??={}
  return byBoard[board.id]={...byBoard[board.id],status,message,checked:now(),...extra}
}
export function boardConnections(state){
  return boards.map(({id,name,domain})=>{
    const {status='disconnected',message,checked,sync,sourceUrl,connectionMode}=state.boardConnections?.[id]||{}
    const {hydration,...visibleSync}=sync||{}
    return {id,name,domain,status,message,checked,connectionMode:connectionMode||'waypoint',sync:sync?visibleSync:null,customSource:!!sourceUrl,syncing:checking.has(mine(id))}
  })
}
export function boardBrowserPage(id){
  const board=boardFor(id)
  if(operations.has(mine(id))||checking.has(mine(id)))throw Error('Wait for the current board sync or connection check to finish.')
  const page=pages.get(id)
  if(page&&!page.isClosed())return page
  const existing=visiblePages(currentBrowser(),board).find(candidate=>!readers.has(candidate))
  if(!existing)throw Error('Open the board connection from Job Point first.')
  return existing
}
async function exclusive(board,action){
  const own=mine(board.id)
  if(operations.has(own))throw Error('A connection check is already running for '+board.name+'.')
  operations.add(own)
  try{return await action()}
  finally {operations.delete(own)}
}
function sourcePage(board,value){
  if(!inBoard(board,value))return ''
  const url=new URL(value)
  if(!board.feed.test(url.pathname))return ''
  for(const key of [...url.searchParams.keys()]){
    if(!/^(?:q|k|query|search|keyword|keywords|loc|location|city|experience|exp|sort|sortBy|page|jobAge|freshness|wfh|workMode)$/i.test(key))url.searchParams.delete(key)
  }
  if(!/^#(?:\/?(?:opportunities|recommendations|jobs))?$/i.test(url.hash))url.hash=''
  return url.href
}
function accountPage(board,value){
  if(!inBoard(board,value))return ''
  const url=new URL(value)
  return board.account.test(url.pathname)?url.origin+url.pathname:''
}
async function candidateFeed(board,page){
  const links=await roles(page,recommendations).evaluateAll(elements=>elements.map(element=>element.href||'')).catch(()=>[])
  return links.map(value=>sourcePage(board,value)).find(Boolean)||sourcePage(board,page.url())
}
async function rememberConnected(board,page){
  const feed=await candidateFeed(board,page)
  const account=accountPage(board,page.url())
  return change(s=>{
    const prior=s.boardConnections?.[board.id]
    return stateFor(board,s,'connected','Candidate session verified in Chrome.',{
      connectionMode:'waypoint',
      accountUrl:account||prior?.accountUrl||'',
      suggestedUrl:feed||prior?.suggestedUrl||''
    })
  })
}
function startAfterConnection(board,result){
  if(result.status==='connected'&&(!result.sync||result.sync.status==='sign-in')&&!checking.has(mine(board.id)))void syncBoard(board.id).catch(()=>{})
  return result
}
export function connectBoard(id,{direct=false}={}){
  const board=boardFor(id)
  const own=mine(id)
  if(connecting.has(own))return connecting.get(own)
  const attempt=exclusive(board,async()=>{
    const previous=read().boardConnections?.[id]
    if(previous?.connectionMode==='chrome-profile'&&!direct)return previous
    if(previous?.connectionMode==='chrome-profile'&&direct)change(state=>{
      delete state.chromeProfileTokens?.[id]
      chromePairing.delete(mine(id))
      stateFor(board,state,'signing-in','Sign in once to enable automatic sync and applications.',{connectionMode:'waypoint',sync:null})
    })
    const browser=await applicationBrowser()
    let page=pages.get(id)
    if(page?.isClosed())page=undefined
    let opened=false
    if(!page){
      page=visiblePages(browser,board).find(candidate=>!readers.has(candidate))
      if(!page){
        page=browser.pages().find(candidate=>candidate.url()==='about:blank'&&![...pages.values()].includes(candidate))||await browser.newPage()
        opened=true
        await page.goto(board.start,{timeout:18000,waitUntil:'domcontentloaded'}).catch(()=>null)
      }
      pages.set(id,page)
      page.once('close',()=>{if(pages.get(id)===page)pages.delete(id)})
    }
    if(await connectionBlocked(page).catch(()=>false))return rememberBlocked(board)
    if(await isConnected(board,page).catch(()=>false))return rememberConnected(board,page)
    if(previous?.status==='connected'&&!direct&&inBoard(board,page.url())&&!await page.locator('input[type=password],input[autocomplete=one-time-code]').filter({visible:true}).count())return previous
    if(opened&&inBoard(board,page.url())&&!await page.locator('input[type=password]').filter({visible:true}).count()){
      const control=roles(page,signIn).first()
      await control.click({timeout:2500}).catch(()=>null)
    }
    return change(s=>stateFor(board,s,'signing-in','Finish signing in to '+board.name+'. Job Point will verify your session.',{connectionMode:'waypoint'}))
  }).then(result=>startAfterConnection(board,result)).finally(()=>connecting.delete(own))
  connecting.set(own,attempt)
  return attempt
}
export function verifyBoard(id){
  const board=boardFor(id)
  return exclusive(board,async()=>{
    const previous=read().boardConnections?.[id]
    if(previous?.connectionMode==='chrome-profile')return previous
    const candidates=visiblePages(currentBrowser(),board).filter(page=>!readers.has(page))
    for(const page of candidates)if(await isConnected(board,page).catch(()=>false)){
      return rememberConnected(board,page)
    }
    for(const page of candidates)if(await connectionBlocked(page).catch(()=>false))return rememberBlocked(board)
    return change(s=>stateFor(board,s,'signing-in','Finish signing in and open your profile or applications on '+board.name+', then check again.'))
  }).then(result=>startAfterConnection(board,result))
}
export function disconnectBoard(id){
  const board=boardFor(id)
  return exclusive(board,async()=>{
    forgetHelper(id)
    const browser=currentBrowser()
    const entry=read().boardConnections?.[id]
    if(!browser||entry?.connectionMode==='chrome-profile')return change(state=>{
      delete state.boardConnections?.[id]
      delete state.chromeProfileTokens?.[id]
      chromePairing.delete(mine(id))
      return {status:'disconnected'}
    })
    const domains=new RegExp('(?:^|\\.)'+board.domain.replaceAll('.','\\.')+'$','i')
    for(const page of visiblePages(browser,board))await page.close().catch(()=>{})
    const cleanup=await browser.newPage()
    try{
      // Use a blank response on the site's origin to clear local account storage without loading its app.
      await cleanup.route(board.start,route=>route.fulfill({contentType:'text/html',body:''}))
      await cleanup.goto(board.start,{waitUntil:'domcontentloaded',timeout:5000})
      await cleanup.evaluate(()=>{localStorage.clear();sessionStorage.clear()})
    } finally {
      await cleanup.close().catch(()=>{})
    }
    await browser.clearCookies({domain:domains})
    return change(s=>{delete s.boardConnections?.[id];delete s.chromeProfileTokens?.[id];chromePairing.delete(mine(id));return {status:'disconnected'}})
  })
}
function syncSource(board,entry,profile){
  if(entry.sourceUrl)return entry.sourceUrl
  if(entry.suggestedUrl)return entry.suggestedUrl
  const term=(profile.roles?.split(',')[0]||profile.title||'software engineer').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'software-engineer'
  const defaultPath=board.search?.(term)
  return defaultPath?'https://www.'+board.domain+defaultPath:entry.accountUrl||''
}
async function loadListing(page,board,url){
  const reply=await page.goto(url,{timeout:13000,waitUntil:'domcontentloaded'})
  if(reply?.status()===429||reply?.status()===403)return {blocked:true}
  if(reply?.status()===401)return {signIn:true}
  if(reply&&reply.status()>=400)return {unavailable:true}
  if(!inBoard(board,page.url()))return {signIn:true}
  await page.locator('h1,h2,main,[role=main],input[type=password]').first().waitFor({state:'visible',timeout:4500}).catch(()=>{})
  return page.evaluate(readBoardPage)
}
function storeSync(board,result){
  return change(state=>{
    const record=state.boardConnections?.[board.id]
    if(!record||record.status!=='connected')return result
    record.sync={...result,date:now()}
    if(result.status==='sign-in'){record.status='signing-in';record.message=result.message}
    return record.sync
  })
}
async function performSync(board){
  const state=read()
  const entry=state.boardConnections?.[board.id]
  if(entry?.status!=='connected')return {status:'sign-in',message:'Connect '+board.name+' before syncing.'}
  if(entry.connectionMode==='chrome-profile')return {status:'chrome-profile',message:'Use Sync this tab in the Job Point helper in your Chrome profile.'}
  const url=syncSource(board,entry,state.profile)
  if(!url)return storeSync(board,{status:'source-needed',message:'Open Opportunities on '+board.name+' in Chrome, then choose Use open results.'})
  const browser=await applicationBrowser()
  const reader=await browser.newPage()
  readers.add(reader)
  try{
    let snapshot=await loadListing(reader,board,url)
    if(board.id==='instahyre'&&!snapshot.blocked&&!snapshot.signIn&&accountPage(board,reader.url())&&
      !listingCandidates({scripts:snapshot.scripts||[],links:snapshot.links||[]},board.name,reader.url()).length){
      const opportunities=roles(reader,/^(?:matching |my )?opportunities$/i)
      if(await opportunities.count()===1){
        await opportunities.click({timeout:2600}).catch(()=>{})
        await reader.locator('a[href*="/job-"]').filter({visible:true}).first().waitFor({state:'visible',timeout:4200}).catch(()=>{})
        snapshot=await reader.evaluate(readBoardPage)
      }
    }
    if(snapshot.links && !listingCandidates(snapshot,board.name,url).length){
      await reader.waitForFunction(()=>Array.from(document.querySelectorAll('a[href]')).some(a=>/\/(?:job-listings-|job-|job\/|j\/)/i.test(a.pathname)),null,{timeout:4200}).catch(()=>{})
      snapshot=await reader.evaluate(readBoardPage)
    }
    if(snapshot.blocked)return storeSync(board,{status:'restricted',message:board.name+' blocked this refresh. Open the board in Chrome to check its status.'})
    if(snapshot.signIn)return storeSync(board,{status:'sign-in',message:'Sign in to '+board.name+' again to resume automatic sync.'})
    if(snapshot.unavailable)return storeSync(board,{status:'source-needed',message:'Open a results page on '+board.name+' and choose Use open results.'})
    const existing=new Map(state.jobs.filter(job=>!job.sample&&job.source===board.name).map(job=>[applicationTarget(job.url)?.key,job]))
    const leads=listingCandidates(snapshot,board.name,url)
    const unique=new Set(leads.map(row=>row.url))
    for(const message of (state.inbox||[]).slice(0,45))for(const link of message.links||[]){
      const target=applicationTarget(link.url)
      if(target?.provider!==board.name||unique.has(target.url))continue
      leads.push({url:target.url,target,source:board.name,title:link.title})
      unique.add(target.url)
    }
    const checked=entry.sync?.hydration||{}
    const known=leads.filter(row=>existing.has(row.target.key)).length
    const past=isPast(read()),bad=unwanted(read())
    const fresh=leads.filter(row=>{
      const prior=existing.get(row.target.key)
      if(!prior&&(past(row)||bad({...row,posted:parsePublication(row.posted)?.posted||'',firstSeen:now()})))return false
      return !prior||!published(prior)
    })
    const prepared=fresh.filter(row=>completeListing(row)&&parsePublication(row.posted))
    const needDetails=fresh.filter(row=>!(completeListing(row)&&parsePublication(row.posted))&&Date.now()-(checked[row.target.key]||0)>8*refreshMs).slice(0,8)
    const hydration={...checked}

    for(const row of needDetails){
      const detail=await loadListing(reader,board,row.url).catch(()=>null)
      if(detail?.blocked||detail?.signIn)break
      if(!detail||detail.closed||detail.unavailable||!sameApplication(row.target,reader.url()))continue
      const listing=postingFromSnapshot(detail,row.target)
      hydration[row.target.key]=Date.now()
      const merged={...row,...Object.fromEntries(Object.entries(listing).filter(([,value])=>value))}
      if(completeListing(merged)&&(!existing.has(row.target.key)||parsePublication(merged.posted)))prepared.push(merged)
    }
    if(read().boardConnections?.[board.id]?.status!=='connected')return {status:'disconnected',message:board.name+' was disconnected.'}
    const added=prepared.length?importJobBatch(prepared.slice(0,35)).imported:0
    const message=added?added+' new '+(added===1?'job':'jobs')+' from '+board.name+'.':leads.length?'No new jobs added from '+board.name+'.':'No direct job links found. Open a results page and choose Use open results.'
    const attempts=Object.fromEntries(Object.entries(hydration).filter(([,time])=>Date.now()-time<10*refreshMs).slice(-180))
    return storeSync(board,{status:leads.length?'synced':'source-needed',message,added,known,found:leads.length,hydration:attempts})
  }finally{await reader.close().catch(()=>{})}
}
export function syncBoard(id){
  const board=boardFor(id)
  const own=mine(id)
  if(checking.has(own))return checking.get(own)
  lastAttempts.set(own,Date.now())
  const task=exclusive(board,()=>performSync(board)).catch(()=>storeSync(board,{status:'failed',message:board.name+' could not refresh. Try Sync now or reopen the board in Chrome.'})).finally(()=>checking.delete(own))
  checking.set(own,task)
  return task
}
export function scheduleBoardSync(){
  if(process.env.WAYPOINT_BROWSER_ENABLED==='0')return
  const state=read()
  if(checking.size||operations.size)return
  const eligible=boards.find(board=>{
    const record=state.boardConnections?.[board.id]
    const last=Math.max(Date.parse(record?.sync?.date||'')||0,lastAttempts.get(mine(board.id))||0)
    return record?.status==='connected'&&record.connectionMode!=='chrome-profile'&&Date.now()-last>=refreshMs
  })
  if(eligible){void syncBoard(eligible.id).catch(()=>{});return}
  const signing=boards.filter(board=>state.boardConnections?.[board.id]?.status==='signing-in'&&visiblePages(currentBrowser(),board).some(page=>!readers.has(page)))
  void (async()=>{for(const board of signing)await verifyBoard(board.id).catch(()=>{})})()
}
export async function useOpenBoardSource(id){
  const board=boardFor(id)
  if(read().boardConnections?.[id]?.status!=='connected')throw Error('Connect '+board.name+' before choosing a job source.')
  const browser=currentBrowser()
  const options=visiblePages(browser,board).reverse().filter(page=>!readers.has(page)&&!applicationTarget(page.url()))
  const source=options.map(page=>sourcePage(board,page.url())).find(Boolean)
  if(!source)throw Error('Open a job-search results or recommendations page for '+board.name+' in Job Point’s Chrome window.')
  change(state=>{state.boardConnections[id].sourceUrl=source})
  return syncBoard(id)
}
export async function captureBoardJob(id){
  const board=boardFor(id)
  const page=visiblePages(currentBrowser(),board).reverse().find(page=>!readers.has(page)&&applicationTarget(page.url())?.provider===board.name)
  if(!page)throw Error('Open an individual '+board.name+' job in the Job Point Chrome window, then try again.')
  const target=applicationTarget(page.url())
  return postingFromSnapshot(await page.evaluate(readBoardPage),target)
}

export function createChromeProfileCode(id){
  const board=boardFor(id)
  const code=randomBytes(8).toString('hex').toUpperCase()
  for(const [key,pair] of chromePairing)if(pair.expires<Date.now())chromePairing.delete(key)
  chromePairing.set(mine(board.id),{code,expires:Date.now()+pairLifetime})
  return {code}
}
// The Helper sends a new code or its saved token. Both belong to one person.
export function personOfHelper({code,token}={}){
  if(code){
    const own=[...chromePairing].find(([,pair])=>pair.code===String(code).toUpperCase()&&pair.expires>Date.now())?.[0]
    return own?own.slice(0,own.lastIndexOf('|')):helperOwner('')
  }
  return helperOwner(localTokenHash(String(token||'')))
}

export function disconnectChromeProfile(id,token){
  const board=boardFor(id)
  const state=read()
  if(state.boardConnections?.[board.id]?.connectionMode!=='chrome-profile'||state.chromeProfileTokens?.[board.id]!==localTokenHash(token||''))throw Error('This Job Point Helper connection is no longer active. Refresh Job Point Boards.')
  forgetHelper(board.id)
  return change(draft=>{
    delete draft.chromeProfileTokens?.[board.id]
    draft.boardConnections??={}
    draft.boardConnections[board.id]={status:'disconnected',message:'Disconnected from this Chrome profile.',checked:now()}
    chromePairing.delete(mine(board.id))
    return {status:'disconnected',name:board.name,message:board.name+' disconnected.'}
  })
}

// The Helper read the board's own list of jobs that you applied to.
export function recordAppliedFromChrome({board:id,token,jobs}){
  const board=boardFor(id)
  if(!/^[A-F0-9]{48}$/i.test(token||'')||read().chromeProfileTokens?.[board.id]!==localTokenHash(token))throw Error('Reconnect this board using a new code from Job Point.')
  return recordAppliedJobs(board.name,jobs)
}

function chromeSnapshot(input){
  return {
    scripts:Array.isArray(input?.scripts)?input.scripts.filter(value=>typeof value==='string').slice(0,16).map(value=>value.slice(0,250000)):[],
    links:Array.isArray(input?.links)?input.links.filter(item=>item&&typeof item.url==='string').slice(0,400).map(item=>({
      url:item.url.slice(0,2400),title:String(item.title||'').slice(0,180),company:String(item.company||'').slice(0,130),
      location:String(item.location||'').slice(0,130),date:String(item.date||'').slice(0,100),age:String(item.age||'').slice(0,100),
      years:/\by(?:ea)?rs?\b/i.test(item.years||'')?String(item.years).slice(0,100):'',salary:String(item.salary||'').slice(0,100),description:String(item.description||'').slice(0,1400),
      ...(item.external===true?{external:true}:{})
    })):[],
    heading:String(input?.heading||'').slice(0,180),
    company:String(input?.company||'').slice(0,130),
    location:String(input?.location||'').slice(0,130),
    description:String(input?.description||'').slice(0,14000),
    date:String(input?.date||'').slice(0,100),
    age:String(input?.age||'').slice(0,100),
    signIn:input?.signIn===true,blocked:input?.blocked===true,closed:input?.closed===true
  }
}
export async function importFromChromeProfile({url,code,token,snapshot:input}){
  const board=boards.find(item=>inBoard(item,url))
  if(!board)throw Error('Open one of the five supported job boards in your Chrome profile.')
  const isPairing=Boolean(code)
  return exclusive(board,()=>{
    const state=read()
    const pair=chromePairing.get(mine(board.id))
    if(isPairing){
      if(!/^[A-F0-9]{16}$/.test(code)||!pair||pair.code!==code||Date.now()>pair.expires)throw Error('This connection code expired or belongs to a different board. Generate a new one in Job Point.')
    }else if(!/^[A-F0-9]{48}$/i.test(token||'')||state.chromeProfileTokens?.[board.id]!==localTokenHash(token)){
      throw Error('Reconnect this board using a new code from Job Point.')
    }
    const snapshot=chromeSnapshot(input)
    if(snapshot.signIn||snapshot.blocked)throw Error('Finish signing in to the board in this Chrome profile, then try again.')
    const target=applicationTarget(url)
    const source=sourcePage(board,url)
    if(!target&&!source&&!accountPage(board,url))throw Error('Open a job, search results, or your board profile in this tab.')
    const rows=target&&!snapshot.closed?[postingFromSnapshot(snapshot,target)]:listingCandidates(snapshot,board.name,url)
    const prepared=rows.filter(completeListing)
    const existing=new Map(state.jobs.filter(job=>!job.sample).map(job=>[job.url,job]))
    const past=isPast(state),bad=unwanted(state)
    const suitable=job=>!bad({...job,posted:parsePublication(job.posted)?.posted||'',firstSeen:now()})
    // A job page that you opened yourself counts, also after a fresh start.
    const additions=prepared.filter(job=>!existing.has(job.url)&&suitable(job)&&(target||!past(job)))
    const enrichment=prepared.filter(job=>{
      const prior=existing.get(job.url)
      return prior&&(employerOnly(state,job,prior.id)&&!prior.external||!published(prior)&&parsePublication(job.posted)||!prior.years&&job.years||job.description?.length>(prior.description||'').length)
    }).map(job=>{
      const prior=existing.get(job.url)
      return {...job,description:job.description?.length>(prior.description||'').length?job.description:prior.description,
        posted:published(prior)?(prior.postingPrecision==='day'?prior.posted.slice(0,10):prior.posted):job.posted,years:job.years||prior.years,salary:job.salary||prior.salary}
    })
    // The import has a bounded write budget. Take the most relevant results first.
    const fit=new Map(prepared.map(row=>[row,roleFit(row,state.profile)]))
    const newest=(a,b)=>fit.get(b)-fit.get(a)||(Date.parse(b.posted)||0)-(Date.parse(a.posted)||0)
    const selected=additions.sort(newest).slice(0,70)
    // Every write stores the whole workspace again, so save both groups at once.
    const batch=[...enrichment.slice(0,70),...selected]
    const known=new Set(state.jobs.map(job=>job.id))
    const added=batch.length?importJobBatch(batch).ids.filter(id=>!known.has(id)).length:0
    const coverage={found:rows.length,dated:prepared.filter(row=>parsePublication(row.posted)).length,relevant:prepared.filter(row=>fit.get(row)>=0.6).length}
    const newToken=isPairing?randomBytes(24).toString('hex'):null
    let linkedNow=false
    const record=change(draft=>{
      if(newToken){
        const tokens=draft.chromeProfileTokens??={}
        tokens[board.id]=localTokenHash(newToken)
        linkedNow=true
        chromePairing.delete(mine(board.id))
      }
      const prior=draft.boardConnections?.[board.id]?.sync
      const result=stateFor(board,draft,'connected','Linked to the Chrome profile in use.',{connectionMode:'chrome-profile'})
      // Pages the user opens are imported too. Keep the last full search as the
      // board's report, or it would claim that the board has one listing or none.
      const scan=input?.scan===true
      if((target||!scan&&(prior?.scan||!rows.length))&&prior?.status==='synced'&&Number.isFinite(prior.found)){result.sync=prior;return result}
      result.sync={date:now(),status:'synced',...(scan?{scan}:{}),added,...coverage,message:added?added+' listing'+(added===1?'':'s')+' imported.':prepared.length?'No new jobs for your roles in this tab.':'This tab has no complete new listings. Open a search results page or a listing, then sync the tab.'}
      return result
    })
    if(linkedNow)rememberHelper(localTokenHash(newToken),board.id)
    return {board:board.id,name:board.name,token:newToken,added,...coverage,message:target?(added?'Listing imported.':prepared.some(job=>!existing.has(job.url))?'Not added: this job is too old for your list or does not fit your roles.':'This listing is already in your workspace.'):record.sync.message}
  })
}
