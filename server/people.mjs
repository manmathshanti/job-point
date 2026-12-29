import { randomUUID } from 'node:crypto'
import { mkdirSync, readdirSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { change, database, forget, newcomer, now, read } from './store.mjs'
import { asOwner, asPerson, isOwner, online, owner, person } from './person.mjs'

// The people who use this Job Point besides its owner. Each signs in with their
// own Google account and has a workspace that nobody else can open.
const day=864e5
export const mostPeople=Math.max(0,Number(process.env.WAYPOINT_MOST_PEOPLE)||50)
export const canHavePeople=online&&Boolean(database)
const ask=text=>{let statement;return ()=>statement??=database.prepare(text)}
const find=ask('SELECT id FROM person WHERE google=?'),known=ask('SELECT email,joined,seen FROM person WHERE id=?'),count=ask('SELECT count(*) AS n FROM person'),active=ask('SELECT count(*) AS n FROM person WHERE seen>=?'),
  joinedSince=ask('SELECT count(*) AS n FROM person WHERE joined>=?'),touch=ask('UPDATE person SET seen=? WHERE id=?'),all=ask('SELECT id FROM person ORDER BY seen DESC'),add=ask('INSERT INTO person VALUES (?,?,?,?,?)'),addWorkspace=ask('INSERT INTO person_workspace VALUES (?,?)'),
  link=ask('INSERT OR REPLACE INTO helper_link VALUES (?,?,?)'),unlink=ask('DELETE FROM helper_link WHERE person=? AND board=?'),linked=ask('SELECT person FROM helper_link WHERE hash=?')
const since=ms=>new Date(Date.now()-ms).toISOString()
function together(action){
  database.exec('BEGIN IMMEDIATE')
  try{const result=action();database.exec('COMMIT');return result}catch(error){database.exec('ROLLBACK');throw error}
}

// What the owner decided: whether new people may join, and whom they can write to.
export const house=()=>asOwner(()=>{const {google,people}=read();return {google,open:canHavePeople&&Boolean(people?.open&&people.contact&&google),contact:people?.contact||''}})
export function peopleReport(){
  const {open,contact}=house()
  return {possible:canHavePeople,open,contact,most:mostPeople,people:canHavePeople?count().get().n:0,active:canHavePeople?active().get(since(7*day)).n:0}
}
export function openHouse({open,contact}){
  if(!canHavePeople)throw Error('Other people can only join a Job Point on a server with its own database.')
  change(state=>{
    if(open&&!state.google)throw Error('Connect your own Google account first.')
    if(open&&!contact)throw Error('Enter an e-mail address that people can write to.')
    state.people={open:Boolean(open),contact:contact||state.people?.contact||''}
  })
  return peopleReport()
}
// The workspace for a Google account. Somebody new gets an empty one.
export function personFor({id:google,email,verified}){
  const setup=house()
  if(google===setup.google?.id)return owner
  const back=canHavePeople&&find().get(google)
  if(back)return back.id
  if(!setup.open)throw Error('Job Point is closed to new people right now. If you already have a Job Point, choose the Google account that you used for it.')
  if(!email||!verified)throw Error('Google has not confirmed the e-mail address of this account.')
  // The server is small. Better a clear answer than a slow Job Point for everybody.
  if(count().get().n>=mostPeople)throw Error('Job Point is full right now. Please try again later.')
  if(joinedSince().get(since(day)).n>=Math.max(20,mostPeople/2))throw Error('Many people joined today. Please try again tomorrow.')
  const id=randomUUID(),at=now()
  together(()=>{
    add().run(id,google,email.slice(0,200),at,at)
    addWorkspace().run(id,JSON.stringify(newcomer(email.slice(0,200))))
  })
  return id
}
const seen=new Map()
// False for a deleted account, whose old sign-in must not work any more.
export function stillHere(id){
  if(id===owner)return true
  if(!canHavePeople)return false
  const row=known().get(id)
  if(!row)return false
  if(Date.now()-(seen.get(id)||0)>3600000){seen.set(id,Date.now());touch().run(now(),id)}
  return true
}
export const account=()=>isOwner()?{owner:true}:{owner:false,email:known().get(person())?.email||''}

// The Helper has no sign-in of its own. It sends the code of a board, and this
// tells whose board that is.
export const rememberHelper=(hash,board)=>{if(!isOwner())together(()=>{unlink().run(person(),board);link().run(hash,person(),board)})}
export const forgetHelper=board=>{if(!isOwner())unlink().run(person(),board)}
export const helperOwner=hash=>canHavePeople&&linked().get(hash)?.person||owner

export function deleteAccount(){
  if(isOwner())throw Error('The owner’s workspace cannot be deleted here.')
  const id=person()
  // Overwrite what is removed, instead of only marking the space as free.
  database.exec('PRAGMA secure_delete=ON')
  try{
    together(()=>{
      for(const table of ['person_pdf','helper_link','person_workspace'])database.prepare('DELETE FROM '+table+' WHERE person=?').run(id)
      database.prepare('DELETE FROM person WHERE id=?').run(id)
    })
    database.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  }finally{database.exec('PRAGMA secure_delete=OFF')}
  forget(id);seen.delete(id)
  return {deleted:true}
}
// Runs something for everybody, one after another, with a pause for visitors.
export async function forEverybody(action){
  for(const id of [owner,...(canHavePeople?all().all().map(row=>row.id):[])]){
    try{await asPerson(id,action)}catch(error){console.error(error.message)}
    await new Promise(done=>setTimeout(done,20))
  }
}
// One copy a day, for a week. A deleted account is gone from the last copy after that.
export function backUp(at=new Date()){
  const path=process.env.WAYPOINT_DB
  if(!online||!database||!path||path===':memory:')return ''
  const folder=join(dirname(resolve(path)),'backups'),name=/^waypoint-\d{4}-\d{2}-\d{2}\.sqlite$/
  mkdirSync(folder,{recursive:true,mode:0o700})
  const copies=()=>readdirSync(folder).filter(file=>name.test(file)).sort()
  const file='waypoint-'+at.toISOString().slice(0,10)+'.sqlite'
  if(!copies().includes(file))database.exec("VACUUM INTO '"+join(folder,file).replaceAll("'","''")+"'")
  for(const old of copies())if(old<'waypoint-'+new Date(at-7*day).toISOString().slice(0,10))rmSync(join(folder,old))
  return join(folder,file)
}
