// What each application needs next, in plain words. Home and Applications share it.
import { usesHelper } from './board-status'
import { canAutoApply, currentPortal } from './helper'
import { helperVersion, isOlderVersion } from '../shared/helper-version.mjs'

export const stageGroups=[
  ['needs','Needs you',['Needs input','Unconfirmed']],
  ['ready','Ready to send',['Queued','Ready to apply']],
  ['sent','Sent',['Submitted','Assessment']],
  ['interview','Interviews',['Interview']],
  ['offer','Offers',['Offer']],
  ['closed','Closed',['Rejected','Withdrawn','Closed']]
]
const employerSite=/takes applications on its own website/i
// Boards sometimes give an email address as the company, and checks made before
// the engine marked employer-site jobs only say so in their message.
export function tidy(data){
  const jobs=new Map(data.jobs.map(job=>[job.id,job]))
  for(const job of data.jobs)if(/\S@\S/.test(job.company||''))job.company='Company not listed'
  for(const app of data.applications){
    const job=jobs.get(app.jobId)
    if(job?.browserApply&&['Queued','Needs input'].includes(app.status)&&employerSite.test(boardMessage(app,job.browserApply)))job.external=true
  }
  return data
}
// An expired posting needs nothing from the user.
export function shownStatus(data,app){
  if(!['Queued','Needs input'].includes(app.status))return app.status
  if(app.portal?.state==='Unavailable')return 'Closed'
  const job=data.jobs.find(item=>item.id===app.jobId)
  if(job?.external)return 'Needs input'
  if(app.status==='Queued')return app.status
  // Nothing is left to answer or connect, so it is only waiting to be sent.
  return app.portal&&!currentPortal(data,app,job)&&!unanswered(app).length?'Queued':app.status
}
export const groupOf=(data,app)=>stageGroups.find(([,,stages])=>stages.includes(shownStatus(data,app)))?.[0]||'ready'
export const unanswered=app=>(app.questions||[]).filter(item=>item.required&&!item.value)
export const boardMessage=(app,provider)=>[...(app.events||[])].reverse().find(event=>String(event.text||'').startsWith((provider||'')+' · '))?.text.replace(/^[^·]+·\s*/,'')||''
export function reasonFor(data,app,job){
  if(job?.external)return 'This employer takes applications on its own website.'
  if(app.portal&&!currentPortal(data,app,job))return ''
  const event=boardMessage(app,job?.browserApply)
  return ['Needs input','Unconfirmed'].includes(app.status)?event||app.portal?.message||'':app.portal?.message||event
}
// Jobs you opened on an employer's own website, still without an answer.
export function openVisits(data){
  const applied=new Set(data.applications.map(app=>app.jobId))
  return (data.visits||[]).filter(visit=>!visit.answer&&!(visit.jobId&&applied.has(visit.jobId))&&Date.now()-Date.parse(visit.at)<14*864e5)
}
// Applications that Job Point can send as soon as you approve them.
export function queueFor(data,{helper,isConnected}){
  const queued=data.applications.flatMap(app=>{
    if(app.sample||!(shownStatus(data,app)==='Queued'||app.status==='Needs input'&&app.portal?.state==='Connection needed'))return []
    const job=data.jobs.find(item=>item.id===app.jobId)
    if(!job||!job.browserApply||job.archived||job.match.blocked||unanswered(app).length)return []
    const board=data.boards.find(item=>item.name===job.browserApply)
    const needsConnection=board&&!helper.checking&&!isConnected(board)
    if(!needsConnection&&!canAutoApply(data,job,helper))return []
    return [{app,job,board,needsConnection}]
  })
  return {ready:queued.filter(item=>!item.needsConnection).slice(0,5),waiting:queued.filter(item=>item.needsConnection)}
}
const profileParts=[['name','your name'],['email','your email'],['phone','your phone number'],['roles','the jobs you want'],['skills','your skills'],['experience','your years of experience'],['notice','your notice period'],['resume','your resume']]
export function profileProgress(profile){
  const filled=([key])=>!profile.demo&&String(profile[key]??'').trim()!==''
  const missing=profileParts.filter(part=>!filled(part)).map(([,label])=>label)
  return {missing,percent:Math.round((profileParts.length-missing.length)/profileParts.length*100)}
}
// Somebody new first says which jobs they want. The owner of the online
// Job Point starts with an example instead.
export const isNew=data=>(data.account?.owner===false||Boolean(data.localHelper))&&!data.profile.roles&&!data.profile.title
export const listed=items=>items.length<2?items.join(''):items.slice(0,-1).join(', ')+' and '+items.at(-1)

