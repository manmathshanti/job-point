// A complete application on each board, with the recruiter's questions, in a
// hidden tab. The pages are written for these tests. They use the class names
// and the order of steps seen on the live boards on 22 December 2026.
// Every outside address is answered by a local server.
import { test, expect } from '@playwright/test'
import { executablePath, openPlainHelper } from './extension-browser.mjs'

const jobs={
  hirist:{title:'Data Scientist',company:'Company not listed',url:'https://www.hirist.com/j/usefulbi-data-scientist-1700001'},
  iimjobs:{title:'Data Scientist',company:'UsefulBI',url:'https://www.iimjobs.com/j/usefulbi-data-scientist-1700002'},
  profile:{title:'Data Scientist',company:'UsefulBI',url:'https://www.iimjobs.com/j/usefulbi-data-scientist-1700003'},
  failing:{title:'Data Scientist',company:'UsefulBI',url:'https://www.hirist.com/j/usefulbi-data-scientist-1700004'},
  verify:{title:'AI Engineer',company:'Example',url:'https://www.naukri.com/job-listings-ai-engineer-example-221226000011'},
  restarts:{title:'AI Engineer',company:'Example',url:'https://www.naukri.com/job-listings-ai-engineer-example-221226000012'},
  renamed:{title:'AI Engineer',company:'Example',url:'https://www.naukri.com/job-listings-ai-engineer-old-name-221226000013'},
  late:{title:'AI Engineer',company:'Example',url:'https://www.naukri.com/job-listings-ai-engineer-example-221226000014'},
  gone:{title:'AI Engineer',company:'Example',url:'https://www.naukri.com/job-listings-ai-engineer-example-221226000015'},
  naukri:{title:'AI Engineer',company:'Example',url:'https://www.naukri.com/job-listings-ai-engineer-example-pune-1-to-3-years-221226000001'},
  foundit:{title:'AI Engineer',company:'Example',url:'https://www.foundit.in/job/ai-engineer-example-pune-70400001'},
  founditSite:{title:'AI Engineer',company:'Example',url:'https://www.foundit.in/job/ai-engineer-example-pune-70400002'},
  founditOpened:{title:'AI Engineer',company:'Example',url:'https://www.foundit.in/job/ai-engineer-example-pune-70400003'},
  instahyre:{title:'AI Engineer',company:'Example',url:'https://www.instahyre.com/job-400001-ai-engineer-at-example-pune/'}
}
const board=name=>name==='profile'?'iimjobs':name==='failing'?'hirist':['verify','restarts','renamed','late','gone'].includes(name)?'naukri':name.startsWith('foundit')?'foundit':name
const send=`const send=(kind,data)=>fetch('/note?kind='+kind+'&visibility='+document.visibilityState+'&data='+encodeURIComponent(JSON.stringify(data??null))).then(r=>r.text())`

// ---- Hirist and IIM Jobs: a page of its own ----
const wide=(id,next)=>`<title>UsefulBI - Data Scientist - UsefulBI Corporation | hirist.com</title><div><div><h1>UsefulBI - Data Scientist</h1></div><div><button id="apply">Apply</button><button>Save</button></div></div>
  <script>${send};document.querySelector('#apply').onclick=()=>requestAnimationFrame(async()=>{
    // Once a day the first click only opens a suggestion to change your role.
    if(Date.now()-Number(localStorage.getItem('functionalAreaModalLastShown')||0)>=864e5){
      localStorage.setItem('functionalAreaModalLastShown',String(Date.now()))
      document.body.insertAdjacentHTML('beforeend','<div role="dialog"><h2>Update your functional area</h2><button>Not now</button></div>');return
    }
    if('${next}'==='error'){await send('click','${id}');document.body.insertAdjacentHTML('beforeend','<div class="toast-message">Something went wrong. Please try again!</div>');return}
    await send('click','${id}');location.assign('${next}')})</script>`
