export const HOUR=3600000
export const DAY=24*HOUR
export const MAX_AGE=8*DAY
export const windows=[
  ['1h','Past hour',HOUR],['2h','2 hours',2*HOUR],['24h','24 hours',DAY],
  ['2d','2 days',2*DAY],['3d','3 days',3*DAY],['4d','4 days',4*DAY],['8d','8 days',MAX_AGE],['all','All',Infinity]
]
const dateOnly=/^\d{4}-\d{2}-\d{2}$/
export const published=(job)=>job.sample || ['Published','Posted'].includes(job.dateBasis)
export function parsePublication(value){
  if(typeof value!=='string'||!value.trim())return null
  const raw=value.trim()
  const precision=dateOnly.test(raw)||!/[T ]\d{1,2}:\d{2}/.test(raw)?'day':'time'
  const time=Date.parse(precision==='day'&&!dateOnly.test(raw)?raw+' UTC':raw)
  if(!Number.isFinite(time)||time<=0||time>Date.now()+DAY)return null
  return {posted:new Date(time).toISOString(),postingPrecision:precision,dateBasis:'Published'}
}
const indiaOffset=5.5*HOUR
export const indiaDate=(time=Date.now())=>new Date(time+indiaOffset).toISOString().slice(0,10)
// Whole calendar days in India since a listing that only has a date.
const daysSince=(stamp,now)=>Math.round((Date.parse(indiaDate(now))-Date.parse(new Date(stamp).toISOString().slice(0,10)))/DAY)
export function withinWindow(job,range=MAX_AGE,now=Date.now()){
  const stamp=Date.parse(job.posted)
  if(!published(job)||!Number.isFinite(stamp))return false
  if(job.postingPrecision==='day'){
    const days=daysSince(stamp,now)
    return range>=DAY&&days>=0&&days*DAY<Math.min(range,MAX_AGE)
  }
  if(stamp>now)return false
  return now-stamp<=Math.min(range,MAX_AGE)
}
export function postingLabel(job,now=Date.now()){
  if(!published(job)){
    const changed=job.dateBasis==='Last updated'?Date.parse(job.posted):NaN
    if(!Number.isFinite(changed))return 'Posting date unavailable'
    const days=Math.max(0,Math.floor((now-changed)/DAY))
    return days===0?'Updated today':days===1?'Updated yesterday':'Updated '+days+' days ago'
  }
  const stamp=Date.parse(job.posted)
  if(!Number.isFinite(stamp))return 'Posting date unavailable'
  const elapsed=Math.max(0,now-stamp)
  if(job.postingPrecision==='day'){
    const days=Math.max(0,daysSince(stamp,now))
    return days===0?'Posted today':days===1?'Posted yesterday':'Posted '+days+' days ago'
  }
  if(elapsed<HOUR)return elapsed<60000?'Posted just now':'Posted '+Math.floor(elapsed/60000)+'m ago'
  if(elapsed<DAY)return 'Posted '+Math.floor(elapsed/HOUR)+'h ago'
  const days=Math.floor(elapsed/DAY)
  return 'Posted '+days+(days===1?' day ago':' days ago')
}

export const cities=['Noida','Delhi NCR','Mumbai','Pune','Bengaluru','Hyderabad','Chennai','Gurugram','Kolkata','Ahmedabad','Kochi','Jaipur','Remote']
const cityTerms={
  'noida':/\b(?:noida|greater noida)\b/i,
  'delhi ncr':/\b(?:delhi|ncr|new delhi|gurugram|gurgaon|noida|ghaziabad|faridabad)\b/i,
  'mumbai':/\b(?:mumbai|bombay|thane|navi mumbai)\b/i,
  'pune':/\b(?:pune|poona|pimpri|hinjawadi)\b/i,
  'bengaluru':/\b(?:bengaluru|bangalore)\b/i,
  'hyderabad':/\b(?:hyderabad|secunderabad)\b/i,
  'gurugram':/\b(?:gurugram|gurgaon)\b/i,
  'kolkata':/\b(?:kolkata|calcutta)\b/i,
  'kochi':/\b(?:kochi|cochin|ernakulam)\b/i
}
export function matchesCity(job,city){
  const key=String(city||'').trim().toLowerCase()
  if(!key)return true
  if(key==='remote')return job.mode==='Remote'||/\bremote\b/i.test(job.location)
  return cityTerms[key]?.test(job.location)??job.location.toLowerCase().includes(key)
}
export function indiaLocation(location){
  return /\b(?:india|chandigarh|indore|lucknow|surat|bhubaneswar|nagpur|trivandrum|thiruvananthapuram|vadodara|coimbatore)\b|^IN\s*,/i.test(location)||
    cities.some(city=>city!=='Remote'&&matchesCity({location},city))
}

