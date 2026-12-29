// Passes messages between the Job Point page and the Helper's worker. After the
// Helper reloads itself it adds a fresh copy to open pages, and the old copy
// must stay silent so that only one of them answers.
if(!globalThis.waypointBridge){
  globalThis.waypointBridge=true
  const appOrigins=['http://localhost:4317','http://127.0.0.1:4317']
  const listen=event=>{
    if(event.source!==window||event.origin!==location.origin||event.data?.source!=='waypoint')return
    if(!chrome.runtime?.id){window.removeEventListener('message',listen);return}
    const {type,nonce,board,code,packet}=event.data
    if(type==='WAYPOINT_HELPER_PING'){
      window.postMessage({source:'waypoint-helper',type:'READY',nonce,version:chrome.runtime.getManifest().version,protocol:2},location.origin)
      return
    }
    if(type==='SET_SEARCH_ROLES'&&appOrigins.includes(location.origin)&&typeof event.data.roles==='string'){
      const {roles,years}=event.data
      chrome.storage.local.set({searchRoles:roles.slice(0,400),...(typeof years==='string'?{searchYears:years.slice(0,6)}:{})})
      return
    }
    if(!['CONNECT_BOARD','OPEN_BOARD','BOARD_STATUS','SYNC_BOARD','SYNC_ALL_BOARDS','SYNC_APPLIED','AUTO_APPLY','CHECK_APPLICATION','LOCAL_MODEL'].includes(type)||!appOrigins.includes(location.origin))return
    const kind={CONNECT_BOARD:'waypoint-connect-board',OPEN_BOARD:'waypoint-open-board',BOARD_STATUS:'waypoint-board-status',SYNC_BOARD:'waypoint-sync-board',SYNC_ALL_BOARDS:'waypoint-sync-all-boards',SYNC_APPLIED:'waypoint-sync-applied',AUTO_APPLY:'waypoint-auto-apply',CHECK_APPLICATION:'waypoint-check-application',LOCAL_MODEL:'waypoint-local-model'}[type]
    const answer=response=>window.postMessage({source:'waypoint-helper',type:type==='AUTO_APPLY'?'AUTO_APPLY_RESULT':'CONNECT_RESULT',nonce,...response},location.origin)
    try{
      chrome.runtime.sendMessage({type:kind,board,code,packet,nonce,request:type==='LOCAL_MODEL'?event.data.request:undefined,roles:type==='SYNC_ALL_BOARDS'?event.data.roles:undefined,all:type==='SYNC_APPLIED'?event.data.all:undefined},response=>{
        const failure=chrome.runtime.lastError?.message
        // "Receiving end does not exist" means that the worker never got this.
        answer(response||{ok:false,error:failure||'Job Point Helper did not respond.',...(/receiving end does not exist/i.test(failure||'')?{clicked:false}:{})})
      })
    }catch(error){
      answer({ok:false,error:error?.message||'Job Point Helper could not reach its background worker.',clicked:false})
    }
  }
  window.addEventListener('message',listen)
  window.postMessage({source:'waypoint-helper',type:'READY'},location.origin)
  // An opened Job Point page is a good moment to look for a new version.
  chrome.runtime.sendMessage({type:'waypoint-page-opened'},()=>void chrome.runtime.lastError)
  // Back from a job board: the Helper looks whether you applied there, and the
  // page then shows the new status.
  const shown=()=>{
    if(document.visibilityState!=='visible'||!appOrigins.includes(location.origin)||!chrome.runtime?.id)return
    chrome.runtime.sendMessage({type:'waypoint-page-shown'},answer=>{
      void chrome.runtime.lastError
      const results=(answer?.results||[]).filter(result=>result.changed)
      if(results.length)window.postMessage({source:'waypoint-helper',type:'APPLICATIONS_CHANGED',results},location.origin)
    })
  }
  document.addEventListener('visibilitychange',shown)
  window.addEventListener('pageshow',event=>{if(event.persisted)shown()})
  shown()
}