const screening=id=>`<title>Screening</title><div class="applyFlowContainer"><p>You are Applying to: UsefulBI - Data Scientist</p>
  <div class="jobseeker-screening-container"><div class="screening-card" id="card"></div>
  <div class="profile-update-toggle checked" role="checkbox">Update my profile with these answers</div>
  <div class="submission-btn cancel-btn"><button class="a-button">Cancel</button></div><button id="later">Save &amp; Apply Later</button>
  <div class="submission-btn"><button class="a-button" id="submit" disabled>Submit Application</button></div></div></div>
  <style>.radio-container input{display:none}</style><script>${send}
  const list=[['yes','Are you willing to work from the office in Pune?',['Yes','No']],['pill','What is your notice period?',['Immediate','15 days','1 Month','2 Months']],
    ['multi','Which of these have you used?',['LangChain','LlamaIndex','CrewAI']],['number','What is your expected CTC in lakhs?'],['number','Years of experience in C++?'],['number','Years of experience in C#?'],
    ['text','Share your GitHub profile'],['optional','Anything else?']]
  const answers={},card=document.querySelector('#card'),submit=document.querySelector('#submit')
  const save=(label,value)=>{answers[label]=value;submit.disabled=list.some(([kind,name])=>kind!=='optional'&&!(answers[name]||'').length)}
  list.forEach(([kind,label,options=[]],index)=>{
    const node=document.createElement('div');node.className='screening-question-container'
    node.innerHTML='<div class="question-text"><div class="question-num">'+(index+1)+'. </div><div class="'+(kind==='optional'?'':'mandatory-question')+'"></div></div><div class="body"></div>'
    node.querySelector('.question-text').lastChild.textContent=label
    const body=node.querySelector('.body')
    options.forEach((text,option)=>{
      const type=kind==='multi'?'checkbox':'radio',key=index+'-op-'+option
      body.insertAdjacentHTML('beforeend',kind==='pill'?'<button class="pill-option">'+text+'</button>':'<div class="'+type+'-container"><input type="'+type+'" name="q'+index+'" id="'+key+'"><label for="'+key+'">'+text+'</label></div>')
      const el=body.lastElementChild
      if(kind==='pill')el.onclick=()=>{body.querySelectorAll('button').forEach(other=>other.classList.toggle('selected',other===el));save(label,text)}
      else el.querySelector('input').onchange=()=>save(label,kind==='multi'?options.filter((_,i)=>body.querySelectorAll('input')[i].checked):text)
    })
    if(!options.length){
      body.innerHTML=kind==='number'?'<input type="number">':'<textarea maxlength="500" placeholder="Write your answer here"></textarea>'
      body.firstChild.addEventListener('input',event=>save(label,event.target.value))
    }
    card.append(node)
  })
  const toggle=document.querySelector('.profile-update-toggle');toggle.onclick=()=>toggle.classList.toggle('checked')
  document.querySelector('#later').onclick=document.querySelector('.cancel-btn button').onclick=()=>send('wrong','${id}')
  submit.onclick=async()=>{
    await send('submitted',{answers,updatesProfile:toggle.classList.contains('checked')})
    dispatchEvent(new CustomEvent('jobseeker:apply-success',{detail:{jobId:${id}},cancelable:true}))
    location.replace('/job/applied?ref=jd&jobId=${id}')
  }</script>`