export function helperNeed(data,helper){
  if(!usesHelper(data)||helper.checking)return ''
  if(!helper.installed)return 'install'
  return !(helper.protocol>=2)||isOlderVersion(helper.version)?'update':''
}
// Everything that waits for a decision or an answer. Each entry has one button.
export function actionsFor(data,board){
  const {helper,isConnected}=board
  const list=[]
  const add=(kind,id,title,text,button,...to)=>list.push({kind,id,title,text,button,to})
  const jobs=new Map(data.jobs.map(job=>[job.id,job]))
  const need=helperNeed(data,helper)
  if(need==='install')add('helper','helper','Add Job Point Helper to Chrome','It brings in your jobs from '+listed(data.boards.map(item=>item.name))+', and applies for you. You need Chrome on a computer and about three minutes.','Set it up','connect')
  if(need==='update')add('helper','helper','Update Job Point Helper to '+helperVersion,'You have '+(helper.version||'an older version')+'. The new one finds more jobs and applies more safely.','Update','connect')
  for(const app of data.applications){
    if(app.sample)continue
    const job=jobs.get(app.jobId),questions=unanswered(app).length
    const role=(job?.title||'this job')+(job?.company?' at '+job.company:'')
    if(app.status==='Unconfirmed')add('check','app-'+app.id,'Was this application sent?',role+'. Job Point clicked Apply but saw no confirmation.','Check','applications',{id:app.id})
    else if(questions&&['Queued','Needs input','Ready to apply'].includes(app.status)&&shownStatus(data,app)!=='Closed')add('answer','app-'+app.id,questions===1?'Answer 1 question':'Answer '+questions+' questions',role+'. Nothing is sent until you answer.','Answer','applications',{id:app.id})
    else if(job?.external&&app.opened&&shownStatus(data,app)==='Needs input')add('check','app-'+app.id,'Did you finish this application?',role+'. You opened it on the employer’s website.','Answer','applications',{id:app.id})
    else if(job?.external&&shownStatus(data,app)==='Needs input')add('check','app-'+app.id,'Apply on the employer’s website',role+'. This employer only takes applications there.','Open','applications',{id:app.id})
    else if(shownStatus(data,app)==='Needs input'&&app.portal?.state!=='Connection needed')add('check','app-'+app.id,'Finish this application',role+'. '+reasonFor(data,app,job),'Open','applications',{id:app.id})
  }
  const visits=openVisits(data)
  if(visits.length)add('check','visits',visits.length===1?'Did you apply to this job?':'Did you apply to these '+visits.length+' jobs?',listed(visits.slice(0,3).map(visit=>visit.company))+(visits.length>3?' and more':'')+'. You opened '+(visits.length===1?'it':'them')+' on the employer’s website.','Answer','applications')
  const {ready,waiting}=queueFor(data,board)
  const away=[...new Map(waiting.filter(item=>item.board).map(item=>[item.board.id,item])).values()]
  for(const {board:item,app} of away){
    const count=waiting.filter(row=>row.board?.id===item.id).length
    add('board','board-'+item.id,'Connect '+item.name,count+(count===1?' application is':' applications are')+' waiting for this account.','Connect','connect',{board:item.id,application:app.id})
  }
  if(ready.length)add('send','ready',ready.length===1?'1 application is ready to send':ready.length+' applications are ready to send',(ready.length>3?ready.slice(0,3).map(({job})=>job.company).join(', ')+' and more':listed(ready.map(({job})=>job.company)))+'. You approve before anything goes out.','Review','applications',{stage:'ready'})
  if(!helper.checking&&!need){
    const open=data.boards.filter(item=>!isConnected(item)&&!away.some(row=>row.board.id===item.id))
    if(open.length===data.boards.length)add('board','boards','Connect your job boards','Bring jobs from '+listed(data.boards.map(item=>item.name))+' into one list.','Connect job boards','connect')
    else if(open.length)add('board','boards','Connect '+listed(open.map(item=>item.name)),'Add '+(open.length===1?'its':'their')+' jobs to your list.','Connect','connect',{board:open[0].id})
  }
  const reply=data.inbox.find(mail=>!mail.seen&&['Interview','Offer','Assessment'].includes(mail.kind))
  if(reply)add('mail','mail-'+reply.id,reply.kind==='Interview'?'You have an interview invitation':reply.kind==='Offer'?'You have an offer':'You have an assessment to do',reply.subject,'Read','inbox')
  const {missing}=profileProgress(data.profile)
  if(missing.length)add('profile','profile',data.profile.demo?'Tell Job Point about you':'Finish your profile',data.profile.demo?'Upload your resume and Job Point ranks every job for you.':'Add '+listed(missing.slice(0,3))+'. Forms then fill themselves.',data.profile.demo?'Add resume':'Finish','profile')
  return list
}
