// Counts requests, so that one visitor cannot slow Job Point down for the rest.
const counters=new Map()
export function allow(name,most,ms){
  const now=Date.now(),counter=counters.get(name)
  if(!counter||counter.until<now){
    if(counters.size>20000)for(const [key,value] of counters)if(value.until<now)counters.delete(key)
    counters.set(name,{until:now+ms,used:1})
    return true
  }
  return ++counter.used<=most
}
