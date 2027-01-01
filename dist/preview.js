let openPreview=null;
let leagueSince=''; // First season of the past meetings loaded for a league outside England.
const previewTabs=['Preview','H2H','Table','Lineup'];

function headToHead(home,away,finished) {
  const key=Math.min(home,away)+'-'+Math.max(home,away);
  const meetings=(leagueHistory[key] || []).map(([date,h,a,x,y])=>({date,home:h,away:a,scores:[x,y]}));
  for (const game of finished) {
    if ((game.home===home && game.away===away) || (game.home===away && game.away===home)) meetings.push(game);
  }
  meetings.sort((a,b)=>b.date.localeCompare(a.date));
  const counts=[0,0,0];
  for (const g of meetings) {
    const diff=(g.scores[0]-g.scores[1])*(g.home===home?1:-1);
    counts[diff===0?1:diff>0?0:2]++;
  }
  return {meetings,counts};
}

function kickoffCountdown(time,now) {
  if (!Number.isFinite(time)) return '';
  const total=Math.ceil((time-now)/1000);
  if (total<=0) return 'Kickoff due';
  const digits=n=>String(Math.floor(n)).padStart(2,'0');
  const days=Math.floor(total/86400);
  return (days?days+'d ':'')+digits(total/3600%24)+':'+digits(total/60%60)+':'+digits(total%60);
}

function tickKickoff(p) {
  if (p.clockTimer) clearTimeout(p.clockTimer);
  if (openPreview!==p || document.hidden) return;
  const clock=$('kickoffCountdown');
  if (!clock) return;
  const now=Date.now(), time=p.game.time;
  clock.textContent=kickoffCountdown(time,now);
  if (time>now) {
    p.clockTimer=setTimeout(()=>tickKickoff(p),((time-now-1)%1000)+11);
  } else if (Number.isFinite(time) && p.kickoffChecked!==time) {
    p.kickoffChecked=time;
    checkResults(true);
  }
}

const previewDay=new Intl.DateTimeFormat('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'});
const previewZone=new Intl.DateTimeFormat('en-GB',{timeZoneName:'short'});
function matchRank(standings,code) {
  const row=standings?.rows.find(r=>r.code===code);
  return row?'<small class="preview-rank">#'+row.position+' · '+row.points+' pts</small>':'';
}

function previewHeader(game,names,standings) {
  const dated=Number.isFinite(game.time);
  const when=dated?new Date(game.time):null;
  const day=dated?previewDay.format(when):'Date to be confirmed';
  const zone=dated?previewZone.formatToParts(when)
    .find(p=>p.type==='timeZoneName')?.value:'';
  const team=code=>'<div class="score-team">'+largeClubLabel(names.get(code))+matchRank(standings,code)+'</div>';
  return '<div class="preview-date">'+escapeText(day)+(dated && game.provisional?' · Provisional':'')+'</div>'+
    '<div class="match-scoreboard">'+team(game.home)+'<div><b>'+(dated?fixtureTime.format(when):'TBC')+
    '</b><small>'+escapeText(zone || 'Kickoff')+'</small>'+
    (dated?'<span role="timer" aria-label="Time to kickoff" id="kickoffCountdown"></span>':'')+
    '</div>'+team(game.away)+'</div>';
}

// This season's match capacities from https://www.premierleague.com/en/news/4725666
// Club code -> seats and approximate centre of the stadium, in decimal degrees.
const venueData={
  3: [60704,51.555,-0.108],  // Emirates Stadium
  7: [36887,52.509,-1.885],  // Villa Park (North Stand closed)
  91:[12357,50.735,-1.839],  // Vitality Stadium
  94:[17250,51.490,-0.289],  // Gtech Community Stadium
  36:[32176,50.862,-0.083],  // American Express Stadium
  8: [40044,51.481,-0.191],  // Stamford Bridge
  9: [32609,52.448,-1.496],  // Coventry Building Society Arena
  31:[25194,51.398,-0.085],  // Selhurst Park
  11:[52769,53.425,-3.003],  // Hill Dickinson Stadium
  54:[28107,51.475,-0.222],  // Craven Cottage
  88:[24983,53.746,-0.368],  // MKM Stadium
  40:[30294,52.055, 1.145],  // Portman Road
  2: [37633,53.778,-1.572],  // Elland Road
  14:[61276,53.431,-2.961],  // Anfield
  43:[61038,53.483,-2.200],  // Etihad Stadium
  1: [74158,53.463,-2.291],  // Old Trafford
  4: [52729,54.975,-1.622],  // St James' Park
  17:[31212,52.940,-1.133],  // City Ground
  56:[48095,54.915,-1.388],  // Stadium of Light
  6: [62850,51.604,-0.066]   // Tottenham Hotspur Stadium
};
const forecastCache=new Map();

