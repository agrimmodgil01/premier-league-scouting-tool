let clubFeed = null;
let selectedClub = 3;
let selectedMatch = '';
const clubCache = ()=>'touchline-'+(atHome()?'':league.id+'-')+'current-squads-'+seasonConfig.key+'-v1';
const resultsCache = ()=>clubCache() + '-results';
let resultsRequest = 0, resultsTimer = null, resultsChecked = 0;
let liveForm = new Map();
let liveStandings = null;
const clubDateFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
const clubDate=date=>clubDateFormat.format(new Date(date));

function validClubs(data) {
  const dated = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d));
  const named = p => p && typeof p.name === 'string' && p.name.trim().length > 0;
  return data?.schema === 1 && data.season === seasonConfig.label && (data.league || homeLeague.id) === league.id && Number.isFinite(Date.parse(data.published)) &&
    Array.isArray(data.clubs) && data.clubs.length === league.clubs && new Set(data.clubs.map(c=>c?.code)).size === league.clubs &&
    data.clubs.every(c => named(c) && Number.isInteger(c.code) && named(c.manager) && dated(c.manager.verified) &&
      dated(c.squad?.verified) && Array.isArray(c.squad.players) && c.squad.players.length >= 11 &&
      c.squad.players.every(p=>named(p) && typeof p.position === 'string') &&
      dated(c.medical?.verified) && Array.isArray(c.medical.players) &&
      c.medical.players.every(p=>named(p) && ['Out','Doubtful'].includes(p.status) && typeof p.note === 'string' && (!p.reported || dated(p.reported))) &&
      Array.isArray(c.matches) && c.matches.length > 0 && c.matches.every(m=>dated(m.date) && typeof m.opponent === 'string' &&
        typeof m.formation === 'string' && typeof m.id === 'string' && Array.isArray(m.rows) && m.rows.every(Array.isArray) &&
        m.rows.flat().length === 11 && m.rows.flat().every(p=>named(p) && typeof p.label === 'string')));
}

function acceptClubs(data) {
  if ((clubFeed && Date.parse(clubFeed.published)>=Date.parse(data?.published)) || !validClubs(data)) return false;
  const standings = data.standings;
  if (standings) {
    const keys = ['position','played','won','drawn','lost','goalsFor','goalsAgainst','points'];
    const codes = new Set(data.clubs.map(c=>c.code));
    if (!Number.isInteger(standings.matchweek) || !Number.isFinite(Date.parse(standings.verified)) ||
        !Array.isArray(standings.rows) || standings.rows.length !== codes.size ||
        !standings.rows.every(r=>r && codes.delete(r.code) && keys.every(k=>Number.isInteger(r[k])))) return false;
  } else if (clubFeed?.standings) return false;
  // A delayed squad publication must not remove a newer full-time result.
  for (const club of data.clubs) {
    const latest = liveForm.get(club.code)?.[0];
    if (latest && club.form?.[0]?.date >= latest.date && Date.parse(data.published) >= resultsChecked)
      liveForm.delete(club.code);
  }
  if (liveStandings && standings && standings.rows.every(r=>r.played>=liveStandings.rows.find(s=>s.code===r.code).played)
      && Date.parse(data.published)>resultsChecked) liveStandings = null;
  clubFeed = data;
  rememberMatches([...(data.upcoming || []),...(data.completed || [])]);
  noteNextKickoff(fixtureList || data.upcoming || []);
  // Crests show before the league's player data arrives.
  if (!atHome()) for (const c of data.clubs) if (!clubCodes.has(c.name)) {
    clubCodes.set(c.name,c.code);
    clubLabels.delete(c.name);
  }
  syncTeamWatches();
  const view = currentView();
  if (view === '#clubs') renderClubs();
  if (view === '#fixtures') renderFixtures();
  if (view === '#table') renderLeagueTable();
  if (openGame?.tab==='table') paintMatch();
  paintPlayer();
  if (openPreview) syncPreview(fixtureList || [...(data.upcoming || []),...(data.completed || [])]);
  return true;
}

let tableExpiry;
function refreshVisibleTable() {
  if (onTablePage()) renderLeagueTable();
  if (onFixturePage()) drawSideTable();
  if (openPreview?.tab===2) paintPreview();
  if (openGame?.tab==='table') paintMatch();
}