// ---- Naukri: one question at a time in a chat panel ----
const naukri=`<header>Hi, Ada</header><main><section><div><h1>AI Engineer</h1></div><div><button id="apply-button" class="apply-button">Apply</button><button>Save</button></div></section></main>
  <div id="chatbot-container"></div><script>${send}
  const steps=[{ask:'How many years of experience do you have in LangChain?',text:true,skip:true},{ask:'Are you comfortable with a hybrid role in Pune?',radio:['Yes','No']},
    {ask:'Select your notice period',chips:['15 Days or less','1 Month','2 Months']},{ask:'Pick the clouds you know',checks:['AWS','Azure','GCP']}]
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms)),given=[]
  document.querySelector('#apply-button').onclick=async()=>{
    await send('click','naukri')
    document.querySelector('#chatbot-container').innerHTML='<div class="chatbot_Drawer"><span class="close" onclick="send(\\'wrong\\',\\'closed\\')">×</span><ul id="chatList_x"></ul><div id="area"></div><div class="sendMsgbtn_container"><div class="send disabled" id="sendMsg_x"><div class="sendMsg">Save</div></div></div></div>'
    next(0)
  }
  const say=text=>{const li=document.createElement('li');li.className='botItem chatbot_ListItem';li.innerHTML='<div class="botMsg"><span></span></div>';li.querySelector('span').textContent=text;document.querySelector('#chatList_x').append(li)}
  async function next(index){
    const list=document.querySelector('#chatList_x'),area=document.querySelector('#area'),save=document.querySelector('#sendMsg_x')
    area.innerHTML='';save.classList.add('disabled')
    const typing=document.createElement('li');typing.className='loader';typing.innerHTML='<div id="typing">...</div>';list.append(typing)
    await pause(400);typing.remove()
    const step=steps[index]
    if(!step){await send('submitted',given);say('Thank you for your responses.');area.innerHTML='<div class="chatbot_SendMessageContainer"><div id="userInput_x" class="textArea" contenteditable="true"></div></div>';await pause(2500);location.href='/myapply/saveApply?strJobsarr=221226000001';return}
    if(!index)say('Hi Ada, thank you for showing interest. Kindly answer the recruiter’s questions.')
    say(step.ask)
    let value=''
    const ready=text=>{value=text;save.classList.toggle('disabled',!text.length)}
    const done=async text=>{
      if(step.text&&!/^\\d+$/.test(text)){say('Please enter a valid number of years');area.querySelector('.textArea').textContent='';save.classList.add('disabled');return}
      given.push([step.ask,text]);const li=document.createElement('li');li.className='userItem';li.innerHTML='<div class="userMsg"></div>';li.firstChild.textContent=text;list.append(li);next(index+1)}
    document.querySelector('.sendMsgbtn_container').classList.toggle('visibility-hidden',Boolean(step.chips))
    save.firstChild.onclick=()=>save.classList.contains('disabled')||done(value)
    // The live chat offers to skip, and shows that button before the box.
    if(step.skip){area.innerHTML='<div class="chipsContainer"><div class="chatbot_Chip chipItem"><span>Skip this question</span></div></div>';area.querySelector('.chatbot_Chip').onclick=()=>send('wrong','skipped');await pause(1200)}
    if(step.text){area.innerHTML=(step.skip?area.innerHTML:'')+'<div class="chatbot_SendMessageContainer"><div id="userInput_x" class="textArea" contenteditable="true"></div></div>';area.querySelector('.textArea').addEventListener('input',event=>ready(event.target.textContent))}
    if(step.radio){area.innerHTML='<div class="singleselect-radiobutton-container">'+step.radio.map(name=>'<input class="ssrc__radio" type="radio" name="radio-button" id="'+name+'" value="'+name+'"><label class="ssrc__label" for="'+name+'">'+name+'</label>').join('')+'</div>';area.onchange=event=>ready(event.target.value)}
    if(step.checks){area.innerHTML='<div class="multicheckboxes-container">'+step.checks.map(name=>'<input class="mcc__checkbox" type="checkbox" id="'+name+'" value="'+name+'"><label class="mcc__label" for="'+name+'">'+name+'</label>').join('')+'</div>';area.onchange=()=>ready([...area.querySelectorAll('input:checked')].map(el=>el.value).join(', '))}
    if(step.chips){area.onchange=null;area.innerHTML='<div class="chipsContainer">'+step.chips.map(name=>'<div class="chatbot_Chip chipItem"><span>'+name+'</span></div>').join('')+'</div>';area.querySelectorAll('.chatbot_Chip').forEach(el=>el.onclick=()=>done(el.textContent))}
  }</script>`