function stadiumFor(home,ground) {
  if (!atHome()) {
    const place=clubFeed.clubs.find(c=>c.code===home)?.ground;
    return place?.capacity && place.location?[place.capacity,...place.location]:undefined;
  }
  if (!ground) return venueData[home];
  const key=s=>s.split(',')[0].toLowerCase().replace(/^the\s+/,'').replace(/[^a-z0-9]/g,'');
  const name=key(ground);
  return venueData[teamThemes.find(t=>key(t.ground)===name)?.code];
}

function kickoffConditions(data,time) {
  // Use absolute timestamps so UK summer time and the viewer's time zone cannot
  // shift the forecast to a different day. Never substitute current weather.
  const rows=data?.minutely_15;
  const i=rows?.time?.indexOf(Math.round(time/900000)*900) ?? -1;
  const temp=rows?.temperature_2m?.[i], code=rows?.weather_code?.[i];
  if (i<0 || !Number.isFinite(temp) || !Number.isInteger(code)) return null;
  let label,icon='cloud';
  if (code===0 || code===1) {
    const day=rows.is_day?.[i]===1;
    label=code===1?'Mostly clear':day?'Sunny':'Clear';
    icon=day?'sun':'moon';
  } else if (code===2) label='Partly cloudy';
  else if (code===3) label='Overcast';
  else if ([45,48].includes(code)) {label='Fog';icon='fog';}
  else if ([51,53,55,56,57].includes(code)) {label=code>=56?'Icy drizzle':'Drizzle';icon='rain';}
  else if ([61,63,65,66,67,80,81,82].includes(code)) {
    label=code>=80?'Showers':code>=66?'Freezing rain':code===65?'Heavy rain':code===61?'Light rain':'Rain';
    icon='rain';
  } else if ([71,73,75,77,85,86].includes(code)) {label='Snow';icon='snow';}
  else if ([95,96,99].includes(code)) {label='Thunderstorm';icon='storm';}
  else return null;
  return {label,icon,temp:Math.round(temp)};
}

function forecastWindow(time,now) {
  if (!Number.isFinite(time)) return 'Kickoff TBC';
  const days=Math.floor(time/86400000)-Math.floor(now/86400000);
  if (days<0) return 'Forecast unavailable';
  if (days>=16) return 'Closer to matchday';
  return '';
}

function forecastFor(p,stadium) {
  const {time}=p.game, now=Date.now();
  const message=forecastWindow(time,now);
  const key=stadium && !message ? stadium.join(',')+':'+time : '';
  if (p.weather?.key!==key) {
    p.weather?.controller.abort();
    p.weather=null;
  }
  if (!key) return {message:message || 'Venue unconfirmed'};
  const cached=forecastCache.get(key);
  if (cached?.expires>now) return cached;
  if (!p.weather && !document.hidden && navigator.onLine!==false) {
    const request=p.weather={key,controller:new AbortController()};
    loadForecast(p,request,stadium,time);
  }
  if (cached?.temp!=null && now-cached.expires<15*60000) return cached;
  return {message:p.weather?'Checking weather…':'Forecast unavailable'};
}

async function loadForecast(p,request,stadium,time) {
  const [,lat,lon]=stadium, day=new Date(time).toISOString().slice(0,10);
  const url='https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lon+
    '&minutely_15=temperature_2m,weather_code,is_day&timeformat=unixtime&timezone=GMT&start_date='+day+'&end_date='+day;
  const timeout=setTimeout(()=>request.controller.abort(),9000);
  let value;
  try {
    const response=await fetch(url,{credentials:'omit',signal:request.controller.signal});
    if (response.ok) value=kickoffConditions(await response.json(),time);
  } catch { /* The stadium link and capacity stay available offline. */ }
  finally { clearTimeout(timeout); }
  if (openPreview!==p || p.weather!==request) return;
  p.weather=null;
  forecastCache.set(request.key,{...(value || {message:'Forecast unavailable'}),expires:Date.now()+(value?15:2)*60000});
  if (p.tab===0) paintPreview();
}

