// Farpost's read-only Pages API. Only fixed providers and season IDs are allowed.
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

// Every signing, sale and loan of a league, newest first.
function transferPage(html,id) {
  const {details,transfers}=pageData(html);
  if (Number(details?.id)!==id || !Array.isArray(transfers?.data)) throw Error('Wrong league');
  return {deals:transfers.data.filter(d=>!d.contractExtension && d.name && Date.parse(d.transferDate)).map(d=>({
    id:d.playerId,name:d.name,date:d.transferDate,from:{id:d.fromClubId,name:d.fromClub},to:{id:d.toClubId,name:d.toClub},
    loan:!!d.onLoan,free:d.fee?.feeText==='free transfer',fee:d.fee?.value || null,value:d.marketValue || null,until:d.toDate || null}))};
}

// A player who is not in the season data, such as a signing from another league: who they are, this season and their last five games.
function playerPage(html,id,since) {
  const p=pageData(html).data;
  if (Number(p?.id)!==id) throw Error('Wrong player');
  const about=Object.fromEntries((p.playerInformation || []).map(({translationKey,value})=>[translationKey,value?.numberValue ?? value?.fallback]));
  const place=p.positionDescription?.primaryPosition?.label || '';
  const card=rows=>Object.fromEntries((rows || []).filter(row=>/^\d+(\.\d+)?$/.test(row.statValue ?? row.value)).map(({localizedTitleId:key,statValue,value,statFormat,percentileRankPer90:rank})=>{
    const number=Number(statValue ?? value);
    return [key,[statFormat==='percent'?Math.round(number)+'%':statFormat==='fraction'?number.toFixed(2):number,...(Number.isFinite(rank)?[Math.round(rank)]:[])]];
  }));
  const first=p.firstSeasonStats, latest=p.statSeasons?.[0], main=p.mainLeague;
  const games=stats=>stats.matches_uppercase?.[0] || 0;
  // The newest competition has every detail, but may be a cup or a league just joined. The main league then says more.
  let season={name:latest?.tournaments?.[0]?.name,season:latest?.seasonName,
    stats:{...card(first?.statsSection?.items?.flatMap(group=>group.items)),...card(first?.topStatCard?.items)}};
  const league={name:main?.leagueName,season:main?.season,stats:card(main?.stats)};
  if (games(league.stats)>games(season.stats) && league.season>=since || !(season.season>=since)) season=league;
  return {id,name:p.name,position:/keeper/i.test(place)?'GK':/midfield/i.test(place)?'MF':/back|defender/i.test(place)?'DF':place?'FW':null,
    age:about.age_sentencecase ?? null,country:about.country_sentencecase ?? null,height:about.height_sentencecase ?? null,foot:about.preferred_foot ?? null,
    club:p.primaryTeam?.teamId ?? null,number:about.shirt ?? null,contract:p.contractEnd?.utcTime || null,
    season:games(season.stats) && season.season>=since?season:null,
    matches:(p.recentMatches || []).filter(m=>m.playedInMatch && m.matchDate.utcTime>since+'-07').slice(0,5).map(m=>({date:m.matchDate.utcTime,opponent:{id:m.opponentTeamId,name:m.opponentTeamName},
      scores:m.isHomeTeam?[m.homeScore,m.awayScore]:[m.awayScore,m.homeScore],goals:m.goals,assists:m.assists,rating:Number(m.ratingProps?.rating) || null}))};
}

