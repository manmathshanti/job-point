import { test, expect } from '@playwright/test'
import express from 'express'
import { remoteBrowserFrame, remoteBrowserInput } from '../server/cloud-browser.mjs'

test('cloud access protects private APIs and permits only the scoped Chrome-profile import route',async()=>{
  const options={
    WAYPOINT_CLOUD:'1',WAYPOINT_CLOUD_ACCESS_KEY:'a'.repeat(64),
    WAYPOINT_FRONTEND_ORIGIN:'https://waypoint.example.test',
    WAYPOINT_CLOUD_ORIGIN:'https://engine.example.test'
  }
  // Other tests in this process are about a Job Point on your own computer.
  await import('../server/person.mjs')
  const previous=Object.fromEntries(Object.keys(options).map(key=>[key,process.env[key]]))
  Object.assign(process.env,options)
  const {cloudAccess,cloudLogin}=await import('../server/cloud.mjs?cloud-test')
  const app=express()
  app.use(cloudAccess,express.json())
  app.post('/api/cloud/login',(req,res)=>{
    try{res.json(cloudLogin(req.body.key))}catch(e){res.status(400).json({error:e.message})}
  })
  app.get('/api/health',(_req,res)=>res.json({ok:true}))
  app.get('/api/workspace',(_req,res)=>res.json({ok:true}))
  app.get('/api/chrome/helper',(_req,res)=>res.json({ok:true}))
  app.post('/api/chrome/import',(_req,res)=>res.json({imported:true}))
  app.post('/api/chrome/disconnect',(_req,res)=>res.json({disconnected:true}))
  const server=app.listen(0,'127.0.0.1')
  await new Promise(resolve=>server.once('listening',resolve))
  previous.PORT=process.env.PORT
  process.env.PORT=String(server.address().port)
  const base='http://127.0.0.1:'+server.address().port
  const origin=options.WAYPOINT_FRONTEND_ORIGIN
  const request=(path,init={})=>fetch(base+path,{...init,headers:{Origin:origin,...init.headers}})
  try{
    expect((await request('/api/health')).status).toBe(200)
    const preflight=await request('/api/workspace',{method:'OPTIONS'})
    expect(preflight.status).toBe(204)
    expect(preflight.headers.get('access-control-allow-origin')).toBe(origin)
    expect((await request('/api/workspace')).status).toBe(401)
    const login=key=>request('/api/cloud/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key})})
    expect((await login('invalid')).status).toBe(400)
    const {token}=await (await login(options.WAYPOINT_CLOUD_ACCESS_KEY)).json()
    const headers={Authorization:'Bearer '+token}
    expect(await (await request('/api/workspace',{headers})).json()).toEqual({ok:true})
    expect((await request('/api/workspace',{headers:{...headers,Origin:'https://unknown.test'}})).status).toBe(403)
    expect((await request('/api/workspace',{headers:{Authorization:'Bearer '+token+'a'}})).status).toBe(401)
    expect((await request('/api/chrome/helper',{headers})).status).toBe(404)
    const extensionOrigin='chrome-extension://'+'a'.repeat(32)
    const extensionPreflight=await request('/api/chrome/import',{method:'OPTIONS',headers:{Origin:extensionOrigin,'Access-Control-Request-Method':'POST'}})
    expect(extensionPreflight.status).toBe(204)
    expect(extensionPreflight.headers.get('access-control-allow-origin')).toBe(extensionOrigin)
    const extensionImport=await fetch(base+'/api/chrome/import',{method:'POST',headers:{Origin:extensionOrigin,'Content-Type':'application/json'},body:JSON.stringify({code:'PAIR-CODE'})})
    expect(extensionImport.status).toBe(200)
    expect(await extensionImport.json()).toEqual({imported:true})
    const extensionDisconnect=await fetch(base+'/api/chrome/disconnect',{method:'POST',headers:{Origin:extensionOrigin,'Content-Type':'application/json'},body:JSON.stringify({board:'naukri',token:'bad-token'})})
    expect(extensionDisconnect.status).toBe(200)
    expect((await request('/api/chrome/import',{method:'POST',headers:{Origin:'https://unknown.test','Content-Type':'application/json'},body:'{}'})).status).toBe(403)
  }finally{
    await new Promise(resolve=>server.close(resolve))
    for(const [key,value] of Object.entries(previous)){
      if(value===undefined)delete process.env[key]
      else process.env[key]=value
    }
  }
})

test('remote browser screenshots and controls can complete a portal sign-in form',async({page})=>{
  await page.setContent('<form><label>Email <input name="email" type="email"></label><label>Password <input name="password" type="password"></label><button>Sign in</button></form><p role="status"></p><script>document.querySelector("form").onsubmit=e=>{e.preventDefault();document.querySelector("p").textContent="Signed in"}</script>')
  const frame=await remoteBrowserFrame(page)
  expect(frame.width).toBe(page.viewportSize().width)
  expect(Buffer.from(frame.image,'base64').subarray(0,2).toString('hex')).toBe('ffd8')
  const box=await page.getByLabel('Email').boundingBox()
  await remoteBrowserInput(page,{type:'click',x:box.x+box.width/2,y:box.y+box.height/2})
  await remoteBrowserInput(page,{type:'text',text:'candidate@example.test'})
  await remoteBrowserInput(page,{type:'key',key:'Tab'})
  await remoteBrowserInput(page,{type:'text',text:'fixture-password'})
  await remoteBrowserInput(page,{type:'key',key:'Enter'})
  await expect(page.getByRole('status')).toHaveText('Signed in')
  await expect(page.getByLabel('Email')).toHaveValue('candidate@example.test')
  await expect(remoteBrowserInput(page,{type:'click',x:-1,y:0})).rejects.toThrow('Click inside')
})