function venueFacts(p) {
  const stadium=p.stadium || stadiumFor(p.game.home,p.ground);
  const weather=forecastFor(p,stadium);
  if (!stadium) return '<small>Capacity and forecast unavailable for this venue</small>';
  const cloud='<path d="M6 17a4 4 0 0 1-.7-7.94A6.5 6.5 0 0 1 18 10a3.5 3.5 0 1 1 .5 7Z"/>';
  const marks={
    seats:'<circle cx="9" cy="7" r="3.5"/><path d="M2 20v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M16 4a3.5 3.5 0 0 1 0 7m2 3q4 1 4 5v1"/>',
    sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
    moon:'<path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>',
    cloud, rain:cloud+'<path d="M8 20l-1 2m6-2-1 2m6-2-1 2"/>',
    storm:cloud+'<path d="M13 12l-3 6h4l-2 4"/>',fog:cloud+'<path d="M4 20h16M8 23h9"/>',
    snow:'<path d="M12 2v20M3 7l18 10M3 17 21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4m13 7-4 1 1 4M7 18l1-4-4-1m13-7-1 4 4 1"/>'
  };
  const symbol=kind=>'<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+marks[kind]+'</svg>';
  const condition=weather.message || symbol(weather.icon)+'<b>'+weather.temp+'°C</b> '+weather.label;
  return '<div class="venue-facts"><div><small>Capacity</small><span>'+symbol('seats')+'<b>'+
    stadium[0].toLocaleString('en-GB')+'</b></span></div><div><small>Kickoff weather</small><span aria-live="polite">'+
    condition+'</span></div></div>'+(weather.message?'':'<div class="forecast-credit">Weather by '+
    '<a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> · '+
    '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></div>');
}

function kickoffCalendar({game,names,ground}) {
  const home=names.get(game.home), away=names.get(game.away);
  if (!home || !away || !Number.isSafeInteger(game.time) || game.time<=Date.now() || game.live) return '';
  // Use the fixture timestamp, never parse the localised time shown in the header.
  const params=new URLSearchParams({home,away,start:String(game.time)});
  if (ground) params.set('venue',ground);
  if (game.provisional) params.set('provisional','1');
  return '<a class="kickoff-calendar" href="touchline-calendar://kickoff?'+escapeText(params.toString())+'">'+
    icon('calendar')+'<span><strong>Add kickoff to calendar</strong>'+
    '<small>Choose “At time of event” for the alert, then save.</small></span></a>';
}

function previewForm(p) {
  const {game,names,ground}=p;
  const stadium=ground || clubLook(game.home)?.ground;
  const pin='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'+
    '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg>';
  const venue=stadium?'<a href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(stadium+', '+league.country)+
    '" target="_blank" rel="noopener noreferrer" title="Open in Google Maps">'+pin+'<strong>'+escapeText(stadium)+
    '</strong><span aria-hidden="true">↗</span></a>'+(!ground?'<small>Usual home ground · venue unconfirmed</small>':''):'Venue to be confirmed';
  function side(code) {
    const team=clubFeed.clubs.find(c=>c.code===code);
    const rows=formFor(team).slice(0,5).map(m=>{
      const home=m.home===code, [x,y]=home?m.scores:[m.scores[1],m.scores[0]];
      const outcome=x===y?'D':x>y?'W':'L';
      return '<div class="form-game"><b class="outcome '+outcome+'">'+outcome+'</b><div>'+
        clubLabel(names.get(home?m.away:m.home))+'<small>'+(home?'Home':'Away')+' · '+clubDate(m.date).slice(0,-5)+
        '</small></div><strong>'+x+' – '+y+'</strong></div>';
    }).join('');
    return '<section class="panel"><h3>'+clubLabel(team.name)+'</h3>'+(rows || '<p class="empty">No results yet</p>')+'</section>';
  }
  return (android?kickoffCalendar(p):'')+
    '<div class="preview-venue">'+venue+venueFacts(p)+'</div><div class="preview-caption"><strong>Last five league games</strong>'+
    '<small>Latest first</small></div><div class="preview-form">'+side(game.home)+side(game.away)+'</div>';
}

