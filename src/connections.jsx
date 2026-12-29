import React,{useEffect,useRef,useState} from 'react'
import { RemoteBrowser } from './remote-browser'
import { ArrowLeft, ArrowRight, ArrowUpRight, BriefcaseBusiness, Building2, Check, CheckCircle2, Copy, Download, Link2, Plus, Puzzle, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { age, amount, Button, Modal, Notice } from './ui'
import { BoardMark } from './board-mark'
import { useGetJobs } from './get-jobs'
import { helperMessage,linkedElsewhere,noteLink,notePause,pausedBoard,useBoardStatus,usesHelper } from './board-status'
import { helperNeed, isNew } from './progress'
import { CompanyPages, openLists, SearchElsewhere } from './sources'
import { helperDownload,helperVersion } from '../shared/helper-version.mjs'

const kinds={naukri:'Jobs in every industry',foundit:'Jobs across India',instahyre:'Startups and technology',hirist:'Engineering and technology',iimjobs:'Management and leadership'}

export function Connections(props){
  return props.data.boardConnectionMethod==='profile-links'?<ProfileConnections {...props}/>:<ManagedConnections {...props}/>
}
function BackLink({place,go}){
  const app=place.query.application
  return app?<button className="back-link" onClick={()=>go('applications',{id:app})}><ArrowLeft size={18}/>Back to application</button>:null
}

const openJobs=data=>data.jobs.filter(job=>!job.sample&&!job.archived)
const jumpTo=id=>document.getElementById(id)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})
const seeJobs=(go,source)=>go('discover',{source,role:'all',age:'all'})
// The whole board list at a glance. Each tile leads to its card.
function BoardWall({data,lists,isConnected,update}){
  const jobs=openJobs(data),fits=jobs.filter(job=>job.match.score>=75&&job.match.relevant!==false).length
  const connected=data.boards.filter(isConnected),on=lists.boards.filter(board=>board.on)
  const tiles=[...data.boards.map(board=>({id:board.id,name:board.name,on:isConnected(board),jobs:jobs.filter(job=>job.source===board.name).length})),
    ...lists.boards.map(board=>({id:board.type,name:board.name,on:board.on,jobs:board.jobs})),...(lists.pages.length?[{id:'pages',name:'Companies',on:true,jobs:lists.pageJobs}]:[])]
  const working=connected.length+on.length
  return <section className="hero board-wall" aria-labelledby="boards-title">
    <div className="board-wall-head"><div><h1 id="boards-title">Job boards</h1><p><strong>{working} {working===1?'board':'boards'}</strong>{lists.pages.length>0&&<> and <strong>{lists.pages.length} company pages</strong></>} are bringing you jobs{data.lastSync?.date?', checked '+age(data.lastSync.date).toLowerCase():''}.</p></div>
      <Button icon={RefreshCw} loading={!!update.step} onClick={update.getJobs}>{update.step||'Get new jobs'}</Button></div>
    <ul>{tiles.map(tile=><li key={tile.id}><button className={tile.on?'on':''} onClick={()=>jumpTo(tile.id==='pages'?'companies':'board-'+tile.id)} aria-label={tile.name+', '+(tile.on?tile.jobs+(tile.jobs===1?' job':' jobs'):'off')}>{tile.id==='pages'?<span className="board-mark"><Building2 size={18}/></span>:<BoardMark id={tile.id}/>}<span><strong>{tile.name.replace(' From Anywhere','')}</strong><small>{tile.on?amount(tile.jobs)+(tile.jobs===1?' job':' jobs'):'Off'}</small></span></button></li>)}</ul>
    <dl><div><dt>Open jobs</dt><dd>{amount(jobs.length)}</dd></div><div><dt>Fit you well</dt><dd>{amount(fits)}</dd></div><div><dt>Remote abroad</dt><dd>{amount(jobs.filter(job=>['world','us','gulf'].includes(job.reach)&&job.match.relevant!==false).length)}</dd></div><div><dt>Freelance</dt><dd>{amount(jobs.filter(job=>job.freelance&&job.match.relevant!==false).length)}</dd></div></dl>
  </section>
}
const checked=(date,added)=>(date?'Checked '+age(date).toLowerCase():'Not checked yet')+(date&&Number(added)>0?' · '+amount(Number(added))+' new':'')
// The boards that need no account look and work like the others.
function OpenBoards({data,lists,go,run,pending}){
  // The switch moves at once. The answer can take a moment.
  const [chosen,setChosen]=useState({}),isOn=id=>chosen[id]??data.settings[id+'Remote']!==false
  async function choose(id,name,on){
    setChosen({[id]:on})
    const saved=await run(id,'/settings','PATCH',{[id+'Remote']:on},on?'Looking for '+name+' remote jobs…':name+'-only jobs are hidden')
    setChosen({})
    if(saved&&on)await run(id,'/refresh','POST',{},name+' remote jobs are on')
  }
  const abroad=[['us','US','Include remote jobs meant for people in the US','They get their own tab. Some of these employers also hire from India as a contractor, so ask before a long form. Jobs that need US citizenship are left out.'],
    ['gulf','Gulf','Include remote jobs meant for people in Dubai and the Gulf','They get their own tab. Ask if the employer hires from India or sponsors a visa. Jobs that are only for citizens of the Gulf states are left out.']]
  return <section className="board-section" aria-labelledby="open-boards">
    <header className="section-head"><div><h2 id="open-boards">Remote and freelance boards</h2><p>No sign-in needed. Job Point checks them every hour while Chrome or this page is open.</p></div></header>
    <div className="board-grid">{lists.boards.map(board=><article key={board.id} id={'board-'+board.type} className={'card board-card'+(board.on?' on':'')} aria-label={board.name}>
      <header><BoardMark id={board.type} size="large"/><div><h3>{board.name}</h3><p className="board-state">{board.on?<><Check size={16} strokeWidth={2.6}/>On</>:'Off'}</p></div>{board.on&&<p className="board-number"><strong>{amount(board.jobs)}</strong> {board.jobs===1?'job':'jobs'}</p>}</header>
      <p className="board-text">{board.on&&board.last&&!board.jobs?'No job for your roles there right now.':board.about}</p>
      {board.on&&board.last?.error&&<p className="board-problem">{board.name} did not answer last time. Job Point tries again by itself.</p>}
      <div className="board-actions">{board.on?<Button onClick={()=>seeJobs(go,board.name)} disabled={!board.jobs} aria-label={'See jobs from '+board.name}>See jobs</Button>:
        <Button tone="primary" loading={pending==='source-'+board.id} onClick={async()=>{if(await run('source-'+board.id,'/sources/'+encodeURIComponent(board.id),'PATCH',{enabled:true}))await run('source-'+board.id,'/refresh','POST',{},board.name+' is on')}} aria-label={'Turn on '+board.name}>Turn on</Button>}
        <a className="button" href={board.home} target="_blank" rel="noreferrer" aria-label={'Open '+board.name}>Open<ArrowUpRight size={16}/></a></div>
      {board.on&&<footer><small>{checked(board.last?.date,board.last?.added)}</small><button className="text-button danger" disabled={!!pending} onClick={()=>run('source-'+board.id,'/sources/'+encodeURIComponent(board.id),'PATCH',{enabled:false},board.name+' is off')} aria-label={'Turn off '+board.name}>{pending==='source-'+board.id?'Turning off…':'Turn off'}</button></footer>}
    </article>)}</div>
    {abroad.map(([id,name,title,text])=><div className="card us-choice" key={id}><div><strong id={id+'-choice'}>{title}</strong><p>{text}</p></div>
      <label className="toggle"><input type="checkbox" role="switch" aria-labelledby={id+'-choice'} checked={isOn(id)} disabled={!!pending} onChange={event=>choose(id,name,event.target.checked)}/><span/></label></div>)}
  </section>
}
function ProfileConnections({data,place,go,show,run,pending,toast}){
  const starts={naukri:'https://www.naukri.com/mnjuser/homepage',foundit:'https://www.foundit.in/',instahyre:'https://www.instahyre.com/candidate/opportunities/',hirist:'https://www.hirist.com/',iimjobs:'https://www.iimjobs.com/'}
  const lists=openLists(data),isConnected=board=>board.status==='connected',update=useGetJobs({data,run,toast},isConnected)
  return <div className="boards"><BackLink place={place} go={go}/>
    <BoardWall {...{data,lists,isConnected,update}}/>{update.report}
    <Notice icon={ShieldCheck} title="Your sign-in stays with you">Opening a board does not give Job Point your account, and it does not send applications.</Notice>
    <section className="board-section" aria-labelledby="accounts"><header className="section-head"><div><h2 id="accounts">Your accounts</h2><p>Open a board with the account you already use in this browser.</p></div></header>
    <div className="board-grid" role="group" aria-label="Job board accounts">{data.boards.map(board=><article className="card board-card" key={board.id} id={'board-'+board.id}>
      <header><BoardMark id={board.id} size="large"/><div><h3>{board.name}</h3><p>{kinds[board.id]}</p></div></header>
      <div className="board-actions"><a className="button" href={starts[board.id]||'https://'+board.domain} aria-label={'Open '+board.name+' in this profile'}>Open {board.name}<ArrowRight size={17}/></a></div></article>)}</div></section>
    <OpenBoards {...{data,lists,go,run,pending}}/><CompanyPages pages={lists.pages} go={go} choose={data.account?.owner!==false}/><SearchElsewhere data={data} show={show}/>
  </div>
}

