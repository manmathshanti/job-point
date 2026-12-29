// Public job lists that need no account. Each reader returns plain rows, and
// jobs.mjs turns them into listings. The full text of a posting is read only
// when it is new or has changed, because the free server is small.
import { DomUtils, parseDocument } from 'htmlparser2'
import { indiaLocation, openTo } from '../shared/job-discovery.mjs'
import { sharedPage } from './shared-pages.mjs'

const headers={Accept:'application/json','User-Agent':'Job Point personal job reader'}
const get=(url,{accept,version}={})=>sharedPage(url,async()=>{
  const response=await fetch(url,{headers:{...headers,...(accept?{Accept:accept}:{})},signal:AbortSignal.timeout(20000),redirect:'error'})
  if(!response.ok)throw Error('HTTP '+response.status)
  return response.text()
},version)
const json=async(url,version)=>JSON.parse(await get(url,{version}))
export async function pooled(items,size,action){
  const results=[]
  let next=0
  await Promise.all(Array.from({length:Math.min(size,items.length)},async()=>{while(next<items.length){const index=next++;results[index]=await action(items[index],index)}}))
  return results
}
// `saved(id)` is the listing from an earlier check. `fit(title)` says how close
// a title is to the roles in the profile, from 0 to 1.
export async function withDetails(rows,{saved,fit},read,limit=60){
  const current=row=>{const prior=saved(row.id);return prior?.description&&prior.rev===row.rev?prior:null}
  const wanted=rows.filter(row=>!current(row)).sort((a,b)=>fit(b.title)-fit(a.title)||(Date.parse(b.posted)||0)-(Date.parse(a.posted)||0)).slice(0,limit)
  const details=new Map()
  await pooled(wanted,5,async row=>{
    const detail=await read(row).catch(()=>null)
    if(detail)details.set(row.id,detail)
  })
  return rows.map(row=>{
    const prior=saved(row.id)
    if(details.has(row.id))return {...row,...details.get(row.id)}
    // Without its text the revision stays open, so the next check reads it.
    return current(row)?{...row,url:row.url||prior.url,known:prior}:{...row,url:row.url||prior?.url,rev:'',known:prior}
  }).filter(row=>row.url)
}

export async function greenhouseRows(slug,options){
  const base='https://boards-api.greenhouse.io/v1/boards/'+encodeURIComponent(slug)+'/jobs'
  const {jobs}=await json(base)
  if(!Array.isArray(jobs))throw Error('Invalid board response')
  const rows=jobs.filter(job=>job.absolute_url&&job.title).map(job=>({id:String(job.id),title:job.title.trim(),location:job.location?.name||'',...(/\bremote\b/i.test(job.title)?{mode:'Remote'}:{}),url:job.absolute_url,posted:job.first_published||'',updated:job.updated_at||'',rev:job.updated_at||''}))
  return withDetails(options.keep(rows),options,async row=>({description:(await json(base+'/'+row.id,row.rev)).content||''}))
}

// Some employers type their cities in lower case.
const cityName=city=>String(city||'').trim().replace(/^[a-z]/,letter=>letter.toUpperCase())
export async function smartRecruitersRows(company,options){
  const base='https://api.smartrecruiters.com/v1/companies/'+encodeURIComponent(company)+'/postings',rows=[]
  for(let offset=0,total=1;offset<total&&offset<800;offset+=100){
    const page=await json(base+'?country=in&limit=100&offset='+offset)
    if(!Array.isArray(page.content))throw Error('Invalid board response')
    total=page.totalFound
    rows.push(...page.content.map(job=>({id:String(job.id),title:String(job.name||'').trim(),location:[cityName(job.location?.city),'India'].filter(Boolean).join(', '),
      mode:job.location?.remote?'Remote':job.location?.hybrid?'Hybrid':'On-site',type:job.typeOfEmployment?.label,posted:job.releasedDate||'',rev:job.releasedDate||'1'})))
    if(!page.content.length)break
  }
  return withDetails(options.keep(rows),options,async row=>{
    const detail=await json(base+'/'+row.id,row.rev),sections=detail.jobAd?.sections||{}
    return {url:detail.postingUrl||detail.applyUrl,description:['jobDescription','qualifications','additionalInformation'].map(key=>sections[key]?.text).filter(Boolean).join('<br>')}
  },30)
}