function previewHistory(game,names,expanded) {
  const {finished}=splitFixtures(fixtureList || clubFeed.completed || [],clubFeed.fplTeams,Date.now());
  const {meetings,counts}=headToHead(game.home,game.away,finished);
  const credit=!atHome()?'<p class="source-line">'+leagueSince+'–'+seasonConfig.previousLabel+' · <a href="https://github.com/openfootball/football.json" target="_blank" rel="noopener">openfootball</a> · Public domain</p>':'<p class="source-line">1992/93–'+seasonConfig.previousLabel+' · <a href="https://github.com/seanelvidge/England-football-results" target="_blank" rel="noopener">English Football League Data by Sean Elvidge</a> · '+
    '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · filtered and reformatted</p>';
  if (!meetings.length) return '<p class="empty">No previous '+escapeText(league.name)+' meetings'+(atHome()?'':' since '+leagueSince)+'.</p>'+credit;
  const labels=[names.get(game.home),'Draws',names.get(game.away)];
  const total=counts.map((n,i)=>'<div><b>'+n+'</b><span>'+escapeText(labels[i])+(i===1?'':' wins')+'</span></div>').join('');
  const bars=counts.map(n=>'<i style="flex:'+n+'"></i>').join('');
  const rows=meetings.slice(0,expanded?undefined:5).map(m=>{
    const [h,a]=m.scores;
    return '<div class="meeting"><small>'+clubDate(m.date)+'</small><span class="'+(h>a?'winner':'')+'">'+
      clubLabel(names.get(m.home))+'</span><b>'+h+' – '+a+'</b><span class="'+(a>h?'winner':'')+'">'+clubLabel(names.get(m.away))+'</span></div>';
  }).join('');
  return '<div class="h2h-total">'+total+'</div><div class="h2h-bar" aria-hidden="true">'+bars+'</div>'+
    '<div class="preview-caption"><strong>'+escapeText(league.name)+' meetings</strong><small>Since '+(atHome()?'1992/93':leagueSince)+'</small></div>'+
    '<div class="panel">'+rows+'</div>'+(meetings.length>5?'<button id="allMeetings" class="small-btn fixture-more">'+
    (expanded?'Show latest five':'Show all '+meetings.length+' meetings')+'</button>':'')+credit;
}

// Use the five most recent league XIs, favouring repeated starts in the same area of the pitch.
function predictedSheet(club) {
  const recent=(club?.matches || []).slice().sort((a,b)=>b.date.localeCompare(a.date)).slice(0,5);
  if (!recent.length) return null;
  const shapes=new Map(), history=new Map();
  recent.forEach((match,i)=>{
    const weight=5-i;
    shapes.set(match.formation,(shapes.get(match.formation)||0)+weight);
    match.rows.forEach((row,r)=>row.forEach((player,c)=>{
      const id=String(player.id);
      if (!history.has(id)) history.set(id,[]);
      history.get(id).push({weight,line:r/(match.rows.length-1),side:(c+.5)/row.length,label:player.label});
    }));
  });
  const formation=[...shapes].sort((a,b)=>b[1]-a[1])[0][0];
  const shape=recent.find(m=>m.formation===formation).rows;
  const words=name=>name.normalize('NFD').toLowerCase().replace(/[\u0300-\u036f]/g,'').match(/[a-z0-9]+/g) || [];
  const medical=new Map();
  const roster=club.squad.players;
  for (const report of club.medical.players) {
    const parts=words(report.name);
    // Availability lists sometimes reverse names or includes a second surname.
    const matches=roster.filter(player=>{
      if (report.id) return String(player.id)===String(report.id);
      const name=words(player.name);
      return name.join(' ')===parts.join(' ') || (Math.min(name.length,parts.length)>=2 &&
        (name.every(w=>parts.includes(w)) || parts.every(w=>name.includes(w))));
    });
    if (matches.length===1) medical.set(String(matches[0].id),report.status);
  }
  const slots=shape.map(row=>row.map(()=>null)), ranked=[];
  for (const player of roster) {
    const id=String(player.id), status=medical.get(id);
    if (status==='Out') continue;
    const starts=history.get(id) || [];
    shape.forEach((row,r)=>{
      if ((r===0)!==(player.position==='Goalkeeper')) return;
      const role=r===0?'Goalkeeper':r===1?'Defender':r===shape.length-1?'Forward':'Midfielder';
      row.forEach((_,c)=>{
        const line=r/(shape.length-1), side=(c+.5)/row.length;
        let score=player.position===role?6:0;
        for (const s of starts) {
          const fit=Math.max(0,1-2.8*Math.abs(line-s.line)-.85*Math.abs(side-s.side));
          score+=s.weight*(.35+fit);
        }
        ranked.push({r,c,id,player,label:starts[0]?.label,score:status==='Doubtful'?score*.45:score});
      });
    });
  }
  const used=new Set();
  for (const x of ranked.sort((a,b)=>b.score-a.score)) {
    if (slots[x.r][x.c] || used.has(x.id)) continue;
    slots[x.r][x.c]={...x.player,label:x.label};
    used.add(x.id);
  }
  return used.size===11?{formation,rows:slots}:null;
}