// The Helper is an extension for Chrome on a computer, so a phone cannot add it.
const onPhone=()=>matchMedia('(max-width:620px) and (pointer:coarse)').matches
const extensionsPage='chrome://extensions'
function CopyButton({text,name,done}){
  const [copied,setCopied]=useState(false)
  return <Button icon={copied?Check:Copy} onClick={()=>navigator.clipboard.writeText(text).then(()=>setCopied(true),()=>{})}>{copied?done:name}</Button>
}
const ownAccount=<p className="quiet">The Helper uses your own account, at the pace of a person. Some boards do not like automatic tools, so read their rules and decide yourself which ones you connect.</p>
// On your own computer the Helper is already there, in the folder of Job Point.
function LocalHelperSteps({update,folder}){
  if(update)return <ol className="steps"><li><strong>Restart the Helper</strong><p>Open {extensionsPage} in a new tab and press the round arrow on the card of Job Point Application Helper.</p><CopyButton text={extensionsPage} name={'Copy '+extensionsPage} done="Copied, now paste it in a new tab"/></li>
    <li><strong>Reload this page</strong><p>Your boards stay connected.</p></li></ol>
  return <><ol className="steps"><li><strong>Open Chrome’s extensions page</strong><p>Paste {extensionsPage} in a new tab. Switch on Developer mode at the top right.</p><CopyButton text={extensionsPage} name={'Copy '+extensionsPage} done="Copied, now paste it in a new tab"/></li>
    <li><strong>Add the Helper</strong><p>Press “Load unpacked” and choose the folder “extension” inside your Job Point folder.{/Mac/.test(navigator.platform)&&' Press Command + Shift + G in the window that opens to paste its address:'}</p><p className="copy-line"><code>{folder}</code></p><CopyButton text={folder} name="Copy this address" done="Copied"/></li>
    <li><strong>Come back to this page</strong><p>It notices the Helper by itself. Then press Connect next to each board that you use.</p></li></ol>{ownAccount}</>
}
function HelperSteps({update,local}){
  if(local)return <LocalHelperSteps update={update} folder={local.folder}/>
  if(onPhone())return <p>The Helper needs Chrome on a computer. Open Job Point there and come to this page. The jobs it finds show up on this phone too.</p>
  return <><ol className="steps"><li><strong>Download and unzip it</strong>{!update&&<p>Keep the unzipped folder. Chrome uses the Helper from there.</p>}<a className="button primary" href={helperDownload} download><Download size={17}/>Download Helper {helperVersion}</a></li>
    {update?<li><strong>Replace the files in your Helper folder</strong><p>Copy the new files over the old ones. Chrome picks them up by itself, or press Reload on the Helper’s card.</p></li>:
      <li><strong>Add it to Chrome</strong><p>Open {extensionsPage} in a new tab. Switch on Developer mode at the top right, choose “Load unpacked” and pick the unzipped folder.</p>
        <CopyButton text={extensionsPage} name={'Copy '+extensionsPage} done="Copied, now paste it in a new tab"/></li>}
    <li><strong>{update?'Reload this page':'Come back to this page'}</strong><p>{update?'Your boards stay connected.':'It notices the Helper by itself. Then press Connect next to each board that you use.'}</p></li></ol>
    {!update&&ownAccount}</>
}
function ManagedConnections({data,place,go,run,pending,show,toast}){
  const [disconnect,setDisconnect]=useState(null)
  const [selected,setSelected]=useState(place.query.board||'')
  const [remote,setRemote]=useState(null)
  const connecting=useRef(new Set())
  const [refreshing,setRefreshing]=useState('')
  const [helperModal,setHelperModal]=useState(false)
  const [permissionBoard,setPermissionBoard]=useState('')
  const [profileFirst,setProfileFirst]=useState(false),[taken,setTaken]=useState(null)
  const startedFromHelper=useRef(new Set())
  const {helper,isConnected}=useBoardStatus(data)
  const helperInstalled=helper.installed
  const total=data.boards.filter(isConnected).length
  const returnApp=place.query.application
  const need=helperNeed(data,helper)
  const lists=openLists(data),update=useGetJobs({data,run,toast},isConnected)
  const guest=data.account?.owner===false
  function action(board,type,body={}){
    return run('board-'+board.id,'/boards/'+board.id+'/'+type,'POST',body,result=>result.message)
  }
  async function connect(board,move=false){
    if(connecting.current.has(board.id))return
    if(usesHelper(data)){
      if(!helperInstalled){setHelperModal(true);return}
      // Without a job title the boards would be searched for the wrong jobs.
      if(isNew(data)){setProfileFirst(true);return}
      connecting.current.add(board.id)
      setSelected(board.id)
      try{
        const helperState=await helperMessage('BOARD_STATUS',{board:board.id},1000)
        const linked=board.status==='connected'&&board.connectionMode==='chrome-profile'&&helperState?.connected===true&&!linkedElsewhere(board.id)
        if(!linked&&!move&&helperState?.connected&&linkedElsewhere(board.id,guest)){setTaken(board);return}
        const pair=linked?{ok:true}:await action(board,'chrome-code')
        if(!pair)return
        const response=await helperMessage(linked?'OPEN_BOARD':'CONNECT_BOARD',linked?{board:board.id}:{board:board.id,code:pair.code})
        if(response?.permissionRequired)setPermissionBoard(board.name)
        else if(!response?.ok)toast(response?.error||'Job Point Helper did not finish connecting. Reload this page and try again.',true)
        else noteLink(board.id)
      }finally{connecting.current.delete(board.id)}
      return
    }
    connecting.current.add(board.id)
    if(data.embeddedBrowser)setRemote({...board,opening:true})
    setSelected(board.id)
    try{
      const result=await action(board,'connect',{direct:board.connectionMode==='chrome-profile'})
      setRemote(current=>current?.id===board.id?(result?{...board,opening:false,issue:result.status==='restricted'?result.message:''}:null):current)
    }finally{connecting.current.delete(board.id)}
  }
  useEffect(()=>{
    if(!usesHelper(data)||!helperInstalled||place.name!=='connect'||place.query.start!=='1')return
    const board=data.boards.find(item=>item.id===place.query.board)
    if(!board||startedFromHelper.current.has(board.id))return
    startedFromHelper.current.add(board.id)
    void connect(board)
  },[data,helperInstalled,place.name,place.query.board,place.query.start])
  useEffect(()=>{if(place.query.setup)jumpTo('helper')},[place.query])
  async function finishRemote(){
    const board=remote
    if(!board)return
    const result=await action(board,'check')
    if(result?.status==='connected'){
      setRemote(null)
      if(returnApp)go('applications',{id:returnApp})
    }else return result?.message||'The sign-in could not be verified yet. Finish signing in and try Done again.'
  }
  async function refreshBoard(board){
    setRefreshing(board.id)
    try{
      const result=await action(board,'check')
      if(result?.status==='connected')await run('board-sync-'+board.id,'/boards/'+board.id+'/sync','POST',{},r=>r.message)
    }finally{setRefreshing('')}
  }
  async function syncProfileBoard(board){
    setRefreshing(board.id)
    try{
      const result=await helperMessage('SYNC_BOARD',{board:board.id},165000),wait=notePause(board,result)
      if(!result?.ok){
        const message=wait||result?.error||'Job Point Helper did not respond. Reload the Job Point tab and try again.'
        toast(message,true)
      }else{
        toast((result.message||'Open board tabs synced.').replace('Checked 1 pages','Checked 1 page'))
        await run('board-'+board.id+'/check','/boards/'+board.id+'/check','POST',{},'')
      }
    }finally{setRefreshing('')}
  }
  async function importJob(board){
    const draft=await run('board-job-'+board.id,'/boards/'+board.id+'/job','GET')
    if(draft)show('job',draft)
  }
  return <div className="boards"><BackLink place={place} go={go}/>
    <BoardWall {...{data,lists,isConnected,update}}/>{update.report}
    {usesHelper(data)&&<div id="helper">{need?<section className="card helper-card" aria-label="Job Point Helper"><header><span className="callout-icon"><Puzzle size={22}/></span><div><h2>{need==='install'?'First, add Job Point Helper to Chrome':'Update Job Point Helper to '+helperVersion}</h2><p>{need==='install'?'It is a small Chrome extension. It brings in the jobs from the boards where you have an account, and applies for you.':'You have '+(helper.version||'an older version')+'. The new one finds more jobs and applies more safely.'}</p></div></header><HelperSteps update={need==='update'} local={data.localHelper}/></section>:
      <Notice tone={helper.checking?'':'good'} icon={helper.checking?Puzzle:CheckCircle2} title={helper.checking?'Looking for Job Point Helper…':'Job Point Helper '+(helper.version||'')+' is working'}>{helper.checking?'This takes a second.':<>This is the newest version. It checks your boards every hour while Chrome {data.localHelper?'and Job Point are':'is'} open.{!data.localHelper&&<> <a className="text-link" href={helperDownload} download>Download it for another computer</a></>}</>}</Notice>}</div>}
    {returnApp&&total<data.boards.length&&<Notice tone="warn" icon={BriefcaseBusiness} title="An application is waiting">Connect the board below and Job Point can send it.</Notice>}
    <section className="board-section" aria-labelledby="accounts"><header className="section-head"><div><h2 id="accounts">Your accounts</h2><p role="note">{total} of {data.boards.length} connected. Job Point collects jobs here and applies with your own account.</p></div></header>
    <div className="board-grid" role="group" aria-label="Job board accounts">
      {data.boards.map(board=>{
        const connected=isConnected(board)
        const signing=!connected&&board.status==='signing-in'
        const blocked=!connected&&board.status==='restricted'
        const profile=board.connectionMode==='chrome-profile'
        const busy=pending==='board-'+board.id
        const syncing=board.syncing||refreshing===board.id||pending==='board-sync-'+board.id||pending==='board-source-'+board.id
        const jobs=data.jobs.filter(job=>job.source===board.name&&!job.archived&&!job.sample).length
        const status=connected?'Connected':blocked?'Blocked by the site':helper.checking?'Checking…':signing?'Waiting for your sign-in':'Not connected'
        const failed=connected&&board.sync?.status&&board.sync.status!=='synced'
        const wait=connected&&profile&&pausedBoard(board)
        return <article key={board.id} id={'board-'+board.id} aria-label={board.name} className={'card board-card'+(connected?' on':'')+(selected===board.id&&!connected?' wanted':'')}>
          <header><BoardMark id={board.id} size="large"/><div><h3>{board.name}</h3><p className="board-state">{connected&&<Check size={16} strokeWidth={2.6}/>}{status}</p></div>{connected&&<p className="board-number"><strong>{amount(jobs)}</strong> {jobs===1?'job':'jobs'}</p>}</header>
          {connected?<p className="board-text">{kinds[board.id]}</p>:
            <p className="board-text">{blocked?board.message||board.sync?.message||board.name+' blocked this browser. Connect from your own Chrome instead.':signing?'Finish signing in on the board’s tab.':kinds[board.id]}</p>}
          {(wait||failed)&&<p className="board-problem">{wait||board.sync.message}</p>}
          <div className="board-actions">
            {connected?<><Button onClick={()=>seeJobs(go,board.name)} disabled={!jobs} aria-label={'See jobs from '+board.name}>See jobs</Button>{profile?<Button icon={RefreshCw} loading={refreshing===board.id} disabled={syncing} onClick={()=>syncProfileBoard(board)} aria-label={'Sync '+board.name+' now'}>Check now</Button>:<Button icon={RefreshCw} loading={syncing} disabled={busy} onClick={()=>refreshBoard(board)} aria-label={'Sync '+board.name+' now'}>Check now</Button>}</>:
              <Button tone="primary" icon={Link2} loading={busy} onClick={()=>connect(board)} aria-label={'Connect '+board.name+' in this Chrome profile'}>Connect</Button>}
          </div>
          {connected&&<footer><small>{checked(board.sync?.date,board.sync?.added)}</small><button className="text-button" disabled={busy} onClick={()=>connect(board)} aria-label={'Open '+board.name}>Open</button><button className="text-button danger" disabled={busy||syncing} onClick={()=>setDisconnect(board)} aria-label={'Disconnect '+board.name}>Disconnect</button></footer>}
          {connected&&!profile&&<details className="plain-details"><summary>More</summary><div className="button-row"><Button disabled={syncing||busy} onClick={()=>run('board-source-'+board.id,'/boards/'+board.id+'/source','POST',{},r=>r.message)}>Use the open results page</Button><Button icon={Plus} disabled={pending==='board-job-'+board.id} onClick={()=>importJob(board)}>Add the open job</Button></div></details>}
        </article>
      })}
    </div></section>
    <OpenBoards {...{data,lists,go,run,pending}}/><CompanyPages pages={lists.pages} go={go} choose={!guest}/><SearchElsewhere data={data} show={show}/>
    <section className="card how" aria-label="How connections work"><h2>How it works</h2><ul className="how-list"><li><ShieldCheck size={22}/><div><strong>Your password stays in Chrome</strong><p>Job Point uses the board account you are already signed in to. It never sees the password.</p></div></li><li><RefreshCw size={22}/><div><strong>New jobs arrive by themselves</strong><p>{usesHelper(data)?'The Helper opens each board in a background tab once an hour while Chrome '+(data.localHelper?'and Job Point are':'is')+' open.':'Connected boards are checked automatically.'}</p></div></li><li><Send size={22}/><div><strong>You decide what is sent</strong><p>Job Point only applies to jobs you pick. It asks you when a form needs a new answer.</p></div></li></ul></section>
    {helperModal&&<Modal title="Add Job Point Helper first" close={()=>setHelperModal(false)}><p>The Helper connects the board account in this Chrome profile to Job Point.</p><HelperSteps local={data.localHelper}/></Modal>}
    {permissionBoard&&<Modal title={'Allow '+permissionBoard+' once'} close={()=>setPermissionBoard('')} footer={<Button tone="primary" onClick={()=>setPermissionBoard('')}>Got it</Button>}><p>Chrome asks you to approve each board the first time.</p><ol className="steps"><li><strong>Open Job Point Helper in Chrome’s toolbar</strong><p>Click the puzzle piece at the top right, then Job Point Application Helper.</p></li><li><strong>Press Connect next to {permissionBoard} and choose Allow</strong></li><li><strong>Sign in to {permissionBoard} if it asks</strong><p>The Helper finishes the rest.</p></li></ol></Modal>}
    {profileFirst&&<Modal title="First, say which jobs you want" close={()=>setProfileFirst(false)} footer={<Button tone="primary" onClick={()=>go('profile')}>Fill in my profile</Button>}><p>Job Point searches the boards for the job titles in your profile. Add your resume or a job title, then connect your boards.</p></Modal>}
    {taken&&<Modal title={'Move '+taken.name+' to this account?'} close={()=>setTaken(null)} footer={<><Button onClick={()=>setTaken(null)}>Leave it</Button><Button tone="primary" onClick={()=>{setTaken(null);void connect(taken,true)}}>Move it here</Button></>}><p>This Chrome brings {taken.name} to another Job Point account. If you move it, new jobs from {taken.name} come to you and no longer to that account. To keep both, use another Chrome profile.</p></Modal>}
    {remote&&<RemoteBrowser kind="board" id={remote.id} opening={remote.opening} issue={remote.issue} title={'Connect '+remote.name} close={()=>setRemote(null)} finish={finishRemote}/>}
    {disconnect&&<Modal title={'Disconnect '+disconnect.name+'?'} close={()=>setDisconnect(null)} footer={<><Button onClick={()=>setDisconnect(null)}>Keep connected</Button><Button tone="danger" loading={pending==='board-'+disconnect.id} onClick={async()=>{const result=await run('board-'+disconnect.id,'/boards/'+disconnect.id,'DELETE',undefined,disconnect.name+' disconnected');if(result)setDisconnect(null)}}>Disconnect</Button></>}><p>{disconnect.connectionMode==='chrome-profile'?'Job Point stops collecting jobs from this board. Your account there is not changed.':'Job Point forgets this sign-in. You can connect again whenever you like.'}</p></Modal>}
  </div>
}
