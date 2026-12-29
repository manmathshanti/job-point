import React,{useEffect,useRef,useState} from 'react'
import { ArrowUpRight, Check, MapPin, X, LoaderCircle, BriefcaseBusiness, CircleHelp } from 'lucide-react'
import { apiFetch, downloadFile, isHosted } from './hosted'
import { withLocalModel } from './local-ai'
// Requests that a language model can answer better go through withLocalModel.
export const api=(path,method='GET',body)=>method==='POST'?withLocalModel(path,body,next=>request(path,method,next)):request(path,method,body)
async function request(path,method,body) {
  const response=await apiFetch(path,{method,...(body!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})})
  // A server that is restarting answers with a page instead of data.
  const result=await response.json().catch(()=>null)
  if(!response.ok||result===null) throw Object.assign(Error(result?.error || 'Job Point did not answer correctly. Try again in a moment.'),{status:response.ok?502:response.status})
  return result
}
export function Download({path,children,className='button',onError}){
  return <a className={className} href={isHosted?'#':'/api'+path} onClick={isHosted?event=>{event.preventDefault();downloadFile(path).catch(error=>onError?.(error.message,true))}:undefined}>{children}</a>
}
// Many resumes have the name in capitals.
export const properName=name=>String(name||'').trim().split(/\s+/).map(word=>word.length>2&&word===word.toUpperCase()?word[0]+word.slice(1).toLowerCase():word).join(' ')
export const date=(value)=>value ? new Intl.DateTimeFormat('en-IN',{dateStyle:'medium',timeStyle:'short'}).format(new Date(value)) : 'Never'
export const age=(value)=>{
  if(!value) return 'Date unavailable'
  const mins=Math.max(0,Math.floor((Date.now()-Date.parse(value))/60000))
  if(mins<60)return mins<2?'Just now':mins+'m ago'
  if(mins<1440)return Math.floor(mins/60)+'h ago'
  const days=Math.floor(mins/1440)
  return days+(days===1?' day ago':' days ago')
}
export const csv=(value)=>String(value || '').split(',').map(v=>v.trim()).filter(Boolean)
export const jobKey=(company)=>company.toLowerCase().replace(/[^a-z0-9]/g,'')
const logos={linear:['L','#e5e7ff','#393db7'],razorpay:['R','#e0edff','#1357c3'],postman:['P','#ffe8dd','#b53f18'],atlassian:['A','#e0ecff','#0453ce'],figma:['F','#eee4fd','#8442c1'],browserstack:['B','#fff0ce','#8a540a'],stripe:['S','#ece7ff','#6443da'],databricks:['D','#ffe7e0','#b23a2c'],ramp:['R','#edf3d2','#586410']}
const logoColors=[['#dcefe3','#1f6347'],['#ebe3f5','#6a4496'],['#f8e5d3','#8a5121'],['#dee9f7','#33609a'],['#f8e0e4','#963f54'],['#f3ebc9','#6d5a12']]
export const GoogleMark=()=><svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>
export function Mark({size=34}){return <span className="brand-mark" style={{width:size,height:size}}><svg width={size*.72} height={size*.72} viewBox="0 0 64 64" aria-hidden="true"><path d="M32 7C20.4 7 11 16.2 11 27.6 11 42.4 32 58 32 58s21-15.6 21-30.4C53 16.2 43.6 7 32 7Z" fill="currentColor"/><path d="M22 24h20a2.5 2.5 0 0 1 2.5 2.5v10A2.5 2.5 0 0 1 42 39H22a2.5 2.5 0 0 1-2.5-2.5v-10A2.5 2.5 0 0 1 22 24Z" fill="var(--green)"/><path d="M27 24v-3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3" fill="none" stroke="var(--green)" strokeWidth="3"/><path d="M19.5 30.5h25" stroke="currentColor" strokeWidth="2"/></svg></span>}
export function Logo({company='',size='regular',src}){
  const [failed,setFailed]=useState('')
  if(src&&failed!==src)return <span className={'company-logo picture '+size} aria-hidden="true"><img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(src)}/></span>
  const key=jobKey(company)
  const colorIndex=[...key].reduce((index,letter)=>(index*31+letter.charCodeAt(0))%logoColors.length,0)
  const [label,bg,color]=logos[key] || [company.trim().at(0)?.toUpperCase() || '•',...logoColors[colorIndex]]
  return <span className={'company-logo '+size} style={{background:bg,color}} aria-hidden="true">{label}</span>
}
export function Button({children,tone='',icon:Icon,loading=false,className='',...props}){
  return <button className={'button '+tone+' '+className} {...props} disabled={props.disabled || loading}>{loading?<LoaderCircle size={16} className="spin"/>:Icon&&<Icon size={16}/>}<span>{children}</span></button>
}
export function IconButton({label,icon:Icon,onClick,active=false,disabled=false}){return <button type="button" title={label} aria-label={label} disabled={disabled} onClick={onClick} className={'icon-button'+(active?' active':'')}><Icon size={17}/></button>}
export function Chip({children,tone=''}){return <span className={'chip '+tone}>{children}</span>}
// The saved words stay the same. These are the ones people read.
const statusNames={'Queued':'Ready to send','Ready to apply':'Ready to send','Needs input':'Needs you','Unconfirmed':'Check if sent','Submitted':'Sent','Rejected':'Not selected','Closed':'Job closed'}
export const statusName=value=>statusNames[value]||value
const statusTones={good:['Submitted','Interview','Offer','Completed','Active'],warn:['Needs input','Needs review','Unconfirmed','Paused','Assessment'],bad:['Rejected','Failed','Bounced','Opted out'],info:['Queued','Ready to apply']}
export function Status({value}){return <Chip tone={'status '+(Object.keys(statusTones).find(tone=>statusTones[tone].includes(value))||'muted')}>{statusName(value)}</Chip>}
export function Heading({label,title,description,children}){
  return <header className="page-head"><div>{label&&<p className="eyebrow">{label}</p>}<h1>{title}</h1>{description&&<p>{description}</p>}</div>{children&&<div className="head-actions">{children}</div>}</header>
}
export function Empty({title='Nothing here yet',children,icon:Icon=BriefcaseBusiness}){
  return <div className="empty"><span className="empty-icon"><Icon size={24}/></span><h3>{title}</h3>{children&&<div>{children}</div>}</div>
}
export function Field({label,as='input',children,...other}){
  const Tag=as
  return <label className={'field '+(as==='textarea'?'textarea-field':'')}><span>{label}</span><Tag aria-label={label} {...other}>{as!=='input'?children:undefined}</Tag></label>
}
export function Rows({children}){return <div className="field-grid">{children}</div>}
export function Panel({title,detail,action,children,className=''}){return <section className={'panel '+className}>{(title||action)&&<header className="panel-head"><div>{title&&<h2>{title}</h2>}{detail&&<p>{detail}</p>}</div>{action}</header>}{children}</section>}
export function External({href,children,className=''}){
  return <a className={'external '+className} href={href} target="_blank" rel="noreferrer">{children} <ArrowUpRight size={15}/></a>
}
export function Modal({title,children,close,footer,className=''}){
  const dialog=useRef()
  const closeRef=useRef(close)
  closeRef.current=close
  useEffect(()=>{
    const previous=document.activeElement
    const node=dialog.current
    node.showModal()
    const handle=e=>{e.preventDefault();closeRef.current()}
    node.addEventListener('cancel',handle)
    return ()=>{node.removeEventListener('cancel',handle);previous?.focus()}
  },[])
  return <dialog className={'modal '+className} aria-label={title} ref={dialog} onClick={e=>{if(e.target===e.currentTarget) close()}}><div className="modal-inner"><header><h2>{title}</h2><IconButton label="Close dialog" icon={X} onClick={close}/></header><div className="modal-body">{children}</div>{footer&&<footer>{footer}</footer>}</div></dialog>
}
export function Location({children}){return <span className="with-icon"><MapPin size={14}/>{children}</span>}
export function Hint({children}){return <p className="hint"><CircleHelp size={15}/><span>{children}</span></p>}
// One row of choices. `options` holds [value, name, count].
export function Tabs({label,options,value,onChange,className=''}){
  // On a phone the row is wider than the screen. Keep the chosen one in sight.
  const row=useRef()
  useEffect(()=>{
    const chosen=row.current.querySelector('[aria-current]')
    if(chosen&&row.current.scrollWidth>row.current.clientWidth)row.current.scrollLeft=chosen.offsetLeft-row.current.offsetLeft-(row.current.clientWidth-chosen.offsetWidth)/2
  },[value])
  return <nav ref={row} className={'tabs '+className} aria-label={label}>{options.map(([id,name,count])=><button key={id} type="button" aria-label={name} aria-current={id===value?'page':undefined} onClick={()=>onChange(id)}>{name}{count!==undefined&&<b>{typeof count==='number'?amount(count):count}</b>}</button>)}</nav>
}
export function Choices({label,options,value,onChange,children,className=''}){
  return <fieldset className={'choices '+className}><legend>{label}</legend><div>{options.map(([id,name,count])=><button key={id} type="button" aria-label={name} aria-pressed={id===value} onClick={()=>onChange(id)}>{id===value&&<Check size={15}/>}{name}{count!==undefined&&<b>{typeof count==='number'?amount(count):count}</b>}</button>)}{children}</div></fieldset>
}
export function Notice({tone='',icon:Icon=CircleHelp,title,children,action}){
  return <section className={'callout '+tone} aria-label={title}><span className="callout-icon"><Icon size={20}/></span><div><strong>{title}</strong>{children&&<p>{children}</p>}</div>{action}</section>
}
export const amount=value=>value.toLocaleString('en-IN')
export const clock=time=>new Date(time).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})
export function MatchDial({score,size=''}){
  return <span className={'match-dial '+size+(score>=75?' high':score>=50?' mid':'')} style={{'--score':score}} role="img" aria-label={score+'% match'} title={score+'% match with your profile'}><strong>{score}</strong></span>
}
export function Match({job}){
  const {score}=job.match
  return <span className={'match'+(score>=75?' high':score>=50?' mid':'')}><span className="match-dial" style={{'--score':score}} aria-hidden="true"/>{score}% match</span>
}
