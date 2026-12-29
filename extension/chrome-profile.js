import { readBoardPage } from './board-page.js'

const appUrl='http://localhost:4317/connect'
const engineUrl='http://127.0.0.1:4317'
const boards={
  naukri:{host:'naukri.com',name:'Naukri',start:'https://www.naukri.com/ai-ml-jobs?jobAge=1'},
  foundit:{host:'foundit.in',name:'Foundit',start:'https://www.foundit.in/search/ai-ml-jobs'},
  instahyre:{host:'instahyre.com',name:'Instahyre',start:'https://www.instahyre.com/candidate/opportunities/'},
  hirist:{host:'hirist.com',name:'Hirist',start:'https://www.hirist.com/c/ai-ml-jobs'},
  iimjobs:{host:'iimjobs.com',name:'IIM Jobs',start:'https://www.iimjobs.com/jobfeed'}
}
const form=document.querySelector('#chrome-board-form')
const code=document.querySelector('#chrome-code')
const button=document.querySelector('#chrome-sync')
const message=document.querySelector('#chrome-message')
const info=document.querySelector('#chrome-board-status')
const auto=document.querySelector('#chrome-auto')
const autoControls=document.querySelector('#chrome-auto-controls')
const active=document.querySelector('#active-board')
const connectedCount=document.querySelector('#connected-count')
const workspaceStatus=document.querySelector('#workspace-status')
let current
let autoEnabled=false

function boardTab(){
  return chrome.tabs.query({active:true,currentWindow:true}).then(([tab])=>{
    if(!tab?.id||!tab.url?.startsWith('https://'))return null
    const host=new URL(tab.url).hostname.replace(/^www\./,'')
    const id=Object.keys(boards).find(board=>boards[board].host===host)
    return id?{tab,id,...boards[id]}:null
  })
}
function age(value){
  const minutes=Math.max(0,Math.floor((Date.now()-Number(value||0))/60000))
  return minutes<1?'just now':minutes<60?minutes+' min ago':Math.floor(minutes/60)+' hr ago'
}
function showMessage(text,error=false){
  message.textContent=text||''
  message.classList.toggle('error',Boolean(error))
}
function renderBoard(id,stored){
  const card=document.querySelector(`[data-board="${id}"]`)
  if(!card)return
  const connected=Boolean(stored['waypoint-board-'+id])
  const last=stored['waypoint-last-'+id]
  const pending=stored['waypoint-pair-'+id]
  const label=card.querySelector('.board-message')
  const status=card.querySelector('.board-status')
  const connect=card.querySelector('.board-action')
  const disconnect=card.querySelector('.disconnect')
  card.classList.toggle('connected',connected)
  status.textContent=connected?'CONNECTED':pending?'READY TO LINK':'JOB BOARD'
  label.textContent=connected?(last?.at?'Last refreshed '+age(last.at):'Connected · session saved'):pending?'Finishing connection after sign-in':'Not connected'
  connect.textContent=connected?'Sync':pending?'Retry':'Connect'
  disconnect.hidden=!connected
}
async function showState(){
  current=await boardTab()
  active.hidden=!current
  const keys=Object.keys(boards).flatMap(id=>['waypoint-board-'+id,'waypoint-pair-'+id,'waypoint-auto-'+id,'waypoint-last-'+id])
  const stored=await chrome.storage.local.get(keys)
  let total=0
  for(const id of Object.keys(boards)){
    renderBoard(id,stored)
    if(stored['waypoint-board-'+id])total++
  }
  connectedCount.textContent=total+' / 5'
  workspaceStatus.textContent=current?current.name+' · This Chrome profile':'Connect from a job board tab'
  if(!current)return
  const tokenKey='waypoint-board-'+current.id
  const pairKey='waypoint-pair-'+current.id
  const autoKey='waypoint-auto-'+current.id
  const token=stored[tokenKey]
  const pairing=stored[pairKey]
  info.textContent=current.name+' · This Chrome profile'
  button.textContent=token?'Sync this tab':pairing?'Retry connection':'Connect this tab'
  button.disabled=false
  code.required=!token&&!pairing
  code.placeholder=pairing?'Connection code ready':token?'Already connected':'Choose Connect in Job Point Boards first'
  code.value=pairing||''
  autoControls.hidden=!token
  autoEnabled=Boolean(stored[autoKey])
  auto.textContent=autoEnabled?'Turn off automatic sync':'Enable automatic sync'
  const last=stored['waypoint-last-'+current.id]
  if(last?.message)showMessage(last.message,last.error)
  else if(pairing)showMessage('Connection is ready. Sign in to '+current.name+' here; Job Point Helper will finish linking automatically. Reload this tab if it does not connect.')
  else if(token)showMessage('Connected to '+current.name+'. Sync this tab to import its open jobs.')
  else showMessage('Open Job Point Boards and choose Connect to start.')
}

