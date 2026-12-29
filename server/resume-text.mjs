import { parentPort, Worker, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'

// Reading a file that somebody uploads happens beside the engine, with a limit
// on time and memory. A broken file then cannot stop Job Point for everybody.
export function textOf(kind,bytes){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(fileURLToPath(import.meta.url),{workerData:{resume:kind,bytes},resourceLimits:{maxOldGenerationSizeMb:160},execArgv:[],env:{}})
    const unreadable=()=>reject(Error('Job Point could not read this file. Save it as a new PDF, or paste the text instead.'))
    const timer=setTimeout(()=>{unreadable();void worker.terminate()},25000)
    worker.once('message',text=>{clearTimeout(timer);typeof text==='string'?resolve(text):unreadable();void worker.terminate()})
    worker.once('error',()=>{clearTimeout(timer);unreadable()})
    worker.once('exit',()=>{clearTimeout(timer);unreadable()})
  })
}
if(workerData?.resume){
  const data=Buffer.from(workerData.bytes)
  try{
    if(workerData.resume==='pdf'){
      const {PDFParse}=await import('pdf-parse'),parser=new PDFParse({data})
      try{parentPort.postMessage((await parser.getText()).text)}finally{await parser.destroy()}
    }else parentPort.postMessage((await (await import('mammoth')).default.extractRawText({buffer:data})).value)
  }catch{parentPort.postMessage(null)}
}
