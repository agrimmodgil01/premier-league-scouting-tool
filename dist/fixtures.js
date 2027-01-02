let fixtureList = null, fixtureChecked = 0, fixtureClub = 0, fixtureRound = 0, fixtureLimit = 12;
let fixtureExpiry, fixtureMarkup, fixtureValidUntil = 0, fixtureWaiting = true;
let fixtureHistory = false;
const fixtureTime = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const fixtureDay = new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'short'});

function splitFixtures(fixtures, codes, now, club=0, round=0) {
  const live=[], upcoming=[], finished=[];
  for (const f of fixtures) {
    const home = codes[f.team_h], away = codes[f.team_a];
    if (!home || !away || home===away || !Number.isSafeInteger(f.code) ||
        (club && club!==home && club!==away) || (round && round!==f.event)) continue;
    const time = Date.parse(f.kickoff_time);
    const scores = [f.team_h_score,f.team_a_score];
    const validScore = scores.every(s=>Number.isInteger(s) && s>=0 && s<100);
    const game = {id:String(f.code),home,away,time,round:f.event,provisional:f.provisional_start_time===true,
      date:Number.isFinite(time)?new Date(time).toISOString().slice(0,10):null,
      ...(f.period && {period:f.period}),scores:validScore?scores:null,minute:Number.isInteger(f.minutes) && f.minutes>0 && f.minutes<=90?f.minutes:null};
    if (isFinal(f)) {
      if (validScore && game.date) finished.push(game);
    } else if (f.started===true) live.push({...game,live:true,actions:f.stats});
    else if (!Number.isFinite(time) || time>=now-6*3600000) upcoming.push(game);
  }
  const byTime = (a,b)=>(a.time || Infinity)-(b.time || Infinity);
  return {live:live.sort(byTime),upcoming:upcoming.sort(byTime),finished:finished.sort((a,b)=>byTime(b,a))};
}

function onFixturePage() {
  return currentView()==='#fixtures';
}

function onTablePage() {
  return currentView()==='#table';
}

function updateFixtures(fixtures) {
  if (!Array.isArray(fixtures) || fixtures.length!==league.clubs*(league.clubs-1) || new Set(fixtures.map(f=>f?.code)).size!==fixtures.length ||
      !fixtures.every(f=>f && Number.isInteger(f.code) && clubFeed.fplTeams[f.team_h] &&
        clubFeed.fplTeams[f.team_a] && f.team_h!==f.team_a && (f.event==null ||
        (Number.isInteger(f.event) && f.event>=1 && f.event<=league.rounds)) && (f.kickoff_time==null ||
        (Number.isFinite(Date.parse(f.kickoff_time)) && f.kickoff_time>=seasonConfig.firstMonth && f.kickoff_time<seasonConfig.endMonth)))) return;
  rememberMatches(fixtures);
  fixtureList = applyLatestScores(fixtures);
  noteNextKickoff(fixtureList);
  syncTeamWatches();
  fixtureChecked = Date.now();
  const count = fixtureList.filter(f=>f.started===true && !isFinal(f)).length;
  fixtureValidUntil=fixtureChecked+(count?90000:360000);
  syncOpenMatch(fixtureList);
  if (onTablePage()) renderLeagueTable();
  if (!onAllLeagues()) showLiveCount(count);
  clearTimeout(fixtureExpiry);
  fixtureExpiry = setTimeout(()=>{
    if (!onAllLeagues()) showLiveCount(0);
    if (openGame?.game.live) paintMatch();
    if (onFixturePage()) drawSchedule();
  },fixtureValidUntil-fixtureChecked);
  if (onFixturePage()) drawSchedule();
}

function showLiveCount(count) {
  $('liveCount').hidden=!count;
  $('liveCount').textContent=count?count+' live':'';
}