// A refreshed club feed supplies new club objects, invalidating predictions.
const predictedByClub=new WeakMap();
function previewLineups(p) {
  const {game,names,official}=p;
  function side(key) {
    const code=game[key], confirmed=official?.[key];
    const club=clubFeed.clubs.find(c=>c.code===code);
    if (!confirmed && club && !predictedByClub.has(club)) predictedByClub.set(club,predictedSheet(club));
    const sheet=confirmed || predictedByClub.get(club);
    const status=confirmed?'Official XI':sheet?'Predicted XI':'Awaiting lineup';
    return '<section><h3><span>'+escapeText(names.get(code))+
      '<small class="xi-status '+(confirmed?'confirmed':'forecast')+'">'+status+'</small></span>'+
      '<small>'+escapeText(sheet?.formation || '')+'</small></h3>'+
      (sheet?lineupPitch(sheet)+benchList(confirmed):'<p>Not enough data for a prediction.</p>')+'</section>';
  }
  const both=official?.home && official?.away;
  const note=both?atHome()?'Official starting lineups from the Premier League.':'Confirmed starting lineups.':
    'Predicted XIs are estimates based on the last five league lineups and current injury reports.';
  return '<p class="xi-note" role="status">'+note+(p.lineupDelayed?' Update delayed. Retrying automatically.':'')+
    '</p>'+sideSwitch(names,game)+'<div class="match-sides preview-sides" data-show="0">'+side('home')+side('away')+'</div>';
}

