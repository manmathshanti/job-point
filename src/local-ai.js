// The hosted engine has no language model. The Helper passes its questions to
// the one on this computer, so your resume and drafts go to no AI service.
import { helperMessage } from './board-status'
import { apiFetch, isCloud } from './hosted'
import { isOlderVersion } from '../shared/helper-version.mjs'

const written=/^\/(?:resume\/(?:import|suggest)|resumes\/tailor|outreach\/draft|inbox\/[^/]+\/reply-suggestions|applications\/[^/]+\/prepare|jobs\/[^/]+\/brief)$/
// The name of the model that answers, or '' when there is none.
export async function helperModel(){
  if(!isCloud)return ''
  const helper=await helperMessage('WAYPOINT_HELPER_PING')
  if(!helper?.version||isOlderVersion(helper.version,'2.6.0'))return ''
  const status=await helperMessage('LOCAL_MODEL',{},5000)
  return status?.ok?status.model:''
}
// Which model Job Point can use. A Job Point server on this computer has its own.
export async function findModel(){
  if(!isCloud)return fetchModel()
  const model=await helperModel()
  return {connected:Boolean(model),model,local:true}
}
const fetchModel=()=>apiFetch('/model').then(response=>response.ok?response.json():null)
export async function withLocalModel(path,body,send){
  if(!isCloud||!written.test(path)||body?.ai===false||!await helperModel())return send(body)
  const result=await send({...body,localModel:true})
  if(!result.needsModel)return result
  const answer=await helperMessage('LOCAL_MODEL',{request:result.needsModel},125000)
  // Without an answer the engine uses its own rules, as it does without a model.
  return send(answer?.ok?{...body,modelAnswer:{content:answer.content,model:answer.model}}:body)
}
