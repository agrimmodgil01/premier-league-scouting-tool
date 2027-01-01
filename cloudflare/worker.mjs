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

export function createWorker(sources,season) {
  const reports=new Set(Object.values(sources).map(String)), others=season.leagues || [];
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
      const endpoint=route(url.pathname);
      if (!endpoint || url.search) return new Response(null,{status:404});
      const [src,ttl,parse=r=>r.json()]=endpoint;
      const cache=caches.default;
      const key=new Request(url.href);
      const hit=await cache.match(key);
      if (hit) return hit;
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