// Keep a single Android fixture screen between visits. Data and clocks still
// refresh on every return, and a new club snapshot rebuilds its filters.
let fixtureScreen;
function renderFixtures() {
  drawClubSwitch();
  if (onAllLeagues()) {renderAllLeagues();return;}
  stopSoundTest();
  if (choosingClub && onClubHome()) {renderClubChoice();return;}
  if (!clubFeed) {
    if (!clubsFailed) {
      $('nextMatch').innerHTML=skeleton('stage');
      stageMarkup=null;
    }
    content.innerHTML=clubsWaiting('fixtures','Loading '+escapeText(league.name)+' fixtures…');
    return;
  }
  if (onClubHome()) {
    renderClubHome();
    pollLive();
    if (Date.now()-fixtureChecked>30000) checkResults(true);
    return;
  }
  if (fixtureScreen?.feed===clubFeed && fixtureScreen.codes===clubCodes) {
    if (!$('fixtureBoard')) {
      content.replaceChildren(...fixtureScreen.nodes);
      const alerts=content.querySelector('.team-alerts');
      alerts.open=false;
      if ($('trackerControl')) $('trackerControl').innerHTML=trackerControl();
    }
  } else {
    buildFixtureScreen();
    if (android) fixtureScreen={feed:clubFeed,codes:clubCodes,nodes:Array.from(content.children)};
  }
  drawSchedule();
  pollLive();
  if (Date.now()-fixtureChecked>30000) checkResults(true);
}

const timeZoneName=()=>new Intl.DateTimeFormat('en-GB',{timeZoneName:'short'}).formatToParts(new Date())
  .find(part=>part.type==='timeZoneName')?.value || 'local time';
function fixturePage() {
  return '<section class="panel fixture-tools"><div class="fixture-status">'+
    '<strong id="liveState" role="status"></strong><small>Local times · '+escapeText(timeZoneName())+' · <span id="fixtureChecked"></span></small></div>'+
    '<label>Club'+picker('fixtureClub','Club',[[0,'All clubs'],...clubFeed.clubs.map(c=>[c.code,c.name])],fixtureClub)+'</label>'+
    '<label>Matchweek'+picker('fixtureRound','Matchweek',[[0,'All weeks'],...Array.from({length:league.rounds},(_,i)=>[i+1,'Matchweek '+(i+1)])],fixtureRound)+'</label></section>'+
    '<div class="alert-tools">'+teamAlertPanel()+'<button id="notificationSettings" class="panel">'+
    '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">'+
    '<path d="M3 6h4m6 0h8M3 18h8m6 0h4"/><circle cx="10" cy="6" r="3"/><circle cx="14" cy="18" r="3"/></svg>Notification settings</button></div>'+
    '<div class="fixture-layout"><div><div class="match-switch" aria-label="Fixture list"><button id="upcomingList">Upcoming</button><button id="resultsList">Results</button></div>'+
    '<div id="fixtureBoard"></div></div><aside id="sideTable" aria-label="League table"></aside></div>';
}
function buildFixtureScreen() {
  content.innerHTML=fixturePage();
  $('notificationSettings').onclick=openAlertSettings;
  function selectList(history) {
    if (history===fixtureHistory) return;
    fixtureHistory=history;
    fixtureLimit=12;
    swapView('fixtureBoard',history?1:-1,drawSchedule);
  }
  $('upcomingList').onclick=()=>selectList(false);
  $('resultsList').onclick=()=>selectList(true);
  $('fixtureClub').onchange=$('fixtureRound').onchange=()=>{
    fixtureClub=Number($('fixtureClub').value);
    fixtureRound=Number($('fixtureRound').value);
    fixtureLimit=12;
    drawSchedule(true);
  };
  fixtureMarkup=null;
}

