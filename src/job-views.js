// The ways to look at jobs. Home, the Jobs page and its tabs share them.
import { openBoards } from '../shared/open-boards.mjs'

const fits=job=>job.match.relevant??job.match.score>=75
// Boards do not always give a posting date. Those jobs come after the dated
// ones: first what was updated last, then what has no date at all.
const time=(job,...bases)=>bases.includes(job.dateBasis)?Date.parse(job.posted)||0:0
export const newestFirst=(a,b)=>time(b,'Posted','Published')-time(a,'Posted','Published')||time(b,'Last updated')-time(a,'Last updated')||b.match.score-a.match.score
// Below this, a job has the right kind of title but asks for much more
// experience or for other skills.
export const closeFit=job=>job.match.score>=60
// Remote, but meant for people who live in that country.
export const abroadOnly=job=>job.reach==='us'||job.reach==='gulf'
export const jobViews={
  you:{name:'For you',title:'Jobs for you',about:'In India and remote, for your roles',has:job=>fits(job)&&!abroadOnly(job)},
  world:{name:'Worldwide',title:'Remote jobs worldwide',about:'Remote, open to people in India',has:job=>fits(job)&&job.reach==='world'},
  us:{name:'US remote',title:'US remote jobs',about:'Remote, for employers in the US',has:job=>fits(job)&&job.reach==='us'},
  gulf:{name:'Dubai & Gulf',title:'Remote jobs in Dubai and the Gulf',about:'Remote, for employers in the Gulf',has:job=>fits(job)&&job.reach==='gulf'},
  freelance:{name:'Freelance',title:'Freelance and contract jobs',about:'Paid by project or contract',has:job=>fits(job)&&job.freelance}
}
export function viewCounts(data){
  const hidden=new Set(data.hidden),live=data.jobs.filter(job=>!job.sample&&!job.archived&&!hidden.has(job.id))
  return Object.fromEntries(Object.entries(jobViews).map(([id,view])=>[id,live.filter(view.has).length]))
}
export const shownViews=data=>Object.keys(jobViews).filter(id=>!['us','gulf'].includes(id)||data.settings[id+'Remote']!==false)
export const openTab=view=>view==='you'?{profile:'1',role:'all',age:'all'}:{reach:view,role:'all',age:'all'}
export const companyPages='Company pages'
export const boardNames=data=>[...data.boards.map(board=>board.name),...Object.values(openBoards).map(board=>board.name)]
