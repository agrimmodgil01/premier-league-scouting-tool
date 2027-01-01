// Touchline's read-only Pages API. Only fixed providers and season IDs are allowed.
const fantasy='https://fantasy.premierleague.com/api';
const league='https://sdp-prem-prod.premier-league-prod.pulselive.com/api';
const fixtureFields=['id','event','code','kickoff_time','team_h','team_a','team_h_score','team_a_score',
  'started','minutes','finished','finished_provisional','provisional_start_time'];
const playerFields=['id','code','team','minutes','starts','goals_scored','assists','saves','goals_conceded',
  'clean_sheets','recoveries','tackles','expected_assists','expected_goals'];
const shotFields=['eventType','isBlocked','teamId','playerId','playerName','min','minAdded','period','shotType','expectedGoals'];
function pick(row,keys) {
  const out={};
  for (const key of keys) out[key]=row[key];
  return out;
}
function schedule(rows) {
  if (!Array.isArray(rows) || rows.length!==380 || new Set(rows.map(f=>f.code)).size!==380)
    throw Error('Incomplete fixtures');
  return rows.map(f=>{
    const item=pick(f,fixtureFields);
    const final=f.finished || (f.finished_provisional && f.started && f.minutes===90);
    if (f.started && !final) item.stats=f.stats || [];
    return item;
  });
}
function roster(data,season) {
  if (!data.events?.[0]?.deadline_time?.startsWith(season.firstMonth)) throw Error('Unexpected season');
  return {elements:data.elements.map(p=>pick(p,playerFields))};
}
function pageData(html) {
  const script=html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!script) throw Error('Missing page data');
  return JSON.parse(script[1]).props.pageProps;
}
function report(html,id,leagues) {
  const {general,header,content}=pageData(html);
  if (String(general.matchId)!==id || !leagues.includes(Number(general.leagueId))) throw Error('Wrong match');
  const playerStats={};
  for (const [key,p] of Object.entries(content.playerStats || {})) {
    if (!p) continue;
    const rating=p.stats?.flatMap(group=>Object.values(group?.stats || {}))
      .find(field=>field?.key==='rating_title')?.stat?.value;
    playerStats[key]={optaId:p.optaId,rating};
  }
  return {general,header,content:{playerStats,lineup:content.lineup,stats:content.stats,
    shotmap:{shots:(content.shotmap?.shots || []).map(s=>pick(s,shotFields))},
    matchFacts:{events:content.matchFacts?.events,infoBox:{Stadium:content.matchFacts?.infoBox?.Stadium}}}};
}
// Another league's fixtures, scores and table.
function leaguePage(html,id) {
  const {details,fixtures,table}=pageData(html);
  if (Number(details?.id)!==id || !Array.isArray(fixtures?.allMatches)) throw Error('Wrong league');
  return {details:{id},fixtures:{allMatches:fixtures.allMatches.map(m=>({id:m.id,round:m.round,
    home:{id:m.home.id},away:{id:m.away.id},status:m.status}))},
    table:[{data:{table:{all:table?.[0]?.data?.table?.all}}}]};
}

// How much longer FotMob's own cache keeps serving this copy of a page.
function pageLife(headers) {
  const life=Number(headers.get('Cache-Control')?.match(/max-age=(\d+)/)?.[1])-Number(headers.get('Age') || 0);
  return life>0?Math.min(life,3600):0;
}

// Club names differ between sources, so compare the words that identify a club.
const plainWords=new Set(('fc cf sc ac as sv vfb vfl tsg rc rcd cd ud ca ogc ogcn ssc ss us uc acf bc afc fsv club calcio de la of the '+
  'und and').split(' '));
export function clubKey(name) {
  const words=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().split(/[^a-z0-9]+/)
    .filter(w=>w && !plainWords.has(w) && !/^\d+$/.test(w));
  return words.join(' ');
}
function clubCode(name,clubs) {
  const key=clubKey(String(name));
  if (Object.hasOwn(clubs,key)) return clubs[key];
  // "Athletic Bilbao" is "Athletic Club" elsewhere. Accept a longer or shorter name only if one club fits.
  const words=key.split(' '), fits=Object.entries(clubs).filter(([other])=>{
    const more=other.split(' ');
    return words.every(w=>more.includes(w)) || more.every(w=>words.includes(w));
  });
  return new Set(fits.map(([,code])=>code)).size===1?fits[0][1]:null;
}

