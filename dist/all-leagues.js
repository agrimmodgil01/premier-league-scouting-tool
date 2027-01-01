// Fixtures from every league on one page, by day. One small schedule lists the matches, and live scores come from
// the same places as on each league's own page. Opening a match switches to its league behind the dialog.
const allKey='touchline-all-leagues';
let everyLeague=false;
try { everyLeague=localStorage.getItem(allKey)==='on'; } catch { /* Session only. */ }
// The league chosen for the other tabs. Opening a match from the list only borrows its league.
let chosenLeague=league;
// Other tabs still show one league, so the header names whichever is on screen.
const onAllLeagues=()=>everyLeague && onFixturePage();

let schedule=null, scheduleChecked=0, scheduleLoading=false, scheduleFailed=false;
function acceptSchedule(data) {
  if (data?.schema!==1 || data.season!==seasonConfig.label || !Array.isArray(data.leagues) ||
      schedule && !(Date.parse(data.published)>Date.parse(schedule.published))) return false;
  const code=n=>Number.isSafeInteger(n) && n>0;
  const lists=data.leagues.map(l=>({source:leagues.find(s=>s.id===l?.id),l})).filter(x=>x.source);
  if (!lists.length || !lists.every(({l})=>Array.isArray(l.clubs) && l.clubs.every(c=>code(c[0]) && typeof c[1]==='string') &&
      Array.isArray(l.matches) && l.matches.every(m=>code(m[0]) && code(m[2]) && code(m[3]) &&
        (m[4]===null || Number.isFinite(Date.parse(m[4])))))) return false;
  schedule={published:data.published,leagues:lists.map(({source,l})=>{
    const fixtures=l.matches.map(([id,event,home,away,time,provisional,...scores])=>({code:id,event,team_h:home,team_a:away,
      codes:[home,away],kickoff_time:time,provisional_start_time:!!provisional,started:scores.length===2,finished:scores.length===2,
      team_h_score:scores[0] ?? null,team_a_score:scores[1] ?? null}));
    rememberMatches(fixtures,source);
    return {source,names:new Map(l.clubs),fixtures};
  })};
  for (const {source,fixtures} of schedule.leagues) {
    if (source===league) continue;
    if (!nextKickoffs.has(source.id)) noteNextKickoff(fixtures,source);
    for (const f of fixtures) {
      const watch=subscriptions.get(String(f.code));
      if (watch && !f.started) moveKickoff(String(f.code),watch,Date.parse(f.kickoff_time));
    }
  }
  return true;
}
async function loadSchedule() {
  if (scheduleLoading || Date.now()-scheduleChecked<5*60000) return;
  scheduleLoading=true;
  scheduleFailed=false;
  const path='leagues/schedule-v1.json';
  const read=(url,options)=>fetch(url,{signal:AbortSignal.timeout?.(20000),...options}).then(r=>r.ok?r.json():null).catch(()=>null);
  const show=data=>{if (acceptSchedule(data) && onAllLeagues()) {drawAllLeagues();pollLive();}};
  if (!schedule) show(await read(themeAssetBase+path));
  show(await read(feedRepo+'static/'+path,{cache:'no-cache',credentials:'omit'}));
  scheduleLoading=false;
  scheduleChecked=Date.now();
  scheduleFailed=!schedule;
  if (scheduleFailed && onAllLeagues()) drawAllLeagues();
}

// Matches of one league with the latest scores. The league open behind this page has its own, newer list.
const fullTimes=new Map(); // Results seen live, until the schedule has them too.
function leagueMatches({source,fixtures},wanted=()=>true) {
  const fresh=source===league && fixtureList && clubFeed;
  const team=id=>clubFeed.fplTeams[id];
  const list=fresh?fixtureList.filter(wanted).map(f=>({...f,codes:[team(f.team_h),team(f.team_a)],team_h:team(f.team_h),team_a:team(f.team_a)})):fixtures.filter(wanted);
  return applyLatestScores(list).map(f=>{
    if (!isFinal(f)) return fullTimes.get(f.code) || f;
    if (scoreFeeds.has(String(f.code))) fullTimes.set(f.code,f);
    return f;
  });
}
function findMatch(id) {
  for (const row of schedule?.leagues || []) {
    const [f]=leagueMatches(row,f=>String(f.code)===id);
    if (f) return {...f,league:row.source.id,names:row.names};
  }
}

