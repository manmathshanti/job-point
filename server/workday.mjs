// Workday has no list of all its jobs. Each employer has a career site of its
// own there, and this reads one of them. All those sites share one limit for
// how often they answer, so Job Point asks one question at a time, slowly, and
// leaves every Workday site alone for an hour when one says "too many requests".
import { indiaLocation, openTo } from '../shared/job-discovery.mjs'
import { withDetails } from './job-sources.mjs'
import { sharedPage } from './shared-pages.mjs'

const day=86400000
export const pace={gap:2500,rest:60*60000}
let queue=Promise.resolve(),restUntil=0
export const forgetPause=()=>{restUntil=0;filters.clear()}
const checkPause=()=>{if(Date.now()<restUntil)throw Error('Workday asked for a break. Job Point tries again within an hour.')}
function ask(url,body){
  return sharedPage(url+(body?'#'+JSON.stringify(body):''),()=>{
    const turn=queue.then(async()=>{
      checkPause()
      const response=await fetch(url,{...(body?{method:'POST',body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(20000),redirect:'error',
        headers:{Accept:'application/json','User-Agent':'Job Point personal job reader',...(body?{'Content-Type':'application/json'}:{})}})
      if(response.status===429){restUntil=Date.now()+pace.rest;checkPause()}
      if(!response.ok)throw Error('HTTP '+response.status)
      return response.text()
    })
    queue=turn.catch(()=>{}).then(()=>new Promise(resolve=>setTimeout(resolve,pace.gap)))
    return turn
  }).then(JSON.parse)
}

// "https://adobe.wd5.myworkdayjobs.com/en-US/external_experienced/job/…" and
// the shorter forms of it become "adobe.wd5/external_experienced".
export function workdaySlug(value){
  let url
  try{url=new URL(/^https?:/i.test(value)?value:'https://'+value)}catch{return ''}
  const host=url.hostname.toLowerCase().match(/^([a-z0-9-]+\.wd\d+)\.myworkdayjobs\.com$/)?.[1]
  const site=url.pathname.split('/').filter(part=>part&&!/^[a-z]{2}-[a-z]{2}$/i.test(part))[0]
  return host&&/^[a-z0-9_-]{1,80}$/i.test(site||'')?host+'/'+site:''
}
// "Posted Today", "Posted 3 Days Ago", "Posted 30+ Days Ago"
export function postedDay(text,now=Date.now()){
  const ago=/\btoday\b/i.test(text)?0:/\byesterday\b/i.test(text)?1:Number(String(text||'').match(/(\d+)\+? days? ago/i)?.[1]??NaN)
  return Number.isFinite(ago)?new Date(now+5.5*3600000-ago*day).toISOString().slice(0,10):''
}
// Every employer names its filters differently. They are remembered for a day.
const filters=new Map()
const flat=(facets,name)=>(facets||[]).flatMap(item=>item.values?flat(item.values,item.facetParameter||name):item.id?[{name:item.facetParameter||name,label:String(item.descriptor||''),id:item.id}]:[])
const states=/\b(?:Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming)\b/
const group=values=>{const [first]=values;return first?{[first.name]:values.filter(item=>item.name===first.name).slice(0,60).map(item=>item.id)}:null}
export function workdayFilters(facets){
  const all=flat(facets),places=all.filter(item=>/location|country/i.test(item.name)&&!/remote.?type/i.test(item.name))
  const country=name=>places.filter(item=>name.test(item.label.trim()))
  const india=country(/^india$/i),us=country(/^united states(?: of america)?$/i),gulf=country(/^united arab emirates$/i)
  const remote=group(all.filter(item=>/remote.?type/i.test(item.name)&&/\bremote\b/i.test(item.label)&&!/hybrid|\b(?:not|non)\b/i.test(item.label)))
  const at=(countries,reach)=>{
    if(remote&&countries.length)return {...remote,...group(countries)}
    return group(places.filter(item=>/\bremote\b/i.test(item.label)&&reach(item.label)))
  }
  return {
    home:group(india.length?india:places.filter(item=>indiaLocation(item.label))),
    us:at(us,label=>openTo(label)==='United States'||!openTo(label)&&states.test(label)),
    gulf:at(gulf,label=>openTo(label)==='United Arab Emirates')
  }
}
const modeOf=value=>/hybrid/i.test(value)?'Hybrid':/\bremote\b/i.test(value)?'Remote':/on-?\s?site|office/i.test(value)?'On-site':undefined
export async function workdayRows(slug,options){
  const [host,site]=slug.split('/'),home='https://'+host+'.myworkdayjobs.com',api=home+'/wday/cxs/'+host.split('.')[0]+'/'+site
  const search=(appliedFacets,searchText)=>ask(api+'/jobs',{appliedFacets,limit:20,offset:0,searchText})
  checkPause()
  if(!(filters.get(slug)?.until>Date.now())){
    const {facets,jobPostings}=await search({},'')
    if(!Array.isArray(jobPostings))throw Error('Invalid board response')
    filters.set(slug,{...workdayFilters(facets),until:Date.now()+day})
  }
  const known=filters.get(slug),found=new Map()
  const lists=[...options.roles.slice(0,2).map(role=>['home',role]),...['us','gulf'].filter(reach=>options[reach]).map(reach=>[reach,options.roles[0]])].filter(([reach])=>known[reach])
  for(const [reach,role] of lists){
    const {jobPostings}=await search(known[reach],role)
    if(!Array.isArray(jobPostings))throw Error('Invalid board response')
    for(const job of jobPostings){
      if(!job.title||!/^\/job\/[^\s?#]+$/.test(job.externalPath||'')||found.has(job.externalPath))continue
      const text=String(job.locationsText||''),before=options.saved(job.externalPath)
      found.set(job.externalPath,{id:job.externalPath,title:job.title.trim(),url:home+'/'+site+job.externalPath,rev:'1',type:job.timeType,
        // A job in several places only says how many there are.
        location:reach==='home'?indiaLocation(text)?text:'India':'Remote, '+(reach==='us'?'United States':'United Arab Emirates'),
        mode:reach==='home'?modeOf(job.remoteType||''):'Remote',
        // "3 days ago" is counted again on every check, so keep the first answer.
        posted:before?.dateBasis==='Published'?before.posted.slice(0,10):postedDay(job.postedOn)})
    }
  }
  return withDetails(options.keep([...found.values()]),options,async row=>({description:(await ask(api+row.id)).jobPostingInfo?.jobDescription||''}),8)
}
