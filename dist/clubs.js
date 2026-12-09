let clubFeed = null;
let selectedClub = 3;
let selectedMatch = '';
const clubCache = 'touchline-current-squads-2026-27-v1';
const clubRemote = 'https://raw.githubusercontent.com/agrimmodgil01/premier-league-scouting-tool/main/dist/clubs-v1.json';
const clubDate = date => new Intl.DateTimeFormat('en-GB', {day:'numeric', month:'short', year:'numeric', timeZone:'UTC'}).format(new Date(date));

function validClubs(data) {
  const dated = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d));
  const named = p => p && typeof p.name === 'string' && p.name.trim().length > 0;
  return data?.schema === 1 && data.season === '2026/27' && Number.isFinite(Date.parse(data.published)) &&
    Array.isArray(data.clubs) && data.clubs.length === 20 && new Set(data.clubs.map(c=>c?.code)).size === 20 &&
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
  if (!validClubs(data) || clubFeed && Date.parse(clubFeed.published) >= Date.parse(data.published)) return false;
  const standings = data.standings;
  if (standings) {
    const keys = ['position','played','won','drawn','lost','goalsFor','goalsAgainst','points'];
    const codes = new Set(data.clubs.map(c=>c.code));
    if (!Number.isInteger(standings.matchweek) || !Number.isFinite(Date.parse(standings.verified)) ||
        !Array.isArray(standings.rows) || standings.rows.length !== codes.size ||
        !standings.rows.every(r=>r && codes.delete(r.code) && keys.every(k=>Number.isInteger(r[k])))) return false;
  } else if (clubFeed?.standings) return false;
  clubFeed = data;
  const view = embedded ? embeddedView : location.hash;
  if (view === '#clubs') renderClubs();
  if (view === '#table') renderLeagueTable();
  return true;
}

function renderLeagueTable() {
  const standings = clubFeed?.standings;
  if (!standings) {
    content.innerHTML='<p class="empty">Standings are unavailable. Reconnect to load the latest table.</p>';
    return;
  }
  const names = new Map(clubFeed.clubs.map(c=>[c.code,c.name]));
  const columns = [['Pos','Position'],['Club','Club'],['P','Played'],['W','Won'],['D','Drawn'],['L','Lost'],
    ['GF','Goals for'],['GA','Goals against'],['GD','Goal difference'],['Pts','Points']];
  const rows = standings.rows.map(r=>{
    const gd = r.goalsFor-r.goalsAgainst;
    return '<tr><td>'+r.position+'</td><td>'+clubLabel(names.get(r.code))+'</td>'+
      [r.played,r.won,r.drawn,r.lost,r.goalsFor,r.goalsAgainst,gd>0?'+'+gd:gd,r.points].map(n=>'<td>'+n+'</td>').join('')+'</tr>';
  }).join('');
  content.innerHTML='<section class="panel league-table"><div class="panel-head"><h2 class="section-name">Matchweek '+standings.matchweek+
    '</h2><small>Verified '+clubDate(standings.verified)+'</small></div>'+
    table(columns.map(([label,title])=>'<abbr title="'+title+'">'+label+'</abbr>'),rows)+'</section>';
}

function subMarker(minute, on) {
  if (!minute) return '';
  const label=(on?'Subbed on':'Subbed off')+' at '+escapeText(minute)+' minutes';
  return '<span class="sub-marker '+(on?'sub-on':'sub-off')+'" role="img" aria-label="'+label+'" title="'+label+'">'+
    (on?'→':'←')+' '+escapeText(minute)+'′</span>';
}

function benchList(sheet) {
  if (!sheet?.bench?.length) return '';
  const items=sheet.bench.map(p=>{
    const portrait=/^\d+$/.test(p.fotmob)?'<img alt="" width="32" height="32" loading="lazy" src="https://images.fotmob.com/image_resources/playerimages/'+p.fotmob+'.png" onerror="this.hidden=true">':'';
    return '<li>'+portrait+'<div>'+subMarker(p.subOn,true)+subMarker(p.subOff,false)+'<span>'+escapeText(p.name)+'</span></div></li>';
  }).join('');
  return '<details class="match-bench"><summary>Bench ('+sheet.bench.length+')</summary><ul>'+items+'</ul></details>';
}

