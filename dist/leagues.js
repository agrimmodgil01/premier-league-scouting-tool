// The league on screen, its switcher, and live data for leagues outside England.
// The Premier League has its own live feeds. Other leagues publish theirs on FotMob match pages, which the
// functions below turn into the same shapes, so every screen and alert works the same way in each league.
const leagues=seasonConfig.leagues, homeLeague=leagues[0];
const leagueKey='touchline-league';
let league=homeLeague;
try { league=leagues.find(l=>l.id===localStorage.getItem(leagueKey)) || homeLeague; } catch { /* Session only. */ }

const atHome=()=>league===homeLeague;
const leagueOf=id=>leagues.find(l=>l.id===id) || homeLeague;
// Every league match ID is unique, so one bell can follow a match from any league.
const pagedMatches=new Map();
// Matches outside England read a whole page, so they are checked less often.
const pageInterval=20000;
// FotMob keeps a match page for ten minutes. Leave it alone just before kickoff, so that the first read
// afterwards is a new page instead of one that still says the match has not started.
function pageQuiet(kickoff,now) { return now>=kickoff-600000 && now<kickoff+120000; }
const pulseLife=id=>pagedMatches.has(String(id))?75000:30000;
function rememberMatches(fixtures,source=league) {
  if (source===homeLeague) return;
  for (const f of fixtures) pagedMatches.set(String(f.code),source);
}

const feedRepo='https://raw.githubusercontent.com/agrimmodgil01/premier-league-scouting-tool/main/';
function leagueFeed(file,source=league) {
  const path='leagues/'+source.id+'/'+file;
  return source===homeLeague?{bundled:file,remote:feedRepo+'dist/'+file}:
    {bundled:themeAssetBase+path,remote:feedRepo+'static/'+path};
}
const leagueLogo=source=>themeAssetBase+'leagues/'+source.id+'/logo.png';