// Sources that carry a league's scores sooner than FotMob's pages. Each gives one row per match of the day.
const hour=3600000;
const highlightlyStates={'First half':'FirstHalf','Half time':'HalfTime','Break time':'HalfTime','Second half':'SecondHalf',
  'In progress':'Live','Finished':'FullTime'};
const quickScores={
  // Free: 100 requests a day. One every 95 seconds covers a whole match with some to spare.
  highlightly:{every:95000,
    request(source,season,env,now) {
      if (!env.HIGHLIGHTLY_KEY) return null;
      return ['https://soccer.highlightly.net/matches?leagueId='+source.scores.highlightly+'&date='+
        new Date(now).toISOString().slice(0,10)+'&limit=100',{'x-rapidapi-key':env.HIGHLIGHTLY_KEY}];
    },
    rows:data=>data.data.map(m=>{
      const period=highlightlyStates[m.state?.description], scores=/^\s*(\d+)\s*-\s*(\d+)\s*$/.exec(m.state?.score?.current || '');
      return {names:[m.homeTeam.name,m.awayTeam.name],kickoff:Date.parse(m.date),waiting:['Not started','Suspended','Interrupted'].includes(m.state?.description),
        period,minute:Number.isInteger(m.state?.clock)?m.state.clock:0,scores:period && scores?[+scores[1],+scores[2]]:null};
    })},
  // Free and without a key. Its volunteers ask for no more than one request every 30 seconds.
  openligadb:{every:30000,
    request:source=>['https://api.openligadb.de/getmatchdata/'+source.scores.openligadb,{}],
    rows:(data,season)=>data.filter(m=>String(m.leagueSeason)===season.id).map(m=>{
      const kickoff=Date.parse(m.matchDateTimeUTC), offset=Date.parse(m.matchDateTime+'Z')-kickoff;
      const goals=(m.goals || []).filter(g=>Number.isInteger(g.scoreTeam1) && Number.isInteger(g.scoreTeam2))
        .sort((a,b)=>a.scoreTeam1+a.scoreTeam2-b.scoreTeam1-b.scoreTeam2), last=goals.at(-1);
      const result=(m.matchResults || []).find(r=>r.resultTypeID===2);
      const scores=result && (m.matchIsFinished || !last)?[result.pointsTeam1,result.pointsTeam2]:
        last?[last.scoreTeam1,last.scoreTeam2]:null;
      // The time of the last edit is German local time, like the kickoff beside it.
      return {names:[m.team1.teamName,m.team2.teamName],kickoff,waiting:!m.matchIsFinished && !scores,
        period:m.matchIsFinished?'FullTime':null,minute:0,scores,changed:Date.parse(m.lastUpdateDateTime+'Z')-offset};
    })}
};
// How long a reading lasts: until the next check during a match, otherwise until the next kickoff.
function readAgain(rows,every,now) {
  const open=rows.filter(r=>r.period!=='FullTime');
  if (open.some(r=>(r.scores || r.waiting) && now>=r.kickoff && now<r.kickoff+2.5*hour)) return now+every;
  const next=Math.min(...open.filter(r=>r.kickoff>now).map(r=>r.kickoff));
  return Math.max(now+every,Math.min(now+hour,next));
}
async function readScores(source,season,env,now=Date.now()) {
  const [kind]=Object.keys(source.scores), {every,request,rows}=quickScores[kind];
  const asked=request(source,season,env,now);
  // Without a key, or after the day's last request, FotMob's pages carry on alone.
  if (!asked) return {at:now,until:now+10*60000,matches:[]};
  const response=await fetch(asked[0],{headers:{'User-Agent':'Touchline-Scouting/1.7',...asked[1]},
    signal:AbortSignal.timeout(10000)}).catch(()=>null);
  const spent=response?.headers.get('x-ratelimit-requests-remaining')==='0';
  const tomorrow=(Math.floor(now/(24*hour))+1)*24*hour;
  if (!response?.ok) {
    console.warn('Unavailable scores',kind,response?.status);
    return {at:now,until:spent?tomorrow:now+5*60000,matches:[]};
  }
  const read=rows(await response.json(),season), matches=[], unknown=[];
  for (const {names,period,minute,scores,changed} of read) {
    const [home,away]=names.map(name=>clubCode(name,source.names));
    if (!home || !away) unknown.push(...names);
    else if (scores?.every(n=>n>=0 && n<100))
      matches.push({home,away,period,minute,scores,...(changed>0 && changed<=now+60000 && {changed})});
  }
  if (unknown.length) console.warn('Unknown clubs',kind,unknown.join(', '));
  return {at:now,until:spent?tomorrow:readAgain(read,every,now),matches};
}