// ---- Foundit: "Quick Apply" with a pop-up form, or "Apply Now" elsewhere ----
const foundit=(id,button,quick)=>`<title>AI Engineer - Example</title><div class="jobMainInfoCard"><h1>AI Engineer</h1><p>Example</p><button id="applyBtn">${button}</button></div>
  <div id="global"></div><section><h2>Similar jobs</h2><div class="card"><h3><a href="/job/ai-engineer-other-70499999">AI Engineer</a></h3><button id="applyBtn">Quick Apply</button></div></section>
  <script>self.data="{\\"jobId\\":\\"ai-engineer-example-pune-${id}\\",\\"totalApplicants\\":4,\\"earlyApplicant\\":0,\\"quickApplyJob\\":${quick}}"</script><script>${send}
  const main=document.querySelector('.jobMainInfoCard button'),other=document.querySelector('.card button')
  other.onclick=()=>send('wrong','other job')
  main.onclick=async()=>{
    await send('click','${id}')
    if(!${quick}){window.open('https://careers.example.com/');main.textContent='Applied';return}
    document.querySelector('#global').innerHTML='<div data-portal="global-ui-modal"><h3>Answer a few questions</h3><div class="applyJobLogic__questionRow"><div class="applyJobLogic__questionBody"><div>Do you have a work permit for India?</div><input type="radio" id="yes-0" name="radio-0"><label for="yes-0">Yes</label><input type="radio" id="no-0" name="radio-0"><label for="no-0">No</label></div></div><div class="applyJobLogic__questionRow"><div class="applyJobLogic__questionBody"><div>Which vector databases have you used?</div><textarea class="applyJobLogic__textarea" maxlength="150"></textarea></div></div><div class="applyJobLogic__actions"><button>Cancel</button><button disabled>Submit</button></div></div>'
    const modal=document.querySelector('[data-portal]'),[cancel,submit]=modal.querySelectorAll('.applyJobLogic__actions button')
    const check=()=>{submit.disabled=!(modal.querySelector('input:checked')&&modal.querySelector('textarea').value)}
    modal.oninput=modal.onchange=check
    cancel.onclick=()=>send('wrong','cancel')
    submit.onclick=async()=>{
      await send('submitted',{permit:modal.querySelector('input:checked').id,databases:modal.querySelector('textarea').value})
      modal.remove();main.textContent='Applied';window.open('/job-detail/applied-success?id=${id}')
    }
  }</script>`

// ---- Instahyre: a pop-up form, then a message at the top of the page ----
const instahyre=`<title>AI Engineer at Example</title><div class="job"><div><h1>AI Engineer</h1><p>Example</p><p>2-4 Years</p></div><div class="apply-button"><button class="btn-filled btn-md">Apply</button></div></div>
  <h2>Job Description</h2><p>We have worked with AI for 5-9 years.</p><section><a href="/job-499999-ai-engineer-at-other-pune/"><span class="job-title">AI Engineer</span></a></section><div id="modal"></div><script>${send}
  document.querySelector('.apply-button button').onclick=async()=>{
    await send('click','instahyre')
    document.querySelector('#modal').innerHTML='<div class="application-modal instascreen-apply-modal"><div class="instascreen-modal"><div id="candidate-questionnaire"><div class="instascreen-question"><div class="instascreen-question-body question-1"><div class="question-label"><span>Rate your Python skills</span></div><div class="required-box">REQUIRED</div><div class="rating-scale"><button>1</button><button>2</button><button>3</button><button>4</button><button>5</button></div></div></div><div class="instascreen-question"><div class="instascreen-question-body question-2"><div class="question-label"><span>Current location</span></div><div class="required-box">REQUIRED</div><input type="text" placeholder="Write your answer here"></div></div></div></div><button id="skip">Skip questions</button><button>Cancel</button><button id="send">Submit</button></div>'
    const scale=document.querySelectorAll('.rating-scale button')
    scale.forEach(el=>el.onclick=()=>scale.forEach(other=>other.classList.toggle('active',other===el)))
    document.querySelector('#skip').onclick=()=>send('wrong','skip')
    document.querySelector('#send').onclick=async()=>{
      await send('submitted',{rating:document.querySelector('.rating-scale .active')?.textContent,city:document.querySelector('#modal input').value})
      document.querySelector('#modal').innerHTML='<div class="growl-item">Application sent to Example!</div>'
    }
  }</script>`