// Shapes of the page while a league's clubs load, or a message when they cannot.
let clubsFailed=false;
const clubsWaiting=(shape,label)=>clubsFailed?'<p class="empty">Club data is unavailable. Reconnect to load data.</p>':skeleton(shape,label);
function displayStandings() {
  clearTimeout(tableExpiry);
  const base=liveStandings || clubFeed?.standings;
  if (!base || navigator.onLine===false) return base;
  const now=Date.now();
  let expires=Infinity;
  const fixtures=scoredSchedule().filter(f=>{
    if (isFinal(f)) return true;
    if (!f.started) return false;
    // Freshness is per match so one healthy feed cannot keep a stale game live.
    const checked=scoreFeeds.get(String(f.code))?.checked || 0;
    const validUntil=Math.max(checked+pulseLife(f.code),fixtureChecked+90000);
    if (now>=validUntil) return false;
    expires=Math.min(expires,validUntil);
    return true;
  });
  if (Number.isFinite(expires)) tableExpiry=setTimeout(refreshVisibleTable,expires-now+1);
  return projectedTable({...clubFeed,standings:base},fixtures);
}

function renderLeagueTable() {
  const board=$('tableBoard');
  if (!board || tableView!=='clubs') return;
  const standings=displayStandings();
  $('subtitle').textContent=standings?.liveCount?'Positions if every match ended now.':
    'Standings from completed matches in the '+seasonConfig.label+' season.';
  drawTable(board,leagueTableMarkup([],standings));
}

const historyDate=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',
  hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});
function leagueTableMarkup(highlights=[],standings=liveStandings || clubFeed?.standings) {
  if (!standings) {
    if (!clubFeed) return clubsWaiting('table','Loading '+escapeText(league.name)+' table…');
    return '<p class="empty">Standings are unavailable. Reconnect to load the latest table.</p>';
  }
  const names = new Map(clubFeed.clubs.map(c=>[c.code,c.name]));
  const columns = [['Pos','Position'],['Club','Club'],['P','Played'],['W','Won'],['D','Drawn'],['L','Lost'],
    ['GF','Goals for'],['GA','Goals against'],['GD','Goal difference'],['Pts','Points']];
  // Europe and relegation places belong to a position, so a live table keeps them in order.
  const zones=clubFeed.standings?.zones, zoneAt=new Map(zones?clubFeed.standings.rows.map(r=>[r.position,zones[r.zone]]):[]);
  const zoneStyle=r=>zoneAt.get(r.position)?' style="--zone:'+escapeText(zoneAt.get(r.position).color)+'"':'';
  const rows = standings.rows.map(r=>{
    const gd = r.goalsFor-r.goalsAgainst;
    const selected=highlights.includes(r.code)?' class="preview-team"':'';
    const movement=r.change?'<span class="rank-move '+(r.change>0?'up':'down')+'" role="img" aria-label="'+
      (r.change>0?'Up ':'Down ')+Math.abs(r.change)+'">'+(r.change>0?'↑':'↓')+Math.abs(r.change)+'</span>':'';
    let score='';
    if (r.score) {
      const {gf,ga,opponent}=r.score;
      const [tone,label]=gf>ga?['W','Leading']:gf<ga?['L','Trailing']:['D','Drawing'];
      const description=escapeText(label+' '+gf+'–'+ga+' vs '+names.get(opponent));
      score='<span class="live-result '+tone+'" title="'+description+'" aria-label="'+description+'">'+
        tone+' '+gf+'–'+ga+'</span>';
    }
    // A row opens the club's squad, except in a match dialog, where the table is only there to compare two clubs.
    const name=names.get(r.code), open=!highlights.length && name, label=clubLabel(name);
    return '<tr'+selected+(open?' data-squad="'+r.code+'"':'')+zoneStyle(r)+'><td>'+movement+r.position+'</td><td>'+
      (open?'<button type="button" class="club-link" aria-label="'+escapeText(name)+', open squad">'+label+'</button>':label)+score+'</td>'+
      [r.played,r.won,r.drawn,r.lost,r.goalsFor,r.goalsAgainst,gd>0?'+'+gd:gd,r.points].map(n=>'<td>'+n+'</td>').join('')+'</tr>';
  }).join('');
  const count=standings.liveCount,history=standings.history;
  const status=history?'<small>'+(history.approximate?'By kickoff time':'After full time')+'</small>':
    count?'<span class="table-live">Live table</span>':
    '<small>'+(standings.provisional?'Provisional · Awaiting confirmation':
    liveStandings?escapeText(resultsStatus()):'Verified '+clubDate(standings.verified))+'</small>';
  const note=history?'<div class="table-guide">'+historyDate.format(history.time)+' · '+
    (history.approximate?'Final whistle times pending. Includes completed matches with the same or earlier kickoff.':
    history.count+' match'+(history.count===1?'':'es')+' completed by this final whistle.')+'</div>':
    count?'<div class="table-guide">'+count+' match'+(count===1?'':'es')+
    ' in play · Arrows show changes from the last completed standings.</div>':'';
  return '<section class="panel league-table'+(count?' in-play':'')+'"><div class="panel-head"><h2 class="section-name">Matchweek '+standings.matchweek+
    '</h2>'+status+'</div>'+note+
    table(columns.map(([label,title])=>'<abbr title="'+title+'">'+label+'</abbr>'),rows)+
    (zones?.length?'<ul class="table-zones">'+zones.map(z=>'<li style="--zone:'+escapeText(z.color)+'">'+escapeText(z.title)+'</li>').join('')+'</ul>':'')+'</section>';
}

