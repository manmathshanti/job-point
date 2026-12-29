// "Get new jobs" checks every connected board, every remote board and the
// company pages, and then says what each of them brought.
import React,{useState} from 'react'
import { RefreshCw, X } from 'lucide-react'
import { openBoards } from '../shared/open-boards.mjs'
import { helperMessage, linkedElsewhere, notePause } from './board-status'
import { age, amount, clock, IconButton } from './ui'

const jobsText=count=>amount(count)+(count===1?' job':' jobs')
// What the open boards and the company pages brought, compared with before.
function listRows(data,results){
  const before=new Map((data.lastSync?.results||[]).map(result=>[result.id,result.date]))
  const isNew=result=>result.date!==before.get(result.id),rows=[]
  let pages=0,pageNew=0
  for(const source of data.sources){
    const result=results.find(item=>item.id===source.id),board=openBoards[source.type]
    if(!result)continue
    if(!board){pages++;pageNew+=isNew(result)?result.added||0:0;continue}
    rows.push({name:board.name,...(result.error?{error:board.name+' did not answer. Job Point tries again by itself.'}:
      isNew(result)?{ok:true,added:result.added||0,found:result.total||0,relevant:result.count}:
      {ok:true,text:jobsText(result.count||0),note:'Checked '+age(result.date).toLowerCase()+(board.atMost?'. It allows one check an hour, so the next one is at '+clock(Date.parse(result.date)+board.atMost*60000):'')})})
  }
  if(pages)rows.push({name:'Company pages',ok:true,text:amount(pageNew)+' new'})
  return rows
}
export function useGetJobs({data,run,toast},isConnected){
  const [step,setStep]=useState(''),[report,setReport]=useState(null)
  async function getJobs(){
    if(step)return
    setReport(null)
    try{
      const linked=data.boards.filter(board=>board.connectionMode==='chrome-profile'&&board.status==='connected')
      if(linked.length){
        setStep('Checking your accounts…')
        const result=await helperMessage('SYNC_ALL_BOARDS',{roles:data.profile.roles||data.profile.title||''},165000)
        setReport(linked.map(board=>{
          if(linkedElsewhere(board.id))return {name:board.name,error:'This Chrome brings '+board.name+' to another Job Point account. Connect it again in Boards.'}
          const row=result?.results?.find(row=>row.board===board.id)
          const paused=notePause(board,row)
          return {name:board.name,...(row||{error:result?.results&&!isConnected(board)?'Not connected in this Chrome profile. Connect it from the Job Point Helper icon.':'Helper did not respond for this board. Check its connection in Boards.'}),...(paused&&!row.ok?{error:paused,wait:true}:{})}
        }))
      }
      setStep('Checking remote boards…')
      const refreshed=await run('refresh','/refresh','POST',{connected:true,asked:true})
      if(refreshed){
        toast(amount(refreshed.recent)+' recent jobs in your list')
        setReport(rows=>[...(rows||[]),...listRows(data,refreshed.results||[])])
      }
    }finally{setStep('')}
  }
  const wait=step&&<p className="sync-wait" role="status"><RefreshCw size={18}/>Job Point reads your accounts first, then the remote boards and company pages. This takes a few minutes, and you can look around meanwhile.</p>
  return {step,getJobs,report:(step||report?.length>0)&&<section className="card sync-report" aria-label="Board refresh results" role="status"><header className="section-head"><h2>{step||'What your boards returned'}</h2>{!step&&<IconButton label="Dismiss results" icon={X} onClick={()=>setReport(null)}/>}</header>{wait}
    {report&&<ul>{report.map(row=><li key={row.name} className={row.ok?'':row.wait?'waiting':'problem'}><strong>{row.name}</strong><span>{row.text||(row.ok?amount(row.added)+' new of '+amount(row.found)+' read':row.error)}</span>{row.ok&&!row.text&&Number.isFinite(row.relevant)&&<small>{amount(row.relevant)} fit your profile</small>}{row.note&&<small>{row.note}</small>}{row.warning&&<small>{row.warning}</small>}</li>)}</ul>}</section>}
}