async function syncCurrent(id){
  const latest=await boardTab()
  if(!latest||latest.tab.id!==current?.tab.id||latest.id!==id)throw Error('Switch to the signed-in '+boards[id].name+' tab and reopen Job Point Helper.')
  const pairKey='waypoint-pair-'+id
  const key='waypoint-board-'+id
  const saved=await chrome.storage.local.get([key,pairKey])
  const token=saved[key]
  const pairing=(code.value||saved[pairKey]||'').replace(/\s+/g,'').toUpperCase()
  if(!pairing&&!token)throw Error('Choose Connect in Job Point Boards first. Job Point will open '+boards[id].name+' in this same tab.')
  if(pairing&&!/^[A-F0-9]{16}$/.test(pairing))throw Error('Enter the 16-character connection code from Job Point Boards.')
  const [result]=await chrome.scripting.executeScript({target:{tabId:latest.tab.id},func:readBoardPage,args:[latest.tab.url]})
  if(!result?.result)throw Error('Could not read this '+boards[id].name+' page. Reload it and try again.')
  const response=await fetch(engineUrl+'/api/chrome/import',{
    method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',signal:AbortSignal.timeout(20000),
    body:JSON.stringify({url:latest.tab.url,code:pairing||'',token:pairing?'':token,snapshot:result.result})
  })
  const outcome=await response.json().catch(()=>({error:'Job Point returned an unreadable response ('+response.status+').'}))
  if(!response.ok)throw Error(outcome.error||'Job Point could not connect this tab ('+response.status+').')
  if(outcome.token){
    await chrome.storage.local.set({[key]:outcome.token})
    await chrome.storage.local.remove(pairKey)
    code.value=''
  }
  await chrome.storage.local.set({['waypoint-last-'+id]:{message:outcome.message||'Board connected.',at:Date.now(),ok:true}})
  await showState()
  return outcome.message||'Board connected.'
}

async function connectBoard(id){
  const origins=['https://'+boards[id].host+'/*','https://www.'+boards[id].host+'/*']
  showMessage('Allow Job Point Helper to read this board’s visible job listings…')
  // Request directly from this popup click so Chrome can grant the optional
  // permission. Once granted, the one-time pairing can finish on the board tab.
  const permissionRequest=chrome.permissions.request({origins})
  if(!await permissionRequest){showMessage('Allow access to '+boards[id].name+' in Chrome to connect it.',true);return}
  const savedAuto=await chrome.storage.local.get(['waypoint-board-'+id,'waypoint-auto-'+id])
  if(savedAuto['waypoint-board-'+id]&&savedAuto['waypoint-auto-'+id]===undefined){
    await chrome.storage.local.set({['waypoint-auto-'+id]:true})
    void chrome.runtime.sendMessage({type:'sync-open-boards'}).catch(()=>{})
  }
  const currentTab=await boardTab()
  if(currentTab?.id===id){
    const saved=await chrome.storage.local.get(['waypoint-board-'+id,'waypoint-pair-'+id])
    if(!saved['waypoint-board-'+id]&&!saved['waypoint-pair-'+id]){
      showMessage('Opening Job Point to prepare a secure connection…')
      await chrome.tabs.update(currentTab.tab.id,{url:appUrl+'?board='+encodeURIComponent(id)+'&start=1'})
      return
    }
    try{showMessage(await syncCurrent(id))}catch(error){
      await chrome.storage.local.set({['waypoint-last-'+id]:{message:error.message,at:Date.now(),ok:false}})
      showMessage(error.message,true)
    }
    return
  }
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  if(!tab?.id)throw Error('Open Job Point in this Chrome profile to connect '+boards[id].name+'.')
  showMessage('Opening Job Point in this tab…')
  await chrome.tabs.update(tab.id,{url:appUrl+'?board='+encodeURIComponent(id)+'&start=1'})
}