function subMarker(minute, on) {
  if (!minute) return '';
  const label=(on?'Subbed on':'Subbed off')+' at '+escapeText(minute)+' minutes';
  return '<span class="sub-marker '+(on?'sub-on':'sub-off')+'" role="img" aria-label="'+label+'" title="'+label+'">'+
    (on?'→':'←')+' '+escapeText(minute)+'′</span>';
}

// On the pitch, a second goal is a number on the ball. Lists have room for one ball each.
function contributionMarks(p,counted=false) {
  const ball='<svg class="goal-ball" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="white"/>'+
    '<path fill="#202326" d="m12 7 5 3-2 6H9l-2-6zM7 3q5-3 10 0l-5 2zM2 7l3 4-3 4q-2-4 0-8m20 0-3 4 3 4q2-4 0-8M4 19l5-1 2 5q-5-1-7-4m16 0-5-1-2 5q5-1 7-4"/></svg>';
  const boot='<svg class="assist-boot" viewBox="0 0 24 24" aria-hidden="true" fill="white">'+
    '<g transform="rotate(-32 12 12) translate(24 0) scale(-1 1)"><path d="M2 6q0-2 2-1l4 3 4-2 3 4 6 2q2 1 2 4v1H2zM3 18h3v3H3zm6 0h3v3H9zm8 0h3v3h-3z"/>'+
    '<path d="m12 8-2 2m4 0-2 2m4 0-2 2" fill="none" stroke="#202326" stroke-width="1.5"/></g></svg>';
  const marks=[['goal',p.goals,ball],['assist',p.assists,boot]].map(([kind,n,icon])=>{
    if (!n) return '';
    const label=n+' '+kind+(n===1?'':'s');
    return '<span class="player-marks" role="img" title="'+label+'" aria-label="'+label+'">'+
      (counted?'<span class="mark-disc">'+icon+(n>1?'<b>'+n+'</b>':'')+'</span>':('<span class="mark-disc">'+icon+'</span>').repeat(n))+'</span>';
  }).join('');
  return marks?'<span class="contributions">'+marks+'</span>':'';
}

function cardMark(p) {
  return p.card?'<span class="player-card '+(p.card==='Yellow card'?'yellow':p.card==='Red card'?'red':'second')+
    '" role="img" title="'+escapeText(p.card)+'" aria-label="'+escapeText(p.card)+'"></span>':'';
}
function ratingMark(p) {
  return Number.isFinite(p.rating)?'<span class="match-rating '+(p.rating>=7?'high':p.rating<6?'low':'mid')+
    '" aria-label="Rating '+p.rating.toFixed(1)+'">'+p.rating.toFixed(1)+'</span>':p.liveRating?
    '<span class="match-rating waiting" aria-label="Awaiting FotMob rating">–</span>':'';
}
function matchBadges(p) {
  const marks=contributionMarks(p), card=cardMark(p), rating=ratingMark(p);
  return marks || card || rating?'<span class="player-badges">'+marks+card+rating+'</span>':'';
}

