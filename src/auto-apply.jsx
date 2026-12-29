import React,{useState} from 'react'
import { Send, TriangleAlert } from 'lucide-react'
import { usesHelper } from './board-status'
import { listed } from './progress'
import { Button, clock, Field, Hint, Modal, Rows } from './ui'
import { autoLimits, autoMinimums, autoPlan, autoSettings, isRemote } from '../shared/auto-apply.mjs'

const jobs=count=>count+(count===1?' job':' jobs')
function whatNext(plan,applying,problem){
  if(applying)return 'Job Point is applying to a job right now.'
  if(problem)return problem
  const [next]=plan.jobs
  return plan.reason==='profile'?'Add your name and email to your profile first.':
    plan.reason==='boards'?'Connect a job board first.':
    plan.reason==='limit'?'The limit is reached. It continues at '+clock(plan.at)+'.':
    plan.reason==='tries'?'It opened enough jobs for one day. It continues at '+clock(plan.at)+'.':
    plan.reason==='none'?'No new job fits right now. Job Point keeps looking.':
    'Next: '+next.title+(next.company?' at '+next.company:'')+(isRemote(next)?' (remote)':'')+(plan.at>Date.now()+60000?', at '+clock(plan.at):'')+'.'+(plan.jobs.length>1?' '+jobs(plan.jobs.length-1)+' after that.':'')
}
export function AutoApply({data,run,pending,applying,auto}){
  const saved=autoSettings(data.settings)
  const [asking,setAsking]=useState(false),[limit,setLimit]=useState(saved.limit),[minimum,setMinimum]=useState(saved.minimum),[agreed,setAgreed]=useState(false)
  if(!usesHelper(data)&&!data.jobs.some(job=>job.helperApply)&&!saved.on)return null
  const plan=autoPlan(data),busy=pending==='auto-apply'
  async function turnOn(event){
    event.preventDefault()
    if(await run('auto-apply','/settings','PATCH',{autoApply:{on:true,approved:true,limit,minimum}},'Auto-apply is on'))setAsking(false)
  }
  return <section className="card" aria-labelledby="home-auto">
    <header className="section-head"><h2 id="home-auto">Auto-apply</h2><small className={'auto-state'+(plan.on?' on':'')}>{plan.on?'On':'Off'}</small></header>
    {plan.on?<><p><strong>{plan.sent} of {plan.limit}</strong> sent in the last 24 hours</p><p className="quiet" role="status">{whatNext(plan,applying?.auto,auto?.problem)}</p>
      {plan.paused.length>0&&<Hint>{listed(plan.paused)} {plan.paused.length===1?'has':'have'} a problem, so auto-apply leaves {plan.paused.length===1?'it':'them'} alone for a day. Look under Applications.</Hint>}
      <Button loading={busy} onClick={()=>run('auto-apply','/settings','PATCH',{autoApply:{on:false}},'Auto-apply is off')}>Turn off</Button></>:
      <><p className="quiet">Job Point can apply to new strong matches by itself, remote jobs first.</p><Button icon={Send} onClick={()=>{setAgreed(false);setAsking(true)}}>Set up auto-apply</Button></>}
    {asking&&<Modal title="Turn on auto-apply?" close={()=>setAsking(false)}><form className="stack" onSubmit={turnOn}>
      <p>Job Point then sends real applications from your own job board accounts, <strong>without asking you about each job</strong>.</p>
      <ul className="auto-rules"><li>Only jobs posted in the last 48 hours, remote ones first and then the newest</li><li>Only for your roles and places, on the boards you connected</li><li>Not if the job lists less pay than you want. Many jobs list no pay, and those are included</li><li>If an employer asks something that you have not answered yet, nothing is sent and the question waits for you</li><li>It works while Job Point and Chrome are open</li></ul>
      <Rows><Field label="Most applications in 24 hours" as="select" value={limit} onChange={event=>setLimit(Number(event.target.value))}>{autoLimits.map(value=><option key={value}>{value}</option>)}</Field>
        <Field label="Lowest match" as="select" value={minimum} onChange={event=>setMinimum(Number(event.target.value))}>{autoMinimums.map(value=><option key={value} value={value}>{value}%</option>)}</Field></Rows>
      <p className="hint"><TriangleAlert size={15}/><span>Some job boards do not allow automatic applications and may limit or close your account. Read their rules first.</span></p>
      <label className="check"><input type="checkbox" checked={agreed} onChange={event=>setAgreed(event.target.checked)}/> I checked my profile, and Job Point may apply for me</label>
      <div className="button-row"><Button type="button" onClick={()=>setAsking(false)}>Not now</Button><Button type="submit" tone="primary" disabled={!agreed} loading={busy}>Turn on auto-apply</Button></div>
    </form></Modal>}
  </section>
}
