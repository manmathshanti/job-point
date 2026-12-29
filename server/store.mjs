import { newDefaultBoards } from './default-boards.mjs'
import { DatabaseSync } from 'node:sqlite'
import { PostgresStorage } from './storage/postgres.mjs'
import { mkdirSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import { asOwner, isOwner, owner, person, cache } from './person.mjs'
import { localHelper } from './board-mode.mjs'

if(process.env.WAYPOINT_REQUIRE_POSTGRES==='1'&&!process.env.DATABASE_URL)throw Error('DATABASE_URL is required on this deployment. SQLite fallback is disabled.')
const postgres=process.env.DATABASE_URL?new PostgresStorage():null
const path=process.env.WAYPOINT_DB||'data/waypoint.sqlite'
let db,get,put,getPdf,putPdf,theirs
// The saved text of each person's workspace. The last ones used stay in memory.
const bodies=cache(25e6,body=>body?.length||1)
if(!postgres){
  if(path!==':memory:')mkdirSync(dirname(resolve(path)),{recursive:true,mode:0o700})
  db=new DatabaseSync(path)
  db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)')
  db.exec('CREATE TABLE IF NOT EXISTS resume_pdf (hash TEXT PRIMARY KEY, bytes BLOB NOT NULL)')
  get=db.prepare('SELECT body FROM workspace WHERE id=1')
  put=db.prepare('INSERT INTO workspace VALUES (1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body')
  getPdf=db.prepare('SELECT bytes FROM resume_pdf WHERE hash=?')
  putPdf=db.prepare('INSERT OR IGNORE INTO resume_pdf VALUES (?,?)')
  // Everybody except the owner. Their data never shares a table with the owner's.
  db.exec(`CREATE TABLE IF NOT EXISTS person (id TEXT PRIMARY KEY, google TEXT NOT NULL UNIQUE, email TEXT NOT NULL, joined TEXT NOT NULL, seen TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS person_workspace (person TEXT PRIMARY KEY, body TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS person_pdf (person TEXT NOT NULL, hash TEXT NOT NULL, bytes BLOB NOT NULL, PRIMARY KEY(person,hash));
    CREATE TABLE IF NOT EXISTS helper_link (hash TEXT PRIMARY KEY, person TEXT NOT NULL, board TEXT NOT NULL)`)
  theirs={
    get:db.prepare('SELECT body FROM person_workspace WHERE person=?'),
    // Only an update: a deleted account must not come back through a late save.
    put:db.prepare('UPDATE person_workspace SET body=? WHERE person=?'),
    getPdf:db.prepare('SELECT bytes FROM person_pdf WHERE person=? AND hash=?'),
    putPdf:db.prepare('INSERT OR IGNORE INTO person_pdf VALUES (?,?,?)'),
    pdfs:db.prepare('SELECT hash FROM person_pdf WHERE person=?'),
    dropPdf:db.prepare('DELETE FROM person_pdf WHERE person=? AND hash=?')
  }
}
export const database=db
export const storageBackend=postgres?'postgres':'sqlite'
export function storageUsage(){
  const workspace=Buffer.byteLength(JSON.stringify(stored()))
  return {backend:storageBackend,workspace,...(postgres&&isOwner()?postgres.call('usage'):{})}
}
export function originalPdf(hash){
  if(!hash)return null
  const bytes=!isOwner()?theirs.getPdf.get(person(),hash)?.bytes:postgres?postgres.call('getPdf',[hash]):getPdf.get(hash)?.bytes
  return bytes?Buffer.from(bytes):null
}
export function saveOriginalPdf(bytes){
  const hash=createHash('sha256').update(bytes).digest('hex')
  if(!isOwner()){
    const id=person(),body=savedBody()||''
    // Resumes that nothing uses any more go, so nobody can fill the disk.
    for(const old of theirs.pdfs.all(id))if(old.hash!==hash&&!body.includes(old.hash))theirs.dropPdf.run(id,old.hash)
    if(theirs.pdfs.all(id).length>=10)throw Error('You have ten resume files here already. Use one of those.')
    theirs.putPdf.run(id,hash,bytes)
  }else if(postgres)postgres.call('putPdf',[hash,bytes]);else putPdf.run(hash,bytes)
  return hash
}
export const gone='This Job Point account was deleted.'
function savedText(){
  const id=person()
  let body=bodies.get(id)
  if(body===undefined){
    const raw=id!==owner?theirs.get.get(id)?.body:postgres?postgres.call('getWorkspace'):get.get()?.body
    body=raw?(typeof raw==='string'?raw:JSON.stringify(raw)):null
    if(!body&&id!==owner)throw Error(gone)
    bodies.set(id,body)
  }
  return body
}
function stored(){
  const body=savedText()
  return body?JSON.parse(body):null
}
export const forget=id=>bodies.drop(id)
export const stages = ['Queued', 'Needs input', 'Ready to apply', 'Unconfirmed', 'Submitted', 'Assessment', 'Interview', 'Offer', 'Rejected', 'Withdrawn']
export const now = () => new Date().toISOString()
const recent = (hours) => new Date(Date.now() - hours * 3600000).toISOString()
const sample = (id, title, company, location, mode, salary, years, source, skills, age, intro) => ({
  id, title, company, location, mode, salary, years, source, skills, posted: recent(age), sample: true,
  description: intro + '\n\nWhat you’ll do\nBuild and ship reliable product features with a small cross-functional team. Own implementation, testing and iterative improvements.\n\nWhat you’ll bring\nPractical experience with ' + skills.join(', ') + '. Strong collaboration and a thoughtful approach to shipping.',
  type: 'Full-time', url: ''
})
const demo = [
  sample('sample-linear', 'Senior Frontend Engineer', 'Linear', 'Remote · India', 'Remote', '₹40–58 LPA', '4–7 years', 'Ashby', ['React','TypeScript','Design Systems','GraphQL'], 4, 'Help build the tools that ambitious software teams use to plan and ship. Own fast, thoughtfully crafted product surfaces from idea to production.'),
  sample('sample-razorpay', 'Frontend Engineer II', 'Razorpay', 'Bengaluru', 'Hybrid', '₹28–42 LPA', '3–6 years', 'Naukri', ['React','TypeScript','Next.js'], 9, 'Create comfortable, dependable payments experiences for businesses across India.'),
  sample('sample-postman', 'Product Engineer, Web', 'Postman', 'Bengaluru', 'Hybrid', '₹32–48 LPA', '3–6 years', 'Ashby', ['React','TypeScript','Node.js','Testing'], 21, 'Make the API development experience simpler and more powerful for millions of developers.'),
  sample('sample-atlassian', 'Frontend Software Engineer', 'Atlassian', 'Remote · India', 'Remote', '₹35–52 LPA', '4–8 years', 'Workday', ['React','JavaScript','Accessibility','CSS'], 35, 'Develop accessible collaboration tools that help teams do their best work.'),
  sample('sample-figma', 'Design Systems Engineer', 'Figma', 'Bengaluru', 'Hybrid', 'Compensation undisclosed', '4–8 years', 'Greenhouse', ['Design Systems','React','CSS','Figma'], 52, 'Partner with product designers and engineers to grow a robust, accessible component system.'),
  sample('sample-browserstack', 'Software Engineer, Growth', 'BrowserStack', 'Mumbai', 'Hybrid', '₹24–36 LPA', '2–5 years', 'Foundit', ['React','Node.js','Analytics'], 66, 'Build thoughtful tools for developers and help teams uncover what makes a product easier to adopt.'),
]
const demoProfile = { name:'', email:'', phone:'', title:'Frontend Engineer', city:'Bengaluru', address1:'', address2:'', region:'', postalCode:'', country:'', roles:'Frontend Engineer, Product Engineer', locations:'Bengaluru, Remote', workMode:'Any', skills:'React, TypeScript, Next.js, Design Systems, CSS', experience:'4', salary:'', notice:'', exclusions:'', company:'', preferredIndustry:'', preferredSize:'', employerType:'Any', priority:'Balanced', preferredWork:'', workAuthorization:'', education:'', history:'', links:'', resume:'', demo:true }
const initial = () => ({
  schema:2, profile:demoProfile, jobs:demo, saved:[], hidden:[], applications:[], resumes:[], answers:{}, inbox:[],
  contacts:[], sequences:[], workflows:[], runs:[], notices:[], invites:[], reports:[],
  sources:[
    { id:'ashby:bureau', type:'Ashby', slug:'bureau', company:'Bureau', enabled:true },
    { id:'ashby:kong', type:'Ashby', slug:'kong', company:'Kong', enabled:true },
    { id:'greenhouse:databricks', type:'Greenhouse', slug:'databricks', company:'Databricks', enabled:true },
    { id:'greenhouse:stripe', type:'Greenhouse', slug:'stripe', company:'Stripe', enabled:true }
  ], settings:{ scope:'India', model:'', digest:false, hourlyLists:true, whatsapp:false }, lastSync:null
})
// Somebody new starts without examples and tells Job Point what they look for.
export const newcomer=email=>({...initial(),profile:{...demoProfile,email,title:'',city:'',roles:'',locations:'',skills:'',experience:'',country:'India'},jobs:[],sources:[...initial().sources,...newDefaultBoards],freshSources:6})
asOwner(()=>{
if (!stored()) {const state=localHelper?newcomer(''):initial();if(postgres)postgres.call('seedWorkspace',[JSON.stringify(state)]);else save(state);bodies.set(owner,JSON.stringify(state))}
else if(read().schema===1) change(state=>{
  state.schema=2
  const starter=initial().sources
  state.sources=[...state.sources.filter(s=>!['ashby:postman','ashby:ramp'].includes(s.id)),...starter.filter(s=>!state.sources.some(v=>v.id===s.id))]
})
if(read().freshSources!==6){
  change(state=>{
    state.sources=[...state.sources,...newDefaultBoards.filter(source=>!state.sources.some(saved=>saved.id===source.id))]
    state.freshSources=6
  })
}
if(!Object.hasOwn(read().profile,'country')) change(state=>{state.profile={...demoProfile,...state.profile}})
})
// Enough for some thousand jobs and applications.
const mostText=6e6
function save(state) {
  const body=JSON.stringify(state)
  if(!isOwner()){
    if(body.length>mostText)throw Error('Your Job Point is full. Delete some saved jobs, resumes or messages first.')
    if(!theirs.put.run(body,person()).changes)throw Error(gone)
  }else if(postgres)postgres.call('putWorkspace',[body]);else put.run(body)
  return body
}
export function read() { return stored() }
// Changes whenever the saved workspace does.
export const savedBody=()=>savedText()
export function change(update) {
  const id=person(),remote=postgres&&id===owner
  remote?postgres.call('begin'):db.exec('BEGIN IMMEDIATE')
  try {
    const state = read(),before=savedText()
    const result = update(state)
    // Rewriting an unchanged workspace only grows the database.
    const next=JSON.stringify(state)
    const body=next===before?next:save(state)
    remote?postgres.call('commit'):db.exec('COMMIT')
    bodies.set(id,body)
    return result ?? state
  } catch(error) {
    remote?postgres.call('rollback'):db.exec('ROLLBACK')
    throw error
  }
}
export function notify(state, title, text, area='Activity') {
  state.notices.unshift({ id:crypto.randomUUID(), title, text, area, date:now(), seen:false })
  state.notices = state.notices.slice(0,100)
}