function benchList(sheet, showChanges=false) {
  if (!sheet?.bench?.length) return '';
  const items=sheet.bench.map(p=>{
    const id=p.opta || p.id;
    const portrait=/^\d+$/.test(p.fotmob)?'<img alt="" width="32" height="32" loading="lazy" decoding="async" src="https://images.fotmob.com/image_resources/playerimages/'+p.fotmob+'.png" onerror="this.hidden=true">':'';
    return '<li'+(id?' data-player="'+escapeText(id)+'" data-name="'+escapeText(p.name)+'"':'')+'>'+portrait+'<div>'+(showChanges?subMarker(p.subOn,true)+subMarker(p.subOff,false):'')+(id?'<button type="button" class="bench-name">'+escapeText(p.name)+'</button>':'<span>'+escapeText(p.name)+'</span>')+'</div>'+
      (showChanges?matchBadges(p):'')+'</li>';
  }).join('');
  return '<details class="match-bench"><summary>Bench ('+sheet.bench.length+')</summary><ul>'+items+'</ul></details>';
}

// The name a shirt would carry: the surname with its "van der" or "El", and the whole name when it ends in Junior.
function surname(name) {
  const words=name.trim().split(/\s+/), last=words.length-1;
  let from=last;
  while (from>0 && /^(van|von|der|den|de|del|della|da|di|do|dos|du|el|al|le|la|ter|ten|mac|ben|aït|ait)$/i.test(words[from-1])) from--;
  if (/^(j[uú]nior|jr\.?|neto|filho)$/i.test(words[last])) from=Math.min(from,Math.max(0,last-1));
  return words.slice(from).join(' ');
}
// The club feed knows who goes by another name, such as Alisson Becker. Match pages do not say.
let knownNames=new Map(), knownFrom=null;
function shirtName(p) {
  if (knownFrom!==clubFeed) {
    knownFrom=clubFeed;
    knownNames=new Map((clubFeed?.clubs || []).flatMap(c=>c.matches || []).flatMap(m=>m.rows || []).flat().map(q=>[q.id,q.label]));
  }
  return p.label || knownNames.get(p.opta || p.id) || surname(p.name);
}
function lineupPitch(match, showChanges=false) {
  const shirts=match.rows.flat().map(shirtName);
  // Each detail has its own place, so nothing covers a rating: card on the left of the photo, goals and assists on
  // the right, rating below it, then the surname and a line with the number and the minute a player came off.
  function position(p,crowd) {
    const id=p.opta || p.id;
    const [open,close]=id?['button type="button" data-player="'+escapeText(id)+'" data-name="'+escapeText(p.name)+'"','button']:['div','div'];
    const number=escapeText(p.number ?? '–'), photo=lineupPhoto(p);
    // The number shows through if a photo fails to load.
    const label=shirts.filter(s=>s===shirtName(p)).length>1?p.name:shirtName(p), longest=Math.max(...label.split(' ').map(word=>word.length)), room=crowd>4?10:crowd>3?12:16;
    const fit=longest>room?' style="--fit:'+Math.max(.8,room/longest).toFixed(2)+'"':'';
    const minute=showChanges && p.subOff?escapeText(p.subOff):'';
    return '<'+open+' class="pitch-player" title="'+escapeText(p.name)+'"><span class="shirt-num"><span class="token" aria-hidden="true">'+number+
      (photo?'<img alt="" loading="lazy" decoding="async" src="'+photo+'" onerror="this.hidden=true">':'')+'</span>'+
      (showChanges?cardMark(p)+contributionMarks(p,true)+ratingMark(p):'')+'</span>'+
      '<span class="pitch-name"'+fit+'>'+escapeText(label)+'</span><span class="pitch-note">'+number+
      (p.captain?'<b role="img" title="Captain" aria-label="Captain">C</b>':'')+
      (minute?'<em role="img" title="Subbed off at '+minute+' minutes" aria-label="Subbed off at '+minute+' minutes">↓'+minute+'′</em>':'')+'</span></'+close+'>';
  }
  const rows = match.rows.slice().reverse().map((row, index) =>
    '<div class="pitch-row'+(index === match.rows.length-1?' keeper-row':'')+'">'+row.map(p=>position(p,row.length)).join('')+'</div>').join('');
  return '<div class="squad-pitch" role="group" aria-label="'+(showChanges?'Lineup':'Starting eleven')+' in a '+escapeText(match.formation)+' formation">'+
    '<div class="pitch-lines" aria-hidden="true"></div>'+rows+'</div>';
}

