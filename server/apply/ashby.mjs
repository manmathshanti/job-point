import { change, read, now, notify } from '../store.mjs'
import { isOwner } from '../person.mjs'
import { match } from '../jobs.mjs'
import { applicationPdf } from '../resume.mjs'
import { applicationTarget, targetKey } from './targets.mjs'
import { knownValue } from './forms.mjs'

export const ashbyBoard=()=>isOwner()&&process.env.ASHBY_API_KEY?String(process.env.ASHBY_BOARD || '').toLowerCase().trim():''
const origin='https://api.ashbyhq.com/'
const attachmentName='resume_1'
const fieldTypes=['String','Email','Phone','SocialLink','LongText','Number','Date','Boolean']

function payload(definition,profile,answers){
  const fields=Array.isArray(definition?.sections)?definition.sections.flatMap(section=>section.fields||[]):definition?.fields
  if(!Array.isArray(fields) || !fields.length)throw Error('Ashby did not return a form definition.')
  const values=[]
  const unanswered=[]
  let resumePath=''
  for(const entry of fields){
    const field=entry.field
    if(!field?.path || !field?.title)throw Error('The employer form contains an unsupported field definition.')
    const required=!!entry.isRequired
    if(field.type==='File' && (field.path==='_systemfield_resume' || /^(?:resume|cv|resume\s*\/\s*cv)$/i.test(field.title))){
      if(resumePath)throw Error('Review the employer form to choose which resume field to use.')
      resumePath=field.path
      values.push({path:resumePath,value:attachmentName})
      continue
    }
    const input={label:field.title,id:field.path,name:'',context:'',autocomplete:''}
    let value=field.path==='_systemfield_name'?profile.name:field.path==='_systemfield_email'?profile.email:knownValue(input,profile,answers)
    if(!fieldTypes.includes(field.type))value=''
    if(value && field.type==='Number')value=/^-?\d+(?:\.\d+)?$/.test(value)?Number(value):''
    if(field.type==='Boolean'){
      value=/^(yes|true)$/i.test(value)?true:/^(no|false)$/i.test(value)?false:''
    }
    if(value!=='' && value!==undefined && value!==null)values.push({path:field.path,value})
    else if(required)unanswered.push(field.title)
  }
  if(unanswered.length)throw Error('Complete these employer fields in Chrome or provide explicit answers first: '+unanswered.slice(0,8).join(', '))
  if(!resumePath)throw Error('Open the original application to review how this employer accepts a resume.')
  return values
}
function data(state,id){
  const app=state.applications.find(a=>a.id===id)
  const job=state.jobs.find(j=>j.id===app?.jobId)
  const target=applicationTarget(job?.url)
  const p=state.profile
  const resume=state.resumes.find(r=>r.id===app?.resumeId)
  if(!ashbyBoard() || !target || target.provider!=='Ashby' || target.site!==ashbyBoard())throw Error('This employer is outside the authorized Ashby board.')
  if(job.archived || job.sample || match(job,p).blocked || p.demo || !p.name || !p.email || !resume || resume.sample || app.status!=='Ready to apply')
    throw Error('Review a personal resume and a ready application before submitting.')
  if(state.applications.some(v=>v.id!==id && !['Queued','Needs input','Ready to apply'].includes(v.status) && v.portal?.target===targetKey(target)))
    throw Error('A submission or unresolved attempt already exists for this Ashby posting.')
  return {app,job,target,p,resume}
}
export async function ashbySubmit(id,approved){
  if(!approved)throw Error('Review and approve this individual submission first.')
  const item=data(read(),id)
  const idstr=item.target.key
  const headers={Accept:'application/json',Authorization:'Basic '+Buffer.from(process.env.ASHBY_API_KEY+':').toString('base64')}
  const res=await fetch(origin+'jobPosting.info',{method:'POST',headers:{...headers,'Content-Type':'application/json'},body:JSON.stringify({jobPostingId:idstr}),redirect:'error',signal:AbortSignal.timeout(14000)})
  const info=await res.json().catch(()=>null)
  const job=info?.results
  if(!res.ok || !info?.success || job?.id?.toLowerCase()!==idstr || job.isListed===false)throw Error('Ashby did not confirm this authorized posting is available.')
  const fields=payload(job.applicationFormDefinition,item.p,item.app.questions)
  const pdf=await applicationPdf(item.resume)
  const body=new FormData()
  body.set('jobPostingId',idstr)
  body.set('allowSubmissionForUnpublishedJobPosting','false')
  body.set('applicationForm',JSON.stringify({fieldSubmissions:fields}))
  body.set(attachmentName,new Blob([pdf],{type:'application/pdf'}),'Job-Point-resume.pdf')
  change(state=>{
    const live=data(state,id)
    if(JSON.stringify([live.target,live.resume.text,live.resume.fileHash,live.p,live.app.questions])!==JSON.stringify([item.target,item.resume.text,item.resume.fileHash,item.p,item.app.questions]))throw Error('The application changed since review.')
    live.app.status='Unconfirmed'
    live.app.attemptResume={id:live.resume.id,text:live.resume.text}
    live.app.portal={provider:'Ashby',target:targetKey(item.target),state:'Unconfirmed',message:'Application sent to the employer-authorized Ashby connector. Waiting for a receipt.',questions:[],updated:now()}
    live.app.events.push({date:now(),text:live.app.portal.message})
  })
  let result
  try {
    const response=await fetch(origin+'applicationForm.submit',{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(22000)})
    const json=await response.json().catch(()=>null)
    const receipt=json?.results?.submittedFormInstance?.id
    if(response.ok && json.success===true && receipt && json.results.formMessages?.blocked!==true)result=String(receipt)
  } catch {}
  if(!result)throw Error('Ashby did not return a verified application receipt. Check the employer portal before any retry.')
  return change(state=>{
    const app=state.applications.find(a=>a.id===id)
    if(app.status==='Unconfirmed')app.status='Submitted'
    app.receipt=app.receipt||result
    app.sentResume={id:item.resume.id,text:item.resume.text}
    app.portal={...app.portal,state:'Submitted',message:'Ashby returned a submitted form receipt.',updated:now()}
    app.events.push({date:now(),text:app.portal.message})
    notify(state,'Application submitted',item.job.title,'Applications')
    return app
  })
}
