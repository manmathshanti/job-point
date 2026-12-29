import React,{useEffect,useRef,useState} from 'react'
import { ArrowLeft, ArrowDown, ArrowUp, CornerDownLeft, RefreshCw, Send, ShieldCheck } from 'lucide-react'
import { api, Button, Field, Modal } from './ui'

export function RemoteBrowser({kind,id,title,close,finish,opening=false,issue=''}){
  const path='/cloud/browser/'+kind+'/'+encodeURIComponent(id)
  const [frame,setFrame]=useState(null),[error,setError]=useState(''),[text,setText]=useState(''),[sending,setSending]=useState(false)
  const [finishing,setFinishing]=useState(false),[notice,setNotice]=useState('')
  const alive=useRef(true),reading=useRef(false),acting=useRef(false),lastClick=useRef(0)
  async function capture(){
    if(reading.current||acting.current)return
    reading.current=true
    try{const result=await api(path);if(alive.current){setFrame(result);setError('')}}catch(e){if(alive.current)setError(e.message)}finally{reading.current=false}
  }
  useEffect(()=>{
    if(opening)return
    alive.current=true;capture()
    const timer=setInterval(()=>{if(!document.hidden)capture()},1500)
    return()=>{alive.current=false;clearInterval(timer)}
  },[path,opening])
  async function input(action){
    if(acting.current)return
    acting.current=true;setSending(true)
    try{await api(path,'POST',action)}catch(e){if(alive.current)setError(e.message)}finally{acting.current=false;if(alive.current)setSending(false)}
    await capture()
  }
  function click(event){
    if(!frame||sending||Date.now()-lastClick.current<180)return
    lastClick.current=Date.now()
    const rect=event.currentTarget.getBoundingClientRect()
    const x=Math.min(frame.width-1,Math.max(0,Math.floor((event.clientX-rect.left)/rect.width*frame.width)))
    const y=Math.min(frame.height-1,Math.max(0,Math.floor((event.clientY-rect.top)/rect.height*frame.height)))
    void input({type:'click',x,y})
  }
  function sendText(event){
    event.preventDefault();if(!text)return
    const value=text;setText('');void input({type:'text',text:value})
  }
  async function complete(){
    if(finishing||sending)return
    setFinishing(true);setNotice('')
    try{const message=await finish();if(typeof message==='string')setNotice(message)}
    catch(e){setNotice(e.message)}
    finally{setFinishing(false)}
  }
  return <Modal title={title} close={close}>
    <section className="remote-browser-view">
      {kind==='board'&&<div className="connector-signin-intro"><ShieldCheck size={19}/><div><strong>{issue?'Connection blocked by the job board':'Your private sign-in session'}</strong><p>{issue||'Sign in on the board below, then choose Done to verify and save your connection.'}</p></div></div>}
      <div className="remote-browser-address"><span>{frame?.address||'Opening secure browser session…'}</span><Button icon={RefreshCw} disabled={sending||opening} onClick={capture}>Refresh</Button></div>
      {frame?<img src={'data:image/jpeg;base64,'+frame.image} alt="Interactive application browser" style={{aspectRatio:frame.width+'/'+frame.height}} onClick={click} draggable="false"/>:<div className="remote-browser-placeholder">Waiting for the browser…</div>}
      {error&&<p className="hint" role="status">{error}</p>}
      {!issue&&<><form className="remote-text" onSubmit={sendText}><Field label="Text for the selected browser field" type="password" autoComplete="off" disabled={opening||!frame} value={text} onChange={e=>setText(e.target.value)} placeholder="Click a field above, then enter text here"/><Button type="submit" icon={Send} loading={sending} disabled={!text||opening||!frame}>Type</Button></form>
      <div className="button-row remote-browser-controls">
        <Button icon={ArrowLeft} disabled={sending||opening||!frame} onClick={()=>input({type:'back'})}>Back</Button>
        <Button disabled={sending||opening||!frame} onClick={()=>input({type:'key',key:'Control+a'})}>Select all</Button>
        <Button disabled={sending||opening||!frame} onClick={()=>input({type:'key',key:'Tab'})}>Tab</Button>
        <Button disabled={sending||opening||!frame} onClick={()=>input({type:'key',key:'Backspace'})}>Backspace</Button>
        <Button icon={CornerDownLeft} disabled={sending||opening||!frame} onClick={()=>input({type:'key',key:'Enter'})}>Enter</Button>
        <Button icon={ArrowUp} disabled={sending||opening||!frame} onClick={()=>input({type:'scroll',delta:-650})}>Scroll up</Button>
        <Button icon={ArrowDown} disabled={sending||opening||!frame} onClick={()=>input({type:'scroll',delta:650})}>Scroll down</Button>
      </div>
      <p className="hint">Enter any sign-in or verification details directly in the portal. Job Point keeps the browser session for future applications.</p></>}
      {notice&&<p className="connector-signin-notice" role="status">{notice}</p>}
      {issue?<Button onClick={close}>Back to connections</Button>:<Button tone="primary" disabled={sending||opening} loading={finishing||opening} onClick={complete}>{opening?'Opening session…':finishing?'Verifying…':'Done'}</Button>}
    </section>
  </Modal>
}
