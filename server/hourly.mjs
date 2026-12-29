import { read } from './store.mjs'
import { refresh } from './jobs.mjs'
import { person } from './person.mjs'

const minute=60000,hour=60*minute
// When to read the job lists next, in milliseconds from now, or null when none
// of them is due soon. Lists are read together, so wait for the last one that
// turns an hour old within ten minutes. Boards such as Jobicy ask for at most
// one check an hour, and not at the full hour, when everybody else asks.
export function nextListCheck(state,at=Date.now(),quiet=45000){
  if(state.settings.hourlyLists===false)return null
  const last=new Map((state.lastSync?.results||[]).map(result=>[result.id,Date.parse(result.date||'')||0]))
  const waits=state.sources.filter(source=>source.enabled).map(source=>Math.max(0,(last.get(source.id)||0)+hour-at)).filter(wait=>wait<=10*minute)
  if(!waits.length)return null
  const wait=Math.max(quiet,...waits),clock=(at+wait)%hour
  return wait+(clock<2*minute?2*minute-clock:clock>58*minute?hour-clock+2*minute:0)
}
// The free server sleeps when nobody uses it and has no clock of its own. The
// Helper wakes it every hour with the boards' jobs, and an open Job Point page
// keeps it awake, so both of them call this.
const plans=new Map()
export function planListCheck({after=false}={}){
  if(process.env.WAYPOINT_HOURLY_LISTS==='0')return
  const id=person(),plan=plans.get(id)||{looked:0,planned:0}
  if(plan.timer&&!after||!after&&Date.now()-plan.looked<minute)return
  plans.set(id,plan)
  plan.looked=Date.now()
  const wait=nextListCheck(read())
  if(wait===null)return
  // While the boards still send their jobs, give the small server a rest first.
  if(plan.timer&&Date.now()+wait<=plan.planned)return
  clearTimeout(plan.timer)
  plan.planned=Date.now()+wait
  plan.timer=setTimeout(()=>{plan.timer=undefined;refresh().catch(error=>console.error(error.message))},wait)
  plan.timer.unref()
}
