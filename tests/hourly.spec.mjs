// Every job list is read once an hour, also on a server that sleeps.
import { test, expect } from '@playwright/test'
import { openBoards } from '../shared/open-boards.mjs'
import { nextListCheck } from '../server/hourly.mjs'

const minute=60000,at=Date.UTC(2026,11,23,5,20)
const state=(ages,settings={})=>({settings,sources:ages.map((_,index)=>({id:'list-'+index,enabled:true})),
  lastSync:{results:ages.map((age,index)=>({id:'list-'+index,date:new Date(at-age*minute).toISOString()}))}})

test('the lists are read together once an hour, and never at the full hour',()=>{
  expect(Object.values(openBoards).map(board=>board.every)).toEqual(Array(7).fill(60))
  // Older than an hour: soon, after the boards have sent their own jobs.
  expect(nextListCheck(state([75,90]),at)).toBe(45000)
  // One turns an hour old in four minutes. Wait for it instead of skipping it for an hour.
  expect(nextListCheck(state([75,56]),at)).toBe(4*minute)
  // Checked a short time ago, or switched off.
  expect(nextListCheck(state([20,30]),at)).toBeNull()
  expect(nextListCheck(state([75]),at)).not.toBeNull()
  expect(nextListCheck(state([75],{hourlyLists:false}),at)).toBeNull()
  const off=state([75]);off.sources[0].enabled=false
  expect(nextListCheck(off,at)).toBeNull()
  // A list that was never read counts as due.
  expect(nextListCheck({settings:{},sources:[{id:'new',enabled:true}],lastSync:null},at)).toBe(45000)
  for(const clock of [58.5,59.5,0,1]){
    const start=Date.UTC(2026,11,23,6,0)+clock*minute,old={settings:{},sources:[{id:'new',enabled:true}],lastSync:null}
    const when=new Date(start+nextListCheck(old,start))
    expect(when.getUTCMinutes()+when.getUTCSeconds()/60).toBeGreaterThanOrEqual(2)
    expect(when.getUTCMinutes()).toBeLessThan(5)
  }
})
test('a list that answers only in part keeps the jobs it had',async()=>{
  const {change,read}=await import('../server/store.mjs'),{refresh}=await import('../server/jobs.mjs')
  const original=structuredClone(read()),realFetch=globalThis.fetch
  const job=(id,title)=>({id,jobTitle:title,companyName:'Company '+id,jobGeo:'Anywhere',url:'https://jobicy.com/jobs/'+id,jobDescription:'Build agents with Python.',pubDate:new Date(Date.now()-86400000).toISOString()})
  let broken=false,gone=false
  globalThis.fetch=async address=>{
    const query=new URL(address).search
    if(query.includes('industry=data-science'))return Response.json({jobs:[job(1,'AI Engineer')]})
    if(broken)return new Response('',{status:503})
    return Response.json({jobs:query.includes('geo=anywhere')&&!gone?[job(2,'Generative AI Engineer')]:[]})
  }
  const names=()=>read().jobs.filter(item=>!item.sample&&!item.archived).map(item=>item.company).sort()
  const again=async()=>{change(state=>{state.lastSync.results[0].date=new Date(0).toISOString()});return refresh()}
  try{
    change(state=>{
      Object.assign(state.profile,{demo:false,roles:'AI Engineer, Generative AI Engineer',skills:'Python',experience:'2',locations:'Remote'})
      Object.assign(state,{sources:[{id:'jobicy:x',type:'Jobicy',slug:'x',company:'Jobicy',enabled:true}],jobs:[],applications:[],saved:[],resumes:[],lastSync:null})
    })
    await refresh()
    expect(names()).toEqual(['Company 1','Company 2'])
    broken=true;await again()
    expect(names()).toEqual(['Company 1','Company 2'])
    broken=false;gone=true;await again()
    expect(names()).toEqual(['Company 1'])
  }finally{
    globalThis.fetch=realFetch
    change(state=>{for(const key of Object.keys(state))delete state[key];Object.assign(state,original)})
  }
})

test('Get new jobs reads every remote board again at once, and keeps to Jobicy’s one check an hour',async()=>{
  const {change,read}=await import('../server/store.mjs'),{refresh}=await import('../server/jobs.mjs')
  const original=structuredClone(read()),realFetch=globalThis.fetch,asked=[]
  const hosts={Himalayas:'himalayas.app',WeWorkRemotely:'weworkremotely.com',RemoteOK:'remoteok.com',Jobicy:'jobicy.com',RealWork:'www.realworkfromanywhere.com',HackerNews:'hn.algolia.com',Greenhouse:'boards-api.greenhouse.io'}
  let hold
  globalThis.fetch=async address=>{
    asked.push(new URL(address).hostname)
    if(hold)await hold
    return new Response('{"jobs":[],"hits":[]}',{headers:{'Content-Type':'application/json'}})
  }
  const seen=()=>{const list=[...new Set(asked)];asked.length=0;return Object.keys(hosts).filter(type=>list.some(host=>host===hosts[type]))}
  // Every list was read well, this many minutes ago.
  const age=minutes=>change(state=>{for(const result of state.lastSync.results){delete result.error;result.date=new Date(Date.now()-minutes*minute).toISOString()}})
  try{
    change(state=>{
      Object.assign(state.profile,{demo:false,roles:'AI Engineer',skills:'Python',experience:'2',locations:'Remote'})
      Object.assign(state,{sources:Object.keys(hosts).map(type=>({id:type.toLowerCase()+':x',type,slug:'x',company:type,enabled:true})),jobs:[],applications:[],saved:[],resumes:[],lastSync:null})
    })
    await refresh()
    expect(seen()).toEqual(Object.keys(hosts))
    age(20);await refresh()
    expect(seen()).toEqual(['Greenhouse'])
    age(20);await refresh({asked:true})
    expect(seen()).toEqual(Object.keys(hosts).filter(type=>type!=='Jobicy'))
    // A second click right after it has nothing new to read.
    age(2);await refresh({asked:true})
    expect(seen()).toEqual([])
    age(61);await refresh({asked:true})
    expect(seen()).toEqual(Object.keys(hosts))
    // Boards that failed are tried again soon. For Jobicy a failed check counts too.
    age(20);change(state=>{for(const result of state.lastSync.results)result.error='HTTP 503'})
    await refresh()
    expect(seen()).toEqual(Object.keys(hosts).filter(type=>type!=='Jobicy'))
    // A click during the hourly check is not swallowed by it. The boards go first.
    let release;hold=new Promise(resolve=>{release=resolve})
    age(20);const hourly=refresh(),click=refresh({asked:true})
    expect(click).not.toBe(hourly)
    expect(refresh({asked:true})).toBe(click)
    release();await hourly
    expect(asked).toEqual([hosts.Greenhouse])
    await click
    expect(asked[1]).not.toBe(hosts.Greenhouse)
    expect(seen()).toEqual(Object.keys(hosts).filter(type=>type!=='Jobicy'))
  }finally{
    globalThis.fetch=realFetch
    change(state=>{for(const key of Object.keys(state))delete state[key];Object.assign(state,original)})
  }
})
