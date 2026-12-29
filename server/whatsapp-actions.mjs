import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import express from 'express'
import { read, change, now, notify } from './store.mjs'
import { asOwner } from './person.mjs'
import { queue, question } from './applications.mjs'
import { sendWhatsApp, waConfigured } from './comms.mjs'

const env=process.env
export const whatsappInboundReady=()=>Boolean(waConfigured() && env.WHATSAPP_WEBHOOK_SECRET && env.WHATSAPP_WEBHOOK_VERIFY_TOKEN)
const normalPhone=value=>String(value||'').replace(/^\+/,'')
function sameSecret(left,right){
  const a=Buffer.from(String(left||'')),b=Buffer.from(String(right||''))
  return a.length===b.length && timingSafeEqual(a,b)
}
export function checkSignature(bytes,signature,secret=env.WHATSAPP_WEBHOOK_SECRET){
  if(!secret || !Buffer.isBuffer(bytes) || !/^sha256=[0-9a-f]{64}$/i.test(signature||''))return false
  const expected='sha256='+createHmac('sha256',secret).update(bytes).digest('hex')
  return sameSecret(expected,signature)
}
export function actionCode(kind,target){
  return change(state=>{
    const active=(state.whatsappActions||[]).filter(v=>Date.parse(v.expires)>Date.now()&&!v.used)
    const known=active.find(v=>v.kind===kind && v.target===target)
    if(known)return known.code
    const code=randomBytes(4).toString('hex').toUpperCase()
    state.whatsappActions=[{code,kind,target,expires:new Date(Date.now()+36*3600000).toISOString(),used:false},...active].slice(0,100)
    return code
  })
}
export function takeWhatsAppCommand(input){
  const command=String(input||'').trim().match(/^(QUEUE|ANSWER)\s+([A-F0-9]{8})(?:\s+([\s\S]+))?$/i)
  if(!command)return 'Reply QUEUE followed by the code in a job digest, or ANSWER followed by the question code and your answer.'
  const [,verb,code,value]=command
  const type=verb.toUpperCase()
  const action=(read().whatsappActions||[]).find(v=>v.code===code.toUpperCase()&&v.kind===type&&!v.used&&Date.parse(v.expires)>Date.now())
  if(!action)return 'This Job Point code has already been used or has expired. Use a code from a current message.'
  let confirmation
  if(type==='QUEUE'){
    const app=queue(action.target)
    confirmation='Added to your Job Point review queue. Open Job Point to review and submit '+(read().jobs.find(j=>j.id===app.jobId)?.title||'the application')+'.'
  } else {
    const [id,questionId]=action.target.split('|')
    const app=read().applications.find(a=>a.id===id)
    if(!value?.trim() || !app?.questions.some(q=>q.id===questionId))return 'Include your answer after the question code.'
    question(id,{questionId,value:value.trim().slice(0,1500),remember:false})
    confirmation='Your answer was saved to this application. Review the rest of the form in Job Point.'
  }
  change(state=>{const saved=(state.whatsappActions||[]).find(v=>v.code===action.code);if(saved)saved.used=true})
  return confirmation
}
export function acceptedMessages(payload,phone=env.WHATSAPP_TO,phoneId=env.WHATSAPP_PHONE_ID){
  if(payload?.object!=='whatsapp_business_account' || !Array.isArray(payload.entry))return []
  return payload.entry.flatMap(entry=>Array.isArray(entry.changes)?entry.changes:[])
    .filter(change=>change.field==='messages'&&change.value?.metadata?.phone_number_id===phoneId && Array.isArray(change.value?.messages))
    .flatMap(change=>change.value.messages)
    .filter(message=>normalPhone(message?.from)===normalPhone(phone) && typeof message.id==='string' && message.id.length<280)
    .map(message=>({id:message.id,text:message.type==='text'?message.text?.body:message.interactive?.button_reply?.id||message.button?.payload}))
    .filter(message=>typeof message.text==='string'&&message.text.length<=4000)
}
export function startWhatsAppReceiver(){
  if(!whatsappInboundReady())return
  const hook=express()
  hook.disable('x-powered-by')
  const path='/webhook'
  hook.get(path,(req,res)=>{
    if(req.query['hub.mode']!=='subscribe' || !sameSecret(req.query['hub.verify_token'],env.WHATSAPP_WEBHOOK_VERIFY_TOKEN) || !/^\d{1,30}$/.test(String(req.query['hub.challenge']||'')))return res.sendStatus(403)
    res.type('text/plain').send(String(req.query['hub.challenge']))
  })
  hook.post(path,express.raw({type:'application/json',limit:'1mb'}),(req,res)=>asOwner(()=>{
    if(!checkSignature(req.body,req.get('x-hub-signature-256')))return res.sendStatus(401)
    let payload
    try{payload=JSON.parse(req.body.toString('utf8'))}catch{return res.sendStatus(400)}
    for(const message of acceptedMessages(payload)){
      const isNew=change(state=>{
        const seen=state.whatsappSeen||[]
        if(seen.includes(message.id))return false
        state.whatsappSeen=[message.id,...seen].slice(0,2000)
        return true
      })
      if(!isNew)continue
      let reply
      try{reply=takeWhatsAppCommand(message.text)}catch(error){reply=error.message}
      // Free-form responses use the customer service window opened by this inbound message.
      void sendWhatsApp(reply).catch(error=>change(d=>notify(d,'WhatsApp reply failed',error.message,'Integrations')))
    }
    res.sendStatus(200)
  }))
  const port=Number(env.WHATSAPP_WEBHOOK_PORT || 4318)
  const server=hook.listen(port,'127.0.0.1',()=>console.log('Job Point WhatsApp receiver at http://127.0.0.1:'+port+'/webhook'))
  server.on('error',err=>console.error('WhatsApp receiver:',err.message))
  return server
}
export async function sendActivity(){
  const template=env.WHATSAPP_ACTIVITY_TEMPLATE
  const state=read()
  if(!waConfigured()||!template||!state.settings.whatsappActivity)return
  const cutoff=state.whatsappActivityCursor||Date.now()
  const actionable=state.inbox.filter(m=>['Interview','Assessment','Offer','Reply'].includes(m.kind) && m.jobId && Date.parse(m.date)>cutoff)
    .map(m=>({id:m.id,date:Date.parse(m.date),text:m.kind+' · '+m.subject}))
  for(const a of state.applications){
    const job=state.jobs.find(j=>j.id===a.jobId)
    if(!job || job.sample)continue
    const statusTime=Date.parse(a.portal?.updated)
    if(['Submitted','Needs input','Sign-in needed','Unconfirmed'].includes(a.portal?.state)&&statusTime>cutoff){
      actionable.push({id:a.id+':'+a.portal.state,date:statusTime,text:a.portal.state+' · '+job.title})
    }
    const last=a.events.at(-1)
    const answeredAt=Date.parse(last?.date)
    if(a.status==='Needs input'&&answeredAt>cutoff){
      for(const q of a.questions.filter(q=>q.required&&!q.value)){
        const code=whatsappInboundReady()?actionCode('ANSWER',a.id+'|'+q.id):''
        actionable.push({id:q.id,date:answeredAt,text:job.title+' · '+q.label+(code?' · Reply ANSWER '+code+' followed by your answer':'')})
      }
    }
  }
  if(!state.whatsappActivityCursor)change(d=>{d.whatsappActivityCursor=cutoff})
  if(!actionable.length)return
  const ordered=actionable.sort((a,b)=>a.date-b.date).slice(0,3)
  await sendWhatsApp(ordered.map(item=>item.text).join(' • ').slice(0,850),template)
  change(d=>{d.whatsappActivityCursor=ordered.at(-1).date})
}
