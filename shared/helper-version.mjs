// Keep this equal to extension/manifest.json. `npm run build:helper` packages
// the download and tests/helper-release.spec.mjs checks that they all agree.
export const helperVersion='2.6.8'
export const helperDownload='/waypoint-helper-v'+helperVersion+'.zip'
export function isOlderVersion(version,latest=helperVersion){
  const parts=value=>String(value||'0').split('.').map(part=>Number.parseInt(part,10)||0)
  const [a,b]=[parts(version),parts(latest)]
  for(let i=0;i<Math.max(a.length,b.length);i++)if((a[i]||0)!==(b[i]||0))return (a[i]||0)<(b[i]||0)
  return false
}