// The stage above the schedule: the first live match, or the next kickoff.
let stageMarkup='', stageMatch=null;
function drawStage(game,names,fresh) {
  const host=$('nextMatch');
  if (!host) return;
  let html='';
  if (game) {
    const ground=clubLook(game.home), when=new Date(game.time), now=new Date();
    const tomorrow=new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).toDateString();
    const day=!Number.isFinite(game.time)?'Date to be confirmed':when.toDateString()===now.toDateString()?when.getHours()<17?'Today':'Tonight':
      when.toDateString()===tomorrow?'Tomorrow':fixtureDay.format(when);
    const team=code=>'<div class="stage-team">'+crestImage(code)+'<strong>'+escapeText(names.get(code))+'</strong></div>';
    const centre=game.live?'<b>'+(game.scores?game.scores.join(' – '):'–')+'</b><small class="live-text" data-clock="'+game.id+'">'+
      (fresh?liveLabel(game):'Last score')+'</small>':'<b>'+(Number.isFinite(game.time)?fixtureTime.format(game.time):'TBC')+'</b><small>'+day+'</small>';
    html='<p class="stage-title">'+(game.live?'Live at ':'Next up at ')+escapeText(ground?.ground || names.get(game.home))+'</p>'+
      '<div class="stage-match">'+team(game.home)+'<div class="stage-centre">'+centre+'</div>'+team(game.away)+'</div>'+
      '<div class="stage-actions"><button type="button" class="primary" data-open-stage>'+(game.live?'Match centre':'Match preview')+
      '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg></button>'+
      bellButton(game,names)+'</div>';
    const root=document.documentElement.style, away=clubLook(game.away), image=groundImage(ground);
    changeGround(image,()=>{
      root.setProperty('--glow-home',ground?.kit || 'transparent');
      root.setProperty('--glow-away',away?.kit || 'transparent');
      root.setProperty('--ground-image',image);
    });
  }
  document.documentElement.toggleAttribute('data-stage',!!game);
  if (stageMarkup!==html || !host.firstChild) drawScores(host,()=>{host.innerHTML=html;});
  stageMarkup=html;
  stageMatch=game && !game.live?{game,names}:null;
  host.onclick=event=>{
    if (!event.target.closest('[data-open-stage]')) return;
    if (game.live) showMatch(game,names);
    else showFixturePreview(game,names);
  };
}

// Wide screens show the league table beside the schedule.
const sideTable=globalThis.matchMedia?.('(min-width:1021px)');
function drawSideTable() {
  const host=$('sideTable');
  if (!host || !sideTable?.matches) return;
  const html=leagueTableMarkup([],displayStandings())+'<div class="side-links"><a class="small-btn" href="#table" data-table="clubs">Full table</a>'+
    '<a class="small-btn" href="#table" data-table="players">Player leaders</a></div>';
  drawTable(host,html);
  host.onclick=event=>{
    const link=event.target.closest('[data-table]');
    if (!link) return;
    tableView=link.dataset.table;
    if (!embedded) return;
    event.preventDefault();
    embeddedView='#table';
    render();
    window.scrollTo(0,0);
  };
}
sideTable?.addEventListener?.('change',()=>{if (onFixturePage()) onClubHome()?drawClubHome():drawSideTable();});

function scoredSchedule() {
  return applyLatestScores(fixtureList || [...(clubFeed?.upcoming || []),...(clubFeed?.completed || [])]);
}

// One match in a list. The bell stays until full time.
function fixtureRow(game,kind,names,{now,fresh,checking}) {
  const scheduled=kind==='scheduled', ended=kind==='finished';
  const time=Number.isFinite(game.time)?fixtureTime.format(game.time):'TBC';
  const centre=scheduled?time:game.scores?game.scores.join(' – '):'—';
  const waiting=checking && game.time<now && now-game.time<3*3600000;
  const label=scheduled?(waiting?'Checking live status…':game.time<now?'Awaiting start':game.provisional?'Provisional':''):
    ended?'FT':!fresh?'Last score':liveLabel(game);
  const match='<button class="fixture-row '+kind+'" data-result="'+game.id+'">'+
    '<span class="fixture-home">'+clubLabel(names.get(game.home),game.home)+'</span>'+
    '<span class="fixture-centre"><b>'+centre+'</b>'+(label?'<small'+(game.live?' data-clock="'+game.id+'"':'')+'>'+label+'</small>':'')+'</span>'+
    '<span class="fixture-away">'+clubLabel(names.get(game.away),game.away)+'</span></button>';
  return ended?match:'<div class="watch-row">'+match+bellButton(game,names)+'</div>';
}
// A live score or bell change should leave the rest of the list intact.
function patchSections(board,shown,sections) {
  if (!shown) board.innerHTML=sections.join('');
  else {
    for (let i=0;i<sections.length;i++) {
      if (shown[i]===sections[i]) continue;
      const current=board.children[i];
      if (current) current.outerHTML=sections[i];
      else board.insertAdjacentHTML('beforeend',sections[i]);
    }
    while (board.children.length>sections.length) board.lastElementChild.remove();
  }
  return sections;
}