// Only the current preview polls. Match and request IDs guard against late responses.
const publishedSheets=new Map();
function sheetKey(game) {
  return [game.id,game.home,game.away,game.time].join(':');
}
const sheetStore='touchline-official-xi-'+seasonConfig.key;
function validOfficial(side) {
  if (!Array.isArray(side?.rows) || !Array.isArray(side.bench) || side.rows[0]?.length!==1 ||
      !side.rows.every(row=>Array.isArray(row) && row.length) ||
      side.rows.slice(1).map(row=>row.length).join('-')!==side.formation) return false;
  const starters=side.rows.flat(), all=[...starters,...side.bench];
  return starters.length===11 && all.every(p=>typeof p?.name==='string' && p.name.trim() && /^\d+$/.test(p.opta)) &&
    new Set(all.map(p=>String(p.opta))).size===all.length;
}
let savedSheetIndex;
function savedSheets() {
  if (savedSheetIndex) return savedSheetIndex;
  try { savedSheetIndex=JSON.parse(localStorage.getItem(sheetStore)); } catch { /* Ignore corrupt storage. */ }
  if (!savedSheetIndex || typeof savedSheetIndex!=='object') savedSheetIndex={};
  return savedSheetIndex;
}
function readOfficialSheets(game) {
  const key=sheetKey(game);
  if (!publishedSheets.has(key) && typeof android!=='undefined' && android) {
    try {
      const cached=savedSheets()[key];
      if (cached && [cached.home,cached.away].every(side=>!side || validOfficial(side)) && (cached.home || cached.away))
        publishedSheets.set(key,cached);
    } catch { /* An invalid cache is a miss. */ }
  }
  return publishedSheets.get(key);
}
function acceptTrackerSheet(raw) {
  try {
    const data=JSON.parse(raw);
    const game={id:data.id,time:data.kickoff,home:Number(data.home_team.teamId),away:Number(data.away_team.teamId)};
    if (!/^\d{7}$/.test(game.id) || !Number.isFinite(data.saved) || !Number.isFinite(game.time) ||
        data.saved>Date.now() || game.time<Date.now()-14400000 || readOfficialSheets(game)?.saved>=data.saved) return;
    const sides={home:leagueSheet(data.home_team,game.home),away:leagueSheet(data.away_team,game.away)};
    if (!validOfficial(sides.home) || !validOfficial(sides.away)) return;
    saveOfficialSheets(game,sides,data.saved);
    if (openPreview && sheetKey(openPreview.game)===sheetKey(game)) {
      openPreview.official=sides;
      paintPreview();
    }
    if (openGame && sheetKey(openGame.game)===sheetKey(game)) {
      Object.assign(openGame,sides);
      paintMatch();
    }
  } catch { /* Retry from the league if the background data is invalid. */ }
}
function saveOfficialSheets(game,sides,saved=Date.now()) {
  const key=sheetKey(game), entry={...readOfficialSheets(game)};
  let updated=false;
  for (const side of ['home','away']) {
    if (validOfficial(sides[side])) {
      entry[side]=sides[side];
      updated=true;
    }
  }
  if (!updated) return;
  entry.saved=saved;
  publishedSheets.set(key,entry);
  if (typeof android==='undefined' || !android || !Number.isFinite(game.time)) return;
  try {
    const entries=Object.entries(savedSheets()).filter(([k])=>k!==key).slice(-39);
    savedSheetIndex=Object.fromEntries([...entries,[key,entry]]);
    localStorage.setItem(sheetStore,JSON.stringify(savedSheetIndex));
  } catch { /* In-memory cache still works if device storage is full. */ }
}
function stopLineupCheck(p) {
  if (p.lineupTimer) clearTimeout(p.lineupTimer);
  p.lineupController?.abort();
  p.lineupController=null;
  p.lineupRequest=null;
}
function receivePreviewLineups({id,request,lineups}) {
  const p=openPreview;
  if (!p || !request || request!==p.lineupRequest || id!==p.game.id || !$('dialog').open) return;
  stopLineupCheck(p);
  const official={...p.official}, received={};
  for (const key of ['home','away']) {
    try {
      const sheet=leagueSheet(lineups?.[key+'_team'],p.game[key]);
      if (validOfficial(sheet)) official[key]=received[key]=sheet;
    } catch { /* A partial team sheet must never replace the last verified XI. */ }
  }
  if (received.home || received.away) saveOfficialSheets(p.game,received);
  p.official=official;
  if (official.home && official.away) lineupReady(p.game,official);
  p.lineupDelayed=!lineups;
  if (p.tab===3) paintPreview();
  const until=p.game.time-Date.now();
  const interval=official.home && official.away?60000:until>7200000?Math.min(300000,until-7200000):10000;
  p.lineupTimer=setTimeout(()=>checkPreviewLineups(p),Math.max(1000,interval));
}