// Naukri pages that change on their own around the click.
let visits={}
const simple=(name,after,before='')=>{
  visits[name]=(visits[name]||0)+1
  const applied=notes.some(note=>note.kind==='click'&&note.data===name)&&!['verify','gone'].includes(name)
  return `<main><section><h1>AI Engineer</h1><div id="state">${applied?'<span>Applied</span>':'<button id="apply-button">Apply</button>'}</div></section></main><script>${send}
    ${before};document.querySelector('#apply-button')?.addEventListener('click',async()=>{await send('click','${name}');${after}})</script>`
}
let helper,page,notes
const pages=({hostname,pathname,searchParams})=>{
  if(hostname==='localhost')return '<h1>Job Point</h1>'
  if(pathname==='/note'){notes.push({kind:searchParams.get('kind'),hidden:searchParams.get('visibility')==='hidden',data:JSON.parse(searchParams.get('data'))});return 'ok'}
  if(pathname==='/myapply/saveApply')return '<h1>Thanks</h1><p>You have successfully applied to</p><p>AI Engineer</p>'
  if(pathname==='/job/applied')return '<title>Job Applied</title><p>Your application has been submitted successfully!</p>'
  if(pathname.startsWith('/registration/'))return '<h1>Tell us about your work</h1>'
  const screen=pathname.match(/^\/job\/(\d+)\/screening$/)?.[1]
  if(screen)return screening(screen)
  if(pathname==='/job-listings-ai-engineer-new-name-221226000013')return simple('renamed','location.reload()')
  if(hostname==='unreachable.example.com')return null
  const name=Object.keys(jobs).find(name=>new URL(jobs[name].url).hostname===hostname&&new URL(jobs[name].url).pathname===pathname)
  return {hirist:wide(1700001,'/job/1700001/screening?ref=jd'),iimjobs:wide(1700002,'/job/1700002/screening?ref=jd'),profile:wide(1700003,'/registration/add-experience'),failing:wide(1700004,'error'),
    get verify(){return simple('verify',"document.body.insertAdjacentHTML('beforeend','<p>Verify your email to continue</p>')")},
    get restarts(){return simple('restarts','',visits.restarts?'':"setTimeout(()=>location.reload(),2300)")},
    get renamed(){return {status:302,headers:{Location:'/job-listings-ai-engineer-new-name-221226000013'}}},
    get late(){return simple('late','',`setTimeout(()=>{document.querySelector('#state').innerHTML='<span>Applied</span>'},3600)`)},
    get gone(){return simple('gone',"location.href='https://unreachable.example.com/'")},
    naukri,foundit:foundit(70400001,'Quick Apply',1),founditSite:foundit(70400002,'Apply Now',0),founditOpened:foundit(70400003,'Applied',0),instahyre}[name]
}
const apply=(name,answers={})=>page((board,job,answers)=>new Promise(resolve=>{
  const nonce=crypto.randomUUID()
  setTimeout(()=>resolve({state:'No answer from the Helper'}),110000)
  addEventListener('message',event=>{if(event.data?.source==='waypoint-helper'&&event.data.nonce===nonce)resolve(event.data)})
  postMessage({source:'waypoint',type:'AUTO_APPLY',nonce,board,packet:{applicationId:'app-1',job,
    profile:{name:'Ada Example',city:'Pune',notice:'30 days',salary:'25'},answers:Object.entries(answers).map(([label,value])=>({label,value,origin:'You'}))}},location.origin)
}),board(name),jobs[name],answers)
const kinds=kind=>notes.filter(note=>note.kind===kind)

