// Chrome reads the files of this unpacked extension again only after a reload.
// The Helper compares the version in its own folder with the one that is
// running, and reloads itself when they differ and nothing is in progress.
const site=['http://localhost:4317/*','http://127.0.0.1:4317/*']
const triedKey='waypoint-reloaded-for'

export async function reloadWhenUpdated(idle){
  const running=chrome.runtime.getManifest().version
  const folder=await fetch(chrome.runtime.getURL('manifest.json'),{cache:'no-store'}).then(response=>response.json()).catch(()=>null)
  const saved=await chrome.storage.local.get(triedKey)
  if(!folder?.version||folder.version===running){
    if(saved[triedKey])await chrome.storage.local.remove(triedKey)
    return false
  }
  // Try each version once, so that a damaged one can never cause a loop.
  if(saved[triedKey]===folder.version||!idle())return false
  await chrome.storage.local.set({[triedKey]:folder.version})
  if(!idle()){await chrome.storage.local.remove(triedKey);return false}
  chrome.runtime.reload()
  return true
}

// Open Job Point pages lose their link to the Helper when it reloads. Give them
// a new one, so that nobody has to reload the page. Helpers before 2.4.0 leave
// a listener behind that would answer first with an error, so reload once then.
export async function reconnectPages({previousVersion}={}){
  const [major,minor]=String(previousVersion||'').split('.').map(Number)
  const old=Boolean(previousVersion)&&(major<2||major===2&&minor<4)
  for(const tab of await chrome.tabs.query({url:site}).catch(()=>[])){
    if(old)await chrome.tabs.reload(tab.id).catch(()=>{})
    else await chrome.scripting.executeScript({target:{tabId:tab.id},files:['waypoint-bridge.js']}).catch(()=>{})
  }
}