const lakh=value=>String(Math.round(value/1e4)/10)
function salaryText({minSalary:low,maxSalary:high,currency,salaryPeriod}){
  if(!low&&!high||!currency)return ''
  const range=format=>[low,high].filter(Boolean).map(format).filter((value,index,all)=>all.indexOf(value)===index).join('–')
  const yearly={annual:1,yearly:1,monthly:12}[salaryPeriod]
  if(currency==='INR'&&yearly)return '₹'+range(value=>lakh(value*yearly))+' LPA'
  return currency+' '+range(value=>Math.round(value).toLocaleString('en-US'))+({annual:' a year',yearly:' a year',monthly:' a month',weekly:' a week',daily:' a day',hourly:' an hour'}[salaryPeriod]||'')
}
// The lists below are remote job boards that allow other apps to read them.
// Each asks for an unchanged link to the job on its own site and for its name,
// and Job Point shows both. `keep` drops jobs that somebody in India cannot take
// and jobs outside your roles. Its second argument is how many were read.
const list=value=>(Array.isArray(value)?value:[value]).map(item=>item?.name||item).filter(item=>typeof item==='string'&&item.trim())
const people=['India','United States']
function places(names,fallback='Worldwide'){
  if(!names.length)return fallback
  const known=people.find(name=>names.some(item=>openTo(item)===name))
  return known||names.map(openTo).find(Boolean)||''
}
// Closed jobs leave the list with the next check.
export async function himalayasRows(roles,{keep,us=true,gulf=true,junior=false,incomplete}){
  const found=new Map(),began=Date.now()
  const level=junior?{seniority:'Entry-level,Mid-level'}:{}
  const lists=[[{country:'IN'},4,2],[{worldwide:'true'},4,1],...(us?[[{country:'US',exclude_worldwide:'true',...level},4,2],[{country:'US',exclude_worldwide:'true',employment_type:'Contractor'},2,1]]:[]),...(gulf?[[{country:'AE',exclude_worldwide:'true'},2,1]]:[]),[{country:'IN',employment_type:'Contractor'},2,1]]
  const asks=lists.flatMap(([filter,count,pages])=>roles.slice(0,count).map(role=>({filter,role,pages})))
  let answered=0,problem
  await pooled(asks,2,async({filter,role,pages})=>{
    for(let page=1;page<=pages&&Date.now()-began<40000;page++){
      try{
        const {jobs}=await json('https://himalayas.app/jobs/api/search?'+new URLSearchParams({q:role,...filter,sort:'recent',ai_training:'hide',page:String(page)}))
        if(!Array.isArray(jobs))throw Error('Invalid job list')
        answered++
        for(const job of jobs)if(job.guid&&job.applicationLink&&!(job.expiryDate*1000<Date.now()))found.set(job.guid,job)
        if(jobs.length<20)break
      }catch(error){problem=error;break}
    }
  })
  if(!answered)throw problem||Error('Invalid job list')
  if(problem||Date.now()-began>=40000)incomplete?.()
  return keep([...found.values()].map(job=>({id:job.guid,title:String(job.title||'').trim(),company:job.companyName,location:places(list(job.locationRestrictions)),
    mode:'Remote',type:job.employmentType,salary:salaryText(job),url:job.applicationLink,description:job.description||'',logo:job.companyLogo,
    // The date moves when the employer edits the job, so it is not "posted".
    updated:job.pubDate?new Date(job.pubDate*1000).toISOString():''})),found.size)
}