test.describe.configure({mode:'serial'})
test.beforeAll(async()=>{
  if(!executablePath)return
  helper=await openPlainHelper(pages)
  await helper.evaluate(()=>chrome.storage.local.set(Object.fromEntries(['hirist','iimjobs','naukri','foundit','instahyre'].map(name=>['waypoint-board-'+name,'ab'.repeat(24)]))))
  page=await helper.open('http://localhost:4317/')
})
test.afterAll(()=>helper?.close())
test.beforeEach(()=>{
  test.skip(!executablePath,'Install Chromium with: npx playwright install chromium')
  test.setTimeout(240000)
  notes=[]
})
for(const name of ['hirist','iimjobs'])test(name+': questions on their own page are asked, answered and confirmed',async()=>{
  const first=await apply(name)
  expect(first).toMatchObject({ok:true,state:'Needs input',listing:{company:'UsefulBI Corporation'}})
  // Notice period and expected pay come from the profile.
  expect(first.questions.map(item=>item.label)).toEqual(['Are you willing to work from the office in Pune?','Which of these have you used?','Years of experience in C++?','Years of experience in C#?','Share your GitHub profile'])
  expect(first.questions[1]).toMatchObject({options:['LangChain','LlamaIndex','CrewAI'],multiple:true})
  expect(kinds('submitted')).toEqual([])
  const second=await apply(name,{'Are you willing to work from the office in Pune?':'Yes','Which of these have you used?':'LangChain\nCrewAI','Years of experience in C++?':'2','Years of experience in C#?':'0','Share your GitHub profile':'https://github.com/ada-example'})
  expect(second).toMatchObject({ok:true,state:'Submitted'})
  expect(kinds('submitted')).toEqual([{kind:'submitted',hidden:true,data:{updatesProfile:false,answers:{
    'Are you willing to work from the office in Pune?':'Yes','What is your notice period?':'1 Month','Which of these have you used?':['LangChain','CrewAI'],
    'What is your expected CTC in lakhs?':'25','Years of experience in C++?':'2','Years of experience in C#?':'0','Share your GitHub profile':'https://github.com/ada-example'}}}])
  expect(kinds('click')).toHaveLength(2)
  expect(kinds('wrong')).toEqual([])
})
test('IIM Jobs: an incomplete board profile is explained',async()=>{
  expect(await apply('profile')).toMatchObject({ok:true,state:'Needs input',message:expect.stringContaining('complete your IIM Jobs profile')})
})
test('a board error is quoted, and an application that was not sent can be retried',async()=>{
  expect(await apply('failing')).toMatchObject({ok:true,state:'Needs input',message:expect.stringMatching(/Hirist said: “Something went wrong. Please try again!”.*still offers Apply/),clicked:true})
  expect(kinds('click')).toHaveLength(1)
})
test('a page that changes around the click is reported correctly',async()=>{
  // It asks for something after the click and still offers Apply afterwards.
  expect(await apply('verify')).toMatchObject({ok:true,state:'Needs input',clicked:true,message:expect.stringMatching(/identity verification.*still offers Apply/)})
  // It reloads itself before the click, so the second visit applies once.
  expect(await apply('restarts')).toMatchObject({ok:true,state:'Submitted',clicked:true})
  // The board renamed the posting. Its ID is still the same.
  expect(await apply('renamed')).toMatchObject({ok:true,state:'Submitted'})
  // "Applied" replaces the button only after your history has loaded.
  expect(await apply('late')).toMatchObject({ok:true,state:'Submitted',clicked:false,message:expect.stringContaining('No new application')})
  expect(kinds('click').map(note=>note.data)).toEqual(['verify','restarts','renamed'])
})
test('a page that disappears cannot keep the Helper busy, and one application runs only once',async()=>{
  const started=Date.now()
  const [first,second]=await Promise.all([apply('gone'),new Promise(resolve=>setTimeout(resolve,1000)).then(()=>apply('gone'))])
  expect(first).toMatchObject({ok:true,state:'Unconfirmed',clicked:true})
  expect(second).toMatchObject({ok:false,error:'This application is already running.',clicked:null})
  expect(kinds('click')).toHaveLength(1)
  expect(Date.now()-started).toBeLessThan(75000)
})
test('Naukri: every chat question is answered and the redirect is the receipt',async()=>{
  const answers={}
  // The chat shows one question at a time, so each run can ask for one more.
  for(const [label,value] of [['How many years of experience do you have in LangChain?','2'],['Are you comfortable with a hybrid role in Pune?','Yes'],['Select your notice period',null],['Pick the clouds you know','AWS\nGCP']]){
    if(value===null)continue
    const paused=await apply('naukri',answers)
    expect(paused).toMatchObject({ok:true,state:'Needs input',questions:[{label}]})
    answers[label]=value
  }
  // An answer that the chat refuses is asked again, with the board's reason.
  const refused=await apply('naukri',{...answers,'How many years of experience do you have in LangChain?':'two'})
  expect(refused).toMatchObject({ok:true,state:'Needs input',message:expect.stringContaining('Please enter a valid number of years'),questions:[{label:'How many years of experience do you have in LangChain?'}]})
  expect(kinds('submitted')).toEqual([])
  expect(await apply('naukri',answers)).toMatchObject({ok:true,state:'Submitted',receipt:'Naukri confirmed application to AI Engineer'})
  expect(kinds('submitted')).toEqual([{kind:'submitted',hidden:true,data:[['How many years of experience do you have in LangChain?','2'],['Are you comfortable with a hybrid role in Pune?','Yes'],['Select your notice period','1 Month'],['Pick the clouds you know','AWS, GCP']]}])
  expect(kinds('wrong')).toEqual([])
})
test('Foundit: Quick Apply works, and an employer website is never opened or counted',async()=>{
  const first=await apply('foundit')
  expect(first).toMatchObject({ok:true,state:'Needs input'})
  expect(first.questions).toEqual([{label:'Do you have a work permit for India?',options:['Yes','No'],multiple:false},{label:'Which vector databases have you used?',limit:150}])
  expect(await apply('foundit',{'Do you have a work permit for India?':'Yes','Which vector databases have you used?':'pgvector and FAISS'})).toMatchObject({ok:true,state:'Submitted'})
  expect(kinds('submitted').map(note=>note.data)).toEqual([{permit:'yes-0',databases:'pgvector and FAISS'}])
  expect(kinds('click')).toHaveLength(2)
  for(const name of ['founditSite','founditOpened'])expect(await apply(name)).toMatchObject({ok:true,state:'Needs input',external:true,message:expect.stringContaining('its own website')})
  expect(kinds('click')).toHaveLength(2)
  expect(kinds('wrong')).toEqual([])
})
test('Instahyre: the pop-up form is completed and its message is the receipt',async()=>{
  expect(await apply('instahyre')).toMatchObject({ok:true,state:'Needs input',questions:[{label:'Rate your Python skills',options:['1','2','3','4','5']}],listing:{years:'2-4 Years'}})
  expect(await apply('instahyre',{'Rate your Python skills':'4'})).toMatchObject({ok:true,state:'Submitted',receipt:expect.stringContaining('Application sent to Example!')})
  expect(kinds('submitted').map(note=>note.data)).toEqual([{rating:'4',city:'Pune'}])
  expect(kinds('wrong')).toEqual([])
})