// Transfer stories from outlets that let an app show their headlines. ESPN and BBC Sport publish a feed for it: the headline
// stays as written, links to their page and names them. The others post theirs on Bluesky, whose public posts any app may show,
// from verified accounts or, for Transfermarkt, one named after its own web address. Only the headline is shown, always with
// its outlet and a link to the story. An outlet's `reporters` post its stories too, so only links to its `site` count.
const bluesky='https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?filter=posts_no_replies&limit=100&actor=';
export const outlets={
  ornstein:{account:'david-ornstein.bsky.social',by:'David Ornstein'},
  athletic:{account:'theathleticfc.bsky.social',site:/\b(nytimes|theathletic)\.com$/,reporters:{'jacobtanswell.bsky.social':'Jacob Tanswell',
    'paddyboyland.bsky.social':'Patrick Boyland','chrisdhwaugh.bsky.social':'Chris Waugh'}},
  bbc:{feed:'https://feeds.bbci.co.uk/sport/football/rss.xml'},
  espn:{feed:'https://www.espn.com/espn/rss/soccer/news'},
  guardian:{account:'sport.theguardian.com'},
  independent:{site:/\bindependent\.co\.uk$/,reporters:{'migueldelaney.bsky.social':'Miguel Delaney','richjolly.bsky.social':'Richard Jolly'}},
  // Its round-ups are two pages that change every day, so an old headline would open today's news.
  tmarkt:{account:'transfermarkt.co.uk',days:7},
  kicker:{account:'kicker.de',lang:'de'},
  as:{account:'as.com',lang:'es'}
};
// What a transfer headline says, and what else uses the same words: managers, contracts, injuries and other sports.
const transferWords={
  en:/\btransfers?\b|\bloan(s|ed|ee)?\b|\b(in|en)quir(y|ies)\b|\bbids?\b|\bmedical\b|\bdealsheet\b|\bfree agents?\b|\bbuy-?(back|out)\b|\bsell-on\b|\bwants? (out|to (leave|join|stay))\b|\b(targets?|talks|approach|offers?|interest(ed)?|race) (for|to|from|in|with)\b|\b(move|deal|agreement|exit|switch|fee)\b(?=.*\b(for|from|to|with|off|as)\b)|\b(re-?)?sign(s|ed)?\b|\bjoin(s|ed)?\b|\b(to|could|may|might|will|would) (still |now )?leave\b|\bleaving\b|\bsells?\b(?!-)|(?<!the )\bey(es?|eing)\b|\bmonitor(ing)?\b|\bchas(e|ing)\b|\bpursuit\b|\bhijack|\bwanted by\b|\blinked with\b|\bgossip\b/i,
  de:/wechsel|transfer|leih|verpflicht|ablöse|abgang|zugang|verl[aä]sst|schlie(ß|ss)t sich|vertrag auf\b|interess|angebot für|auf dem sprung (nach|zu)|\bdeal mit\b/i,
  es:/fichaj|\bficha\b|fichar|traspas|cesi[oó]n|cedid|\bcede\b|mercado|\boferta|cl[aá]usula|\bsalida\b|refuerzo|pretende|negocia|inter[eé]s (por|en|del)/i
};
const otherWords={
  en:/\b(manager|head coach|coach|appoint\w*|director|owners?|shares|takeover|sponsor\w*|squads?|camp|captain|World Cup|Nations League|cricket|rugby|darts|F1|tennis|golf|NBA|NFL|(year|new|improved) (and improved |\S+-year |\S+ )?(deal|contract)|contract (until|to|extension)|(first|professional|long-term) (deal|contract)|stadium|St James\S* Park|extend(s|ed)?|highest-paid|replacement|under-fire|injur\w*|predict\w*)\b/i,
  de:/gwinn|trainer|coach|darts|tennis|handball|basketball|eishockey|nfl|nba|formel|verlänger|regionalliga|einwechsl|eingewechsel|ausgewechsel|auswechs/i,
  es:/entrenador|baloncesto|\bacb\b|\bnba\b|tenis|motogp|\bf1\b|horario|dónde ver|entradas/i
};
const womensGame=/\bwom[ae]n|\bWSL|\bNWSL|\bUSWNT|frauen|spielerin|femenin/i;
export function isTransfer(title,text='',lang='en') {
  if (womensGame.test(title+' '+text)) return false;
  // "Sign Gabriel on a three-year deal" is a move, while "signs a three-year deal" is mostly a renewal.
  const rest=title.replace(/\bon (an? )?(\S+-year|(long|short)-term) (deal|contract)\b/i,'');
  return /\btransfer(s| window| rumou?rs)?\b/i.test(title) || transferWords[lang].test(title) && !otherWords[lang].test(rest);
}
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
const plainText=text=>String(text || '').replace(/<[^>]+>/g,' ').replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi,(all,ten,hex,name)=>
  ten || hex?String.fromCodePoint(ten?Number(ten):parseInt(hex,16)):entities[name] ?? all).replace(/\s+/g,' ').trim();