export async function remoteOkRows({keep}){
  const rows=(await json('https://remoteok.com/api')).filter(row=>row.id&&row.position)
  return keep(rows.map(row=>({id:String(row.id),title:String(row.position).trim(),company:row.company,location:places(list(row.location),''),mode:'Remote',
    salary:row.salary_min?salaryText({minSalary:row.salary_min,maxSalary:row.salary_max,currency:'USD',salaryPeriod:'annual'}):'',type:'',url:row.url,description:row.description||'',posted:row.date||'',logo:row.company_logo})),rows.length)
}

export async function jobicyRows({keep,gulf=true,incomplete}){
  const base='https://jobicy.com/api/v2/remote-jobs?count=100&',rows=new Map()
  for(const query of ['industry=data-science','industry=engineering','geo=anywhere','geo=apac',...(gulf?['geo=uae']:[])]){
    const answer=await json(base+query).catch(error=>({error}))
    if(query==='industry=data-science'&&!Array.isArray(answer.jobs))throw answer.error||Error('Invalid job list')
    if(!Array.isArray(answer.jobs))incomplete?.()
    for(const job of answer.jobs||[])rows.set(String(job.id),job)
  }
  return keep([...rows.values()].map(job=>({id:String(job.id),title:plain(job.jobTitle).trim(),company:plain(job.companyName),location:places(String(job.jobGeo||'').split(/\s*,\s*/).filter(Boolean)),mode:'Remote',
    type:list(job.jobType).join(', '),salary:salaryText({minSalary:job.salaryMin,maxSalary:job.salaryMax,currency:job.salaryCurrency,salaryPeriod:job.salaryPeriod}),url:job.url,description:job.jobDescription||job.jobExcerpt||'',posted:job.pubDate||'',logo:job.companyLogo})),rows.size)
}

async function feedItems(url){
  const xml=parseDocument(await get(url,{accept:'application/rss+xml, application/xml'}),{xmlMode:true})
  const items=DomUtils.findAll(node=>node.name==='item',xml.children)
  if(!items.length&&!DomUtils.findOne(node=>node.name==='rss',xml.children))throw Error('Invalid job feed')
  return items.map(item=>{
    const child=name=>item.children.find(node=>node.name===name)
    return {text:name=>{const node=child(name);return node?DomUtils.textContent(node).trim():''},link:name=>child(name)?.attribs?.url||''}
  })
}
const isoDate=value=>{const time=Date.parse(value);return Number.isFinite(time)?new Date(time).toISOString():''}
export function weWorkRemotelyRow(item){
  const [,company='',title='']=item.text('title').match(/^(.*?):\s+(.*)$/s)||[]
  // "Anywhere in the World" can still come with a list of countries. A job is
  // open to India only when India is on it.
  const countries=item.text('country'),region=item.text('region')
  const place=openTo(region),listed=!countries||/\bIndia\b/.test(countries)
  const location=place==='United States'||listed?place:''
  return {id:item.text('guid')||item.text('link'),title:title.trim(),company:company.trim(),location,mode:'Remote',type:item.text('type'),
    url:item.text('link'),description:item.text('description'),posted:isoDate(item.text('pubDate')),logo:item.link('media:content')}
}
export async function weWorkRemotelyRows({keep,incomplete}){
  const rows=new Map(),site='https://weworkremotely.com/'
  for(const path of ['remote-jobs.rss','categories/remote-programming-jobs.rss','categories/remote-back-end-programming-jobs.rss','categories/remote-devops-sysadmin-jobs.rss']){
    const items=await feedItems(site+path).catch(error=>{if(path==='remote-jobs.rss')throw error;incomplete?.();return []})
    for(const row of items.map(weWorkRemotelyRow))if(row.id&&row.title)rows.set(row.id,row)
  }
  return keep([...rows.values()],rows.size)
}
// Its feed holds only jobs that people can do from any country.
export async function realWorkRows({keep}){
  const items=await feedItems('https://www.realworkfromanywhere.com/rss.xml')
  return keep(items.map(item=>{
    const company=item.text('author'),title=item.text('title')
    return {id:item.text('guid')||item.text('link'),title:company&&title.endsWith(' at '+company)?title.slice(0,-company.length-4).trim():title,company,location:'Worldwide',mode:'Remote',type:'',
      url:item.text('link'),description:item.text('description'),posted:isoDate(item.text('pubDate')),logo:item.link('enclosure')}
  }).filter(row=>row.id&&row.title),items.length)
}