// Phones show one team at a time. Wider screens show both, so the switch hides.
function sideSwitch(names,game,side=0) {
  return '<div class="side-switch" role="group" aria-label="Team">'+[game.home,game.away].map((code,i)=>
    '<button type="button" data-side="'+i+'" aria-pressed="'+(i===side)+'">'+clubLabel(names.get(code))+'</button>').join('')+'</div>';
}
function bindSideSwitch(host,view) {
  host.addEventListener('click',event=>{
    const button=event.target.closest('[data-side]');
    if (!button) return;
    view.side=Number(button.dataset.side);
    host.querySelector('.match-sides').dataset.show=view.side;
    for (const b of host.querySelectorAll('[data-side]')) b.setAttribute('aria-pressed',String(b===button));
  });
}

function managerPortrait(manager) {
  const photo = manager.photo;
  let url, credit;
  if (photo?.file && /^https:\/\/(thumb|upload)\.wikimedia\.org\//.test(photo.url)) {
    url = photo.url;
    credit = 'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(photo.file);
  } else if (/^\d+$/.test(photo?.fotmob)) {
    url = 'https://images.fotmob.com/image_resources/playerimages/'+photo.fotmob+'.png';
    credit = 'https://www.fotmob.com/players/'+photo.fotmob;
  } else return '';
  return '<a class="coach-portrait" href="'+escapeText(credit)+'" target="_blank" rel="noopener noreferrer" aria-label="Photo credits for '+escapeText(manager.name)+'" title="View photo source">'+
    '<img decoding="async" loading="lazy" src="'+escapeText(url)+'" width="60" height="60" alt="" onerror="this.parentElement.hidden=true"></a>';
}

function formFor(club) {
  return liveForm.get(club.code) || club.form || [];
}

function fixtureResults(fixtures, feed) {
  if (!Array.isArray(fixtures) || !feed?.fplTeams) return null;
  const games = new Map(), teams = new Map(feed.clubs.map(c=>[c.code, []]));
  for (const f of fixtures) {
    if (!isFinal(f)) continue;
    const home = feed.fplTeams[f.team_h], away = feed.fplTeams[f.team_a];
    const id = String(f.code), scores = [f.team_h_score, f.team_a_score];
    if (!teams.has(home) || !teams.has(away) || home === away || !Number.isSafeInteger(f.code) || games.has(id) ||
        !scores.every(n=>Number.isSafeInteger(n) && n>=0) || typeof f.kickoff_time !== 'string' ||
        !Number.isFinite(Date.parse(f.kickoff_time)) ||
        f.kickoff_time < seasonConfig.firstMonth || f.kickoff_time >= seasonConfig.endMonth) return null;
    const game = {id, date:f.kickoff_time.slice(0,10), home, away, scores};
    games.set(id,game);
    teams.get(home).push(game);
    teams.get(away).push(game);
  }
  for (const club of feed.clubs) {
    const rows = teams.get(club.code);
    if (!rows.length || [...(club.form || []), ...formFor(club)].some(m=>{
      const game = games.get(m.id);
      return !game || game.home !== m.home || game.away !== m.away;
    })) return null;
    rows.sort((a,b)=>b.date.localeCompare(a.date));
    teams.set(club.code,rows.slice(0,5));
  }
  return teams;
}

function resultsStatus() {
  if (!resultsChecked) return 'Latest first';
  const date = new Date(resultsChecked);
  const today = date.toDateString() === new Date().toDateString();
  return 'Checked '+(today ? date.toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) :
    date.toLocaleDateString([], {day:'numeric',month:'short'}));
}

function scheduleResults(delay) {
  clearTimeout(resultsTimer);
  resultsTimer = setTimeout(()=>checkResults(true),delay);
}