// The public page data behind a league or match. Streamlit has to ask its server for it.
const pageWaiting=new Map();
// Each copy says how long it stays the newest one, so it is never downloaded twice.
const pageCopies=new Map();
async function livePage(path) {
  if (embedded) return new Promise(resolve=>{
    pageWaiting.get(path)?.(null);
    pageWaiting.set(path,resolve);
    window.parent.postMessage({type:'touchline-check-page',path,request:Date.now()},'*');
    setTimeout(()=>{if (pageWaiting.get(path)===resolve) {pageWaiting.delete(path);resolve(null);}},25000);
  });
  if (!android && !pagesHost) return null;
  const saved=pageCopies.get(path);
  if (saved?.until>Date.now()) return saved.page;
  pageCopies.delete(path);
  const response=await fetch('/live/'+path,{cache:'no-store',signal:AbortSignal.timeout(20000)});
  if (!response.ok) return null;
  const until=Math.min(Number(response.headers.get('X-Fresh-Until')) || 0,Date.now()+(path.startsWith('match/')?600000:3600000));
  let page;
  // The website reads these sources for the app too, and answers with plain data.
  if (pagesHost || /^(scores|transfers|rumours|player)\//.test(path)) page=await response.json();
  else {
    const data=(await response.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    page=data?JSON.parse(data[1]).props.pageProps:null;
  }
  if (page && until>Date.now()) pageCopies.set(path,{page,until});
  if (pageCopies.size>30) pageCopies.delete(pageCopies.keys().next().value);
  return page;
}
function receivePage({path,page}) {
  const resolve=pageWaiting.get(path);
  pageWaiting.delete(path);
  resolve?.(page || null);
}

// FotMob keeps several copies of a page, and a request can reach an older one than last time. Keep the newest.
const newestPages=new Map();
function newestPage(id,page) {
  const at=pageTime(page), saved=newestPages.get(id);
  if (saved && at<saved.at) return saved.page;
  newestPages.delete(id);
  newestPages.set(id,{page,at});
  if (newestPages.size>30) newestPages.delete(newestPages.keys().next().value);
  return page;
}

// One request serves the score, lineups, report and commentary of a match.
const matchPages=new Map();
function matchPage(id,maxAge=pageInterval) {
  const saved=matchPages.get(id);
  if (saved && Date.now()-saved.at<maxAge) return saved.request;
  const source=pagedMatches.get(id);
  const request=livePage('match/'+id).then(page=>
    String(page?.general?.matchId)===id && Number(page.general.leagueId)===source?.fotmob?newestPage(id,page):null).catch(()=>null);
  matchPages.delete(id);
  matchPages.set(id,{at:Date.now(),request});
  if (matchPages.size>30) matchPages.delete(matchPages.keys().next().value);
  return request;
}

// FotMob writes the start and end of each half as Norwegian local time.
const osloClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Oslo',hour:'2-digit',hourCycle:'h23'});
function halfTime(stamp) {
  const m=/^(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d):(\d\d)$/.exec(stamp || '');
  if (!m) return NaN;
  const [day,month,year,hour,minute,second]=m.slice(1).map(Number);
  const local=Date.UTC(year,month-1,day,hour,minute,second);
  for (const offset of [1,2]) if (Number(osloClock.format(local-offset*3600000))===hour) return local-offset*3600000;
  return NaN;
}

function pagePeriod(status) {
  if (status?.cancelled || !status?.started) return null;
  if (status.finished) return 'FullTime';
  const half=status.halfs || {};
  if (half.secondHalfStarted) return 'SecondHalf';
  if (half.firstHalfEnded || /^HT$/i.test(status.liveTime?.short || '')) return 'HalfTime';
  return half.firstHalfStarted?'FirstHalf':'Live';
}
const clockMinute=status=>parseInt(status?.liveTime?.short,10) || 0;

// When a page was written: the start of the half plus the clock it shows. Nothing changes before kickoff.
function pageTime(page) {
  const status=page?.header?.status, period=pagePeriod(status), half=status?.halfs || {};
  if (!period) return 0;
  const kickoff=halfTime(half.firstHalfStarted) || Date.parse(status.utcTime);
  if (period==='FullTime') return halfTime(half.gameEnded) || halfTime(half.secondHalfEnded) || kickoff+4*3600000;
  if (period==='HalfTime') return halfTime(half.firstHalfEnded) || kickoff+45*60000;
  const clock=/^(\d+)(?:\+(\d+))?:(\d\d)/.exec(status.liveTime?.long || '');
  const played=clock?((+clock[1])+(+clock[2] || 0))*60000+clock[3]*1000:clockMinute(status)*60000;
  return period==='SecondHalf'?halfTime(half.secondHalfStarted)+Math.max(0,played-45*60000):kickoff+played;
}

// A league can have a second source that only carries scores, but sooner than FotMob's pages. The Worker reads it
// while a match is on, for the leagues on screen. Each score counts from when it last changed, so a source that
// has stopped cannot hide a newer FotMob page.
const scoreReads=new Map();
// Leagues sharing one daily allowance take turns: with three of them, each waits three times as long.
function pollScores(fixtures,now,source=league,sharing=1) {
  if (!source.scores) return;
  const last=scoreReads.get(source.id), wait=last?.until-last?.at;
  if (last && now<(wait<300000?Math.max(last.until,last.at+wait*sharing):last.until)) return;
  if (!fixtures.some(f=>!isFinal(f) && now>=Date.parse(f.kickoff_time) && now<Date.parse(f.kickoff_time)+3*3600000)) return;
  scoreReads.set(source.id,{at:now,until:now+60000}); // Also the wait after a failed request.
  livePage('scores/'+source.fotmob).then(data=>{
    if ((source!==league && !onAllLeagues()) || !Array.isArray(data?.matches)) return;
    // Ask again when the Worker will have something newer, and never wait over an hour for a wrong clock.
    const read=Date.now(), until=Math.max(read+3000,Math.min(Number(data.until) || 0,read+3600000));
    scoreReads.set(source.id,{at:Math.min(Number(data.at) || read,read),until});
    for (const row of data.matches) {
      const f=fixtures.find(f=>f.team_h===row.home && f.team_a===row.away);
      if (f && !isFinal(f)) receiveScore(f,row,Number(data.at));
    }
  }).catch(()=>{/* FotMob's pages still bring the score. */});
}

const pageCards={Yellow:'YELLOW_CARD',Red:'RED_CARD',YellowRed:'SECOND_YELLOW'};
const pageDecisions={var_goal_cancelled:'VAR_GOAL_DISALLOWED',var_goal_awarded:'VAR_GOAL_AWARDED',
  var_penalty_awarded:'VAR_PENALTY_AWARDED',var_penalty_cancelled:'VAR_PENALTY_OVERTURNED',
  var_red_card_cancelled:'VAR_RED_CARD_OVERTURNED',var_red_card_removed:'VAR_RED_CARD_OVERTURNED'};

// Events carry only a match minute. Their time of day comes from the start of that half.
function pageClock(page) {
  const half=page.header.status.halfs || {}, kickoff=Date.parse(page.header.status.utcTime);
  const first=halfTime(half.firstHalfStarted) || kickoff;
  const second=halfTime(half.secondHalfStarted) || first+62*60000;
  return (minute,extra,second_half)=>second_half?second+(minute+extra-46)*60000+30000:first+(minute+extra-1)*60000+30000;
}
const inSecondHalf=e=>e.time>45;

function pageTimeline(page) {
  const {general,header,content}=page, half=header.status.halfs || {}, at=pageClock(page);
  const home=Number(general.homeTeam.id), away=Number(general.awayTeam.id), out=[];
  const mark=(eventType,time)=>{if (Number.isFinite(time)) out.push({eventType,isoTimestampUtc:new Date(time).toISOString()});};
  mark('FIRST_HALF_START',halfTime(half.firstHalfStarted));
  mark('FIRST_HALF_END',halfTime(half.firstHalfEnded));
  mark('SECOND_HALF_START',halfTime(half.secondHalfStarted));
  mark('SECOND_HALF_END',halfTime(half.gameEnded) || halfTime(half.secondHalfEnded));
  for (const e of content?.matchFacts?.events?.events || []) {
    const extra=e.overloadTime || 0, late=inSecondHalf(e);
    let type={MissedPenalty:'PENALTY_MISSED'}[e.type], side=e.isHome;
    if (e.type==='Goal') {
      type=e.ownGoal?'OWN_GOAL':/penalty/i.test(e.goalDescription || '')?'PENALTY_SCORED':'GOAL';
      if (e.ownGoal) side=!side; // The page credits an own goal to the side that gains it.
    } else if (e.type==='Card') type=pageCards[e.card];
    else if (e.type==='VAR') type=pageDecisions[e.VAR?.decision?.key?.[0]];
    if (!type) continue;
    out.push({eventType:type,teamId:side?home:away,playerId:e.player?.id ?? e.playerId,playerName:(e.nameStr || e.player?.name || '').trim(),
      minutes:e.time+extra-1,periodId:late?'2':'1',isoTimestampUtc:new Date(at(e.time,extra,late)).toISOString(),
      ...(e.type==='Goal' && e.newScore?.length===2 && {scores:e.newScore})});
  }
  return out.sort((a,b)=>a.isoTimestampUtc.localeCompare(b.isoTimestampUtc));
}

// The parts of a page that the live match code reads from the Premier League's feeds.
function pagePulse(page) {
  const status=page?.header?.status, period=pagePeriod(status);
  if (!period) return null;
  const [home,away]=page.header.teams.map((t,i)=>({id:page.general[i?'awayTeam':'homeTeam'].id,score:t.score}));
  return {at:pageTime(page),summary:{matchId:page.general.matchId,seasonId:seasonConfig.id,competitionId:'8',period,clock:clockMinute(status),
    homeTeam:home,awayTeam:away},timeline:pageTimeline(page)};
}

// Team sheets count only once the clubs have confirmed them.
function pageSheets(page) {
  const lineup=page?.content?.lineup;
  if (lineup?.lineupType!=='standard') return null;
  const side=team=>{
    const shape=[1,...String(team?.formation).split('-').map(Number)], starters=team?.starters || [];
    if (starters.length!==11 || shape.some(n=>!(n>0)) || shape.reduce((a,b)=>a+b)!==11) return null;
    let next=0;
    return {teamId:team.id,formation:{formation:team.formation,
      lineup:shape.map(size=>starters.slice(next,next+=size).map(p=>p.id))},
      players:[...starters,...(team.subs || [])].map(p=>({id:p.id,knownName:p.name,shirtNum:p.shirtNumber,isCaptain:p.isCaptain===true}))};
  };
  return {home_team:side(lineup.homeTeam),away_team:side(lineup.awayTeam)};
}

function pageVenue(page) {
  const place=page?.content?.matchFacts?.infoBox?.Stadium;
  if (!place?.name) return null;
  const spot=[place.lat,place.long ?? place.lon].map(Number);
  return {name:[place.name,place.city].filter(Boolean).join(', '),
    stadium:place.capacity && spot.every(Number.isFinite)?[Number(place.capacity),...spot.map(n=>+n.toFixed(3))]:null};
}

// These pages have no written commentary in the app's reach, so build it from the recorded events and shots.
const shotEnd={AttemptSaved:'attempt saved',Miss:'miss',Post:'post',Blocked:'attempt blocked'};
function pageCommentary(page) {
  const {general,header,content}=page, half=header.status.halfs || {}, at=pageClock(page), rows=[];
  const home=general.homeTeam, away=general.awayTeam;
  const teamOf=side=>side?home:away;
  function add(time,type,comment,minute='',team='',player='',other='') {
    if (Number.isFinite(time)) rows.push({lang:'en',timestamp:new Date(time).toISOString(),type,comment,time:minute,
      team1:String(team),player1:String(player || ''),player2:String(other || '')});
  }
  const score=(header.teams || []).map(t=>t.name+' '+t.score).join(', ');
  add(halfTime(half.firstHalfStarted),'start','First Half begins.');
  add(halfTime(half.firstHalfEnded),'end 1','First Half ends.','45');
  add(halfTime(half.secondHalfStarted),'start','Second Half begins.');
  add(halfTime(half.gameEnded) || halfTime(half.secondHalfEnded),'end 14','Match ends, '+score+'.');
  for (const e of content?.matchFacts?.events?.events || []) {
    const extra=e.overloadTime || 0, minute=extra?e.time+'+'+extra:e.time, time=at(e.time,extra,inSecondHalf(e));
    const team=teamOf(e.isHome), name=e.nameStr || e.player?.name || '', id=e.player?.id ?? e.playerId;
    if (e.type==='Goal') {
      const own=e.ownGoal, tally=(e.newScore || []).join('–');
      const how=e.goalDescription && !own?' '+e.goalDescription+'.':'';
      add(time,own?'own goal':/penalty/i.test(e.goalDescription || '')?'penalty goal':'goal',
        (own?'Own goal by '+name+'.':name+' ('+team.name+') scores.')+how+(e.assistInput?' Assisted by '+e.assistInput+'.':'')+
        (tally?' '+home.name+' '+tally+' '+away.name+'.':''),minute,own?teamOf(!e.isHome).id:team.id,id,e.assistPlayerId);
    } else if (e.type==='Card' && pageCards[e.card]) {
      const type={Yellow:'yellow card',Red:'red card',YellowRed:'second yellow card'}[e.card];
      add(time,type,name+' ('+team.name+') is shown '+({Yellow:'the yellow card',Red:'the red card',YellowRed:'a second yellow card and is sent off'})[e.card]+'.',
        minute,team.id,id);
    } else if (e.type==='Substitution' && e.swap?.length===2) {
      add(time,'substitution',e.swap[0].name+' replaces '+e.swap[1].name+' ('+team.name+').',minute,team.id,e.swap[0].id,e.swap[1].id);
    } else if (e.type==='MissedPenalty') {
      add(time,'penalty miss','Penalty missed by '+name+' ('+team.name+').',minute,team.id,id);
    } else if (e.type==='VAR') {
      const decision=(e.VAR?.decision?.value || []).join(', ').toLowerCase();
      if (decision) add(time,'var','VAR decision: '+decision+' · '+(name.trim()?name+' ('+team.name+')':team.name)+'.',minute,team.id,id);
    } else if (e.type==='AddedTime' && e.minutesAddedInput) {
      add(time,'added time',e.minutesAddedInput+' minutes of added time.',minute);
    }
  }
  for (const s of content?.shotmap?.shots || []) {
    const type=s.isBlocked?shotEnd.Blocked:shotEnd[s.eventType];
    // A missed penalty already has its own entry.
    if (!type || rows.some(r=>r.type==='penalty miss' && r.time===s.min && r.player1===String(s.playerId))) continue;
    const extra=s.minAdded || 0, late=s.period?s.period==='SecondHalf':s.min>45;
    const team=String(s.teamId)===String(home.id)?home:away;
    const foot={LeftFoot:'left-footed shot',RightFoot:'right-footed shot',Header:'header'}[s.shotType] || 'shot';
    const end={'attempt saved':'is saved',miss:'misses the target',post:'hits the woodwork','attempt blocked':'is blocked'}[type];
    add(at(s.min,extra,late)-5000,type,s.playerName+' ('+team.name+'): '+foot+' '+end+'.'+
      (Number.isFinite(s.expectedGoals)?' Goal chance '+Math.max(1,Math.round(100*s.expectedGoals))+'%.':''),
      s.min+(extra?'+'+extra:''),team.id,s.playerId);
  }
  return {data:rows.sort((a,b)=>b.timestamp.localeCompare(a.timestamp)),pagination:{}};
}

// A league page's fixtures and table, in the shapes of the Premier League's feeds.
function pageFixtures(page,source=league) {
  if (Number(page?.details?.id)!==source.fotmob || !Array.isArray(page.fixtures?.allMatches)) return null;
  const rows=page.fixtures.allMatches.map(m=>{
    const s=m.status, period=pagePeriod(s), final=period==='FullTime';
    const scores=period && /^\s*\d+\s*-\s*\d+\s*$/.test(s.scoreStr || '')?s.scoreStr.split('-').map(Number):[null,null];
    return {id:Number(m.id),code:Number(m.id),event:Number(m.round),team_h:Number(m.home.id),team_a:Number(m.away.id),
      kickoff_time:s.cancelled?null:new Date(s.utcTime).toISOString().replace('.000Z','Z'),provisional_start_time:false,
      started:!!period,...(period && {period}),finished:final,finished_provisional:final,minutes:final?90:clockMinute(s),
      team_h_score:scores[0],team_a_score:scores[1]};
  });
  // A round listed at one time has only been given a date so far.
  const times=new Map(), key=f=>f.event+'|'+f.kickoff_time;
  for (const f of rows) if (f.kickoff_time && !f.started) times.set(key(f),(times.get(key(f)) || 0)+1);
  for (const f of rows) if (!f.started && times.get(key(f))>source.clubs/4) f.provisional_start_time=true;
  return rows;
}
// The latest round with half its matches played, so one match moved forward does not jump the whole league ahead.
function roundReached(finals,source=league) {
  const played=new Map();
  for (const f of finals) played.set(f.event,(played.get(f.event) || 0)+1);
  const rounds=[...played.keys()].filter(round=>played.get(round)>=source.clubs/4);
  return rounds.length?Math.max(...rounds):finals.length?1:0;
}
function pageTable(page,fixtures,source=league) {
  const all=page?.table?.[0]?.data?.table?.all;
  if (!Array.isArray(all)) return null;
  const entries=all.map(r=>{
    const [goalsFor,goalsAgainst]=String(r.scoresStr).split('-').map(Number);
    return {team:{id:r.id},overall:{position:r.idx,played:r.played,won:r.wins,drawn:r.draws,lost:r.losses,goalsFor,goalsAgainst,points:r.pts}};
  });
  return {season:{id:seasonConfig.id},competition:{id:'8'},live:false,
    matchweek:roundReached(fixtures.filter(isFinal),source),tables:[{entries}]};
}

// The button in the header and the sheet it opens.
function paintLeague() {
  const button=$('leaguePick'), root=document.documentElement, all=onAllLeagues(), name=all?'All leagues':league.name;
  root.dataset.league=all?'all':league.id;
  const disc=button.querySelector('.league-disc');
  if (disc.dataset.shown!==root.dataset.league) {
    disc.outerHTML=leagueDisc(all?null:league);
    button.querySelector('.league-disc').dataset.shown=root.dataset.league;
  }
  button.querySelector('.league-disc+span').textContent=name;
  button.setAttribute('aria-label','League: '+name+'. Change league');
  // A club theme keeps its own colour in every league.
  if (!root.hasAttribute('data-club-theme')) {
    if (all || atHome()) root.style.removeProperty('--accent');
    else root.style.setProperty('--accent',league.accent);
  }
  document.title='Farpost · '+name;
  $('footLeague').textContent=name;
  $('scoreCredit').innerHTML=(all?leagues:[league]).some(l=>l.scores?.openligadb)?' <b>/</b> Live scores include data from <a href="https://www.openligadb.de/" target="_blank" rel="noopener">OpenLigaDB</a> (<a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener">ODbL</a>)':'';
  $('registerNav').lastElementChild.textContent=atHome()?'Register':'Players';
}
const leagueDisc=source=>source?'<span class="league-disc"><img alt="" decoding="async" src="'+leagueLogo(source)+'"></span>':
  '<span class="league-disc all-disc" aria-hidden="true"><svg class="mark" viewBox="0 0 100 100"><use class="mark-posts" href="#goalPosts"/><use class="mark-shot" href="#goalShot"/></svg></span>';
const nextKickoffs=new Map();
function noteNextKickoff(fixtures,source=league) {
  const now=Date.now(), live=fixtures.filter(f=>f.started && !isFinal(f)).length;
  const next=fixtures.filter(f=>!f.started && !isFinal(f) && Date.parse(f.kickoff_time)>now)
    .sort((a,b)=>a.kickoff_time.localeCompare(b.kickoff_time))[0];
  nextKickoffs.set(source.id,{live,week:next?.event,time:Date.parse(next?.kickoff_time)});
}
function kickoffHint(source) {
  const next=nextKickoffs.get(source.id);
  if (next?.live) return '<em class="live-text">'+next.live+' live</em>';
  if (!Number.isFinite(next?.time)) return '';
  const when=new Date(next.time), now=new Date();
  const days=Math.round((new Date(when).setHours(0,0,0,0)-new Date(now).setHours(0,0,0,0))/86400000);
  return '<em>'+(days===0?'Today':days===1?'Tomorrow':when.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short'}))+
    '<br>'+fixtureTime.format(when)+'</em>';
}
// Another league's next kickoff, and any new kickoff times for its bells.
async function readKickoff(source) {
  const fixtures=source===homeLeague?embedded?null:await fetch('/live/fixtures').then(r=>r.ok?r.json():null):
    pageFixtures(await livePage('league/'+source.fotmob),source);
  if (!Array.isArray(fixtures)) return;
  noteNextKickoff(fixtures,source);
  for (const f of fixtures) {
    const watch=subscriptions.get(String(f.code));
    if (watch && source!==league && !f.started && !isFinal(f)) moveKickoff(String(f.code),watch,Date.parse(f.kickoff_time));
  }
  if ($('leagueDialog').open) drawLeagues();
}
function drawLeagues() {
  const row='<button type="button" class="league-row" data-league="';
  $('leagueList').innerHTML=row+'all" aria-pressed="'+onAllLeagues()+'" style="--league:var(--brand-lime)">'+leagueDisc(null)+
    '<span><b>All leagues</b><small>Every match, day by day</small></span></button>'+leagues.map(l=>row+l.id+'" aria-pressed="'+(l===league && !onAllLeagues())+
    '" style="--league:'+l.accent+'">'+leagueDisc(l)+'<span><b>'+escapeText(l.name)+'</b><small>'+escapeText(l.country)+
    (nextKickoffs.get(l.id)?.week?' · Matchweek '+nextKickoffs.get(l.id).week:'')+'</small></span>'+kickoffHint(l)+'</button>').join('');
}
function openLeagues() {
  drawLeagues();
  for (const source of leagues) if (source!==league) readKickoff(source).catch(()=>{/* The list works without kickoff times. */});
  $('leagueDialog').showModal();
  $('leaguePick').setAttribute('aria-expanded','true');
}
function bindLeagues() {
  const dialog=$('leagueDialog');
  $('leaguePick').onclick=openLeagues;
  $('leagueClose').onclick=()=>dismissDialog(dialog);
  dialog.addEventListener('close',()=>$('leaguePick').setAttribute('aria-expanded','false'));
  $('leagueList').onclick=event=>{
    const id=event.target.closest('[data-league]')?.dataset.league;
    if (id) dismissDialog(dialog,()=>chooseLeague(id));
  };
  paintLeague();
  const checkBells=()=>{
    if (document.hidden) return;
    for (const source of leagues) if (source!==league && [...subscriptions.values()].some(w=>w.league===source.id))
      readKickoff(source).catch(()=>{/* Keep the saved times. */});
  };
  setTimeout(checkBells,8000);
  setInterval(checkBells,3600000);
}