function feedStories(xml) {
  const items=xml.match(/<item>[\s\S]*?<\/item>/g);
  if (!items) throw Error('Missing stories');
  const stories=items.map(item=>{
    const field=name=>plainText(item.match(new RegExp('<'+name+'[^>]*>([\\s\\S]*?)</'+name+'>'))?.[1].replace(/<!\[CDATA\[|\]\]>/g,''));
    return {title:field('title'),text:field('description'),url:field('link'),at:field('pubDate'),by:field('dc:creator').replace(/^ESPN$/,'')};
  });
  // BBC Sport lists women's football together but seldom says so in the headline, so a story between two others about it is left out.
  const women=stories.map(({title,text})=>womensGame.test(title+' '+text)), near=(from,to)=>women.slice(Math.max(0,from),to).some(Boolean);
  return stories.filter((_,i)=>!(near(i-2,i) && near(i+1,i+3)));
}
function postStories({feed},by,site) {
  if (!Array.isArray(feed)) throw Error('Missing posts');
  return feed.filter(({reason,post})=>!reason && !post.author.labels?.some(label=>label.val==='!no-unauthenticated')).map(({post})=>{
    const card=post.embed?.external || post.embed?.media?.external;
    // The Athletic's reporters share links that open without a subscription, and these add a note to the headline.
    return {title:plainText(card?.title).replace(/ \(Gift Article\)$/,''),text:plainText(card?.description),url:card?.uri,at:post.record.createdAt,...(by && {by})};
  }).filter(({url})=>!site || URL.canParse(url) && site.test(new URL(url).hostname));
}
// One reporter's posts failing leaves out only that reporter.
async function reporterStories({reporters={},site}) {
  const all=await Promise.allSettled(Object.entries(reporters).map(async ([account,by])=>{
    const response=await fetch(bluesky+account,{headers:{'User-Agent':'Touchline-Scouting/1.7'},signal:AbortSignal.timeout(10000)});
    if (!response.ok) throw Error('Upstream '+response.status);
    return postStories(await response.json(),by,site);
  }));
  if (all.length && all.every(({status})=>status==='rejected')) throw all[0].reason;
  return all.flatMap(({value})=>value || []);
}
// The newest of each headline from the last three weeks. An outlet often posts a story twice.
function transferStories(rows,{lang,by,days=21},now=Date.now()) {
  const seen=new Set();
  return {at:now,items:rows.map(row=>({...row,at:Date.parse(row.at)})).filter(row=>/^https?:\/\//.test(row.url) && row.at>now-days*24*hour && row.at<now+hour)
    .sort((a,b)=>b.at-a.at).filter(({title,text})=>title && !title.endsWith(':') && isTransfer(title,text,lang) && !seen.has(title) && seen.add(title))
    .map(({title,text,url,at,by:author})=>({title,text:text.slice(0,300),url,at,...((by || author) && {by:by || author})}))};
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
    const [,part,name]=path.match(/^\/live\/(transfers|rumours)\/(\w{2,12})$/) || [];
    if (part==='transfers' && (name==='47' || others.includes(Number(name))))
      return ['https://www.fotmob.com/leagues/'+name+'/transfers',300,async r=>transferPage(await r.text(),Number(name))];
    const [,player]=path.match(/^\/live\/player\/([1-9]\d{0,7})$/) || [];
    if (player) return ['https://www.fotmob.com/players/'+player+'/player',900,async r=>playerPage(await r.text(),Number(player),season.id)];
    if (part==='rumours' && Object.hasOwn(outlets,name)) {
      const outlet=outlets[name];
      if (!outlet.account && !outlet.feed) return [null,300,async()=>transferStories(await reporterStories(outlet),outlet)];
      return [outlet.feed || bluesky+outlet.account,300,async r=>transferStories(outlet.feed?feedStories(await r.text()):
        [...postStories(await r.json(),'',outlet.site),...await reporterStories(outlet).catch(()=>[])],outlet)];
    }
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
        const response=src && await fetch(src,{headers:{'User-Agent':'Touchline-Scouting/1.7'},
          signal:AbortSignal.timeout(15000)});
        if (response && !response.ok) throw Error('Upstream '+response.status);
        const data=await parse(response);
        // Other leagues' pages stay the same until FotMob renews them, so keep each copy until then.
        const paged=others.length && (/^\/live\/(league|transfers|player)\//.test(url.pathname) ||
          others.includes(Number(data.general?.leagueId)));
        const life=paged && response?pageLife(response.headers):0;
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
