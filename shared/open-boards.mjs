// Job boards that Job Point reads without an account. Each allows other apps to
// read its list, and asks for its name and a link to the job on its own site.
// `every` is how many minutes to wait between two checks. Jobicy, Himalayas and
// Real Work From Anywhere name an hour as the shortest useful time.
// "Get new jobs" reads a board again before that, except where `atMost` stands:
// Jobicy's rules allow one check in that many minutes.
export const openBoards={
  Himalayas:{name:'Himalayas',home:'https://himalayas.app/',about:'Remote jobs in India, worldwide, in the US and in Dubai',every:60},
  WeWorkRemotely:{name:'We Work Remotely',home:'https://weworkremotely.com/',about:'Remote jobs and contracts',every:60},
  RemoteOK:{name:'Remote OK',home:'https://remoteok.com/',about:'Remote tech jobs, most of them in the US',every:60},
  Jobicy:{name:'Jobicy',home:'https://jobicy.com/',about:'Remote jobs, sorted by country',every:60,atMost:60},
  RealWork:{name:'Real Work From Anywhere',home:'https://www.realworkfromanywhere.com/',about:'Only jobs you can do from any country',every:60},
  HackerNews:{name:'Hacker News',home:'https://news.ycombinator.com/submitted?id=whoishiring',about:'Startups hiring this month, on Y Combinator’s forum',every:60},
  WorkingNomads:{name:'Working Nomads',home:'https://www.workingnomads.com/jobs',about:'A short, hand-picked list of remote jobs',every:60}
}