async function checkPreviewLineups(p) {
  if (openPreview!==p || document.hidden || p.lineupRequest || !$('dialog').open) return;
  stopLineupCheck(p);
  const cached=readOfficialSheets(p.game);
  const remaining=cached?.saved+60000-Date.now();
  if (cached?.home && cached?.away && remaining>0 && remaining<=60000) {
    p.lineupTimer=setTimeout(()=>checkPreviewLineups(p),remaining);
    return;
  }
  const id=p.game.id,request=++matchRequest;
  p.lineupRequest=request;
  p.lastLineupCheck=Date.now();
  p.lineupTimer=setTimeout(()=>receivePreviewLineups({id,request}),pagedMatches.has(id)?26000:12000);
  if (pagedMatches.has(id)) {
    const sheets=pageSheets(await matchPage(id));
    return receivePreviewLineups({id,request,lineups:sheets || undefined});
  }
  if (embedded) {
    window.parent.postMessage({type:'touchline-check-match',id,request,preview:true},'*');
    return;
  }
  const controller=p.lineupController=new AbortController();
  const url=android || pagesHost?'/live/lineups/'+id:leagueRoot+'v3/matches/'+id+'/lineups';
  try {
    const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller.signal});
    if (response.ok) return receivePreviewLineups({id,request,lineups:await response.json()});
  } catch { /* Keep the current sheet until a later check succeeds. */ }
  receivePreviewLineups({id,request});
}

function resumePreview() {
  const p=openPreview;
  if (!p) return;
  tickKickoff(p);
  if (document.hidden) stopLineupCheck(p);
  else checkPreviewLineups(p);
}

// One detached tree per tab, owned by this popup. Only reuse it when the
// freshly computed markup still matches, including weather and official XIs.
function swapMatchPanel(panel,view,html) {
  if (!view.panels) { panel.innerHTML=html; return; }
  if (view.visibleTab!==undefined && view.visibleTab!==view.tab) {
    const fragment=document.createDocumentFragment();
    fragment.append(...panel.childNodes);
    view.panels.set(view.visibleTab,{fragment,html:view.html});
  }
  const saved=view.panels.get(view.tab);
  view.panels.delete(view.tab);
  if (saved?.html===html) panel.replaceChildren(saved.fragment);
  else panel.innerHTML=html;
  view.visibleTab=view.tab;
}

function paintPreview() {
  if (!openPreview || !$('previewPanel')) return;
  const p=openPreview,{game,names,tab}=p;
  const title=league.name+(game.round?' · Matchweek '+game.round:'');
  if ($('dialogTitle').textContent!==title) $('dialogTitle').textContent=title;
  const standings=tab===2?displayStandings():null;
  const header=previewHeader(game,names,standings);
  if (p.header!==header) {
    $('previewHeader').innerHTML=header;
    p.header=header;
    tickKickoff(p);
  }
  const html=tab===0?previewForm(p):tab===1?previewHistory(game,names,p.expanded):
    tab===2?leagueTableMarkup([game.home,game.away],standings):previewLineups(p);
  if (p.html===html) return;
  swapMatchPanel($('previewPanel'),p,html);
  p.html=html;
  if (p.side) $('previewPanel').querySelector('[data-side="1"]')?.click();
  if ($('allMeetings')) $('allMeetings').onclick=()=>{
    p.expanded=!p.expanded;
    paintPreview();
    if (!p.expanded) $('dialog').scrollTop=0;
  };
}

async function checkVenue(p) {
  if (document.hidden || navigator.onLine===false || openPreview!==p || p.request) return;
  const {game}=p;
  if (pagedMatches.has(game.id)) {
    const venue=pageVenue(await matchPage(game.id,60000));
    if (!venue || openPreview!==p) return;
    p.ground=venue.name;
    p.stadium=venue.stadium;
    paintPreview();
    return;
  }
  const controller=new AbortController();
  p.request=controller;
  const timeout=setTimeout(()=>controller.abort(),9000);
  try {
    const response=await fetch(leagueRoot+'v2/matches/'+game.id,{cache:'no-store',credentials:'omit',signal:controller.signal});
    if (!response.ok) return;
    const data=await response.json();
    if (openPreview!==p || String(data.matchId)!==game.id || data.competitionId!=='8' || data.seasonId!==seasonConfig.id ||
        Number(data.homeTeam?.id)!==game.home || Number(data.awayTeam?.id)!==game.away) return;
    p.ground=typeof data.ground==='string'?data.ground.trim():'';
    paintPreview();
  } catch { /* Keep the last confirmed venue during a connection failure. */ }
  finally { clearTimeout(timeout); p.request=null; }
}

function stopPreview() {
  if (!openPreview) return;
  clearInterval(openPreview.timer);
  if (openPreview.clockTimer) clearTimeout(openPreview.clockTimer);
  stopLineupCheck(openPreview);
  openPreview.request?.abort();
  openPreview.weather?.controller.abort();
  openPreview=null;
}