function receiveResults(request, fixtures, extra={}) {
  if (request !== resultsRequest || !request) return;
  if (embedded) updateFixtures(fixtures);
  const teams = fixtureResults(fixtures, clubFeed);
  if (!teams) return;
  const club = clubFeed.clubs.find(c=>c.code===selectedClub);
  const changed = club && JSON.stringify(formFor(club)) !== JSON.stringify(teams.get(club.code));
  liveForm = teams;
  resultsChecked = Date.now();
  const active = fixtures.some(f=>f && !f.finished && !f.finished_provisional &&
    (f.started || Math.abs(Date.parse(f.kickoff_time)-resultsChecked)<3*3600000));
  const finals = fixtures.filter(isFinal);
  const tableUpdate = finalTable(finals,liveStandings?{...clubFeed,standings:liveStandings}:clubFeed,extra.table);
  if (tableUpdate && (!liveStandings || tableUpdate.rows.every(r=>r.played>=liveStandings.rows.find(s=>s.code===r.code).played))) {
    liveStandings = tableUpdate;
    if ((embedded ? embeddedView : location.hash)==='#table') renderLeagueTable();
    if (onFixturePage()) drawSideTable();
    if (openGame?.tab==='table') paintMatch();
  }
  refreshTotals(finals, extra.roster, extra.week);
  if (openPreview) paintPreview();
  const recent = finals.some(f=>Math.abs(resultsChecked-Date.parse(f.kickoff_time))<3*3600000);
  if (!active && !recent && !openPreview) scheduleResults(300000);
  if (location.hostname === 'appassets.androidplatform.net') {
    const saved = finals.map(
      ({id,event,code,kickoff_time,team_h,team_a,team_h_score,team_a_score,started,minutes,finished,finished_provisional})=>
        ({id,event,code,kickoff_time,team_h,team_a,team_h_score,team_a_score,started,minutes,finished,finished_provisional}));
    try { localStorage.setItem(resultsCache(), JSON.stringify({checked:resultsChecked, finals:saved,
      table:extra.table, published, updates:[...livePlayers]})); } catch {}
  }
  if ((embedded ? embeddedView : location.hash) !== '#clubs') return;
  if (changed) renderClubs();
  else if ($('resultsChecked')) $('resultsChecked').textContent = resultsStatus();
}

let fixtureRequestStarted=0;
async function checkResults(force=false) {
  if (document.hidden || !clubFeed) {
    clearTimeout(resultsTimer);
    resultsTimer = null;
    return;
  }
  const request = Date.now();
  if (!force && resultsTimer !== null) return;
  // Multiple views can request the initial schedule in the same frame.
  if (fixtureRequestStarted && request-fixtureRequestStarted<10000) return;
  resultsRequest = request;
  scheduleResults(30000);
  if (!atHome()) {
    const source=league;
    fixtureRequestStarted=request;
    const page=await livePage('league/'+source.fotmob).catch(()=>null);
    if (fixtureRequestStarted===request) fixtureRequestStarted=0;
    if (source!==league || request!==resultsRequest) return;
    const listed=pageFixtures(page);
    if (!listed) return;
    const fixtures=applyLatestScores(listed);
    if (!embedded) updateFixtures(fixtures);
    receiveResults(request,fixtures,{table:pageTable(page,fixtures)});
  } else if (embedded) {
    window.parent.postMessage({type:'touchline-check-results', request, matches:modelMatches}, '*');
  } else if (android || pagesHost) {
    const read = path=>fetch('/live/'+path,{cache:'no-store'}).then(r=>r.ok?r.json():null).catch(()=>null);
    fixtureRequestStarted=request;
    const fixtures = await read('fixtures');
    if (fixtureRequestStarted===request) fixtureRequestStarted=0;
    if (!Array.isArray(fixtures) || request!==resultsRequest) return;
    updateFixtures(fixtures);
    const finals = fixtures.filter(isFinal).sort((a,b)=>b.kickoff_time.localeCompare(a.kickoff_time));
    const pending = finals.length>modelMatches;
    const [table,roster,week] = await Promise.all([read('table'),pending && read('players'),
      pending && read('week/'+finals[0].event)]);
    receiveResults(request,fixtures,{table,roster,week});
  }
}

function recentResults(club, names) {
  const cards = formFor(club).map(m=>{
    const home = m.home===club.code, [h,a] = m.scores;
    const diff = home?h-a:a-h;
    const result = diff===0?'D':diff>0?'W':'L';
    const opponent = names.get(home?m.away:m.home);
    return '<button class="result-fixture" data-match="'+escapeText(m.id)+'"><span class="result-score"><b class="outcome '+result+'">'+result+'</b>'+
      (home?h:a)+' – '+(home?a:h)+'</span>'+clubLabel(opponent)+'<small>'+(home?'Home':'Away')+' · '+clubDate(m.date)+'</small></button>';
  }).join('');
  return '<section class="panel recent-results"><div class="panel-head"><h2 class="section-name">Last five league matches</h2><small id="resultsChecked">'+escapeText(resultsStatus())+'</small></div>'+
    (cards?'<div class="form-strip">'+cards+'</div>':'<p class="source-line">Results unavailable.</p>')+'</section>';
}


