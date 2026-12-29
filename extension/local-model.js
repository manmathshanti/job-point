// The language model that Ollama runs on this computer. The Helper uses it for
// the Job Point website and for written answers in application forms, and the
// local Job Point server uses it too. Nothing sent to it leaves the computer.
const ollama='http://127.0.0.1:11434'
// Best first. Asked about a skill that the resume does not have, the 4B model
// leaves the answer empty, while the 1.5B one claims the experience.
export const localModels=['qwen3-vl:4b-instruct','qwen3-vl:8b-instruct','llama3.1:8b','qwen2.5:1.5b']

let known={at:0,name:''}
export async function localModel(){
  if(Date.now()-known.at<60000)return known.name
  const names=await fetch(ollama+'/api/tags',{credentials:'omit',signal:AbortSignal.timeout(2500)})
    .then(response=>response.ok?response.json():null).then(answer=>(answer?.models||[]).map(model=>model.name)).catch(()=>[])
  known={at:Date.now(),name:localModels.find(name=>names.includes(name))||''}
  return known.name
}
// `format` is 'json' or a JSON schema that the answer has to follow. Ollama
// reads only about 4,000 tokens unless told otherwise and drops the rest of a
// long resume without saying so, so ask for more room.
export async function askLocalModel({messages,maxTokens=400,format,timeout=60000}){
  const model=await localModel()
  if(!model)return null
  try{
    // Chrome stops a worker whose request stays silent for 30 seconds, so take
    // the answer word by word.
    const response=await fetch(ollama+'/api/chat',{
      method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',signal:AbortSignal.timeout(timeout),
      body:JSON.stringify({model,messages,stream:true,...(format?{format}:{}),options:{temperature:0.1,num_ctx:8192,num_predict:maxTokens}})
    })
    if(!response.ok)return null
    const reader=response.body.getReader(),decoder=new TextDecoder()
    let content='',rest='',complete=false
    for(;;){
      const {done,value}=await reader.read()
      rest+=done?decoder.decode():decoder.decode(value,{stream:true})
      const lines=rest.split('\n')
      rest=done?'':lines.pop()
      for(const line of lines.filter(Boolean)){
        const part=JSON.parse(line)
        content+=part.message?.content||''
        // An answer that was cut off in the middle is of no use.
        complete||=part.done===true&&part.done_reason!=='length'
      }
      if(done)break
    }
    return complete&&content.trim()?{content:content.trim(),model}:null
  }catch{return null}
}
