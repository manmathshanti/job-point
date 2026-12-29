const profile=document.querySelector('#profile')
const status=document.querySelector('#status')
document.querySelector('#fill').addEventListener('click',async()=>{
  try {
    const raw=JSON.parse(profile.value)
    if(!raw || typeof raw!=='object') throw Error('Paste application helper data from Job Point.')
    const values={name:String(raw.name||''),email:String(raw.email||''),phone:String(raw.phone||''),city:String(raw.city||''),links:String(raw.links||''),answers:Array.isArray(raw.answers)?raw.answers.filter(q=>q.label && q.value).map(q=>({label:String(q.label),value:String(q.value)})):[]}
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
    if(!tab?.id || !/^https?:/.test(tab.url || '')) throw Error('Open the application form in this tab.')
    const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:fill, args:[values]})
    const count=results[0]?.result?.count || 0
    status.textContent=count?count+' fields filled. Review each value.':'No empty contact fields matched on this page.'
    if(count) profile.value=''
  } catch(error) {status.textContent=error instanceof SyntaxError?'Paste valid data copied from Job Point.':error.message}
})
function fill(values) {
  const [first,...last]=values.name.trim().split(/\s+/)
  const tokens={'given-name':first,'family-name':last.join(' '),name:values.name,email:values.email,tel:values.phone,'address-level2':values.city}
  let count=0
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set
  for(const input of document.querySelectorAll('input:not([disabled]):not([readonly])')){
    if(!['text','email','tel','url'].includes(input.type) || input.value || !input.getClientRects().length) continue
    const label=[...input.labels||[]].map(l=>l.textContent).join(' ')
    const name=[input.name,input.id,input.getAttribute('aria-label'),label].filter(Boolean).join(' ').replace(/[_-]/g,' ').toLowerCase()
    const autocomplete=input.autocomplete.split(' ').at(-1)
    let value=tokens[autocomplete]
    if(!value){
      if(/first\s*name|given\s*name/.test(name))value=first
      else if(/last\s*name|family\s*name|surname/.test(name))value=last.join(' ')
      else if(/full\s*name|^name$/.test(name))value=values.name
      else if(input.type==='email' || /e[ -]?mail/.test(name))value=values.email
      else if(input.type==='tel' || /phone|mobile number/.test(name))value=values.phone
      else if(/\bcity\b/.test(name))value=values.city
      else if(/linkedin|portfolio|personal website/.test(name))value=values.links.split(/\s+/).find(u=>/^https:\/\//.test(u)&&(/linkedin/.test(name)?u.includes('linkedin.com/'):!u.includes('linkedin.com/')))
    }
    if(!value && label && input.type==='text') value=values.answers.find(q=>q.label.trim().toLowerCase()===label.trim().toLowerCase())?.value
    if(!value)continue
    setter.call(input,value)
    input.dispatchEvent(new Event('input',{bubbles:true,composed:true}))
    input.dispatchEvent(new Event('change',{bubbles:true,composed:true}))
    count++
  }
  return {count}
}

document.querySelector('#capture').addEventListener('click',async()=>{
  try {
    const [tab]=await chrome.tabs.query({active:true,currentWindow:true})
    if(!tab?.id || !/^https?:/.test(tab.url || '')) throw Error('Open a job listing in this tab.')
    const results=await chrome.scripting.executeScript({target:{tabId:tab.id},func:captureListing})
    const data=results[0]?.result
    if(!data) throw Error('This page does not publish job details. Add it manually in Job Point.')
    await navigator.clipboard.writeText(JSON.stringify(data))
    status.textContent='Listing copied. Use Paste captured listing in Job Point.'
  } catch(error){status.textContent=error.message}
})
function captureListing() {
  const json = Array.from(document.querySelectorAll('script[type="application/ld+json"]')).flatMap(script=>{
    try {
      const data=JSON.parse(script.textContent)
      return [data].flat().flatMap(obj=>[obj,...(obj?.['@graph'] || [])])
    } catch { return [] }
  })
  const item=json.find(obj=>[obj?.['@type']].flat().includes('JobPosting'))
  if(!item?.title||!item.hiringOrganization?.name)return null
  const origin=location.hostname
  const sources=[['naukri.com','Naukri'],['hirist.com','Hirist'],['instahyre.com','Instahyre'],['iimjobs.com','IIM Jobs'],['foundit.in','Foundit'],['myworkdayjobs.com','Workday'],['greenhouse.io','Greenhouse'],['ashbyhq.com','Ashby'],['smartrecruiters.com','SmartRecruiters'],['linkedin.com','LinkedIn'],['indeed.com','Indeed'],['glassdoor.co.in','Glassdoor'],['cutshort.io','Cutshort'],['wellfound.com','Wellfound']]
  const source=sources.find(([suffix])=>origin===suffix || origin.endsWith('.'+suffix))?.[1] || 'Manual'
  const clean=document.createElement('template')
  clean.innerHTML=String(item.description||'').replace(/<\/(?:p|h[1-6]|li|div)>|<br\s*\/?>/gi,'\n')
  clean.content.querySelectorAll('script,style').forEach(node=>node.remove())
  const locationParts=[item.jobLocation].flat().map(l=>[l?.address?.addressLocality,l?.address?.addressRegion,l?.address?.addressCountry].filter(x=>typeof x==='string').join(', ')).filter(Boolean)
  return {title:String(item.title),company:String(item.hiringOrganization.name),location:locationParts.join(' · ') || (item.jobLocationType==='TELECOMMUTE'?'Remote':'Unspecified'),mode:item.jobLocationType==='TELECOMMUTE'?'Remote':'Unspecified',description:clean.content.textContent?.trim().slice(0,14000)||'',url:location.href,source}
}