// Where somebody can live who takes a remote job. "Anywhere in the US" is not
// anywhere, and Asia and APAC include India.
const everywhere=/\b(?:worldwide|world[- ]wide|global(?:ly)?|anywhere(?!\s+(?:in|within)\s+(?!the world))|any ?time ?zone)\b/i
const asia=/\b(?:apac|asia(?:[- ]pacific)?)\b/i
const unitedStates=/\b(?:United States|USA?|North America|Americas)\b|\bU\.S\.|\b(?:united states|UNITED STATES|usa|north america)\b/
const emirates=/\b(?:United Arab Emirates|UAE|Dubai|Abu Dhabi|Sharjah)\b|\bU\.A\.E\./i,middleEast=/\b(?:Middle East|MENA|GCC|Gulf countries|Gulf region)\b/i
export function openTo(place){
  const text=String(place||'')
  return indiaLocation(text)?'India':everywhere.test(text)?'Worldwide':asia.test(text)?'Asia':unitedStates.test(text)?'United States':emirates.test(text)?'United Arab Emirates':middleEast.test(text)?'Middle East':''
}
// 'home': in India or open to India. 'world': remote for people anywhere.
// 'us': remote, but meant for people who live in the United States.
// 'gulf': remote, but meant for people who live in Dubai or elsewhere in the Gulf.
export function reachOf(job){
  const place=openTo(job.location)
  if(place==='India')return 'home'
  if(job.mode!=='Remote'&&!/\bremote\b|\bworldwide\b/i.test(job.location||''))return ''
  return place==='United States'?'us':place==='United Arab Emirates'||place==='Middle East'?'gulf':place?'world':''
}
// Paid by project or by contract instead of a permanent job.
export const isFreelance=job=>/\b(?:contract(?:or)?|freelance|temporary)\b/i.test(job.type||'')||
  /\bfreelance(?:r|rs)?\b|(?<!\bsmart )\bcontract(?:or)?\b(?! (?:manag|lifecycle|law|special|admin|negotiat|analy))|\bC2[CH]\b/i.test(job.title||'')
export const categories=[
  ['','All roles'],['ai','AI / ML'],['data','Data & Analytics'],['software','Software Engineering'],
  ['backend','Backend & APIs'],['product','Product & Design'],['platform','Cloud & DevOps']
]
export const aiSpecialties=[
  ['','All AI specialties'],['genai','Generative AI & LLMs'],['agents','AI agents & RAG'],['ml','Machine learning'],
  ['data-science','Data science'],['vision','Computer vision'],['nlp','NLP'],['mlops','MLOps & deployment']
]
const aiSpecialtyPatterns={
  genai:/\b(?:gen[ -]?ai|generative ai|llms?|large language models?|prompt engineering|fine.tun(?:e|ing))\b/i,
  agents:/\b(?:agentic ai|ai agents?|llm agents?|multi.agent|rag|retrieval.augmented generation|langgraph|langchain|crewai)\b/i,
  ml:/\b(?:ml|machine learning|deep learning|neural networks?|pytorch|tensorflow|scikit.learn)\b/i,
  'data-science':/\b(?:data scien(?:ce|tists?)|applied scientists?|statistical modeling|predictive analytics)\b/i,
  vision:/\b(?:computer vision|image processing|object detection|opencv|vision language models?|multimodal vision)\b/i,
  nlp:/\b(?:nlp|natural language processing|speech recognition|text classification|language understanding)\b/i,
  mlops:/\b(?:mlops|llmops|model serving|model deployment|inference optimization|model monitoring|ml pipelines?)\b/i
}
export function matchesAiSpecialty(job,specialty){
  if(!specialty)return true
  // The engine worked this out for jobs that come to the page without their text.
  if(job.areas)return job.areas.includes(specialty)
  const pattern=aiSpecialtyPatterns[specialty]
  return !!pattern&&pattern.test([job.title,...(job.skills||[]),(job.description||'').slice(0,6000)].join(' '))
}
const rolePatterns={
  ai:/\b(?:ai|aiml|gen[ -]?ai|ml|machine learning|nlp|llms?|artificial intelligence|data scientist|applied scientist|computer vision|mlops|model evaluation|inference|agent engineer|conversational ai)\b/i,
  data:/\b(?:data scientist|data science|data analys|analytics|data engineer|business intelligence)\w*/i,
  software:/\b(?:software|developer|engineering|full.?stack|frontend|backend)\b/i,
  backend:/\b(?:back.?end|apis?|python developer|distributed systems|server)\b/i,
  product:/\b(?:product|design|ux|ui)\b/i,
  platform:/\b(?:cloud|devops|platform|infrastructure|sre|site reliability)\b/i
}
// LLM is also a law degree, as in "Senior Associate - Legal - LLB/LLM".
const lawDegree=title=>/\bLL\.?B\b/i.test(title)||/\bLL\.?M\b/i.test(title)&&/\b(?:legal|law|lawyer|attorney|advocate|counsel|paralegal|litigation|taxation)\b/i.test(title)&&
  !/\b(?:ai|ml|genai|machine learning|engineer|developer|scientist|architect|agents?|rag|python)\b/i.test(title)