function renderClubs() {
  if (!clubFeed) {
    content.innerHTML=clubsWaiting('squad','Loading club squads…');
    return;
  }
  const club = clubFeed.clubs.find(c=>c.code===selectedClub) || clubFeed.clubs[0];
  const names=new Map(clubFeed.clubs.map(c=>[c.code,c.name]));
  content.innerHTML=clubPage(club,names);
  $('clubPick').onchange=e=>{
    selectedClub=Number(e.target.value);
    selectedMatch='';
    renderClubs();
    revealPanel(content);
    $('clubPick').focus();
  };
  $('fixturePick').onchange=e=>{
    const next=club.matches.find(m=>m.id===e.target.value);
    if (!next) return;
    selectedMatch=next.id;
    const side=clubFeed.matchReports?.[next.id]?.[next.home?'home':'away'];
    content.querySelector('.formation').textContent=next.formation;
    $('squadLineup').innerHTML=lineupPitch(next)+benchList(side);
    revealPanel(content.querySelector('.squad-pitch'));
    $('fixturePick').focus();
  };
  content.querySelectorAll('[data-match]').forEach(b=>b.onclick=()=>showMatch(formFor(club).find(m=>m.id===b.dataset.match),names));
  checkResults();
}
function clubPage(club,names) {
  const match = club.matches.find(m=>m.id===selectedMatch) || club.matches[0];
  const reportSide=clubFeed.matchReports?.[match.id]?.[match.home?'home':'away'];

  const fixtureName = m => (m.home?'Home vs ':'Away vs ')+m.opponent+' · '+clubDate(m.date);
  const injuries = club.medical.players.slice().sort((a,b)=>a.status.localeCompare(b.status)*-1 || a.name.localeCompare(b.name));
  const medicalRows = injuries.map(p=>'<li><div><strong>'+escapeText(p.name)+'</strong><span class="availability-tag '+(p.status==='Out'?'out':'doubt')+'">'+p.status+'</span></div><p>'+escapeText(p.note)+'</p>'+
    (p.reported?'<small>Reported '+clubDate(p.reported)+'</small>':'')+'</li>').join('');
  const groups = new Map();
  for (const p of club.squad.players) {
    if (!groups.has(p.position)) groups.set(p.position, []);
    groups.get(p.position).push(p);
  }
  const roleTitles = {Goalkeeper:'Goalkeepers', Defender:'Defenders', Midfielder:'Midfielders', Forward:'Forwards'};
  const roster = Array.from(groups, ([pos, members])=>'<div class="squad-group"><h3>'+escapeText(roleTitles[pos] || pos)+'</h3><ul>'+
    members.map(p=>'<li><span>'+escapeText(p.number ?? '–')+'</span>'+escapeText(p.name)+'</li>').join('')+'</ul></div>').join('');
  return '<section class="club-strip panel"><div class="club-id">'+largeClubLabel(club.name)+'</div><label>Club'+
    picker('clubPick','Club',clubFeed.clubs.map(c=>[c.code,c.name]),club.code)+'</label></section>'+
    recentResults(club,names)+'<div class="team-grid"><section class="panel match-panel"><div class="panel-head"><h2 class="section-name">Starting XI</h2><span class="formation">'+escapeText(match.formation)+'</span></div>'+
    '<label class="fixture-pick">Recent league match'+picker('fixturePick','Recent league match',club.matches.map(m=>[m.id,fixtureName(m)]),match.id)+'</label>'+
    '<div id="squadLineup">'+lineupPitch(match)+benchList(reportSide)+'</div></section><div class="team-news"><section class="panel coach-card">'+managerPortrait(club.manager)+'<div><h2>Manager</h2><strong>'+escapeText(club.manager.name)+'</strong><small>Personnel list · Verified '+clubDate(club.manager.verified)+'</small></div></section>'+
    '<section class="panel injury-card"><div class="panel-head"><h2 class="section-name">Injuries &amp; fitness</h2><span class="count">'+injuries.length+'</span></div>'+
    '<p class="source-line">'+(atHome()?'FPL':'FotMob')+' availability · Verified '+clubDate(club.medical.verified)+'</p>'+
    (injuries.length?'<ul>'+medicalRows+'</ul>':'<p class="no-injuries">No injured or doubtful players listed for this club.</p>')+'</section></div></div>'+
    '<section class="panel members-panel"><div class="panel-head"><h2 class="section-name">Current squad</h2><span class="count">'+club.squad.players.length+'</span></div>'+
    '<p class="source-line">'+escapeText(league.name)+' squad list · Verified '+clubDate(club.squad.verified)+'</p><div class="roster-groups">'+roster+'</div></section>';
}