function lineupPitch(match, substitutions) {
  const rows = match.rows.slice().reverse().map((row, index) =>
    '<div class="pitch-row'+(index === match.rows.length-1?' keeper-row':'')+'">'+row.map(p=>
      '<div class="pitch-player" title="'+escapeText(p.name)+'"><span class="shirt-num">'+subMarker(p.subOff ?? substitutions?.get(p.id),false)+escapeText(p.number ?? '–')+
      (p.captain?'<small aria-label="Captain">C</small>':'')+'</span><span class="pitch-name">'+escapeText(p.label || p.name)+'</span>'+
      (Number.isFinite(p.rating)?'<span class="match-rating">'+p.rating.toFixed(1)+'</span>':'')+'</div>'
    ).join('')+'</div>').join('');
  return '<div class="squad-pitch" role="group" aria-label="Starting eleven in a '+escapeText(match.formation)+' formation">'+
    '<div class="pitch-lines" aria-hidden="true"><i></i><i></i></div>'+rows+'</div>';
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
    '<img src="'+escapeText(url)+'" width="60" height="60" alt="" onerror="this.parentElement.hidden=true"></a>';
}

function recentResults(club, names) {
  const cards = (club.form || []).map(m=>{
    const home = m.home===club.code, [h,a] = m.scores;
    const diff = home?h-a:a-h;
    const result = diff===0?'D':diff>0?'W':'L';
    const opponent = names.get(home?m.away:m.home);
    return '<button class="result-fixture" data-match="'+escapeText(m.id)+'"><span class="result-score"><b class="outcome '+result+'">'+result+'</b>'+
      (home?h:a)+' – '+(home?a:h)+'</span>'+clubLabel(opponent)+'<small>'+(home?'Home':'Away')+' · '+clubDate(m.date)+'</small></button>';
  }).join('');
  return '<section class="panel recent-results"><div class="panel-head"><h2 class="section-name">Last five league matches</h2><small>Latest first</small></div>'+
    (cards?'<div class="form-strip">'+cards+'</div>':'<p class="source-line">Results unavailable.</p>')+'</section>';
}

function showMatch(m, names) {
  const home=names.get(m.home), away=names.get(m.away);
  const report=clubFeed.matchReports?.[m.id];
  function side(code, sheet) {
    const name=names.get(code);
    if (!sheet) sheet=clubFeed.clubs.find(c=>c.code===code)?.matches.find(game=>game.id===m.id);
    if (!sheet) return '<section><h3>'+clubLabel(name)+'</h3><p>Lineup unavailable.</p></section>';
    return '<section><h3>'+clubLabel(name)+' <small>'+escapeText(sheet.formation)+'</small></h3>'+lineupPitch(sheet)+
      benchList(sheet)+'</section>';
  }
  const stats=Object.entries(report?.stats || {}).map(([k,v])=>'<tr><td>'+escapeText(v[0]??'—')+'</td><td>'+escapeText(k)+'</td><td>'+escapeText(v[1]??'—')+'</td></tr>').join('');
  const minuteKey=e=>{const [minute,added=0]=String(e.time).split('+').map(Number);return minute*100+added;};
  const events=(report?.events || []).slice().sort((a,b)=>minuteKey(a)-minuteKey(b)).map(e=>'<li><b>'+escapeText(e.time)+'′</b><div><strong>'+escapeText(e.kind)+'</strong> · '+
    escapeText(e.home===true?home:e.home===false?away:'')+'<br>'+escapeText(e.detail)+'</div></li>').join('');
  openDialog(home+' '+m.scores.join(' – ')+' '+away,'<div class="match-detail"><p class="source-line">Full time · Premier League · '+clubDate(m.date)+'</p>'+
    '<div class="match-sides">'+side(m.home,report?.home)+side(m.away,report?.away)+'</div>'+
    (report?'<p class="source-line"><a href="https://www.fotmob.com/match/'+encodeURIComponent(report.source)+'" target="_blank" rel="noopener">FotMob match ratings</a> · Unrated or unreported figures appear as —.</p>'+
      '<h3>Match timeline</h3>'+(events?'<ol class="event-list">'+events+'</ol>':'<p>No events reported.</p>')+
      '<h3>Team statistics</h3>'+table([escapeText(home),'Statistic',escapeText(away)],stats):'<p>Ratings, events and match statistics are awaiting a published report.</p>')+'</div>');
  $('dialog').scrollTop=0;
}