export async function workingNomadsRows({keep}){
  const jobs=await json('https://www.workingnomads.com/api/exposed_jobs/')
  if(!Array.isArray(jobs))throw Error('Invalid job list')
  return keep(jobs.filter(job=>job.url&&job.title).map(job=>({id:job.url,title:plain(job.title).trim(),company:plain(job.company_name),location:openTo(job.location),mode:'Remote',type:'',
    url:job.url,description:job.description||'',posted:isoDate(job.pub_date)})),jobs.length)
}

// Hacker News, run by Y Combinator, has a monthly thread in which companies
// post their own openings. The first line is "Company | Role | Place | …".
const role=/\b(?:engineers?|developers?|scientists?|researchers?|architects?|programmers?|swe|sde|mlops|devops|full[ -]?stack|back[ -]?end|front[ -]?end)\b/i
const plain=html=>String(html||'').replace(/<p>/g,'\n').replace(/<[^>]+>/g,'').replace(/&#x([0-9a-f]+);/gi,(_,code)=>String.fromCodePoint(parseInt(code,16))).replace(/&quot;/g,'"').replace(/&gt;/g,'>').replace(/&lt;/g,'<').replace(/&amp;/g,'&')
export function hackerNewsRow(comment,us=true){
  const [head='']=plain(comment.comment_text).trim().split('\n'),parts=head.split(/\s*[|]\s*|\s+[–—]\s+/).map(part=>part.trim()).filter(Boolean)
  if(parts.length<3)return null
  const company=parts[0].replace(/\s*\((?:https?:|www\.)[^)]*\)|https?:\S+/gi,'').trim(),title=parts.slice(1).find(part=>role.test(part)&&part.length<150)
  const place=parts.slice(1).filter(part=>part!==title&&/\b(?:remote|on-?site|hybrid|india)\b/i.test(part)||indiaLocation(part)||/^(?:usa?|united states|worldwide|anywhere|global)(?: only)?$/i.test(part)).join(', ')
  const open=openTo(place)
  // "Remote (US or Canada)" is for people who live there. An office is not remote.
  if(!company||!title||!open||open!=='India'&&!/\bremote\b/i.test(place)||open==='United States'&&!us)return null
  const pay=parts.find(part=>/(?:₹|\bINR\b|\$|€|£|\bUSD\b)\s*\d|\bLPA\b/.test(part)&&part!==title&&part.length<50)
  return {id:String(comment.objectID),title,company:company.slice(0,100),location:open,
    mode:/\bremote\b/i.test(place)?'Remote':/hybrid/i.test(place)?'Hybrid':'On-site',salary:pay||'',type:/\bfull[ -]?time\b/i.test(head)?'Full-time':/\bcontract\b/i.test(head)?'Contract':/\bintern/i.test(head)?'Internship':'',
    url:'https://news.ycombinator.com/item?id='+comment.objectID,description:comment.comment_text,posted:comment.created_at||''}
}
export async function hackerNewsRows({keep,us=true}){
  const api='https://hn.algolia.com/api/v1/'
  const {hits}=await json(api+'search_by_date?tags=story,author_whoishiring&hitsPerPage=8')
  const thread=hits?.find(story=>/who is hiring/i.test(story.title))
  if(!thread)throw Error('The monthly thread was not found.')
  const rows=[]
  let read=0
  for(let page=0,pages=1;page<pages&&page<4;page++){
    const result=await json(api+'search?tags=comment,story_'+thread.objectID+'&hitsPerPage=250&page='+page)
    pages=result.nbPages
    rows.push(...result.hits.filter(item=>String(item.parent_id)===thread.objectID).map(comment=>hackerNewsRow(comment,us)).filter(Boolean))
    read+=result.hits.length
  }
  return keep(rows,read)
}