// The bundled feed shows first, then any newer one saved on this phone, then the latest published one.
let clubsChecked=0;
async function loadClubs() {
  const inline = atHome() && document.getElementById('clubSnapshot');
  try {
    acceptClubs(inline?JSON.parse(inline.textContent):await (await fetch(leagueFeed('clubs-v1.json').bundled)).json());
  } catch { /* Try cache and network if the bundle is unavailable. */ }
  if (location.hostname === 'appassets.androidplatform.net') {
    try { acceptClubs(JSON.parse(localStorage.getItem(clubCache()))); } catch { /* Storage may be unavailable. */ }
    try {
      const saved = JSON.parse(localStorage.getItem(resultsCache()));
      if (saved?.checked > Date.parse(clubFeed.published)) {
        const teams = fixtureResults(saved.finals, clubFeed);
        if (!teams) throw new Error('Invalid cached results');
        liveForm = teams;
        resultsChecked = saved.checked;
        if (saved.finals.every(f=>Number.isInteger(f.event))) {
          liveStandings = finalTable(saved.finals,clubFeed,saved.table);
          if (location.hash==='#table') renderLeagueTable();
          if (atHome() && saved.published===published && saved.finals.length>modelMatches && Array.isArray(saved.updates)) {
            latestMatches = saved.finals.length;
            livePlayers = new Map(saved.updates);
            displayPlayers();
          }
        }
        if (location.hash==='#clubs') renderClubs();
      }
    } catch { /* Use the bundled results. */ }
  }
}

async function refreshClubFeed(force=false) {
  if (document.hidden || (!force && Date.now()-clubsChecked < 5*60*1000)) return;
  clubsChecked=Date.now();
  const source=league, controller=new AbortController();
  const timer=setTimeout(()=>controller.abort(),20000);
  try {
    const response=await fetch(leagueFeed('clubs-v1.json').remote,{cache:'no-cache',credentials:'omit',signal:controller.signal});
    if (response.ok) {
      const raw=await response.text();
      // One league's feed fits in the phone's storage. The others start from the copy in the app.
      if (source===league && acceptClubs(JSON.parse(raw)) && android && atHome()) localStorage.setItem(clubCache(),raw);
    }
  } catch { /* Keep the last verified feed when offline. */ }
  finally { clearTimeout(timer); }
  if (source!==league) return;
  clubsFailed=!clubFeed;
  if (!clubsFailed || !['#clubs','#fixtures','#table'].includes(currentView())) return;
  $('nextMatch').replaceChildren();
  render();
}

async function startClubUpdates() {
  bindMatchUpdates();
  bindLiveAlerts();
  setTimeout(()=>{
    fixtureWaiting=false;
    if (onFixturePage() && !fixtureChecked) drawSchedule();
  },20000);
  window.addEventListener('offline',()=>{
    fixtureValidUntil=0;
    $('liveCount').hidden=true;
    if (onFixturePage()) drawSchedule();
    refreshVisibleTable();
  });
  if (embedded) window.addEventListener('message', event=>{
    if (event.source !== window.parent) return;
    if (event.data?.type === 'touchline-page') receivePage(event.data);
    if (event.data?.type !== 'touchline-results') return;
    if (!atHome()) return;
    if (event.data.request) receiveResults(event.data.request,event.data.fixtures,event.data);
    else checkResults(true);
  });
  await loadClubs();
  document.addEventListener('visibilitychange',()=>checkResults(true));
  window.addEventListener('online',()=>checkResults(true));
  checkResults();
  refreshClubFeed();
  document.addEventListener('visibilitychange',()=>refreshClubFeed());
  window.addEventListener('online',()=>refreshClubFeed(true));
  setInterval(refreshClubFeed,15*60*1000);
}
