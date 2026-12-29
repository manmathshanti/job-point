// Sweep several role searches for boards that do not expose one complete
// personalized feed. Keep these URLs on each board's normal public search UI.
// Hirist and IIM Jobs only publish topic pages. A full job title such as
// /k/ai-engineer-jobs loads there but lists nothing, so use topics instead.
export const boardFeeds={
  naukri:['https://www.naukri.com/mnjuser/recommendedjobs'],
  foundit:[
    'https://www.foundit.in/search/ai-ml-jobs',
    'https://www.foundit.in/search/generative-ai-jobs',
    'https://www.foundit.in/search/machine-learning-jobs',
    'https://www.foundit.in/search/llm-jobs',
    'https://www.foundit.in/search/agentic-ai-jobs'
  ],
  // Instahyre's opportunities route is already personalized to the signed-in
  // candidate, so changing its search URL would lose that recommendation set.
  instahyre:['https://www.instahyre.com/candidate/opportunities/'],
  hirist:[
    'https://www.hirist.com/c/ai-ml-jobs',
    'https://www.hirist.com/c/ai-ml-jobs?page=2',
    'https://www.hirist.com/k/generative-ai-jobs',
    'https://www.hirist.com/k/agentic-ai-jobs',
    'https://www.hirist.com/k/machine-learning-jobs',
    'https://www.hirist.com/k/llm-jobs',
    'https://www.hirist.com/k/artificial-intelligence-jobs'
  ],
  iimjobs:[
    'https://www.iimjobs.com/jobfeed',
    'https://www.iimjobs.com/k/artificial-intelligence-jobs',
    'https://www.iimjobs.com/k/machine-learning-jobs',
    'https://www.iimjobs.com/k/generative-ai-jobs',
    'https://www.iimjobs.com/k/agentic-ai-jobs',
    'https://www.iimjobs.com/k/llm-jobs'
  ]
}
export const maxPages=8

const slug=value=>value.trim().toLowerCase()
  .replace(/\bgen\s*ai\b/g,'generative ai').replace(/\bml engineer\b/g,'machine learning engineer')
  .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')
const usable=term=>term.length>=2&&term.length<=65
const isAi=term=>/(?:^|-)(?:ai|machine-learning|llm|ml|aiml)(?:-|$)/.test(term)

// Ask each board for jobs at the saved level. Without this most results ask for
// 6 to 20 years and crowd out the suitable ones. Part years round up, so 1.5
// still finds "2-5 years". The highest minimum stays less than two years above
// the saved level, which is where Job Point stops calling a job a strong match.
function levelQuery(id,years){
  const known=String(years??'').trim()!==''&&Number(years)>=0&&Number(years)<=50
  const level=known?Math.ceil(Number(years)):0
  const [low,high]=[Math.max(0,level-3),level+1]
  if(id==='naukri')return known?'experience='+Math.min(level,30):''
  if(id==='foundit')return known?'experienceRanges='+low+'~'+high:''
  if(known)return 'minexp='+low+'&maxexp='+high
  // Signed in, IIM Jobs adds a range from its own profile unless one is given.
  return id==='iimjobs'?'minexp=0&maxexp=30':''
}
const searchPath=/^\/(?:search|k|c)\/|-jobs(?:-\d+)?$/

export function searchFeeds(id,roles='',years=''){
  if(id==='instahyre')return boardFeeds[id]
  const query=levelQuery(id,years)
  return searchPages(id,roles).map(url=>!query||!searchPath.test(new URL(url).pathname)?url:url+(url.includes('?')?'&':'?')+query)
}
function searchPages(id,roles){
  const base=boardFeeds[id]
  const terms=[...new Set(String(roles).split(/[,;\n]/).map(slug).filter(usable))]
  const ai=!terms.length||terms.some(isAi)
  const unique=urls=>[...new Set(urls)].slice(0,maxPages)
  if(id==='naukri'){
    // Role searches are ordered by relevance and run to thousands of old
    // results. Read recent pages first, then one unrestricted page.
    const searches=(terms.length?terms:['ai-engineer']).slice(0,5).map(term=>'https://www.naukri.com/'+term+'-jobs')
    return unique([...base,...searches.map(url=>url+'?jobAge=3'),searches[0]+'-2?jobAge=3',searches[0]])
  }
  if(id==='foundit'){
    const searches=terms.slice(0,4).map(term=>'https://www.foundit.in/search/'+term+'-jobs')
    return unique([...searches,...(searches[0]?[searches[0]+'-2']:[]),...(ai?base:[])])
  }
  const prefix='https://www.'+id+'.com/k/'
  const other=terms.filter(term=>!isAi(term)).slice(0,2).map(term=>prefix+term+'-jobs')
  const personal=id==='iimjobs'?base.slice(0,1):[]
  return unique([...personal,...other,...(ai?base:[])])
}
