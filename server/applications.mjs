import { read, change, now, notify } from './store.mjs'
import { isOwner } from './person.mjs'
import { applicationPdf, audit, tailor } from './resume.mjs'
import { match } from './jobs.mjs'

const env=process.env
export const greenhouseEnabled=()=>isOwner()&&Boolean(env.GREENHOUSE_BOARD && env.GREENHOUSE_BOARD_KEY)
const note=(app,text)=>app.events.push({date:now(),text})
export function queue(jobId) {
  return change(state=>{
    const job=state.jobs.find(j=>j.id===jobId)
    if(!job || job.archived || match(job,state.profile).blocked) throw Error('This job is no longer eligible.')
    const existing=state.applications.find(a=>a.jobId===jobId)
    if(existing) return existing
    const app={id:crypto.randomUUID(),jobId,status:'Queued',created:now(),events:[],questions:[],sample:job.sample,resumeId:'',receipt:''}
    note(app,job.sample?'Demo application queued':'Application queued for review')
    state.applications.unshift(app)
    return app
  })
}
export async function prepare(id,useAI=false,useOriginal=false) {
  const state=read()
  const app=state.applications.find(a=>a.id===id)
  const job=state.jobs.find(j=>j.id===app?.jobId)
  if(!app || !job) throw Error('Application not found.')
  if(!['Queued','Needs input','Ready to apply'].includes(app.status)) throw Error('This application is already past preparation.')
  if(job.archived || match(job,state.profile).blocked) throw Error('This job is no longer eligible.')
  const existing=state.resumes.find(r=>r.id===app.resumeId) || state.resumes.find(r=>r.jobId===job.id)
  const file=state.masterPdf
  if(useOriginal && (job.sample || !file || state.profile.demo))throw Error('Upload a personal master PDF before using the original resume.')
  const resume=useOriginal?{
    id:crypto.randomUUID(),jobId:job.id,title:job.title,company:job.company,text:file.text,fileHash:file.hash,evidence:[],
    model:'Original PDF',created:now(),updated:now(),sample:false,audit:audit(file.text,job)
  }:existing || await tailor(state.profile,job,useAI)
  return change(draft=>{
    const current=draft.applications.find(a=>a.id===id)
    if(!current || !['Queued','Needs input','Ready to apply'].includes(current.status)) throw Error('The application changed during preparation.')
    if(!draft.resumes.some(v=>v.id===resume.id)) draft.resumes.unshift(resume)
    const saved=draft.answers
    current.questions=current.questions.map(q=>q.value || !saved[q.label.toLowerCase()]?q:{...q,value:saved[q.label.toLowerCase()],origin:'Remembered'})
    current.status=current.questions.some(q=>q.required && !q.value)?'Needs input':'Ready to apply'
    current.resumeId=resume.id
    note(current,'Resume selected · '+resume.model)
    if(current.status==='Needs input') notify(draft,'Application needs an answer',job.title,'Applications')
    return current
  })
}
export function question(id,body) {
  return change(state=>{
    const app=state.applications.find(a=>a.id===id)
    if(!app) throw Error('Application not found.')
    if(!['Queued','Needs input','Ready to apply'].includes(app.status)) throw Error('This application is already past preparation.')
    const q=app.questions.find(v=>v.id===body.questionId)
    const label=body.label || q?.label
    if(!label) throw Error('Enter a screening question.')
    const lookup=label.toLowerCase()
    const p=state.profile
    // The right to work in one country does not say whether you need a sponsor, so
    // a question about sponsorship is always left to you.
    const fromProfile=[[/notice|start date/,p.notice],[/^(?!.*sponsor).*work authori[sz]/,p.workAuthorization],[/^(?:how many )?(?:total )?years of (?:(?:total|work|professional) )*experience(?: do you have)?\W*$/,p.experience],[/expected (?:ctc|salary|compensation)/,p.salary?p.salary+' LPA':''],[/current location|city we can find you/,p.city]].find(([pattern,value])=>value && pattern.test(lookup))
    const value=body.value?.trim() || q?.value || state.answers[lookup] || fromProfile?.[1] || ''
    const origin=body.value?.trim() ? 'You' : q?.origin || (state.answers[lookup]?'Remembered':fromProfile?'Profile':'Needs input')
    // Keep the choices and limits that the board gave for this question.
    const item={ ...q,id:q?.id || crypto.randomUUID(),label,value,origin,required:body.required!==false }
    app.questions=[...app.questions.filter(v=>v.id!==item.id),item]
    if(body.remember && value) state.answers[lookup]=value
    app.status=app.questions.some(v=>v.required && !v.value)?'Needs input':app.resumeId?'Ready to apply':'Queued'
    note(app,(value?'Answered from '+origin+': ':'Needs input: ')+label)
    return item
  })
}
export async function greenhouseSubmit(id,receiptAccepted) {
  if(!greenhouseEnabled() || !receiptAccepted) throw Error('This action requires the authorized employer connector and your application approval.')
  const state=read()
  const app=state.applications.find(a=>a.id===id)
  const job=state.jobs.find(j=>j.id===app?.jobId)
  const resume=state.resumes.find(r=>r.id===app?.resumeId)
  const p=state.profile
  if(!job || job.sample || job.archived || job.slug!==env.GREENHOUSE_BOARD || job.source!=='Greenhouse' || match(job,p).blocked) throw Error('This employer is outside the authorized Greenhouse board.')
  if(!resume || resume.sample || app.status!=='Ready to apply' || p.demo || !p.name?.includes(' ') || !p.email) throw Error('Review a real profile and prepared resume before submitting.')
  const board='https://boards-api.greenhouse.io/v1/boards/'+encodeURIComponent(job.slug)+'/jobs/'+encodeURIComponent(job.platformId)
  const listing=await fetch(board+'?questions=true',{signal:AbortSignal.timeout(12000)})
  if(!listing.ok) throw Error('The listing is unavailable.')
  const form=await listing.json()
  const questions=[...(form.questions || []),...(form.location_questions || []),...(form.compliance || [])]
  if(form.data_compliance?.some(x=>x.requires_processing_consent||x.requires_retention_consent) || form.demographic_questions?.questions?.some(x=>x.required)) throw Error('Open the employer form to review the required consent questions.')
  const fields=new FormData()
  const [first,...last]=p.name.trim().split(/\s+/)
  fields.set('first_name',first)
  fields.set('last_name',last.join(' '))
  fields.set('email',p.email)
  if(p.phone) fields.set('phone',p.phone)
  fields.set('resume',new Blob([await applicationPdf(resume)],{type:'application/pdf'}),'Resume.pdf')
  for(const q of questions){
    for(const field of q.fields || []){
      if(fields.has(field.name)) continue
      const answer=app.questions.find(a=>a.label===q.label)?.value
      if(answer && field.type==='input_text') fields.set(field.name,answer)
      else if(q.required) throw Error('Open the employer form to complete: '+q.label)
    }
  }
  change(draft=>{
    const current=draft.applications.find(a=>a.id===id)
    if(current.status!=='Ready to apply') throw Error('The application changed. Check its activity before retrying.')
    current.status='Unconfirmed'
    current.attemptResume={id:resume.id,text:resume.text}
    note(current,'Application sent for employer confirmation')
  })
  const response=await fetch(board,{method:'POST',body:fields,headers:{Authorization:'Basic '+Buffer.from(env.GREENHOUSE_BOARD_KEY+':').toString('base64')},signal:AbortSignal.timeout(20000)})
  const result=await response.json().catch(()=>null)
  if(!response.ok || !result || result.errors?.length || !(result.success===true || result.id)){
    change(draft=>note(draft.applications.find(a=>a.id===id),'Confirmation missing · HTTP '+response.status))
    throw Error('The employer did not return a confirmed receipt. Check the original site before trying again.')
  }
  return change(draft=>{
    const current=draft.applications.find(a=>a.id===id)
    current.status='Submitted'
    current.receipt=String(result.id || 'Greenhouse API confirmed success')
    current.sentResume={id:resume.id,text:resume.text}
    note(current,'Employer confirmed the application · '+current.receipt)
    notify(draft,'Application submitted',job.title,'Applications')
    return current
  })
}
export function exampleResume(job) {
  const text='Alex Morgan\nFrontend Engineer · Bengaluru\n\nSKILLS\nReact, TypeScript, Next.js, CSS, Design Systems\n\nEXPERIENCE\nBuilt accessible components for 8 product teams.\nImproved page load performance by 21%.\nLed a migration to a shared TypeScript library.\n\nEDUCATION\nBachelor of Engineering'
  return {id:crypto.randomUUID(),jobId:job.id,title:job.title,company:job.company,text,model:'Example resume',created:now(),updated:now(),sample:true,evidence:[],audit:audit(text,job)}
}