document.querySelectorAll('.board-action').forEach(button=>button.addEventListener('click',async()=>{
  const id=button.dataset.action
  button.disabled=true
  showMessage('')
  try{
    const key='waypoint-board-'+id
    const saved=await chrome.storage.local.get(key)
    if(saved[key]){
      const origins=['https://'+boards[id].host+'/*','https://www.'+boards[id].host+'/*']
      if(!await chrome.permissions.contains({origins})&&!await chrome.permissions.request({origins}))throw Error('Allow Job Point Helper to read '+boards[id].name+' listings to sync it.')
      await chrome.storage.local.set({['waypoint-auto-'+id]:true})
      showMessage('Syncing '+boards[id].name+' in a background tab…')
      const outcome=await chrome.runtime.sendMessage({type:'sync-connected-board',board:id})
      if(!outcome?.ok)throw Error(outcome?.error||'Job Point could not sync '+boards[id].name+'.')
      showMessage(outcome.message||boards[id].name+' synced.')
      await showState()
    }else await connectBoard(id)
  }catch(error){showMessage(error.message,true)}
  finally{button.disabled=false}
}))
document.querySelectorAll('.disconnect').forEach(button=>button.addEventListener('click',async()=>{
  const id=button.dataset.action
  const key='waypoint-board-'+id
  const saved=await chrome.storage.local.get(key)
  if(saved[key]){
    try{
      const response=await fetch(engineUrl+'/api/chrome/disconnect',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',signal:AbortSignal.timeout(12000),body:JSON.stringify({board:id,token:saved[key]})})
      const result=await response.json()
      if(!response.ok)throw Error(result.error||'Job Point could not disconnect this board.')
    }catch(error){showMessage(error.message,true);return}
  }
  await chrome.storage.local.remove([key,'waypoint-auto-'+id,'waypoint-pair-'+id])
  await chrome.storage.local.set({['waypoint-last-'+id]:{message:'Disconnected from this Chrome profile.',at:Date.now(),ok:true}})
  await showState()
}))

form.addEventListener('submit',async event=>{
  event.preventDefault()
  if(!current)return
  button.disabled=true
  showMessage('Reading the open tab…')
  try{showMessage(await syncCurrent(current.id))}
  catch(error){
    await chrome.storage.local.set({['waypoint-last-'+current.id]:{message:error.message,at:Date.now(),ok:false}})
    showMessage(error.message,true)
  }
  finally{button.disabled=false;await showState()}
})

auto.addEventListener('click',async()=>{
  if(!current)return
  const id=current.id
  const domain=boards[id].host
  const origins=['https://'+domain+'/*','https://www.'+domain+'/*']
  auto.disabled=true
  try{
    if(autoEnabled){
      // Keep Chrome's permission. Applying to this board needs it as well.
      await chrome.storage.local.set({['waypoint-auto-'+id]:false})
      autoEnabled=false
      showMessage('Automatic sync is off. '+boards[id].name+' stays connected, so you can still apply.')
    }else if(await chrome.permissions.request({origins})){
      await chrome.storage.local.set({['waypoint-auto-'+id]:true})
      autoEnabled=true
      showMessage('Automatic sync is on for '+boards[id].name+' tabs in this Chrome profile.')
      void chrome.runtime.sendMessage({type:'sync-open-boards'}).catch(()=>{})
    }else showMessage('You can keep using Connect this tab to sync manually.')
  }catch(error){showMessage(error.message,true)}
  finally{auto.disabled=false;auto.textContent=autoEnabled?'Turn off automatic sync':'Enable automatic sync'}
})

document.querySelector('#open-dashboard').addEventListener('click',async event=>{
  event.preventDefault()
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
  if(tab?.id)await chrome.tabs.update(tab.id,{url:appUrl})
})

showState().catch(error=>showMessage(error.message,true))