function syncPreview(fixtures) {
  if (!openPreview || !$('dialog').open) return;
  const p=openPreview;
  const match=fixtures.find(f=>String(f.code)===p.game.id);
  if (!match) return;
  const {live,finished,upcoming}=splitFixtures([match],clubFeed.fplTeams,Date.now());
  if (live.length || finished.length) {
    $('dialog').scrollTop=0;
    showMatch(live[0] || finished[0],p.names);
    return;
  }
  if (!upcoming.length) return;
  const next=upcoming[0];
  if (next.home!==p.game.home || next.away!==p.game.away) {
    showFixturePreview(next,p.names);
    return;
  }
  const changed=!Object.is(next.time,p.game.time);
  p.game=next;
  if (changed) {
    stopLineupCheck(p);
    p.official=readOfficialSheets(next);
    p.lineupDelayed=false;
    p.header=null;
    checkVenue(p);
    checkPreviewLineups(p);
  }
  paintPreview();
}

function swipeStep(dx,dy) {
  return Math.abs(dx)>=48 && Math.abs(dx)>1.6*Math.abs(dy)?-Math.sign(dx):0;
}

function bindMatchSwipe(root,move) {
  let start=null;
  root.addEventListener('touchstart',e=>{
    const scroll=e.target?.closest?.('.scroll');
    start=e.touches.length===1 && !(scroll && scroll.scrollWidth>scroll.clientWidth)?e.touches[0]:null;
  },{passive:true});
  root.addEventListener('touchcancel',()=>{start=null;});
  root.addEventListener('touchend',e=>{
    if (!start) return;
    const end=e.changedTouches[0],step=swipeStep(end.clientX-start.clientX,end.clientY-start.clientY);
    start=null;
    if (step) move(step);
  },{passive:true});
}

function showFixturePreview(game,names,initialTab=0) {
  stopPreview();
  const p=openPreview={game,names,tab:0,expanded:false,panels:new Map(),official:readOfficialSheets(game)};
  const tabs=previewTabs.map((title,i)=>'<button role="tab" aria-controls="previewPanel" id="previewTab'+i+'">'+title+'</button>').join('');
  openDialog(league.name,'<div class="match-detail" id="preview"><div id="previewHeader"></div>'+
    '<div class="match-switch" role="tablist" aria-label="Fixture details">'+tabs+'</div>'+
    '<div id="previewPanel" role="tabpanel" tabindex="0"></div></div>');
  stageDialog(game);
  bindSideSwitch($('previewPanel'),p);
  const buttons=$('preview').querySelectorAll('[role=tab]');
  function select(i,focus=false) {
    if (i<0 || i>=buttons.length || openPreview!==p) return;
    const direction=i-p.tab;
    p.tab=i;
    buttons.forEach((b,j)=>{
      b.setAttribute('aria-selected',String(j===i));
      b.tabIndex=i===j?0:-1;
    });
    $('previewPanel').setAttribute('aria-labelledby',buttons[i].id);
    paintPreview();
    if (i===3 && Date.now()-p.lastLineupCheck>9000) checkPreviewLineups(p);
    if (direction) revealPanel($('previewPanel'),direction);
    if (focus) buttons[i].focus();
    $('dialog').scrollTop=0;
  }
  buttons.forEach((b,i)=>{
    b.onclick=()=>select(i);
    b.onkeydown=e=>{
      const count=buttons.length;
      const next={ArrowLeft:(i+count-1)%count,ArrowRight:(i+1)%count,Home:0,End:count-1}[e.key];
      if (next!==undefined) {e.preventDefault();select(next,true);}
    };
  });
  bindMatchSwipe($('preview'),step=>select(p.tab+step));
  select(initialTab);
  checkVenue(p);
  checkPreviewLineups(p);
  p.timer=setInterval(()=>{
    if (!document.hidden && openPreview===p) {
      checkVenue(p);
      if (p.tab===0) paintPreview();
    }
  },60000);
  if (Date.now()-fixtureChecked>=30000) checkResults(true);
  else scheduleResults(30000);
}