export function createWorker(sources,season) {
  const reading=new Map(); // Requests at the same moment share one check.
  const reports=new Set(Object.values(sources).map(String)), others=(season.leagues || []).map(l=>l.fotmob);
  function route(path) {
    if (path==='/live/fixtures') return [fantasy+'/fixtures/',25,async r=>schedule(await r.json())];
    if (path==='/live/table') return [league+'/v5/competitions/8/seasons/'+season.id+'/standings?live=false',25];
    if (path==='/live/players') return [fantasy+'/bootstrap-static/',25,async r=>roster(await r.json(),season)];
    const [,kind,id]=path.match(/^\/live\/(week|lineups|match|league)\/([1-9]\d{0,8})$/) || [];
    if (kind==='week' && Number(id)<=38)
      return [fantasy+'/event/'+id+'/live/',25,async r=>({elements:(await r.json()).elements.filter(p=>p.stats.minutes)})];
    if (kind==='lineups' && Object.hasOwn(sources,id)) return [league+'/v3/matches/'+id+'/lineups',8];
    if (kind==='league' && others.includes(Number(id)))
      return ['https://www.fotmob.com/leagues/'+id+'/overview',22,async r=>leaguePage(await r.text(),Number(id))];
    // New matches appear between deployments, so other leagues are checked by the league named on the page.
    if (kind==='match' && (reports.has(id) || (others.length && /^\d{7}$/.test(id))))
      return ['https://www.fotmob.com/match/'+id,reports.has(id)?22:15,async r=>report(await r.text(),id,reports.has(id)?[47]:others)];
  }
  return {
    async fetch(request,env,ctx) {
      const url=new URL(request.url);
      if (!url.pathname.startsWith('/live/')) return env.ASSETS.fetch(request);
      if (request.method!=='GET') return new Response(null,{status:405,headers:{Allow:'GET'}});
      const quick=(season.leagues || []).find(l=>l.scores && url.pathname==='/live/scores/'+l.fotmob);
      const endpoint=route(url.pathname);
      if (!(endpoint || quick) || url.search) return new Response(null,{status:404});
      const cache=caches.default;
      const key=new Request(url.href);
      const hit=await cache.match(key);
      if (hit) return hit;
      if (quick) {
        const id=quick.fotmob;
        if (!reading.has(id)) reading.set(id,readScores(quick,season,env).catch(error=>{
          console.warn('Unreadable scores',id,error.name);
          return {at:Date.now(),until:Date.now()+5*60000,matches:[]};
        }).finally(()=>reading.delete(id)));
        const data=await reading.get(id);
        const result=Response.json(data,{headers:{'X-Content-Type-Options':'nosniff',
          'Cache-Control':'public, max-age='+Math.max(1,Math.ceil((data.until-Date.now())/1000))}});
        ctx.waitUntil(cache.put(key,result.clone()));
        return result;
      }
      const [src,ttl,parse=r=>r.json()]=endpoint;
      try {
        const response=await fetch(src,{headers:{'User-Agent':'Touchline-Scouting/1.7'},
          signal:AbortSignal.timeout(15000)});
        if (!response.ok) throw Error('Upstream '+response.status);
        const data=await parse(response);
        // Other leagues' pages stay the same until FotMob renews them, so keep each copy until then.
        const paged=others.length && (url.pathname.startsWith('/live/league/') ||
          others.includes(Number(data.general?.leagueId)));
        const life=paged?pageLife(response.headers):0;
        const result=Response.json(data,{headers:{'Cache-Control':'public, max-age='+Math.max(ttl,life),
          ...(life && {'X-Fresh-Until':String(Date.now()+life*1000)}),'X-Content-Type-Options':'nosniff'}});
        ctx.waitUntil(cache.put(key,result.clone()));
        return result;
      } catch (error) {
        console.warn('Unavailable feed',url.pathname,error.name);
        return Response.json({error:'Feed temporarily unavailable'},{status:502,headers:{'Cache-Control':'no-store'}});
      }
    }
  };
}