function renderClubs() {
  if (!clubFeed) {
    content.innerHTML='<p class="empty">Loading club squads…</p>';
    return;
  }
  const club = clubFeed.clubs.find(c=>c.code===selectedClub) || clubFeed.clubs[0];
  const names=new Map(clubFeed.clubs.map(c=>[c.code,c.name]));
  const match = club.matches.find(m=>m.id===selectedMatch) || club.matches[0];
  const reportSide=clubFeed.matchReports?.[match.id]?.[match.home?'home':'away'];
  const substitutions=new Map(reportSide?.rows.flat().map(p=>[p.opta,p.subOff]));
  const options = (items, current) => items.map(([id, name])=>
    '<option value="'+escapeText(id)+'"'+(id===current?' selected':'')+'>'+escapeText(name)+'</option>').join('');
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
  content.innerHTML='<section class="club-strip panel"><div class="club-id">'+clubLabel(club.name)+'</div><label>Club<select id="clubPick">'+
    options(clubFeed.clubs.map(c=>[c.code,c.name]),club.code)+'</select></label></section>'+
    recentResults(club,names)+'<div class="team-grid"><section class="panel match-panel"><div class="panel-head"><h2 class="section-name">Starting XI</h2><span class="formation">'+escapeText(match.formation)+'</span></div>'+
    '<label class="fixture-pick">Recent league match<select id="fixturePick">'+options(club.matches.map(m=>[m.id,fixtureName(m)]),match.id)+'</select></label>'+
    lineupPitch(match,substitutions)+benchList(reportSide)+'</section><div class="team-news"><section class="panel coach-card">'+managerPortrait(club.manager)+'<div><h2>Manager</h2><strong>'+escapeText(club.manager.name)+'</strong><small>Personnel list · Verified '+clubDate(club.manager.verified)+'</small></div></section>'+
    '<section class="panel injury-card"><div class="panel-head"><h2 class="section-name">Injuries &amp; fitness</h2><span class="count">'+injuries.length+'</span></div>'+
    '<p class="source-line">FPL availability · Verified '+clubDate(club.medical.verified)+'</p>'+
    (injuries.length?'<ul>'+medicalRows+'</ul>':'<p class="no-injuries">FPL lists no injured or doubtful players for this club.</p>')+'</section></div></div>'+
    '<section class="panel members-panel"><div class="panel-head"><h2 class="section-name">Current squad</h2><span class="count">'+club.squad.players.length+'</span></div>'+
    '<p class="source-line">Premier League squad list · Verified '+clubDate(club.squad.verified)+'</p><div class="roster-groups">'+roster+'</div></section>';
  $('clubPick').onchange=e=>{selectedClub=Number(e.target.value);selectedMatch='';renderClubs();$('clubPick').focus();};
  $('fixturePick').onchange=e=>{selectedMatch=e.target.value;renderClubs();$('fixturePick').focus();};
  content.querySelectorAll('[data-match]').forEach(b=>b.onclick=()=>showMatch(club.form.find(m=>m.id===b.dataset.match),names));
}

async function startClubUpdates() {
  const inline = document.getElementById('clubSnapshot');
  const mobile = location.hostname === 'appassets.androidplatform.net';
  try {
    if (inline) acceptClubs(JSON.parse(inline.textContent));
    else acceptClubs(await (await fetch('clubs-v1.json')).json());
  } catch { /* Try cache and network if the bundle is unavailable. */ }
  if (mobile) {
    try { acceptClubs(JSON.parse(localStorage.getItem(clubCache))); } catch { /* Storage may be unavailable. */ }
  }
  let checked = 0;
  async function refreshClubFeed(force=false) {
    if (document.hidden || (!force && Date.now()-checked < 5*60*1000)) return;
    checked=Date.now();
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),20000);
    try {
      const response=await fetch(clubRemote,{cache:'no-cache',credentials:'omit',signal:controller.signal});
      if (response.ok) {
        const raw=await response.text();
        if (acceptClubs(JSON.parse(raw)) && mobile) localStorage.setItem(clubCache,raw);
      }
    } catch { /* Keep the last verified feed when offline. */ }
    finally { clearTimeout(timer); }
    if (!clubFeed && (embedded ? embeddedView : location.hash)==='#clubs') content.innerHTML='<p class="empty">Club data is unavailable. Reconnect to load squads.</p>';
  }
  refreshClubFeed();
  document.addEventListener('visibilitychange',()=>refreshClubFeed());
  window.addEventListener('online',()=>refreshClubFeed(true));
  setInterval(refreshClubFeed,15*60*1000);
}
