import { AsyncLocalStorage } from 'node:async_hooks'

// Whose Job Point a piece of work belongs to. Everything that reads or saves
// data asks here. On the online server there is no default: work that does not
// say whose it is stops with an error, and never falls back to the owner.
export const owner='owner'
export const online=process.env.WAYPOINT_CLOUD==='1'
const current=new AsyncLocalStorage()
export const asPerson=(id,action)=>current.run({id},action)
export const asOwner=action=>asPerson(owner,action)
export function person(){
  const id=current.getStore()?.id
  if(id)return id
  if(online)throw Error('Job Point could not tell whose data this is.')
  return owner
}
export const isOwner=()=>person()===owner
// For things of which everybody has their own, such as a running check.
export const mine=name=>person()+'|'+name

// Keeps what was used last, up to a total size, so that many people do not
// fill the memory of a small server.
export function cache(limit,sizeOf){
  const items=new Map()
  let total=0
  const drop=id=>{const item=items.get(id);if(item){total-=item.size;items.delete(id)}}
  return {
    get(id){const item=items.get(id);if(item){items.delete(id);items.set(id,item)}return item?.value},
    set(id,value){
      drop(id)
      const size=sizeOf(value)
      items.set(id,{value,size});total+=size
      for(const old of items.keys()){if(total<=limit||old===id)break;drop(old)}
      return value
    },
    drop,get size(){return items.size}
  }
}
