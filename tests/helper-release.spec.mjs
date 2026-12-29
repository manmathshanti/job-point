import { test, expect } from '@playwright/test'
import { readFileSync, readdirSync } from 'node:fs'
import { helperVersion, isOlderVersion } from '../shared/helper-version.mjs'

test('the Helper only talks to Job Point on this computer and to the job boards',()=>{
  const manifest=JSON.parse(readFileSync('extension/manifest.json','utf8'))
  expect(manifest.version).toBe(helperVersion)
  for(const address of [...manifest.host_permissions,...manifest.content_scripts.flatMap(script=>script.matches)])expect(address).toMatch(/^http:\/\/(localhost:4317|127\.0\.0\.1:(4317|11434))\/\*$/)
  const boards=/^(www\.)?(naukri\.com|foundit\.in|instahyre\.com|hirist\.com|iimjobs\.com)$/
  for(const address of manifest.optional_host_permissions)expect(new URL(address.replace('/*','/')).hostname).toMatch(boards)
  for(const name of readdirSync('extension').filter(name=>name.endsWith('.js')))
    for(const [,host] of readFileSync('extension/'+name,'utf8').matchAll(/https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)/g))expect(host,name).toMatch(boards)
})
test('every older Helper is offered an update',()=>{
  for(const version of ['1.9.4','2.1.2','2.2.0','2.2.1',undefined])expect(isOlderVersion(version)).toBe(true)
  for(const version of [helperVersion,'2.10.0','3.0'])expect(isOlderVersion(version)).toBe(false)
})
test('health names the Helper version that the running backend was built with',async({request})=>{
  expect(await (await request.get('/api/health')).json()).toEqual({ok:true,helperProtocol:2,helper:helperVersion})
})
