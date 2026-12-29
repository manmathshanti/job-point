// One letter tile for each job board, the same everywhere in the app.
import React from 'react'
import { openBoards } from '../shared/open-boards.mjs'

const appearances={
  naukri:['n','#dfe9ff','#1c4bb5'],
  foundit:['f','#efe4fd','#6a2fb0'],
  instahyre:['i','#d8f3e7','#14694b'],
  hirist:['h','#fde6d8','#9a4513'],
  iimjobs:['iim','#fdeecb','#74500a'],
  Himalayas:['H','#d6eef7','#0f5a76'],
  WeWorkRemotely:['we','#fde1e6','#99233f'],
  RemoteOK:['ok','#e5e8ee','#2c3850'],
  Jobicy:['J','#e3e4fe','#3a3cae'],
  RealWork:['rw','#e5f1cc','#446010'],
  HackerNews:['Y','#ffe2cb','#a34008'],
  WorkingNomads:['wn','#dcefe9','#1d5a4a']
}
const ids={Naukri:'naukri',Foundit:'foundit',Instahyre:'instahyre',Hirist:'hirist','IIM Jobs':'iimjobs',...Object.fromEntries(Object.entries(openBoards).map(([id,board])=>[board.name,id]))}
export function BoardMark({id,size=''}){
  const [letters,background,color]=appearances[id] || ['•','#efece3','#4b574f']
  return <span className={'board-mark '+size+(letters.length>2?' wide':letters.length>1?' pair':'')} style={{background,color}} aria-hidden="true">{letters}</span>
}
// Where a job was found: the board's tile and name, or the employer itself.
export function Source({name}){
  return <span className="source">{ids[name]?<><BoardMark id={ids[name]} size="tiny"/>{name}</>:name==='Manual'?'you':name==='LinkedIn'||name==='Cutshort'?name:'the company’s own page'}</span>
}
