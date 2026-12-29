import { chromium } from 'playwright'
import { execFileSync, spawn } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createServer as createPlainServer } from 'node:http'
import { createServer } from 'node:https'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

// Google Chrome no longer accepts --load-extension, so this needs a Chromium
// build. Use any one that Playwright has already installed.
function chromiumPath(){
  if(existsSync(chromium.executablePath()))return chromium.executablePath()
  const cache=join(homedir(),'Library/Caches/ms-playwright')
  if(!existsSync(cache))return ''
  const builds=readdirSync(cache).filter(name=>/^chromium-\d+$/.test(name)).sort((a,b)=>b.split('-')[1]-a.split('-')[1])
  return builds.flatMap(name=>['Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing','Chromium.app/Contents/MacOS/Chromium'].flatMap(app=>['chrome-mac-arm64','chrome-mac'].map(arch=>join(cache,name,arch,app)))).find(existsSync)||''
}
export const executablePath=chromiumPath()

// Starts Chromium with a copy of the extension. A local HTTPS server answers
// for every outside address, so a test can never reach a real job board. A
// plain one stands in for a Job Point on this computer, on port 4317.
// Playwright's own request routing is not used for these sites, because it
// misses the first load of a tab that an extension opens. Playwright also
// attaches to each new tab and can hold its first page until the Helper's
// 20-second limit. The same scans in plain Chromium do not stall.
//
// answer(url,body,request) returns, or resolves to, HTML, {status,headers,body}, or null to never respond.
// Chrome normally asks for each board. Grant them here for the test profile.
function allowBoards(extension,hosts=[]){
  const file=join(extension,'manifest.json'),manifest=JSON.parse(readFileSync(file,'utf8'))
  manifest.host_permissions.push(...manifest.optional_host_permissions,...hosts)
  writeFileSync(file,JSON.stringify(manifest))
}
async function prepare(answer,hosts=[],source='extension'){
  const folder=mkdtempSync(join(tmpdir(),'waypoint-helper-'))
  const extension=join(folder,'extension'),key=join(folder,'key.pem'),cert=join(folder,'cert.pem')
  if(source){cpSync(source,extension,{recursive:true});allowBoards(extension,hosts)}
  // A throwaway certificate, made for this run and deleted with the folder.
  execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',key,'-out',cert],{stdio:'ignore'})
  const handle=scheme=>async(request,response)=>{
    const chunks=[]
    for await(const chunk of request)chunks.push(chunk)
    const reply=await answer(new URL(request.url,scheme+'://'+request.headers.host),Buffer.concat(chunks).toString(),request)
    if(reply===null)return
    const {status=200,headers={},body=''}=typeof reply==='string'?{body:reply}:reply||{status:404}
    response.writeHead(status,{'Content-Type':'text/html; charset=utf-8',...headers}).end(body)
  }
  const server=createServer({key:readFileSync(key),cert:readFileSync(cert)},handle('https')),plain=createPlainServer(handle('http'))
  for(const item of [server,plain])await new Promise(resolve=>item.listen(0,'127.0.0.1',resolve))
  const here=item=>'127.0.0.1:'+item.address().port
  const args=['--headless=new',...(source?['--disable-extensions-except='+extension,'--load-extension='+extension]:['--enable-unsafe-extension-debugging']),'--ignore-certificate-errors',
    '--host-resolver-rules='+['localhost:4317 '+here(plain),'127.0.0.1:4317 '+here(plain),'*:443 '+here(server),'*:80 '+here(server)].map(rule=>'MAP '+rule).join(', ')
  ]
  const clean=()=>{
    for(const item of [server,plain]){item.closeAllConnections();item.close()}
    rmSync(folder,{recursive:true,force:true,maxRetries:5,retryDelay:200})
  }
  return {args,clean,extension,profile:join(folder,'profile')}
}
export async function openHelper(baseURL,answer,source){
  const {args,clean,profile}=await prepare(answer,[baseURL+'/*'],source)
  const context=await chromium.launchPersistentContext(profile,{executablePath,channel:undefined,headless:false,args})
  const close=async()=>{await context.close();clean()}
  return {context,close,worker:async()=>context.serviceWorkers()[0]||context.waitForEvent('serviceworker')}
}

// Starts without the Helper, like the Chrome of somebody new. add(source) takes
// the downloaded ZIP or a folder and adds it, which is what "Load unpacked" does.
export async function openWithoutHelper(answer){
  const {args,clean,extension,profile}=await prepare(answer,[],'')
  const context=await chromium.launchPersistentContext(profile,{executablePath,channel:undefined,headless:false,args,ignoreDefaultArgs:['--disable-extensions'],acceptDownloads:true})
  const close=async()=>{await context.close();clean()}
  const add=async source=>{
    if(existsSync(join(source,'manifest.json')))cpSync(source,extension,{recursive:true})
    else execFileSync('unzip',['-q',source,'-d',extension])
    allowBoards(extension)
    const session=await context.browser().newBrowserCDPSession()
    return (await session.send('Extensions.loadUnpacked',{path:extension})).id
  }
  return {context,close,add}
}

// Runs the same Chromium without Playwright, so no scan tab is ever held back.
// evaluate(fn,...args) runs in the Helper's own popup page. open(url) adds a
// page in front and returns the same function for it.
export async function openPlainHelper(answer){
  const {args,clean,extension,profile}=await prepare(answer)
  const child=spawn(executablePath,[...args,'--user-data-dir='+profile,'--remote-debugging-port=0','--no-first-run','about:blank'],{stdio:'ignore'})
  const gone=new Promise(resolve=>child.once('exit',resolve))
  const close=async()=>{child.kill();await gone;clean()}
  try{
    const wait=async read=>{
      for(let i=0;i<80;i++){
        const value=await Promise.resolve().then(read).catch(()=>null)
        if(value)return value
        await new Promise(resolve=>setTimeout(resolve,250))
      }
      throw Error('Chromium did not start the Helper.')
    }
    const port=await wait(()=>readFileSync(join(profile,'DevToolsActivePort'),'utf8').split('\n')[0])
    const get=async(path,options)=>(await fetch('http://127.0.0.1:'+port+path,options)).json()
    const worker=await wait(async()=>(await get('/json/list')).find(target=>target.type==='service_worker'&&target.url.endsWith('/board-background.js')))
    const open=async url=>{
      const target=await get('/json/new?'+url,{method:'PUT'})
      const socket=new WebSocket(target.webSocketDebuggerUrl),pending=new Map()
      await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject})
      socket.onmessage=event=>{const message=JSON.parse(event.data);pending.get(message.id)?.(message);pending.delete(message.id)}
      let next=0
      const evaluate=(fn,...values)=>new Promise((resolve,reject)=>{
        const id=++next
        pending.set(id,({result,error})=>error||result.exceptionDetails?reject(Error(error?.message||result.exceptionDetails.exception?.description||'Evaluation failed.')):resolve(result.result.value))
        socket.send(JSON.stringify({id,method:'Runtime.evaluate',params:{awaitPromise:true,returnByValue:true,expression:'('+fn+')(...'+JSON.stringify(values)+')'}}))
      })
      await wait(()=>evaluate(()=>document.readyState==='complete'&&location.href!=='about:blank'))
      return evaluate
    }
    const evaluate=await open('chrome-extension://'+new URL(worker.url).host+'/popup.html')
    await wait(()=>evaluate(()=>Boolean(globalThis.chrome?.runtime?.sendMessage)))
    return {evaluate,open,close,extension}
  }catch(error){await close();throw error}
}
