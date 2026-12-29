import { useCallback,useEffect,useMemo,useState } from 'react'

// The online Job Point and one on your own computer both work with the Helper.
export const usesHelper=data=>Boolean(data.cloud||data.localHelper)
export function helperMessage(type,payload={},timeout=1800){
  const nonce=crypto.randomUUID()
  return new Promise(resolve=>{
    const done=event=>{
      if(event.source!==window||event.origin!==location.origin||event.data?.source!=='waypoint-helper'||event.data?.nonce!==nonce)return
      clearTimeout(timer);window.removeEventListener('message',done);resolve(event.data)
    }
    const timer=setTimeout(()=>{window.removeEventListener('message',done);resolve(null)},timeout)
    window.addEventListener('message',done)
    window.postMessage({source:'waypoint',type,nonce,...payload},location.origin)
  })
}

// The Helper leaves a board that refuses this Chrome alone for some hours, and
// names the time it will try again. The board's card shows that until then.
const pauses=()=>{try{return JSON.parse(localStorage.getItem('waypoint-board-pauses'))||{}}catch{return {}}}
export const pausedBoard=board=>{
  const pause=pauses()[board.id]
  return pause?.until>Date.now()?board.name+' is not letting Job Point in right now. Job Point tries again after '+pause.time+'. The jobs you have from it stay.':''
}
export function notePause(board,result){
  const [,time,hour,minute,half]=/refusing this Chrome.* until ((\d{1,2})[:.](\d{2})\s*([ap]\.?m)?\.?)$/i.exec(result?.error||result?.warning||'')||[]
  if(!time&&!result?.ok)return ''
  const all=pauses()
  delete all[board.id]
  if(time){
    const until=new Date()
    until.setHours(half?Number(hour)%12+(/p/i.test(half)?12:0):Number(hour),Number(minute),0,0)
    if(until<=Date.now())until.setDate(until.getDate()+1)
    all[board.id]={until:until.getTime(),time:time.replace(/\.$/,'')}
  }
  try{localStorage.setItem('waypoint-board-pauses',JSON.stringify(all))}catch{}
  return pausedBoard(board)
}

// The Helper in one Chrome brings a board to one Job Point account. When several
// people sign in here, remember who connected it last, so that nobody sees a
// board as theirs while its jobs go to somebody else.
const peopleKey='waypoint-board-people'
const here=()=>localStorage.getItem('waypoint-person')||'owner'
const boardPeople=()=>{try{return JSON.parse(localStorage.getItem(peopleKey))||{}}catch{return {}}}
export const linkedElsewhere=(id,unknown=false)=>{const who=boardPeople()[id];return who?who!==here():unknown}
export function noteLink(id){try{localStorage.setItem(peopleKey,JSON.stringify({...boardPeople(),[id]:here()}))}catch{}}

export function isBoardConnected(board,{cloud,installed,links}){
  if(cloud&&board.connectionMode==='chrome-profile')return Boolean(installed&&board.status==='connected'&&links?.[board.id]===true)
  return board.status==='connected'
}

export function useBoardStatus(data){
  const ids=useMemo(()=>data.boards.map(board=>board.id).join(','),[data.boards])
  const cloud=usesHelper(data)
  const [helper,setHelper]=useState({checking:cloud,installed:false,links:{}})
  const refresh=useCallback(async()=>{
    if(!cloud){setHelper({checking:false,installed:false,links:{}});return}
    const ping=await helperMessage('WAYPOINT_HELPER_PING',{},1200)
    if(ping?.type!=='READY'){
      setHelper({checking:false,installed:false,links:{}})
      return
    }
    const links=await Promise.all(ids.split(',').filter(Boolean).map(async id=>{
      const result=await helperMessage('BOARD_STATUS',{board:id},1400)
      return [id,result?.ok===true&&result.connected===true&&!result.permissionRequired&&!linkedElsewhere(id)]
    }))
    setHelper({checking:false,installed:true,version:ping.version,protocol:ping.protocol,links:Object.fromEntries(links)})
  },[cloud,ids])
  useEffect(()=>{
    let alive=true
    const check=async()=>{
      if(!alive)return
      await refresh()
    }
    const onReady=event=>{
      if(event.source===window&&event.origin===location.origin&&event.data?.source==='waypoint-helper'&&event.data.type==='READY'&&!event.data.nonce)void check()
    }
    window.addEventListener('message',onReady)
    window.addEventListener('focus',check)
    void check()
    const timer=setInterval(check,15000)
    return()=>{alive=false;clearInterval(timer);window.removeEventListener('message',onReady);window.removeEventListener('focus',check)}
  },[refresh])
  const roles=data.profile?.roles||data.profile?.title||''
  const years=String(data.profile?.experience??'')
  useEffect(()=>{
    if(cloud&&helper.protocol>=2)window.postMessage({source:'waypoint',type:'SET_SEARCH_ROLES',roles,years},location.origin)
  },[cloud,helper.protocol,roles,years])
  const isConnected=useCallback(board=>isBoardConnected(board,{cloud,...helper}),[cloud,helper])
  const count=useMemo(()=>data.boards.filter(isConnected).length,[data.boards,isConnected])
  return {helper,isConnected,count,refresh}
}
