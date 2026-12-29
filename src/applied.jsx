// Applications made outside Job Point: on a board by hand, or on an employer's
// own website.
import React,{useState} from 'react'
import { ArrowUpRight, Building2, Check, SearchCheck } from 'lucide-react'
import { helperMessage } from './board-status'
import { listed } from './progress'
import { age, api, Button, Logo } from './ui'

const says=result=>{
  const parts=[
    result.added+result.updated>0&&(result.added+result.updated)+' recorded as sent',
    result.external>0&&result.external+' to finish on the employer’s website',
    result.asked>0&&result.asked+' to confirm'
  ].filter(Boolean)
  return parts.length?result.name+': '+listed(parts):''
}
export const appliedSummary=results=>(results||[]).map(says).filter(Boolean).join('. ')

// "Apply on site" leaves Job Point, so remember that it was used and ask later.
export function ApplyOnSite({job,reload,className='button primary',children='Apply on site'}){
  const remember=()=>{void api('/applications/opened','POST',{jobId:job.id}).then(()=>reload?.()).catch(()=>{})}
  return <a className={className} href={job.url} target="_blank" rel="noreferrer" onClick={remember} onAuxClick={remember}>{children} <ArrowUpRight size={17}/></a>
}

// Ask every board for its list of applied jobs.
export function FindApplied({reload,toast,helper}){
  const [busy,setBusy]=useState(false)
  if(!helper.installed)return null
  async function find(){
    setBusy(true)
    try{
      const answer=await helperMessage('SYNC_APPLIED',{all:true},200000)
      const results=answer?.results
      if(!results?.length){toast(answer?.error||'Job Point Helper did not answer. Connect a job board first, then try again.',true);return}
      await reload()
      const failed=results.filter(result=>!result.ok),summary=appliedSummary(results)
      toast([summary||(failed.length<results.length?'Nothing new. Job Point already shows the applications on '+listed(results.filter(result=>result.ok).map(result=>result.name))+'.':''),...failed.map(result=>result.name+': '+result.error)].filter(Boolean).join('. ').replace(/\.\./g,'.'),failed.length===results.length)
    }catch(error){toast(error.message,true)}
    finally{setBusy(false)}
  }
  return <Button icon={SearchCheck} loading={busy} onClick={find}>{busy?'Reading your boards…':'Find jobs I applied to'}</Button>
}

// Only you know whether you finished a form on an employer's website.
export function DidYouApply({visits,run,pending}){
  const [all,setAll]=useState(false)
  if(!visits.length)return null
  return <section className="card did-you" aria-labelledby="did-you-apply">
    <header><span className="callout-icon"><Building2 size={20}/></span><div><h2 id="did-you-apply">Did you apply to {visits.length===1?'this job':'these jobs'}?</h2><p>You opened {visits.length===1?'it':'them'} on the employer’s own website, so Job Point cannot see if you finished.</p></div></header>
    <ul>{(all?visits:visits.slice(0,4)).map(visit=><li key={visit.key}><Logo company={visit.company}/><div><strong>{visit.title}</strong><small>{visit.company}{visit.source?', from '+visit.source:''} · {age(visit.at).toLowerCase()}</small></div>
      <div className="button-row"><Button tone="primary" icon={Check} loading={pending==='applied-'+visit.key} aria-label={'Yes, I applied to '+visit.title} onClick={()=>run('applied-'+visit.key,'/applications/applied','POST',{visit:visit.key},'Saved as sent')}>Yes, I applied</Button><Button loading={pending==='not-'+visit.key} aria-label={'No, I did not apply to '+visit.title} onClick={()=>run('not-'+visit.key,'/applications/not-applied','POST',{visit:visit.key},'Okay, not counted')}>No</Button></div></li>)}</ul>
    {visits.length>4&&<footer><button className="text-button" onClick={()=>setAll(!all)}>{all?'Show fewer':'Show all '+visits.length}</button>
      <Button loading={pending==='not-all'} onClick={()=>run('not-all','/applications/not-applied','POST',{visits:visits.map(visit=>visit.key)},'Okay, none of these are counted')}>No to all {visits.length}</Button></footer>}
  </section>
}
