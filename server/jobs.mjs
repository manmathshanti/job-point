import sanitize from 'sanitize-html'
import { DomUtils, parseDocument } from 'htmlparser2'
import { change, read, now } from './store.mjs'
import { isOwner, person } from './person.mjs'
import { localHelper } from './board-mode.mjs'
import { pagesWithin, sharedPage } from './shared-pages.mjs'
import { applicationTarget,targetKey } from './apply/targets.mjs'
import { canonical, copies, hash, isPast, keptIds, key, mergeKey, normalize, opening, pastKeys } from './job-key.mjs'
import { downloadJobFeed } from './feed-input.mjs'
import { careersJobs, readPublicText } from './employer-pages.mjs'
import { greenhouseRows, hackerNewsRows, workingNomadsRows, himalayasRows, jobicyRows, pooled, realWorkRows, remoteOkRows, smartRecruitersRows, weWorkRemotelyRows } from './job-sources.mjs'
import { workdayRows } from './workday.mjs'
import { openBoards } from '../shared/open-boards.mjs'
import { experienceFromDescription, experienceRange, indiaLocation, isFreelance, matchesCity, matchesRole, parsePublication, published, reachOf, withinWindow } from '../shared/job-discovery.mjs'

const skillCatalog = ['React','TypeScript','JavaScript','Next.js','Node.js','Python','Java','Kotlin','Go','Rust','SQL','PostgreSQL','GraphQL','AWS','Azure','GCP','PyTorch','TensorFlow','FastAPI','RAG','LLM','Generative AI','LangGraph','LangChain','HuggingFace','MLOps','OpenCV','Databricks','NumPy','Pandas','PySpark','Redis','MongoDB','Kubernetes','Docker','Terraform','Figma','Design Systems','CSS','HTML','Accessibility','Testing','Analytics','Machine Learning','Salesforce','SAP','Excel','Product Management','Data Analysis','REST','Git','Airflow','Spark','Databricks','Kafka','Tableau','Power BI','Data Structures & Algorithms','Scikit-learn','Supervised Learning','Predictive Modeling','Fine-tuning','HuggingFace Transformers','Whisper','ASR','Speech AI','FAISS','Semantic Search','LlamaIndex','CrewAI','AutoGen','Semantic Kernel','Agentic AI','Multi-Agent Orchestration','MCP','Prompt Engineering','OpenAI GPT API','Claude API','SLMs','Pydantic','REST APIs','Microservices','GenAI-Assisted Development','YOLO','InsightFace','ArcFace','librosa','Parselmouth','FFmpeg','Multimodal','Model Reproducibility','Experiment Tracking']
// Work outside AI and software. These count only for people who look for it, so
// the scores of everybody else stay as they are.
const otherSkills=['Excel','Power BI','Tableau','SAP','Tally','GST','Accounting','Taxation','Auditing','Financial Modelling','Payroll','Salesforce','CRM','SEO','SEM','Google Ads','Google Analytics','Social Media','Content Writing','Copywriting','Email Marketing','Market Research','Negotiation','Customer Service','Recruitment','Employee Engagement','Supply Chain','Logistics','Procurement','Inventory Management','Project Management','Stakeholder Management','Agile','Scrum','Jira','Photoshop','Illustrator','InDesign','Premiere Pro','After Effects','User Research','Wireframing','Prototyping','AutoCAD','SolidWorks','MATLAB','Spring Boot','Angular','Vue.js','C#','.NET','C++','PHP','Laravel','Django','Flask','Selenium','Manual Testing','Jenkins','CI/CD','Linux','Android','iOS','Swift','Flutter','React Native','HTML','ETL','Snowflake','Airflow','Statistics']
const allSkills=[...skillCatalog,...otherSkills.filter(skill=>!skillCatalog.includes(skill))]
const ranks = { intern:0, junior:1, associate:1, engineer:2, senior:3, staff:4, principal:5, lead:4, manager:4, director:6, head:6 }
export const split = (value='') => value.split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean)
export function strip(value=''){
  const markup=String(value).replace(/&amp;lt;|&lt;/gi,'<').replace(/&amp;gt;|&gt;/gi,'>').replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi,'\n')
  const safe=sanitize(markup,{allowedTags:[],allowedAttributes:{}})
  return DomUtils.textContent(parseDocument(safe).children).replace(/&amp;/gi,'&').replace(/&nbsp;/gi,' ').replace(/\n[ \t]*\n(?:[ \t]*\n)+/g,'\n\n').trim()
}
const words = value => normalize(value).match(/[a-z0-9+#.]+/g) || []
// Listings use several names for the same skill.
const skillVariants={LLM:/\b(?:llms?|large language models?)\b/i,RAG:/\b(?:rag|retrieval[ -]augmented(?:[ -]generation)?)\b/i,'Generative AI':/\bgen(?:erative)?[ -]?ai\b/i}
// These skills are also everyday words, as in "go above and beyond", "the rest of
// the team" and "react quickly". They count when they are written as a name, stand
// in a list, or come with a word that belongs to the skill.
const namedSkill=(name,{also,never}={})=>{
  const word=name.toLowerCase(),start='(?:^|[.!?:;•*\\n]|[-–]\\s)\\s*'
  const plain='(?:\\s+(?:'+(never||'')+'above|beyond|to|in|into|at|on|with|the|a|an|new|your|our|this|and\\s+(?:be|help|make|learn|grow))\\b)'
  const patterns=[
    // A capital says little at the start of a sentence.
    new RegExp('(?<!'+start+')(?<![\\w+#-])'+name+'(?![\\w+#]|[- ][Tt]o\\b|-[Ll]ive\\b)'),
    new RegExp('(?<='+start+')'+name+'(?![\\w+#]|-[Tt]o\\b|-[Ll]ive\\b|'+plain+')'),
    new RegExp('(?:^|[,;|/•(])\\s*'+word+'\\s*(?=[,;|/)]|$)','im'),
    ...(also?[also]:[])
  ]
  return {test:text=>patterns.some(pattern=>pattern.test(text))}
}
Object.assign(skillVariants,{
  Go:namedSkill('Go',{never:'live|through|ahead|back|further|for|',also:/\bgolang\b|\bgo (?:developer|engineer|programmer|programming|language|microservices?)s?\b/i}),
  REST:namedSkill('REST',{also:/\brestful\b|\brest[ -]?(?:apis?|services?|endpoints?|web services?)\b/i}),
  Excel:namedSkill('Excel',{also:/\b(?:ms|microsoft|advanced) excel\b|\bexcel (?:sheets?|spreadsheets?|macros?|formulas?|skills?|vba)\b/i}),
  Spark:namedSkill('Spark',{also:/\bapache spark\b|\bspark (?:sql|streaming|jobs?|clusters?|mllib)\b/i}),
  React:namedSkill('React',{never:'quickly|fast|',also:/\breact(?:\.?js| native| hooks?| developers?| engineers?| components?| apps?| applications?| front-?end)\b/i}),
  Swift:namedSkill('Swift',{also:/\bswift(?:ui| developers?| engineers?)\b/i}),
  Flutter:namedSkill('Flutter',{also:/\bflutter (?:developers?|engineers?|apps?|sdk)\b/i}),
  Rust:namedSkill('Rust',{also:/\brust (?:developers?|engineers?|programming)\b/i}),
  Whisper:namedSkill('Whisper',{also:/\b(?:openai|faster)[ -]whisper\b/i})
})
const variantOf=new Map(Object.entries(skillVariants).map(([name,pattern])=>[name.toLowerCase(),pattern]))
export function hasTerm(text, term) {
  const variant=variantOf.get(String(term).toLowerCase())
  if(variant)return variant.test(String(text??''))
  const pattern = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp('(^|[^a-z0-9+#])'+pattern+'(?![a-z0-9+#])','i').test(text)
}
export function getSkills(text,catalog=skillCatalog) { return catalog.filter(skill=>hasTerm(text,skill)).slice(0,18) }
export function getResumeSkills(text) { return (isOwner()?skillCatalog:allSkills).filter(skill=>hasTerm(text,skill)) }
const wantsAi=profile=>split(profile.roles||profile.title).some(title=>matchesRole({title},'ai'))
const otherWork=profile=>!isOwner()&&targetedBy(profile)&&!wantsAi(profile)
export function publicUrl(input) {
  if (!input) return ''
  const url = new URL(input)
  if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw Error('Enter a valid HTTP or HTTPS link.')
  return url.href
}
const companyMeta = {
  Linear:{ industry:'Developer tools', size:'51–200', employerType:'Product' }, Razorpay:{ industry:'Fintech', size:'1001–5000', employerType:'Product' },
  Postman:{ industry:'Developer tools', size:'501–1000', employerType:'Product' }, Atlassian:{ industry:'Software', size:'10000+', employerType:'Product' },
  Figma:{ industry:'Design software', size:'1001–5000', employerType:'Product' }, Databricks:{ industry:'Data and AI', employerType:'Product' },
  Stripe:{ industry:'Fintech', employerType:'Product' }, Ramp:{ industry:'Fintech', employerType:'Product' }
}
export const knownCompany = name => companyMeta[name] || {}
// Generic words like "engineer" alone should never make a role a strong fit.
const titleTerms=value=>words(value.replace(/\b(?:generative\s*ai|gen[\s-]?ai|artificial intelligence|agentic ai|aiml)\b/gi,'ai').replace(/\bmachine learning\b/gi,'ml'))
  .filter(word=>! /^(?:sr|jr|junior|senior|lead|staff|principal|engineer|developer|specialist|consultant|intern|associate|i{1,3}|[0-9]+)$/.test(word))
// "AI Video Creator" is video work, while "AI Developer for Content Creators" is
// engineering. A trainer for engineers is still a trainer.
const otherTrade=/\b(?:designers?|animators?|editors?|creators?|writers?|trainers?|faculty|teachers?|tutors?|lecturers?|recruiters?|(?:product|project|program(?:me)?|account|sales|marketing) (?:managers?|owners?|executives?|specialists?))\b/i
const builds=/\b(?:engineers?|engineering|developers?|scientists?|architects?|programmers?)\b/i
const isOtherTrade=title=>otherTrade.test(title)&&(!builds.test(title)||/^\W*(?:trainers?|faculty|teachers?|tutors?)\b/i.test(title))
// "Software Engineer" covers more titles than those with the word software.
const anySoftware=/^\W*(?:(?:senior|junior|associate|sr\.?|jr\.?)\s+)?(?:software|sde|full[ -]?stack|web)(?:\s+(?:development|application))?(?:\s+(?:engineers?|developers?))?(?:\s+[\di]+)?\W*$/i
const softwareTitle=/\bSDE\b|\b(?:software|full[ -]?stack|back[ -]?end|front[ -]?end|web|mobile|java|javascript|python|node(?:\.?js)?|react(?:\.?js)?|angular|php|golang|ruby|\.net|c\+\+)\b.*\b(?:engineer|developer|programmer)\b/i
export function roleFit(job,profile){
  const targets=split(profile.roles||profile.title)
  if(targets.length&&isOtherTrade(job.title)&&!targets.some(isOtherTrade))return 0
  const aiTarget=targets.some(title=>matchesRole({title},'ai'))
  const aiRole=matchesRole(job,'ai')
  const terms=new Set(titleTerms(job.title))
  // The word AI alone does not make "Marketing Manager - AI" fit "AI Engineer".
  const compared=aiRole?targets:targets.filter(title=>!matchesRole({title},'ai'))
  const overlap=Math.max(0,...compared.map(role=>{
    const keywords=titleTerms(role)
    return keywords.length?keywords.filter(term=>terms.has(term)).length/keywords.length:Number(normalize(job.title)===normalize(role))
  }))
  if(aiRole&&aiTarget)return Math.max(overlap,0.88)
  if(softwareTitle.test(job.title)&&targets.some(title=>anySoftware.test(title)))return Math.max(overlap,0.75)
  return overlap
}
// "Fully remote" or "Work mode: Remote" in the text of a posting. A mention of
// remote tools, a hybrid week or a remote job in another country is not enough.
const remoteClaim=/\b(?:fully|100\s?%|completely|entirely|permanently)[\s-]+remote\b|\bremote\s*(?:within|\()\s*(?:pan[\s-]?)?india\b|\b(?:work mode|workplace(?: type)?|(?:job |work )?location)\s*[:–-]\s*remote\b|\b(?:permanent|100\s?%|full(?:y)?) (?:work from home|wfh)\b/i
const remoteLimits=/\b(?:not|no|never|isn['’]t|cannot|hybrid|on-?site|in-?office|temporar\w*|initial\w*|until)\b|\bfirst \S+ (?:weeks?|months?)\b/i
const remoteAbroad=/^\W*(?:(?:role|position|job|work|within|in|from|across|based|for|the|candidates|anywhere)\b\W*)*(?:US|USA|U\.S\.|United States|UK|United Kingdom|Europe|EU|EMEA|Canada|Australia|LATAM|Latin America|Philippines)(?![\w-])(?!\s+(?:clients?|customers?|teams?|hours|shifts?|time))/
// "Worked in a fully remote, distributed team" asks for experience. It does not
// describe where this job is done.
const remoteTeam=/^(?:\W+\w+){0,2}\W+(?:teams?|compan(?:y|ies)|organi[sz]ations?|cultures?|environments?|startups?|workforces?|set-?ups?)\b/i
export function saysFullyRemote(description){
  if(!/\bremote\b|work from home|\bwfh\b/i.test(description||''))return false
  return description.split(/[\n;•]|\.\s|\s-\s/).some(line=>{
    const claim=line.match(remoteClaim)
    const after=claim&&line.slice(claim.index+claim[0].length)
    return claim&&!remoteLimits.test(line)&&!remoteAbroad.test(after)&&!remoteTeam.test(after)
  })
}
// Hirist and IIM Jobs print this label beside the location of some openings.
const homeLabel=/\s*\bmay work from home\b.*$/i
// These need a US citizen or a security clearance, so nobody in India can get them.
const closedAbroad=text=>/\bU\.?S\.? citizen(?:s|ship)?\b|\bUnited States citizen|\b(?:security|secret|TS\/SCI|public trust) clearance\b|\bU\.?S\.? persons?\b/i.test(text||'')
// Some jobs in the Gulf are only for its own citizens.
const gulfCitizens=text=>/\b(?:Emirati|UAE|Saudi|Qatari|Kuwaiti|Bahraini|Omani) (?:nationals?|citizens?)\b|\bemirati[sz]ation\b/i.test(text||'')
const asksForPermit=text=>/\b(?:authori[sz](?:ed|ation)|eligib(?:le|ility)|right|permit(?:ted)?) to (?:legally )?work (?:lawfully )?(?:in|for any (?:US )?employer in) the (?:U\.?S|United States)|\bUS work authori[sz]ation|\bgreen card\b|\b(?:not|unable to|cannot|can['’]?t|no) (?:\w+ ){0,3}(?:visa )?sponsor/i.test(text||'')
const isInternship=title=>/\bintern(?:s|ships?)?\b/i.test(title||'')
export function match(job, profile) {
  const profileSkills = new Set(split(profile.skills).map(canonical))
  const profileEvidence=[profile.skills,profile.resume,profile.history].filter(Boolean).join(' ')
  const matched = job.skills.filter(skill=>profileSkills.has(canonical(skill))||hasTerm(profileEvidence,skill)||
    (skill==='Machine Learning'&&/\b(?:ML engineer|machine learning|supervised learning|scikit-learn|PyTorch|TensorFlow)\b/i.test(profileEvidence)))
  const missing = job.skills.filter(skill=>!matched.includes(skill))
  const titles = split(profile.roles || profile.title)
  const similarity = roleFit(job,profile)
  const targetCities = split(profile.locations).map(canonical)
  const local = !targetCities.length || targetCities.some(city=>matchesCity(job,city))
  const mode = !profile.workMode || profile.workMode==='Any' || profile.workMode===job.mode
  const blocked = split([profile.company,profile.exclusions].filter(Boolean).join(',')).some(term=>hasTerm(job.company+' '+job.title+' '+job.description,term))
  const exp = Number(profile.experience)
  const salary = Number(job.salary.match(/₹\s*(\d+)/)?.[1] || 0)
  const jdRank = words(job.title).map(word=>ranks[word]).find(value=>value!==undefined) ?? 2
  const targetRank = titles.map(title=>words(title).map(word=>ranks[word]).find(value=>value!==undefined) ?? 2)[0] ?? 2
  const seniorityGap = Math.abs(jdRank-targetRank)
  const fresh = published(job) && Number.isFinite(Date.parse(job.posted))?Math.max(0,1-(Date.now()-Date.parse(job.posted))/1209600000):0
  const meta = knownCompany(job.company)
  const preference = (profile.preferredIndustry && meta.industry && normalize(meta.industry).includes(normalize(profile.preferredIndustry)) ? 4 : 0)
    + (profile.preferredSize && meta.size===profile.preferredSize ? 3 : 0)
    + (profile.employerType && profile.employerType!=='Any' && meta.employerType===profile.employerType ? 3 : 0)
    + (profile.priority==='Compensation' && salary && salary>=Number(profile.salary || 25) ? 5 : 0)
  const needed=experienceRange(job.years)
  const experienceGap=Boolean(profile.experience && needed && exp<needed.min)
  // Years below the stated minimum are the most common reason for a rejection.
  const shortBy=experienceGap?needed.min-exp:0
  const factors=[
    ['Base',23],
    ['Role',30*similarity,30],
    ['Skills',job.skills.length ? 28*matched.length/job.skills.length : 12,28],
    ['Location',local ? 9 : job.mayWorkFromHome ? 0 : -16,9],
    ['Work mode',mode ? 3 : -14,3],
    ['Recently posted',9*fresh,9],
    ['Employer preferences',preference],
    ['Seniority',-Math.max(0, seniorityGap-1)*7],
    ['Experience',-Math.min(30,shortBy*6)],
    ['Salary',salary && profile.salary && salary<Number(profile.salary) ? -8 : 0]
  ]
  const points = Math.round(factors.reduce((sum,[,value])=>sum+value,0))
  // Someone who already works is not looking for an internship.
  const internship=exp>=1&&(isInternship(job.title)||/\bintern/i.test(job.type||''))&&!titles.some(isInternship)
  // Most US jobs need somebody who lives and may work there.
  const reach=reachOf(job),gulf=reach==='gulf',abroad=gulf||reach==='us',closed=gulf?gulfCitizens(job.title+' '+job.description):abroad&&closedAbroad(job.description),permit=abroad&&!closed&&(job.permit===true||asksForPermit(job.description))
  const relevant=!internship&&!closed&&(similarity>=0.6||(!titles.length&&matched.length>=2))
  // A role asking for two or more extra years can be worth a look, but it is
  // never a strong match.
  // Without a stated level, a good fit on paper can still be a senior role.
  const unlisted=Boolean(profile.experience&&!needed)
  // "Lead" or "Senior" says enough when the years are missing. "Member of
  // Technical Staff" is a title for every level.
  const above=unlisted&&exp<3&&jdRank>=3&&targetRank<3&&!/\btechnical staff\b/i.test(job.title)
  const limit=closed?20:internship?40:permit?49:abroad&&(shortBy>=2||above)?59:!relevant||abroad?69:shortBy>=2||above?74:unlisted?85:99
  const score = Math.max(0,Math.min(limit,points))
  const good=[...(similarity>=0.65?['Matches your target role']:[]),...(matched.length?['Shared skills · '+matched.slice(0,5).join(', ')]:[]),...(local&&targetCities.length&&!abroad?[job.remoteBasis?'Fully remote, according to the posting':'Within your preferred locations']:[]),...(needed&&profile.experience&&!experienceGap&&exp<=needed.max?[job.experienceBasis==='skill'?'Within the stated skill experience':'Within the stated experience range']:[])]
  const gaps=[...(closed?[gulf?'Only for citizens of the Gulf states':'Needs US citizenship or a security clearance']:permit?[gulf?'Does not sponsor a work permit':'Asks for the right to work in the United States']:abroad?['Meant for people who live in '+(gulf?'the Gulf':'the US')+' · ask if they hire from India']:[]),...(internship?['Internship · your profile lists '+exp+' years of work']:[]),...(unlisted?['Experience not listed · check the posting']:[]),...(experienceGap?[(job.experienceBasis==='skill'?'Skill experience asks for ':'Requires ')+job.years+' · your profile lists '+exp+' years']:[]),...(!local?[/^(unspecified)?$/i.test(String(job.location||'').trim())?'Location not listed · check the posting':'Outside your preferred locations'+(job.mayWorkFromHome?' · the board says it may allow work from home':'')]:[]),...(!mode?['Outside your preferred work mode']:[]),...(missing.length?['Skills absent from your profile · '+missing.slice(0,4).join(', ')]:[])]
  return { score, relevant, points, ...(permit?{permit}:{}), factors:factors.filter(([,value,max])=>max||value).map(([label,value,max])=>({label,points:Math.round(value),...(max?{max}:{})})),
    ...(limit<99&&points>limit?{limited:closed?'Capped at 20% because it '+(gulf?'is only for citizens of the Gulf states.':'needs US citizenship or a security clearance.'):internship?'Capped at 40% because it is an internship and you already have work experience.':permit?'Capped at 49% because it '+(gulf?'does not sponsor a work permit.':'asks for the right to work in the United States.'):relevant&&abroad?'Capped at '+limit+'% because it is meant for people who live in '+(gulf?'the Gulf':'the United States')+(limit<69?' and asks for more experience.':'.'):!relevant?'Capped at 69% because the role differs from your target titles.':shortBy>=2?'Capped at 74% because it asks for at least '+needed.min+' years.':above?'Capped at 74% because senior and lead roles usually ask for more years than you have.':'Capped at 85% because it does not list the experience it needs.'}:{}), matched, missing, blocked, local, mode, good, gaps, tier:score>=75 && local && mode ? 'Strong match':'Broader match',
    reasons:[similarity>=0.65 ? 'Role aligns with your target titles' : 'Related role worth comparing',
      matched.length ? matched.length+' matching skill'+(matched.length===1?'':'s') : 'Explore the skills in the listing',
      local && mode && !abroad ? 'Fits your location and work mode' : 'Outside a location or work-mode preference',
      ...(missing.length?['Skill gaps · '+missing.slice(0,3).join(', ')]:[]),
      ...(preference?['Matches your employer preferences']:[])] }
}
// Some cards have no summary, so their "description" is only the facts shown
// beside it run together, such as "1-4 YrsNot disclosedRemote".
function factsOnly(job){
  if(!job.description||job.description.length>160)return false
  const rest=[job.years,job.salary,job.location,job.company,job.title,'Not disclosed'].filter(Boolean)
    .reduce((text,fact)=>text.replaceAll(String(fact).toLowerCase(),' '),job.description.toLowerCase())
  return rest.replace(/[^\p{L}]/gu,'').length<6
}
// Jobs leave the list when you switch off where they came from. Those you saved
// or applied to stay.
export function dropJobs(state,gone){
  const kept=keptIds(state)
  state.jobs=state.jobs.filter(job=>job.sample||kept.has(job.id)||!gone(job))
}
// Job Point keeps what is recent and fits your profile. A job without a date
// counts from the day it was found, and so does one that you added yourself.
export const keepChoices=[7,15,30,60,0]
const targetedBy=profile=>(!profile.demo||!isOwner()||localHelper)&&Boolean((profile.roles||profile.title||'').trim())
const oldest=state=>{const days=state.settings.keepDays??15;return days>0?Date.now()-days*24*60*60000:0}
const agedBy=state=>{
  const limit=oldest(state)
  return job=>((job.byHand?0:Date.parse(job.posted))||Date.parse(job.firstSeen))<limit
}
export function unwanted(state){
  const aged=agedBy(state),targeted=targetedBy(state.profile)
  return job=>aged(job)||targeted&&!job.byHand&&!match({skills:[],salary:'',title:'',company:'',mode:'Unspecified',...job,location:job.location||'',description:job.description||''},state.profile).relevant
}
export function tidyJobs(state){
  const kept=keptIds(state),bad=unwanted(state),aged=agedBy(state)
  const gone=state.jobs.filter(job=>!job.sample&&!kept.has(job.id)&&bad(job))
  if(!gone.length)return 0
  // Its list would show a job without a date as new again.
  const undated=gone.filter(job=>aged(job)&&!Date.parse(job.posted))
  if(undated.length)state.past=[...new Set([...(state.past||[]),...undated.flatMap(pastKeys)])].slice(-8000)
  const ids=new Set(gone.map(job=>job.id))
  state.jobs=state.jobs.filter(job=>!ids.has(job.id))
  return gone.length
}
// The server is shared, so other people keep their best few hundred jobs.
const mostJobs=400,mostJobText=3.5e6
function keepBest(state){
  if(isOwner())return
  const kept=keptIds(state),stays=job=>kept.has(job.id)||job.byHand
  let count=0,size=0
  const best=new Set(state.jobs.filter(job=>!stays(job)&&!job.archived).map(job=>({job,score:match(job,state.profile).score,time:Date.parse(job.posted||job.firstSeen)||0}))
    .sort((a,b)=>b.score-a.score||b.time-a.time).filter(({job})=>{size+=JSON.stringify(job).length;return ++count<=mostJobs&&size<=mostJobText}).map(({job})=>job.id))
  state.jobs=state.jobs.filter(job=>stays(job)||best.has(job.id))
}
export const chooseUsRemote=(state,on)=>chooseAbroad(state,'us',on)
export const chooseGulfRemote=(state,on)=>chooseAbroad(state,'gulf',on)
function chooseAbroad(state,reach,on){
  state.settings[reach+'Remote']=on
  if(on)return
  dropJobs(state,job=>reachOf(job)===reach)
  // Switched on again, every list is read at once. Without this they would
  // still count as checked, and those jobs would stay away for hours.
  if(state.lastSync)state.lastSync.results=state.lastSync.results.map(result=>({...result,basis:''}))
}
export function viewJobs(state) {
  return state.jobs.map(stored=>{
    const experience=stored.sample||stored.experienceBasis?null:experienceFromDescription(stored.description)
    const open=!['Remote','Hybrid','On-site'].includes(stored.mode)
    const labelled=homeLabel.test(stored.location||'')||/\bmay work from home\b/i.test((stored.description||'').slice(0,400))
    const job={...stored,...experience,...(homeLabel.test(stored.location||'')?{location:stored.location.replace(homeLabel,'').trim()||'Unspecified'}:{}),
      // Instahyre writes "Work From Home" where other boards name a city.
      ...(open&&/^\s*(?:permanent\s+)?(?:work from home|wfh)\b/i.test(stored.location||'')?{mode:'Remote'}:open&&saysFullyRemote(stored.description)?{mode:'Remote',remoteBasis:'description'}:{}),...(labelled?{mayWorkFromHome:true}:{})}
    return {...job,...(factsOnly(job)?{description:''}:{}),...(/^not (?:disclosed|specified|mentioned)$/i.test(job.salary||'')?{salary:''}:{}),match:match(job,state.profile),reach:reachOf(job),freelance:isFreelance(job),...knownCompany(job.company)}
  }).filter(job=>!job.match.blocked)
}
const ashbyPlaces=job=>[job.location,...(job.secondaryLocations||[]).map(x=>x.location)].filter(Boolean).join(' · ')
const catalogPlaces=row=>[...new Set([row.categories?.location||row.location,...(row.categories?.allLocations||[])].filter(Boolean))].join(' · ')
const workablePlaces=row=>[...new Set([...(row.locations||[]),row].map(item=>[item.city,item.region||item.state,item.country].filter(Boolean).join(', ')).filter(Boolean))].join(' · ')
function format(job, src) {
  const title = String(job.title || '').trim()
  const location = ashbyPlaces(job) || 'Unspecified'
  const description = strip(job.descriptionPlain || job.descriptionHtml).slice(0,14000)
  const url = publicUrl(job.applyUrl || job.jobUrl)
  const platformId = String(job.id || new URL(job.jobUrl || url).pathname.split('/').filter(part=>part && !['apply','application'].includes(part)).at(-1))
  const experience=experienceFromDescription(description)||{years:''}
  const mode = job.workplaceType==='OnSite'?'On-site':job.workplaceType || (job.isRemote?'Remote':'Unspecified')
  return { id:hash(src.id+'|'+platformId), title, company:src.company, location, mode, salary:job.compensation?.compensationTierSummary || '', ...experience, type:job.employmentType || 'Unspecified',
    source:src.type, sourceId:src.id, slug:src.slug, platformId, skills:getSkills(title+' '+description), description, url,
    ...(parsePublication(job.publishedAt)||{posted:job.updated_at||'',dateBasis:job.updated_at?'Last updated':'First seen'}),
    firstSeen:now(),sample:false }
}
function formatCatalog(row,src){
  const isLever=src.type==='Lever'
  const raw=isLever?row.hostedUrl:new URL(row.job_path,'https://www.amazon.jobs').href
  const url=publicUrl(raw)
  const title=String(isLever?row.text:row.title||'').trim()
  const location=catalogPlaces(row)||'Unspecified'
  const description=strip((isLever?row.descriptionPlain||row.description:[row.description,row.basic_qualifications,row.preferred_qualifications].filter(Boolean).join('\n\n'))||'').slice(0,14000)
  const publication=parsePublication(isLever?row.publishedAt:row.posted_date)
  const experience=experienceFromDescription(description)||{years:''}
  return {id:hash(src.id+'|'+row.id),title,company:src.company,location,description,url,
    source:src.type,sourceId:src.id,slug:src.slug,platformId:String(row.id),skills:getSkills(title+' '+description),...experience,salary:'',
    type:row.categories?.commitment||row.job_type||'Unspecified',mode:row.workplaceType==='remote'?'Remote':row.workplaceType==='hybrid'?'Hybrid':'Unspecified',
    ...(publication||{posted:'',dateBasis:'First seen'}),firstSeen:now(),sample:false}
}
function formatWorkable(row,src,accountName=''){
  const url=publicUrl(row.url||row.shortlink||row.application_url)
  const title=String(row.title||'').trim()
  const location=workablePlaces(row)||'Unspecified'
  const description=strip(row.description||row.description_text||'').slice(0,14000)
  const publication=parsePublication(row.published_on||row.created_at)
  const experience=experienceFromDescription(description)||{years:''}
  const id=String(row.shortcode||row.code||row.id||url)
  return {id:hash(src.id+'|'+id),title,company:src.company||accountName,location,description,url,
    source:src.type,sourceId:src.id,slug:src.slug,platformId:id,skills:getSkills(title+' '+description),...experience,salary:'',
    type:row.employment_type||'Unspecified',mode:row.telecommuting?'Remote':/\bhybrid\b/i.test(description)?'Hybrid':'Unspecified',
    ...(publication||{posted:'',dateBasis:'First seen'}),firstSeen:now(),sample:false}
}
async function readAmazonSearch(term){
  const url='https://www.amazon.jobs/en/search.json?base_query='+encodeURIComponent(term)+'&country=IND&result_limit=30&sort=recent'
  const {jobs}=JSON.parse(await readPublicText(url))
  if(!Array.isArray(jobs))throw Error('Invalid employer search results.')
  return jobs
}
async function amazonJobs(roles=['machine learning','data scientist','applied scientist','generative AI']){
  const results=await Promise.allSettled(roles.map(readAmazonSearch))
  const good=results.filter(result=>result.status==='fulfilled')
  if(!good.length)throw Error('Amazon Careers did not return search results.')
  const rows=good.flatMap(result=>result.value)
  return [...new Map(rows.map(row=>[row.id,row])).values()]
}
const active=new Map()
// Reading the lists is the hardest work here, so only two people's lists are
// read at the same time. The others wait for their turn.
let reading=0
const waiting=[]
async function inTurn(action){
  if(reading<2)reading++
  else await new Promise(go=>waiting.push(go))
  try{return await action()}finally{const next=waiting.shift();if(next)next();else reading--}
}
// `asked` is true when somebody pressed "Get new jobs". That reads every list
// again, while the hourly check leaves out what was read within the hour.
export function refresh({asked=false}={}) {
  const id=person(),current=active.get(id)
  if(current&&(!asked||current.asked))return current.work
  const start=()=>inTurn(()=>pull(asked)),earlier=current?.work.catch(()=>{})
  const work=(earlier?earlier.then(start):start()).finally(()=>{if(active.get(id)?.work===work)active.delete(id)})
  active.set(id,{work,asked})
  // Read what did not fit into this round without keeping anybody waiting.
  work.then(({left})=>{if(left)setTimeout(()=>refresh({asked}).catch(error=>console.error(error.message)),3000).unref()},()=>{})
  return work
}
// "AI Engineer | Spain | Remote" is not open to everybody, whatever its label says.
const otherCountry=/\b(?:UK|United Kingdom|England|Ireland|Spain|Portugal|France|Germany|Netherlands|Belgium|Sweden|Norway|Denmark|Finland|Poland|Czechia|Austria|Switzerland|Italy|Greece|Romania|Bulgaria|Ukraine|Turkey|Israel|Canada|Mexico|Brazil|Argentina|Colombia|Chile|LATAM|Europe|EMEA|Australia|New Zealand|Japan|Korea|China|Singapore|Philippines|Indonesia|Vietnam|South Africa|Nigeria|Kenya)\b/
const placeInTitle=row=>row.location!=='Worldwide'&&row.location!=='Asia'?row.location:/\bIndia\b/i.test(row.title)?'India':/\bUSA?\b|\bUnited States\b/.test(row.title)?'United States':otherCountry.test(row.title)?'':row.location
// These boards also carry adverts such as "Launch your own AI product".
const isJobTitle=title=>/\b(?:engineer(?:ing)?|developers?|scientists?|architects?|research(?:er)?|programmers?|technical staff|analysts?|consultants?|specialists?|technologists?|mlops|data science)\b/i.test(title)
const logoOf=value=>{
  return typeof value==='string'&&value.length<300&&/^https:\/\/[^\s"'<>]+$/.test(value)?{logo:value}:{}
}
// A listing from job-sources.mjs. `known` is the saved copy of an unchanged job.
function formatRow(row,src){
  // The open boards bring many jobs, so keep less of each text. Read it whole
  // first: years and work rights often stand at the end.
  const kept=row.known,full=row.description===undefined?kept?.description||'':strip(row.description),description=full.slice(0,openBoards[src.type]?5000:14000)
  const same=row.description===undefined&&kept
  return {id:hash(src.id+'|'+row.id),title:row.title.slice(0,180),company:String(row.company||src.company).slice(0,130),location:row.location||'Unspecified',description,url:publicUrl(row.url),
    source:openBoards[src.type]?.name||src.type,sourceId:src.id,slug:src.slug,platformId:row.id,...logoOf(row.logo),rev:row.rev||'',skills:same?kept.skills:getSkills(row.title+' '+full),
    ...((same?kept.permit:asksForPermit(full))?{permit:true}:{}),
    ...(same?{years:kept.years,...(kept.experienceBasis?{experienceBasis:kept.experienceBasis}:{})}:experienceFromDescription(full)||{years:''}),salary:row.salary||'',type:row.type||'Unspecified',
    mode:row.mode||(/\bremote\b/i.test(row.location)?'Remote':/\bhybrid\b/i.test(row.location)?'Hybrid':'Unspecified'),
    ...(parsePublication(row.posted)||{posted:row.updated||'',dateBasis:row.updated?'Last updated':'First seen'}),firstSeen:now(),sample:false}
}
const minutes=60000
// Workday answers only few questions, so one check an hour is all it gets.
const paces={...openBoards,Workday:{every:60,atMost:60}}
// How long a finished check stays good. The open boards ask for few checks.
const goodFor=(type,asked)=>(paces[type]?.[asked?'atMost':'every']||5)*minutes
// A board page that somebody else needed a moment ago is good enough. Pressing
// the button asks for a newer one, but not one for each person who presses it.
const pageAge=(type,asked)=>paces[type]?.atMost||(asked?isOwner()?5:20:55)
const atOnce=3,newWork=75000
async function pull(asked=false) {
  const state=read(),began=Date.now()
  // Somebody new has not said yet which jobs they want.
  if(!isOwner()&&!targetedBy(state.profile))return {date:now(),results:[],left:0,total:0}
  const before=new Map((state.lastSync?.results||[]).map(result=>[result.id,result]))
  // A new role or region changes what the lists should return.
  const basis=hash(['3',state.settings.scope,state.settings.usRemote!==false,state.settings.gulfRemote!==false,state.profile.roles||state.profile.title||''].join('|'))
  // Try a failed list again soon, but do not let it hold back the others. A
  // board with a limit counts failed checks too.
  const checked=src=>{const last=before.get(src.id);return last?.basis!==basis?0:(Date.parse(last.date||'')||0)-(last.error&&!paces[src.type]?.atMost?4*60*minutes:0)}
  // The free server reads only a few lists at a time. Start with the ones that
  // waited longest, and leave the rest for the next check when time runs out.
  // Somebody who asked for new jobs waits for the boards, so those go first.
  // Workday is slow on purpose, so it goes last.
  const board=src=>src.type==='Workday'?-1:Number(asked&&Boolean(openBoards[src.type]))
  const due=state.sources.filter(src=>src.enabled&&Date.now()-checked(src)>goodFor(src.type,asked)).sort((a,b)=>board(b)-board(a)||checked(a)-checked(b))
  const targeted=targetedBy(state.profile)
  const fit=title=>targeted?roleFit({title},state.profile):Number(matchesRole({title},'ai'))
  const results=(await pooled(due,atOnce,async src=>{
    if(Date.now()-began>newWork)return null
    return {date:now(),basis,...await pagesWithin(pageAge(src.type,asked),()=>readSource(state,src,{targeted,fit}),{strict:Boolean(paces[src.type]?.atMost)})}
  })).filter(Boolean)
  const updated=results.filter(r=>!r.error)
  if(otherWork(state.profile))for(const {jobs} of updated)for(const job of jobs)job.skills=getSkills(job.title+' '+job.description,allSkills)
  change(draft=>{
    const earlier=new Set(draft.jobs.map(mergeKey)),past=isPast(draft),bad=unwanted(draft)
    const tracked=keptIds(draft),mine=new Set(draft.jobs.filter(job=>tracked.has(job.id)).map(mergeKey))
    for(const result of updated){
      const all=result.jobs
      result.jobs=all.filter(job=>mine.has(mergeKey(job))||!bad(job)&&(!past(job)||earlier.has(mergeKey(job))))
      if(Number.isFinite(result.count))result.count-=all.length-result.jobs.length
    }
    // A board that answered only some of the questions says nothing about the
    // jobs that are missing.
    const successful=new Set(updated.filter(r=>!r.partial).map(r=>r.id))
    const admitted=new Set(updated.flatMap(r=>r.jobs.map(mergeKey)))
    const map=new Map(draft.jobs.filter(j=>!successful.has(j.sourceId) || tracked.has(j.id) || admitted.has(mergeKey(j))).map(j=>[mergeKey(j),successful.has(j.sourceId)?{...j,archived:true}:j]))
    updated.flatMap(r=>r.jobs).forEach(j=>{
      const k=mergeKey(j)
      const prior=map.get(k)
      const preserve=prior&&published(prior)&&!published(j)
      map.set(k,{...j,id:prior && !prior.sample ? prior.id : j.id,posted:preserve?prior.posted:j.posted,dateBasis:preserve?prior.dateBasis:j.dateBasis,
        postingPrecision:preserve?prior.postingPrecision:j.postingPrecision,firstSeen:prior?.firstSeen||j.firstSeen,...(prior?.external?{external:true}:{}),sources:[...new Set([...(prior?.sources || (prior?[prior.source]:[])),j.source])]})
    })
    // A company's own posting is better than a copy of it on another site.
    const own=new Set([...map.values()].filter(job=>!job.sample&&(!job.archived||tracked.has(job.id))&&!copies.has(job.source)).map(opening))
    // The same opening on several of these boards is shown once.
    const shown=new Set()
    draft.jobs=[...map.values()].filter(job=>{
      if(!copies.has(job.source)||tracked.has(job.id)||job.archived)return true
      if(own.has(opening(job))||shown.has(opening(job)))return false
      return Boolean(shown.add(opening(job)))
    })
    tidyJobs(draft)
    keepBest(draft)
    for(const result of updated){
      const listed=draft.jobs.filter(job=>job.sourceId===result.id)
      result.added=listed.filter(job=>!earlier.has(mergeKey(job))).length
      if(openBoards[draft.sources.find(src=>src.id===result.id)?.type])result.count=listed.filter(job=>!job.archived).length
    }
    const latest=new Map(results.map(({jobs,...result})=>[result.id,result]))
    draft.lastSync={date:now(),results:draft.sources.filter(src=>src.enabled).map(src=>latest.get(src.id)||before.get(src.id)).filter(Boolean)}
  })
  const {lastSync}=read()
  return {...lastSync,left:due.length-results.length,total:lastSync.results.reduce((sum,result)=>sum+(result.error?0:result.count||0),0)}
}
async function readSource(state,src,{targeted,fit}){
  const local=location=>state.settings.scope==='All'||indiaLocation(location)
  // Remote jobs abroad, for your roles only: open to everybody, in the US, or in
  // Dubai and the rest of the Gulf.
  const us=state.settings.usRemote!==false,gulf=state.settings.gulfRemote!==false
  const other=otherWork(state.profile),wanted=other?split(state.profile.roles||state.profile.title).slice(0,3):undefined
  const abroad=row=>{const reach=reachOf(row);return (reach==='world'||us&&reach==='us'||gulf&&reach==='gulf')&&fit(row.title)>=0.6}
  try {
    if(['Greenhouse','SmartRecruiters','Workday'].includes(src.type)||openBoards[src.type]){
      const saved=new Map(state.jobs.filter(job=>job.sourceId===src.id&&!job.sample).map(job=>[String(job.platformId),job]))
      const newest=(a,b)=>(Date.parse(b.posted||b.updated)||0)-(Date.parse(a.posted||a.updated)||0)
      const kept=keptIds(state),limit=oldest(state)
      let total=0
      // Extra sources bring only the roles you look for, so that the list and
      // the database stay small.
      const keep=(rows,read)=>{
        const named=rows.filter(row=>row.title).sort(newest)
        // Some adverts stay on these boards for years. Leave out what would be
        // removed again before its text is read, but not a job you work with.
        const yours=row=>kept.has(saved.get(String(row.id))?.id)
        const current=row=>yours(row)||!(Date.parse(row.posted||row.updated)<limit)
        const mine=named.filter(row=>fit(row.title)>=0.6&&current(row))
        if(openBoards[src.type]){
          total=read
          for(const row of mine)row.location=placeInTitle(row)
          // The groups do not take each other's place in the list.
          const group=places=>mine.filter(row=>(other||isJobTitle(row.title))&&places.includes(reachOf(row))&&!(reachOf(row)==='us'&&closedAbroad(row.description))&&!(reachOf(row)==='gulf'&&gulfCitizens(row.title+' '+row.description))).slice(0,60)
          return [...group(['home','world']),...(us?group(['us']):[]),...(gulf?group(['gulf']):[])]
        }
        const home=named.filter(row=>local(row.location))
        total=home.length
        const away=named.filter(row=>!local(row.location)&&abroad(row)&&current(row)).slice(0,20)
        const suited=home.filter(row=>yours(row)||current(row)&&(!(targeted||src.focused||src.type==='SmartRecruiters')||fit(row.title)>=0.6))
        return [...suited.slice(0,src.focused||src.type==='SmartRecruiters'?60:350),...away]
      }
      let partial=false
      const options={keep,fit,us,gulf,incomplete:()=>{partial=true},junior:Number(state.profile.experience)<3,saved:id=>saved.get(String(id))}
      const roles=targeted?split(state.profile.roles||state.profile.title):['AI Engineer']
      const readers={Greenhouse:()=>greenhouseRows(src.slug,options),SmartRecruiters:()=>smartRecruitersRows(src.slug,options),Himalayas:()=>himalayasRows(roles,options),
        WeWorkRemotely:()=>weWorkRemotelyRows(options),RemoteOK:()=>remoteOkRows(options),Jobicy:()=>jobicyRows(options),RealWork:()=>realWorkRows(options),HackerNews:()=>hackerNewsRows(options),WorkingNomads:()=>workingNomadsRows(options),Workday:()=>workdayRows(src.slug,{...options,roles})}
      const rows=await readers[src.type]()
      const jobs=rows.map(row=>formatRow(row,src))
      return {id:src.id,company:src.company,jobs,...(partial?{partial}:{}),count:jobs.length,total,recent:jobs.filter(job=>withinWindow(job)).length}
    }
    if(src.type==='Feed'){
      const rows=await downloadJobFeed(src)
      const jobs=rows.filter(row=>row.title && row.url).filter(row=>state.settings.scope==='All' || indiaLocation(String(row.location||src.location||''))).map(row=>{
        const target=applicationTarget(row.url)
        const description=strip(row.description).slice(0,14000)
        const title=String(row.title).slice(0,180)
        const publication=row.dateBasis==='Last updated'?null:parsePublication(row.posted)
        return {id:hash(target?targetKey(target):row.url),title,company:String(row.company||src.company).slice(0,130),location:String(row.location||src.location||'Unspecified').slice(0,130),
          url:target?.url||row.url,source:target?.provider||src.portal||'Feed',sourceId:src.id,platformId:target?.key,slug:target?.site,description,skills:getSkills(description),
          mode:String(row.mode||'Unspecified'),...(experienceRange(row.years)?{years:String(row.years),experienceBasis:'listing'}:experienceFromDescription(description)||{years:''}),salary:String(row.salary||''),type:String(row.type||'Unspecified'),...(publication||{posted:'',dateBasis:row.dateBasis||'First seen'}),firstSeen:now(),sample:false}
      })
      return {id:src.id,company:src.company,jobs,count:jobs.length}
    }
    if(src.type==='CareerPage'){
      const rows=await careersJobs(src.slug,other?{roles:wanted,suits:title=>fit(title)>=0.6}:{})
      const jobs=rows.filter(row=>state.settings.scope==='All'||indiaLocation(row.location)).map(row=>{
        const date=parsePublication(row.posted)
        const description=strip(row.description).slice(0,14000)
        const experience=experienceFromDescription(description)||{years:''}
        return {id:hash(src.id+'|'+row.id),title:row.title,company:src.company,location:row.location,
          url:row.url,source:src.company+' Careers',sourceId:src.id,platformId:row.id,slug:src.slug,
          description,skills:getSkills(row.title+' '+description),mode:'Unspecified',...experience,salary:'',type:'Unspecified',...date,firstSeen:now(),sample:false}
      })
      return {id:src.id,company:src.company,jobs,count:jobs.length,recent:jobs.length}
    }
    const slug=encodeURIComponent(src.slug)
    const feeds={
      Ashby:'https://api.ashbyhq.com/posting-api/job-board/'+slug+'?includeCompensation=true',
      Lever:'https://api.lever.co/v0/postings/'+slug+'?mode=json',
      Workable:'https://apply.workable.com/api/v1/widget/accounts/'+slug
    }
    let jobs
    let accountName=''
    if(src.type==='Amazon')jobs=await amazonJobs(wanted)
    else{
      const result=JSON.parse(await sharedPage(feeds[src.type],async()=>{
        const response=await fetch(feeds[src.type],{signal:AbortSignal.timeout(18000),redirect:'error'})
        if(!response.ok)throw Error('HTTP '+response.status)
        return response.text()
      }))
      jobs=src.type==='Lever'?result:result.jobs
      accountName=result.name||''
    }
    if(!Array.isArray(jobs)) throw Error('Invalid board response')
    const formatter=src.type==='Workable'?(job,source)=>formatWorkable(job,source,accountName):src.type==='Lever'||src.type==='Amazon'?formatCatalog:format
    const places=src.type==='Workable'?workablePlaces:src.type==='Lever'||src.type==='Amazon'?catalogPlaces:ashbyPlaces
    const hasUrl=j=>src.type==='Workable'?(j.url||j.shortlink||j.application_url):j.jobUrl||j.applyUrl||j.hostedUrl||j.job_path
    const awayFrom=j=>['Ashby','Lever'].includes(src.type)&&abroad({title:String(j.title||j.text||''),location:places(j),mode:/remote/i.test(j.workplaceType||'')||j.isRemote?'Remote':''})
    // Reading the text of a posting is slow, so leave out other countries first.
    const listed=jobs.filter(j=>j.isListed!==false&&hasUrl(j)&&(local(places(j))&&(!src.focused||fit(String(j.title||j.text||''))>=0.6)||awayFrom(j)))
    const home=listed.map(j=>formatter(j,src)).filter(j=>j.title&&j.url)
    const recent=home.filter(j=>withinWindow(j)).length
    home.sort((a,b)=>(Date.parse(b.posted)||0)-(Date.parse(a.posted)||0))
    return {id:src.id,company:src.company,jobs:home.slice(0,350),count:home.length,recent}
  } catch(error) { return { id:src.id, company:src.company, error:error.message } }
}
// Comparing links means parsing them. `seen` keeps the result for each saved job
// so that a batch reads the workspace once, not once per imported row.
export function addJob(state,input,seen=new Map()) {
  const raw=publicUrl(String(input.url || '').slice(0,3000))
  const target=applicationTarget(raw)
  const url=target?.url || raw
  const title=String(input.title || '').trim().slice(0,180)
  const company=String(input.company || '').trim().slice(0,130)
  if(!title||!company)throw Error('Enter the job title and company.')
  const description=String(input.description||'').trim().slice(0,14000)
  const publication=parsePublication(input.posted)
  const job={id:hash(target?targetKey(target):url||[company,title,input.location].join('|')),title,company,location:String(input.location||'Unspecified').trim().slice(0,130),
    mode:String(input.mode||'Unspecified').slice(0,60),salary:String(input.salary||'').slice(0,100),...(experienceRange(input.years)?{years:String(input.years).slice(0,100),experienceBasis:input.experienceBasis==='skill'?'skill':'listing'}:experienceFromDescription(description)||{years:''}),source:target?.provider||String(input.source||'Manual').slice(0,60),...(publication||{posted:'',dateBasis:'First seen'}),firstSeen:now(),platformId:target?.key,slug:target?.site,skills:[...new Set(split(String(input.skills||'').slice(0,2000)).concat(getSkills(title+' '+description)))],description,type:String(input.type||'Unspecified').slice(0,60),url,sample:false}
  const identify=j=>{
    if(!seen.has(j)){const existing=applicationTarget(j.url);seen.set(j,{target:existing?targetKey(existing):'',key:key(j)})}
    return seen.get(j)
  }
  const own={target:target?targetKey(target):'',key:key(job)}
  const prior=state.jobs.find(j=>{
    if(j.sample)return false
    if(j.id===job.id)return true
    const other=identify(j)
    return own.target && other.target===own.target || other.key===own.key && (!j.url || !url || j.url===url)
  })
  if(prior){
    job.id=prior.id
    job.sourceId=prior.sourceId
    job.platformId=job.platformId||prior.platformId
    job.slug=job.slug||prior.slug
    job.firstSeen=prior.firstSeen||job.firstSeen
    if(prior.external)job.external=true
    if(prior.byHand)job.byHand=true
    if(job.company==='Company not listed'&&prior.company)job.company=prior.company
    if(!publication&&prior.dateBasis){job.posted=prior.posted;job.dateBasis=prior.dateBasis;job.postingPrecision=prior.postingPrecision}
    job.description=description||prior.description
    if(!job.years&&prior.years){job.years=prior.years;job.experienceBasis=prior.experienceBasis}
    if(!job.skills.length)job.skills=prior.skills
  }
  if(employerOnly(state,input,job.id))job.external=true
  state.jobs=[job,...state.jobs.filter(j=>j.id!==job.id)]
  return job
}
// The board says that this employer takes applications on its own website. An
// application that was already sent is better proof than the list.
export const employerOnly=(state,input,id)=>input.external===true&&!state.applications.some(app=>app.jobId===id&&!['Queued','Needs input'].includes(app.status))
// Jobs that you add yourself stay even if they do not match your roles.
export const importJob=input=>change(state=>{const job=addJob(state,input);job.byHand=true;return job})
export function importJobBatch(rows,{byHand=false}={}){
  return change(state=>{
    const jobs=[], rejected=[], seen=new Map()
    rows.slice(0,500).forEach((row,index)=>{
      try{
        const job=addJob(state,row,seen)
        if(byHand)job.byHand=true
        jobs.push(job)
      }
      catch(error){rejected.push({row:index+2,message:error.message})}
    })
    if(otherWork(state.profile))for(const job of jobs)job.skills=[...new Set([...job.skills,...getSkills(job.title+' '+job.description,allSkills)])].slice(0,18)
    keepBest(state)
    const ids=[...new Set(jobs.map(job=>job.id))]
    return {imported:ids.length,ids,rejected}
  })
}
