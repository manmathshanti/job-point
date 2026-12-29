import { inspectPage, fieldsSelector, knownValue, explicitAnswer, resumeField, unreadRequired } from './forms.mjs'
import { nativeBoard, sameApplication, submissionScopes } from './targets.mjs'

const pause=(state,message,extra={})=>({state,message,...extra})
function one(page,expressions){
  const controls=expressions.map(name=>page.getByRole('button',{name}).or(page.getByRole('link',{name})).filter({visible:true}))
  return unique(controls)
}
async function unique(controls){
  for(const control of controls){
    const count=await control.count()
    if(count===1) return control
    if(count>1) return null
  }
  return null
}
const optionKey=value=>String(value||'').trim().toLowerCase().replace(/\s+/g,' ')
const answerMatches=(value,desired)=>desired && optionKey(value)===optionKey(desired)
const fingerprint=(data)=>JSON.stringify([data.step,data.headings,data.fields.map(f=>[f.id,f.label,f.type])])
export async function waitForForm(page){return page.evaluate(inspectPage)}

function loginHint(form){
  if(form.signIn || form.headings.some(h=>/^(?:sign in|create account|log in|login|verify your email|enter otp|email verification)$/i.test(h)))return true
  return false
}
function closed(form){
  return form.headings.find(h=>/^(?:job not found|job unavailable|this job is (?:no longer|not) available|this job has (?:expired|closed)|we could not find this (?:job|posting)|job expired|page not found)$/i.test(h))
    || /(?:job posting is no longer available|this job is no longer accepting applications|the job you are looking for has expired)/i.test(form.body)
}
function gate(form){
  if(form.challenge)return pause('Blocked','The portal is showing a verification challenge or access restriction. Review it in Chrome.')
  if(loginHint(form))return pause('Sign-in needed','Complete sign-in or verification in the Job Point Chrome window, then continue here.')
  if(closed(form))return pause('Posting closed','The original site reports this listing is unavailable.')
  return null
}
function textDerived(value){
  return String(value||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()
}
function jobHeading(form,title){
  const expected=textDerived(title)
  return expected && form.headings.some(v=>textDerived(v)===expected)
}
async function settle(page,target,previous,max=3600){
  const until=Date.now()+max
  let latest
  do {
    if(page.isClosed())return {form:null,changed:true}
    latest=await waitForForm(page).catch(()=>null)
    if(latest && (gate(latest) || !sameApplication(target,page.url()) || fingerprint(latest)!==previous))return {form:latest,changed:true}
    await new Promise(done=>setTimeout(done,160))
  } while(Date.now()<until)
  return {form:latest,changed:false}
}
const inputType=new Set(['text','email','tel','number','url','textarea','date'])
const formField=(page,field)=>page.locator(fieldsSelector).nth(field.index)
async function fillKnown(page,target,form,packet,session,onProgress){
  let count=0
  for(const field of form.fields){
    if(!sameApplication(target,page.url()))break
    if(field.type==='file' && resumeField(field) && !field.value && !session.uploaded && packet.resume){
      const el=formField(page,field)
      const name='Job-Point-resume.pdf'
      await el.setInputFiles({name,mimeType:'application/pdf',buffer:packet.resume},{timeout:5000})
      session.uploaded=true
      count++
      onProgress('Uploaded the prepared resume to the employer form')
      break
    }
  }
  const next=await waitForForm(page)
  if(gate(next) || !sameApplication(target,page.url()))return {form:next,count}
  for(const field of next.fields){
    if(!sameApplication(target,page.url()))break
    if(!field.editable || field.type==='file')continue
    const desired=knownValue(field,packet.profile,packet.answers)
    if(!desired)continue
    const loc=formField(page,field)
    if(field.type==='radio'){
      if(!field.checked && field.group && answerMatches(field.label,explicitAnswer(field,packet.answers)) &&
        !next.fields.some(f=>f.type==='radio' && f.name===field.name && f.checked)) {
        try {await loc.check({timeout:1200});count++} catch {}
      }
      continue
    }
    if(field.value || field.checked)continue
    try{
      if(field.tag==='SELECT'){
        const option=field.nativeOptions.find(o=>answerMatches(o.label,desired)||answerMatches(o.value,desired))
        if(option){await loc.selectOption({value:option.value},{timeout:1400});count++}
      } else if(inputType.has(field.type) && (field.type!=='number'||/^-?\d+(?:\.\d+)?$/.test(desired))){
        const actual=await loc.evaluate((el,identity)=>el.id===identity.id && (el.name||'')===identity.name && !el.value,{id:field.id,name:field.name})
        if(actual){await loc.fill(desired,{timeout:1300});count++}
      }
    } catch {}
  }
  if(count>0)onProgress('Filled '+count+' approved field'+(count===1?'':'s'))
  return {form:await waitForForm(page),count}
}
function finalAction(page,target,form){
  if(target.provider==='Ashby')return one(page,[/^submit application$/i,/^submit your application$/i])
  if(target.provider==='Greenhouse' && form.fields.some(f=>f.type==='email')){
    return one(page,[/^submit application$/i,/^submit your application$/i,/^submit$/i])
  }
  if(target.provider==='Workday' && (/^review(?: and submit)?$/i.test(form.step) || form.headings.some(h=>/^review(?: your application| and submit)?$/i.test(h)))){
    return unique([page.locator('[data-automation-id="bottom-navigation-next-button"]').filter({visible:true}).and(page.getByRole('button',{name:/^submit(?: application)?$/i})),page.getByRole('button',{name:/^submit(?: application)?$/i}).filter({visible:true})])
  }
  if(nativeBoard(target.provider) && form.dialog)return one(page,[/^submit application$/i,/^submit$/i,/^apply now$/i])
  return null
}
function receiptText(form,provider){
  if(!form || loginHint(form))return ''
  const lines=form.body.split('\n').map(line=>line.trim()).filter(Boolean)
  const patterns=[/^your application (?:has been |was )?(?:successfully )?(?:submitted|received)(?: successfully)?[.!]?$/i,
    /^application (?:submitted|received)(?: successfully)?[.!]?$/i,/^thank you for (?:applying|submitting your application)[.!]?$/i,
    /^your application has successfully been submitted[.!]?$/i,/^you(?:'ve| have) successfully applied(?: for this (?:job|position))?[.!]?$/i]
  if(nativeBoard(provider))patterns.push(/^applied successfully[.!]?$/i,/^you have successfully applied(?: for this job)?[.!]?$/i)
  return [...form.headings,...lines].find(line=>patterns.some(re=>re.test(line))) || ''
}
export function alreadyApplied(form,provider){
  if(!nativeBoard(provider))return false
  return [...form.headings,...form.body.split('\n')].some(line=>/^(?:already applied|you have already applied(?: for this (?:job|position))?|you’ve already applied(?: for this job)?|applied on \d{1,2} [a-z]{3,9}(?: \d{4})?)[.!]?$/i.test(line.trim()))
}
export async function progression(page,target,packet,session,onProgress){
  for(let i=0;i<8;i++){
    if(!sameApplication(target,page.url())){
      if(submissionScopes(target,page.url())){
        const receipt=receiptText(await waitForForm(page),target.provider)
        if(receipt)return pause('Receipt found',receipt,{receipt})
      }
      return pause('Review in Chrome','The portal opened a different page. Return to the original posting or open the employer link manually.')
    }
    const form=await waitForForm(page)
    const barrier=gate(form)
    if(barrier)return barrier
    if(alreadyApplied(form,target.provider))return pause('Already applied','The portal says you already applied. Verify the prior application in your account before recording it.')
    if(nativeBoard(target.provider)){
      const outside=await one(page,[/^apply on (?:the )?company (?:web ?site|site)$/i,/^apply externally$/i])
      if(outside)return pause('External application','This listing goes to the employer’s website. Open it in Chrome and add the employer’s direct job link to Job Point.')
      const login=await one(page,[/^log ?in to apply$/i,/^sign in to apply$/i])
      if(login)return pause('Sign-in needed','Sign in to '+target.provider+' in the Job Point Chrome window and return to this job.')
      const native=await nativeControl(page,target)
      if(native && !form.dialog && jobHeading(form,packet.title))return pause('Ready for approval',target.provider+' may submit immediately using your saved job board profile. Review your active resume and this role in Chrome.',{action:target.provider==='Naukri'?'naukri-apply':'board-apply',form})
    }
    if(target.provider==='Workday'){
      const startById=page.locator('[data-automation-id="autofillWithResume"]').filter({visible:true})
      const manualById=page.locator('[data-automation-id="applyManually"]').filter({visible:true})
      const start=await unique([startById,manualById])||await one(page,[/^autofill with resume$/i,/^apply manually$/i])
      if(start && form.dialog && (session.identified || jobHeading(form,packet.title))){
        await start.click({timeout:3800})
        onProgress('Opened the Workday application workflow')
        await page.waitForURL(url=>sameApplication(target,url.href)&&/\/apply(?:\/|$)/i.test(url.pathname),{timeout:8500}).catch(()=>{})
        const firstStep=page.locator('main input,[role=main] input, input[type=password],[data-automation-id=bottom-navigation-next-button]').filter({visible:true})
        await firstStep.first().waitFor({state:'visible',timeout:10000}).catch(()=>{})
        continue
      }
      const visibleApply=page.locator('[data-automation-id="adventureButton"]').filter({visible:true})
      const opener=await unique([visibleApply])||await one(page,[/^apply$/i])
      if(opener && !form.dialog && jobHeading(form,packet.title) && !form.fields.some(f=>['email','file'].includes(f.type))){
        session.identified=true
        await opener.click({timeout:3800})
        onProgress('Opened Workday’s application options')
        await page.getByRole('dialog',{name:/start your application/i}).or(startById).or(page.getByRole('button',{name:/^autofill with resume$/i})).first().waitFor({state:'visible',timeout:7000}).catch(()=>{})
        continue
      }
      if(/\/apply(?:\/|$)/i.test(new URL(page.url()).pathname) && form.headings.some(h=>/^create account|^sign in$/i.test(h))){
        return pause('Sign-in needed','Complete sign-in or verification in the Job Point Chrome window, then continue here.')
      }
    }
    if(target.provider==='Ashby' && !form.fields.some(f=>f.type==='email')){
      const opener=page.getByRole('tab',{name:/^application$/i}).filter({visible:true})
      if(await opener.count()===1 && await opener.getAttribute('aria-selected')!=='true'){
        await opener.click({timeout:3800})
        await settle(page,target,fingerprint(form),3000)
        continue
      }
    }
    if(!jobHeading(form,packet.title) && !session.identified){
      return pause('Review in Chrome','The employer title could not be matched to the saved role. Check the listing title and open the original posting.')
    }
    session.identified=true
    const filled=await fillKnown(page,target,form,packet,session,onProgress)
    const after=filled.form
    const nextGate=gate(after)
    if(nextGate)return nextGate
    const pending=unreadRequired(after,{hasResume:session.uploaded})
    const submissions=await finalAction(page,target,after)
    const workdayHuman=target.provider==='Workday' && /^(?:voluntary disclosures|self identify|self-identification|disclosures|candidate agreements|terms and conditions)$/i.test(after.step || after.headings.at(-1) || '')
    if(workdayHuman || pending.length || after.errors.length){
      return pause('Needs input',workdayHuman?'Review the employer’s disclosure or consent step in Chrome, then continue.':'Complete the remaining employer fields in Chrome or save answers in Job Point and continue.',{questions:[...new Set([...pending,...after.errors])].slice(0,16)})
    }
    if(submissions && (jobHeading(after,packet.title) || session.identified)){
      if(!nativeBoard(target.provider) && !session.uploaded && !session.reviewedFile){
        return pause('Resume review','Confirm or upload the intended resume in the employer form before continuing.',{confirmResume:true})
      }
      return pause('Ready for approval','Review the completed employer form in Chrome. Approving here will use its final submit button.',{action:'submit',form:after})
    }
    if(target.provider==='Workday'){
      const next=await one(page,[/^save and continue$/i,/^continue$/i,/^next$/i])
      const step=after.step || after.headings.find(h=>/^(autofill with resume|my information|my experience|application questions(?: \d+ of \d+)?)$/i.test(h))
      if(next && session.identified && /^(autofill with resume|my information|my experience|application questions(?: \d+ of \d+)?)$/i.test(step||'') && (session.uploaded || !after.fields.some(f=>resumeField(f)) || session.reviewedFile)){
        await next.click({timeout:3500})
        const result=await settle(page,target,fingerprint(after))
        if(result.changed){onProgress('Advanced the Workday application');continue}
        return pause('Needs input','Workday stayed on the current step. Review its message and remaining fields in Chrome.')
      }
    }
    if(!filled.count && form.fields.length===0)return pause('Review in Chrome','Job Point could not identify a supported application form on this page. Check the original listing in Chrome.')
    if(!jobHeading(after,packet.title) && !session.identified)return pause('Review in Chrome','The employer title could not be matched to this saved record. Verify and correct the listing title before submission.')
    return pause('Needs input','Review this step in Chrome. Complete any remaining questions and continue from Job Point.')
  }
  return pause('Needs input','Job Point reached the step limit. Review the current page before continuing.')
}
function nativeControl(page,target){
  if(target.provider==='Naukri')return unique([
    page.locator('#apply-button,[data-testid=apply-button]').filter({visible:true}).and(page.getByRole('button',{name:/^apply$/i})),
    page.getByRole('button',{name:/^apply$/i}).filter({visible:true})
  ])
  return unique([page.getByRole('button',{name:/^(?:apply|apply now|apply for this job)$/i}).filter({visible:true})])
}
export async function submissionControl(page,target,packet,action,form){
  if(!sameApplication(target,page.url()) || gate(form) || alreadyApplied(form,target.provider))return null
  if(['naukri-apply','board-apply'].includes(action) && nativeBoard(target.provider) && !form.dialog && jobHeading(form,packet.title))return nativeControl(page,target)
  if(action==='submit' && !unreadRequired(form,{hasResume:true}).length && !form.errors.length)return finalAction(page,target,form)
  return null
}
export async function submissionResult(page,target,before,action,{timeout=9500}={}){
  const until=Date.now()+timeout
  const initial=receiptText(before,target.provider)
  let latest
  do{
    if(page.isClosed())break
    if(!submissionScopes(target,page.url()))return pause('Unconfirmed','The portal left the original job. Check the candidate dashboard before any retry.')
    latest=await waitForForm(page).catch(()=>null)
    const receipt=receiptText(latest,target.provider)
    if(receipt && receipt!==initial)return pause('Submitted',receipt,{receipt})
    if(latest && nativeBoard(target.provider) && ['naukri-apply','board-apply'].includes(action) && (loginHint(latest) || latest.dialog && latest.fields.some(f=>f.editable || f.type==='radio'))){
      return loginHint(latest)?pause('Sign-in needed',target.provider+' requires sign-in before it can take this application.'):pause('Needs input',target.provider+' opened a screening form. Review the questions, then continue in Job Point.')
    }
    if(latest?.challenge)break
    await new Promise(done=>setTimeout(done,200))
  }while(Date.now()<until)
  return pause('Unconfirmed','The submit control was used, but Job Point could not verify a receipt. Check the original application or your inbox before any retry.')
}
