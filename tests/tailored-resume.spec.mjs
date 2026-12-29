// What Job Point reads from a resume, and the version it makes for one job.
import { test, expect } from '@playwright/test'
process.env.WAYPOINT_DB=':memory:'
const {applicationPdf,extractResume,phoneIn,suggestResumeEdits,tailor}=await import('../server/resume.mjs')
const {textOf}=await import('../server/resume-text.mjs')

const resume=`Ravi Test | +91 98765 43210 | ravi@example.test
Backend developer who enjoys clean interfaces and has worked with payment systems for five years.

Technical Skills
Languages: Java, SQL
Tools: Git, Docker (Compose)

Work Experience
Senior Developer, Example Bank 2022 - Present
- Built REST services in Java for 40 teams
- Reduced query time by 30% with SQL tuning
Developer, Example Soft 2019 - 2022
- Shipped a billing service
- Wrote unit tests

Projects
Chat app: a chat in Java
Stock tool: a tool in Python

Certifications
Example Certified Associate

Education
B.Tech, Example Institute, 2019`
const job={id:'j',title:'Java Developer',company:'Example',description:'Java, SQL and Docker',skills:['Java','SQL','Docker']}
const read=async text=>{const result=await extractResume('resume.txt',Buffer.from(text).toString('base64'));return {title:'',city:'',links:'',history:'',education:'',...result.suggested,resume:result.text}}

test('years of work are not a phone number',()=>{
  for(const text of ['Example Shop, 2021 - 2024','Jan 2020 - 03-2024','01-2021 - 03-2024','2019 - 2021 2021 - 2024','no digits'])expect(phoneIn(text),text).toBe('')
  for(const phone of ['+91 98765 43210','9876543210','(022) 2345-67890','+1 (415) 555-0199','080 2345 6789'])expect(phoneIn('2019-2023, '+phone+' | x'),phone).toBe(phone)
})
test('a name beside the phone and the e-mail is the name, not the city',async()=>{
  const profile=await read(resume)
  expect(profile).toMatchObject({name:'Ravi Test',email:'ravi@example.test',phone:'+91 98765 43210',city:''})
})
test('a tailored resume has every line once, in the order of the original',async()=>{
  const profile=await read(resume)
  const {text,evidence}=await tailor({...profile,history:profile.history+'\nMentored two juniors, 2023'},job,false)
  const lines=text.split('\n').filter(Boolean),titles=lines.filter(line=>/^[A-Z][A-Z ]+$/.test(line))
  expect(titles).toEqual(['SKILLS','RELEVANT HIGHLIGHTS','WORK EXPERIENCE','PROJECTS','CERTIFICATIONS','EDUCATION'])
  for(const line of resume.split('\n').slice(1).filter(line=>line&&!/^(Technical Skills|Work Experience|Projects|Certifications|Education)$/.test(line)))expect(lines.filter(item=>item===line),line).toHaveLength(1)
  expect(lines.filter(line=>line==='Mentored two juniors, 2023')).toHaveLength(1)
  expect(lines[0]).toBe('Ravi Test')
  expect(text).toContain('Most relevant for this job: Java, SQL')
  expect(evidence.map(item=>item.text).join()).not.toContain('ravi@example.test')
})
test('skills in one list start with what the job asks for, and none is lost',async()=>{
  const plain='MINA DEMO\nPune, India\nmina@example.test\nSKILLS\nPython, Tally, Docker, Negotiation\nEXPERIENCE\nWorked at Example Ltd'
  const {text}=await tailor({...await read(plain),skills:'Python, Docker'},{...job,description:'Docker'},false)
  expect(text).toContain('SKILLS\nDocker, Python, Tally, Negotiation')
  expect(text).toContain('Pune, India')
})
test('without a resume, the profile is enough',async()=>{
  const {text}=await tailor({name:'Only Profile',skills:'Tally',history:'Accountant at Example',education:'B.Com'},job,false)
  expect(text).toBe('Only Profile\n\nSKILLS\nTally\n\nEXPERIENCE\nAccountant at Example\n\nEDUCATION\nB.Com')
  await expect(tailor({name:'Nobody'},job,false)).rejects.toThrow('Add your resume')
})
test('a PDF keeps the rupee sign, Hindi and accented names readable',async()=>{
  const pdf=async text=>(await textOf('pdf',await applicationPdf({text}))).normalize('NFC')
  const text=await pdf('मनमथ\nEXPERIENCE\n● Saved ₹40 lakh a year → grew sales\nWorked with Łukasz and Zoë')
  expect(text).toContain('मनमथ')
  expect(text).toMatch(/Saved ₹\s?40 lakh a year -> grew sales/)
  expect(text).toMatch(/Worked with Ł\s?ukasz and Zoë/)
  expect(await pdf('Zoë Example\nBuilt “tools” – 40% faster')).toContain('Built “tools” – 40% faster')
  // Better no file than one that an employer cannot read.
  await expect(applicationPdf({text:'தமிழ்'})).rejects.toThrow('cannot write')
})
test('an AI edit gets the whole resume, and an answer that was cut off is not used',async()=>{
  const long='Ada Example\nEXPERIENCE\n'+'Built useful internal tools for teams.\n'.repeat(170)+'EDUCATION\nBTech',real=globalThis.fetch
  let reason='stop',room=0
  globalThis.fetch=async(_url,options)=>{
    const body=JSON.parse(options.body)
    room=body.max_tokens
    return Response.json({choices:[{finish_reason:reason,message:{content:JSON.parse(body.messages[1].content).resume}}]})
  }
  try{
    const profile={resume:long,history:'',education:'',skills:''}
    expect((await suggestResumeEdits(profile,long,null,'Fix typos')).text).toBe(long)
    expect(room).toBeGreaterThan(long.length/4)
    reason='length'
    await expect(suggestResumeEdits(profile,long,null,'Fix typos')).rejects.toThrow('complete answer')
  }finally{globalThis.fetch=real}
})
test('a resume that is too long for an AI edit is refused, not shortened',async({request})=>{
  const response=await request.post('/api/resume/suggest',{data:{text:'Built tools. '.repeat(900),request:'Fix typos'}})
  expect(response.status()).toBe(400)
  expect((await response.json()).error).toContain('too long')
})