// A match belongs to the day it kicks off. One still being played after midnight also counts as today's.
const dayOf=time=>new Date(time).toDateString();
function matchesByDay(now) {
  const days=new Map(), today=dayOf(now);
  for (const row of schedule?.leagues || []) {
    const same=new Proxy({},{get:(_,id)=>Number(id)});
    const {live,upcoming,finished}=splitFixtures(leagueMatches(row),same,now);
    for (const [kind,games] of [['in-play',live],['scheduled',upcoming],['finished',finished]]) for (const game of games) {
      if (!Number.isFinite(game.time)) continue;
      const day=kind==='in-play'?today:dayOf(game.time);
      if (!days.has(day)) days.set(day,{time:kind==='in-play'?now:game.time,live:0,count:0,leagues:new Map()});
      const entry=days.get(day);
      entry.count++;
      if (kind==='in-play') entry.live++;
      if (!entry.leagues.has(row)) entry.leagues.set(row,[]);
      entry.leagues.get(row).push({game,kind});
    }
  }
  for (const {leagues:lists} of days.values()) for (const games of lists.values())
    games.sort((a,b)=>a.game.time-b.game.time || a.game.id.localeCompare(b.game.id));
  return days;
}
// The last week of match days, today, and the next two weeks of them.
function dayStrip(days,now) {
  const today=dayOf(now), start=new Date(now).setHours(0,0,0,0);
  const all=[...days].map(([key,d])=>({key,...d})).sort((a,b)=>a.time-b.time);
  const past=all.filter(d=>d.key!==today && d.time<start).slice(-7), next=all.filter(d=>d.key!==today && d.time>=start).slice(0,14);
  return [...past,{key:today,time:now,live:0,count:0,leagues:new Map(),...days.get(today)},...next];
}

let allDay='', allMarkup=null, stripMarkup='', allDrawn=0, allOpened=0;
const shortDay=new Intl.DateTimeFormat('en-GB',{weekday:'short'}), fullDay=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long'});
function renderAllLeagues() {
  stopSoundTest();
  document.documentElement.removeAttribute('data-stage');
  $('nextMatch').replaceChildren();
  if (!$('allBoard')) {
    allOpened=Date.now();
    content.innerHTML='<div class="day-strip" id="dayStrip" role="group" aria-label="Match day"></div><div class="all-status"><strong id="allStatus" role="status"></strong><small>'+
      escapeText('Local times · '+timeZoneName())+'</small></div><div id="allBoard"></div>';
    allMarkup=null;
    stripMarkup='';
    $('dayStrip').onclick=event=>{
      const day=event.target.closest('[data-day]')?.dataset.day;
      if (!day) return;
      const old=[...$('dayStrip').children], from=old.findIndex(b=>b.getAttribute('aria-pressed')==='true');
      const to=old.findIndex(b=>b.dataset.day===day);
      if (from===to) return;
      allDay=day;
      drawAllLeagues();
      revealPanel($('allBoard'),to-from);
      $('dayStrip').children[to]?.focus({preventScroll:true});
    };
    $('allBoard').onclick=openFromBoard;
  }
  drawAllLeagues();
  loadSchedule();
  pollLive();
}