export function matchesRole(job,role){
  if(!role)return true
  const re=rolePatterns[role]
  if(!re)return false
  // "VM_Gen_AI_Developer" is written by some employers.
  const title=String(job.title||'').replace(/_/g,' ')
  if(role==='ai'){
    if(typeof job.aiRole==='boolean')return job.aiRole
    if(lawDegree(title))return false
    if(/\b(?:sales|account executive|marketing|designer|recruiter|finance|product manager|manager|quality assurance)\b/i.test(title))return false
    if(re.test(title))return true
    const description=(job.description||'').slice(0,2600)
    return /\b(?:engineer|developer|researcher|scientist)\b/i.test(title)&&
      /\b(?:train|fine.tune|build|develop|design|deploy)\w*\s+(?:(?:production-grade|scalable|custom|new|advanced)\s+){0,2}(?:llm(?:-powered)?|machine learning|retrieval augmented|generative ai|computer vision|agentic ai)\s+(?:models?|systems?|applications?|pipelines?|services?)\b/i.test(description)
  }
  return re.test(title)
}
export function experienceRange(value){
  const counts=String(value||'').match(/\d+(?:\.\d+)?/g)?.map(Number)
  if(!counts)return null
  const [min,max]=counts
  // A board once turned 5–8 into 58. Nobody asks for that many years.
  if(min>45)return null
  return {min,max:/\+|at least|minimum/i.test(value)?Infinity:max??min}
}
export function matchesExperience(job,value){
  if(!value)return true
  const experience=experienceRange(job.years)
  if(!experience)return false
  const [min,max]=value.split(':').map(Number)
  return experience.max>=min&&experience.min<=max
}

const yearCount='(?:\\d{1,2}(?:\\.\\d+)?\\s*(?:[-–—]|to)\\s*)?\\d{1,2}(?:\\.\\d+)?\\+?'
const yearsText='('+yearCount+')\\s*(?:years?|yrs?)(?![a-z])'
const overallExperience=new RegExp('\\b(?:total |overall |relevant |professional |required |minimum )?experience\\s*(?:level|requirement)?\\s*[:–—-]\\s*((?:minimum\\s+(?:of\\s+)?|at least\\s+)?'+yearCount+')\\s*(?:years?|yrs?)(?![a-z])','i')
const explicitExperience=new RegExp('\\b((?:minimum\\s+(?:of\\s+)?|at least\\s+)?'+yearCount+')\\s*(?:years?|yrs?)(?:[’\']?\\s+)(?:of\\s+)?(?:(?:relevant|professional|full[- ]time|hands-on|work|industry|overall|prior|total|commercial)\\s+){0,3}experience\\b','i')
const skillExperience=new RegExp('\\b(?:machine learning|deep learning|artificial intelligence|natural language processing|computer vision|data engineering|data analysis|data science|software engineering|software development|mlops)\\s*\\('+yearsText+'\\)','gi')
// "47 years of experience" describes the employer.
const plausible=label=>Number(label.match(/\d+/)?.[0])<=20
const preferredExperience=/\b(?:preferred|nice[- ]to[- ]have|desirable|bonus|ideally)\b/i

function yearsLabel(value){
  const number=value.trim().replace(/\s*(?:[-–—]|\bto\b)\s*/gi,'–').replace(/^minimum\s+of\s+/i,'At least ').replace(/^minimum\s+/i,'At least ')
  return number+' years'
}
export function experienceFromDescription(description=''){
  const text=String(description).replace(/\s+/g,' ').slice(0,16000)
  const overall=overallExperience.exec(text)
  if(overall&&plausible(overall[1]))return {years:yearsLabel(overall[1]),experienceBasis:'role'}
  for(const hit of text.matchAll(new RegExp(explicitExperience.source,'gi'))){
    const previous=text.slice(Math.max(0,hit.index-42),hit.index)
    const after=text.slice(hit.index+hit[0].length,hit.index+hit[0].length+24)
    if(plausible(hit[1])&&!preferredExperience.test(previous)&&!preferredExperience.test(after)){
      return {years:yearsLabel(hit[1]),experienceBasis:'role'}
    }
  }
  const sectionStart=/\bexperience\s+(?=(?:machine learning|deep learning|artificial intelligence|natural language processing|computer vision|data engineering|data analysis|data science|software engineering|software development|mlops)\s*\()/i.exec(text)
  if(!sectionStart)return null
  const start=sectionStart.index+sectionStart[0].length
  const section=text.slice(start,start+480).split(/\s+(?:what we look for|what we offer|about (?:us|ey)|benefits|nice[- ]to[- ]have|preferred)/i)[0]
  const skills=[...section.matchAll(skillExperience)]
  const highest=skills.map(hit=>yearsLabel(hit[1])).sort((a,b)=>experienceRange(b).min-experienceRange(a).min)[0]
  return highest?{years:highest,experienceBasis:'skill'}:null
}