function drawSchedule(filterChanged=false) {
  if (onAllLeagues()) {drawAllLeagues();return;}
  if (onClubHome()) {drawClubHome();return;}
  if (!$('fixtureBoard') || !clubFeed) return;
  const now=Date.now(), fresh=now<fixtureValidUntil && navigator.onLine!==false;
  const names=new Map(clubFeed.clubs.map(c=>[c.code,c.name]));
  const {live,upcoming,finished}=splitFixtures(scoredSchedule(),clubFeed.fplTeams,now,fixtureClub,fixtureRound);
  if (filterChanged && fixtureRound && (!upcoming.length || !finished.length)) fixtureHistory=!!finished.length;
  for (const [id,label,count,active] of [['upcomingList','Upcoming',upcoming.length,!fixtureHistory],['resultsList','Results',finished.length,fixtureHistory]]) {
    const button=$(id),text=label+' '+count;
    if (button.textContent!==text) button.textContent=text;
    if (button.getAttribute('aria-pressed')!==String(active)) button.setAttribute('aria-pressed',String(active));
  }
  drawStage(live[0] || upcoming[0],names,fresh);
  drawSideTable();
  const status=$('liveState');
  status.classList.toggle('is-live',fresh && !!live.length);
  const state=!fresh?(fixtureChecked?'Updates delayed':fixtureWaiting && navigator.onLine!==false?'Checking live scores…':'Live scores unavailable'):
    live.length?live.length+(live.length===1?' match live':' matches live'):'No matches live';
  if (status.textContent!==state) status.textContent=state;
  const checked=fixtureChecked?'Checked '+fixtureTime.format(fixtureChecked):'Saved schedule';
  if ($('fixtureChecked').textContent!==checked) $('fixtureChecked').textContent=checked;
  const today=new Date(now), tomorrow=new Date(now);
  tomorrow.setDate(tomorrow.getDate()+1);
  const view={now,fresh,checking:!fixtureChecked && fixtureWaiting && navigator.onLine!==false};
  const row=(game,kind)=>fixtureRow(game,kind,names,view);
  function block(title,games,kind) {
    const weeks=[...new Set(games.map(m=>m.round).filter(Number.isInteger))];
    return '<section class="fixture-day '+kind+'" style="--rows:'+games.length+'"><div class="day-head"><h2 class="section-name">'+
      icon(kind==='scheduled'?'calendar':'pitch')+escapeText(title)+'</h2><small>'+
      (weeks.length===1?'Matchweek '+weeks[0]:games.length+(games.length===1?' match':' matches'))+
      '</small></div><div class="panel">'+games.map(g=>row(g,kind)).join('')+'</div></section>';
  }
  const sections=[];
  if (live.length) sections.push(block(fresh?'Live now':'Last known scores',live,'in-play'));
  const todayResults=finished.filter(g=>new Date(g.time).toDateString()===today.toDateString());
  if (!fixtureHistory && todayResults.length) sections.push(block('Full time today',todayResults,'finished'));
  const list=fixtureHistory?finished:upcoming;
  const groups=new Map();
  let shown=0;
  for (const game of list) {
    const key=Number.isFinite(game.time)?new Date(game.time).toDateString():'TBC';
    if (!groups.has(key) && shown>=fixtureLimit) break;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(game);
    shown++;
  }
  for (const [key,games] of groups) {
    const date=key==='TBC'?'Date to be confirmed':fixtureDay.format(games[0].time);
    const prefix=key===today.toDateString()?'Today · ':key===tomorrow.toDateString()?'Tomorrow · ':'';
    sections.push(block(prefix+date,games,fixtureHistory?'finished':'scheduled'));
  }
  if (shown<list.length) sections.push('<button class="small-btn fixture-more" id="moreGames">Show more '+(fixtureHistory?'results':'fixtures')+'</button>');
  if (!sections.length) sections.push('<p class="empty">'+(fixtureList || clubFeed.upcoming?
    'No fixtures for this selection. Try another club or matchweek.':'Schedule unavailable. Reconnect to check fixtures.')+'</p>');
  const board=$('fixtureBoard');
  drawScores(board,()=>{fixtureMarkup=patchSections(board,fixtureMarkup,sections);});
  const games=new Map([...live,...finished,...upcoming].map(g=>[g.id,g]));
  board.onclick=event=>{
    if (event.target.closest('#moreGames')) {fixtureLimit=shown+12;drawSchedule();return;}
    const b=event.target.closest('[data-result]');
    if (!b) return;
    const game=games.get(b.dataset.result);
    if (!game) return;
    if (b.classList.contains('scheduled')) showFixturePreview(game,names);
    else showMatch(game,names);
  };
}