function drawAllLeagues() {
  const board=$('allBoard');
  if (!board) return;
  const now=Date.now(), online=navigator.onLine!==false;
  allDrawn=now;
  if (!schedule) {
    board.innerHTML=scheduleFailed?'<p class="empty">Fixtures couldn’t load. <button type="button" class="small-btn" data-retry>Retry</button></p>':skeleton('fixtures','Loading fixtures…');
    allMarkup=null;
    return;
  }
  const strip=dayStrip(matchesByDay(now),now), today=dayOf(now);
  // Open on today, or on the next day with a match.
  let day=strip.find(d=>d.key===allDay);
  if (!day) {
    const first=strip.findIndex(d=>d.key===today);
    day=strip.slice(first).find(d=>d.count) || strip[first];
  }
  const days=strip.map(d=>'<button type="button" data-day="'+d.key+'" aria-pressed="'+(d===day)+'" aria-label="'+
    escapeText(fullDay.format(d.time)+(d.live?', '+d.live+' live':''))+'"'+(d.live?' class="has-live"':'')+'><small>'+
    (d.key===today?'Today':shortDay.format(d.time))+'</small><b>'+new Date(d.time).getDate()+'</b></button>').join('');
  if (stripMarkup!==days) {
    const host=$('dayStrip'), first=!stripMarkup, left=host.scrollLeft;
    host.innerHTML=stripMarkup=days;
    const chosen=host.querySelector('[aria-pressed=true]');
    // Later days follow on from the first one shown.
    const start=host.querySelector('[data-day="'+today+'"]');
    host.scrollLeft=first?(chosen.offsetLeft<start.offsetLeft?chosen:start).offsetLeft-host.firstChild.offsetLeft:left;
  }
  const status=(day.key===today?'Today · ':'')+fullDay.format(day.time)+(day.live?' · '+day.live+' live':'')+(online?'':' · Offline');
  if ($('allStatus').textContent!==status) $('allStatus').textContent=status;
  $('allStatus').classList.toggle('is-live',online && !!day.live);
  const sections=[...day.leagues].map(([{source,names},games])=>{
    const live=games.filter(g=>g.kind==='in-play').length;
    return '<section class="fixture-day league-day"><div class="day-head"><button type="button" data-open-league="'+source.id+'" aria-label="Open '+escapeText(source.name)+'">'+
      leagueDisc(source)+'<h2>'+escapeText(source.name)+'</h2></button><small'+(live?' class="live-text">'+live+' live':'>'+games.length+(games.length===1?' match':' matches'))+
      '</small></div><div class="panel">'+games.map(({game,kind})=>{
        const feed=scoreFeeds.get(game.id);
        return fixtureRow(game,kind,names,{now,fresh:online && now-feed?.checked<pulseLife(game.id),
          checking:online && !feed?.checked && now-allOpened<20000});
      }).join('')+'</div></section>';
  });
  if (!sections.length) {
    const next=strip.find(d=>d.count && d.time>now);
    sections.push('<p class="empty">No matches today.'+(next?' <button type="button" class="small-btn" data-next-day="'+next.key+'">Next: '+escapeText(fullDay.format(next.time))+'</button>':'')+'</p>');
  }
  drawScores(board,()=>{allMarkup=patchSections(board,allMarkup,sections);});
  showLiveCount(strip.find(d=>d.key===today).live);
}

function openFromBoard(event) {
  if (event.target.closest('[data-retry]')) {scheduleChecked=0;loadSchedule();drawAllLeagues();return;}
  const next=event.target.closest('[data-next-day]')?.dataset.nextDay;
  if (next) {allDay=next;drawAllLeagues();return;}
  const id=event.target.closest('[data-open-league]')?.dataset.openLeague;
  if (id) {chooseLeague(id);return;}
  const button=event.target.closest('[data-result]'), f=button && findMatch(button.dataset.result);
  if (!f) return;
  // Everything in a match dialog belongs to one league, so that league opens behind it first.
  for (const row of document.querySelectorAll('.fixture-row.opening')) row.classList.remove('opening');
  if (f.league!==league.id) button.classList.add('opening');
  openAlertFixture({id:String(f.code),league:f.league,preview:!f.started && !isFinal(f),known:true});
}

// "All leagues" or one of them, from the league sheet.
function chooseLeague(id) {
  // From another tab, All leagues opens as a page of its own.
  if (id!==(onAllLeagues()?'all':league.id) && (id!=='all' || onFixturePage())) turnPage(()=>showLeague(id));
  else showLeague(id);
}
function showLeague(id) {
  everyLeague=id==='all';
  try { localStorage.setItem(allKey,everyLeague?'on':'off'); } catch { /* This session only. */ }
  allDay='';
  if (!everyLeague) {
    if (id!==league.id) setLeague(id);
    else render();
  } else if (onFixturePage()) render();
  else if (embedded) {embeddedView='#fixtures';render();}
  else location.hash='#fixtures';
  paintLeague();
  window.scrollTo(0,0);
}

// Live scores for every league, while today's matches are on screen.
function pollAllLeagues(now) {
  if (!schedule || document.hidden || !onAllLeagues()) return;
  if (now-scheduleChecked>5*60000) loadSchedule();
  if (navigator.onLine!==false) {
    const open=[];
    for (const row of schedule.leagues) {
      const games=leagueMatches(row,f=>{
        const since=now-Date.parse(f.kickoff_time);
        return since>=-30000 && since<6*3600000; // Long enough to find a result the schedule lacks.
      }).filter(f=>!isFinal(f));
      if (games.length) open.push([row.source,games]);
      for (const f of games) if (f.started || !pagedMatches.has(String(f.code)) || !pageQuiet(Date.parse(f.kickoff_time),now)) checkPulse(f,false);
    }
    // Leagues that share a day's allowance take turns, so this page uses no more of it than one league does.
    const sharing=open.filter(([source])=>source.scores?.highlightly).length;
    for (const [source,games] of open) pollScores(games,now,source,source.scores?.highlightly?sharing:1);
  }
  if (now-allDrawn>15000) drawAllLeagues();
}
