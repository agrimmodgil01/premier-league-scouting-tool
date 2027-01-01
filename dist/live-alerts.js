// Match clocks use the league's half-start timestamps. Only published records change a score.
const scoreFeeds=new Map(), subscriptions=new Map(), pulsePending=new Map();
const alertKey='touchline-match-alerts-'+seasonConfig.key;
const followedClubs=new Set(), mutedGames=new Set();
let pendingFixture='', pendingUntil=0, pendingTab='', pendingKnown=false;
const leagueRoot='https://sdp-prem-prod.premier-league-prod.pulselive.com/api/';
const alertNames={
  FIRST_HALF_START:'Kickoff',FIRST_HALF_END:'Half time',SECOND_HALF_START:'Second half',
  SECOND_HALF_END:'Full time',GOAL:'Goal',OWN_GOAL:'Own goal',PENALTY_SCORED:'Penalty scored',
  PENALTY_AWARDED:'Penalty awarded',PENALTY_WON:'Penalty awarded',PENALTY_MISSED:'Penalty missed',
  PENALTY_SAVED:'Penalty saved',RED_CARD:'Red card',SECOND_YELLOW:'Second yellow · red card',
  SECOND_YELLOW_CARD:'Second yellow · red card',GOAL_DISALLOWED:'Goal disallowed',
  VAR_GOAL_DISALLOWED:'Goal disallowed',VAR_GOAL_AWARDED:'Goal confirmed by VAR',
  VAR_PENALTY_AWARDED:'Penalty awarded',VAR_PENALTY_OVERTURNED:'Penalty overturned',
  VAR_RED_CARD_OVERTURNED:'Red card overturned',MATCH_SUSPENDED:'Match suspended'
};
const settingsKey='touchline-notifications-v1';
const alertOptions=[
  ['Official lineups','LINEUPS'],['Kickoff reminder','REMINDER'],
  ['Kickoff','FIRST_HALF_START'],['Half time','FIRST_HALF_END'],['Second half','SECOND_HALF_START'],['Full time','SECOND_HALF_END'],
  ['Goals, including own goals','GOAL','OWN_GOAL','PENALTY_SCORED'],
  ['Red cards and second yellows','RED_CARD','SECOND_YELLOW','SECOND_YELLOW_CARD'],
  ['Penalties awarded','PENALTY_AWARDED','PENALTY_WON','VAR_PENALTY_AWARDED'],
  ['Missed and saved penalties','PENALTY_MISSED','PENALTY_SAVED'],
  ['VAR decisions and disallowed goals','GOAL_DISALLOWED','VAR_GOAL_DISALLOWED','VAR_GOAL_AWARDED',
    'VAR_PENALTY_OVERTURNED','VAR_RED_CARD_OVERTURNED'],
  ['Match suspensions','MATCH_SUSPENDED']
];
let disabledEvents=new Set(), reminderMinutes=15;
function readAlertSettings(raw) {
  const prefs=JSON.parse(raw||'{}');
  reminderMinutes=Number.isInteger(prefs?.minutes) && prefs.minutes>=1 && prefs.minutes<=120?prefs.minutes:15;
  disabledEvents=new Set(alertOptions.flatMap(([,key,...others])=>
    Array.isArray(prefs?.disabled) && prefs.disabled.includes(key)?[key,...others]:[]));
}
function saveAlertSettings() {
  const prefs={minutes:reminderMinutes,disabled:[...disabledEvents]};
  const status=$('alertStatus');
  try {
    localStorage.setItem(settingsKey,JSON.stringify(prefs));
    status.textContent='Saved on this device';
  } catch { status.textContent='Storage unavailable · changes may reset on reload'; }
  nativeAlert({type:'settings',...prefs});
}
function openAlertSettings() {
  const titles={0:'Before kickoff',2:'Match clock',6:'Match events'};
  const rows=alertOptions.map(([label,key],i)=>
    (titles[i]?'<h3>'+titles[i]+'</h3>':'')+
    '<label class="alert-choice">'+label+'<input type="checkbox" role="switch" data-alert="'+i+'"'+
    (disabledEvents.has(key)?'':' checked')+'></label>'+
    (key==='REMINDER'?'<label class="alert-lead">Minutes before kickoff (1–120) <input type="number" id="alertMinutes" inputmode="numeric" min="1" max="120" step="1" value="'+reminderMinutes+'"'+
      (disabledEvents.has(key)?' disabled':'')+'></label>':'')).join('');
  openDialog('Notification settings','<section class="alert-options"><p>For all teams and matches you follow on this device.</p>'+
    rows+'<p id="alertStatus" role="status">Changes save automatically</p></section>');
  $('dialog').scrollTop=0;
  const minutes=$('alertMinutes');
  $('dialogBody').querySelectorAll('[data-alert]').forEach(input=>input.onchange=()=>{
    const [,key,...others]=alertOptions[input.dataset.alert];
    for (const event of [key,...others]) {
      if (input.checked) disabledEvents.delete(event);
      else disabledEvents.add(event);
    }
    minutes.disabled=disabledEvents.has('REMINDER');
    saveAlertSettings();
  });
  minutes.oninput=()=>minutes.setCustomValidity('');
  minutes.onchange=()=>{
    if (!minutes.value || !minutes.validity.valid) {
      minutes.setCustomValidity('Choose 1 to 120 whole minutes.');
      minutes.reportValidity();
      minutes.value=reminderMinutes;
      minutes.setCustomValidity('');
      $('alertStatus').textContent='Choose 1 to 120 whole minutes. Kept '+reminderMinutes+'.';
      return;
    }
    reminderMinutes=minutes.valueAsNumber;
    saveAlertSettings();
  };
}

// The league also sends "fouls", which is always 0.
const statNames={possessionPercentage:'Possession (%)',expectedGoals:'Expected goals',
  totalScoringAtt:'Shots',ontargetScoringAtt:'Shots on target',wonCorners:'Corners',
  fkFoulLost:'Fouls committed',totalOffside:'Offsides',saves:'Saves',totalYelCard:'Yellow cards',totalRedCard:'Red cards'};

function statsForGame(rows,home,away) {
  if (!Array.isArray(rows)) return null;
  const sides=[home,away].map(id=>rows.find(r=>Number(r.teamId)===id)?.stats);
  if (sides.some(s=>!s)) return null;
  const stats={};
  for (const [key,name] of Object.entries(statNames)) {
    if (sides.every(s=>Number.isFinite(s[key]))) stats[name]=sides.map(s=>+s[key].toFixed(2));
  }
  return stats;
}

function liveLabel(g, now=Date.now()) {
  const feed=scoreFeeds.get(g.id);
  if (feed?.checked && now-feed.checked<pulseLife(g.id)) {
    if (feed.period==='HalfTime') return 'Half time';
    if (feed.period==='FullTime') return 'FT';
    const second=feed.period==='SecondHalf';
    const start=feed.timeline?.find(e=>e.eventType===(second?'SECOND_HALF_START':'FIRST_HALF_START'));
    const seconds=Math.floor((now-Date.parse(start?.isoTimestampUtc))/1000);
    // Wait at the end of a half until the page confirms the whistle.
    if (pagedMatches.has(g.id) && seconds>=2700) return 'Live · '+(second?'90+':'45+');
    if (seconds>=0 && seconds<4500 && (second || feed.period==='FirstHalf')) {
      return 'Live · '+(Math.floor(seconds/60)+(second?45:0))+':'+String(seconds%60).padStart(2,'0');
    }
  }
  if (g.period==='HalfTime') return 'Half time';
  return 'Live'+(g.minute?' · '+g.minute+'′':'');
}

function applyLatestScores(fixtures) {
  return fixtures.map(f=>{
    const data=scoreFeeds.get(String(f.code));
    const final=data?.period==='FullTime';
    // A league page can trail the final whistle by an hour, so a full-time score from the match page stays.
    if (isFinal(f) || !data?.scores || (Date.now()-data.checked>pulseLife(f.code) && !(final && pagedMatches.has(String(f.code))))) return f;
    return {...f,started:true,finished:final,minutes:final?90:data.minute,
      team_h_score:data.scores[0],team_a_score:data.scores[1]};
  });
}

function bellButton(game,names) {
  const on=subscriptions.has(game.id);
  const label=(on?'Turn off':'Turn on')+' alerts for '+names.get(game.home)+' vs '+names.get(game.away);
  return '<button type="button" class="match-bell" data-watch="'+game.id+'" aria-pressed="'+on+
    '" title="'+escapeText(label)+'" aria-label="'+escapeText(label)+'">'+bellIcon(on)+'</button>';
}

function bellIcon(on) {
  return '<svg viewBox="0 0 24 24" aria-hidden="true">'+
    '<path d="M18 9a6 6 0 0 0-12 0c0 6-2.5 6-2.5 8h17C20.5 15 18 15 18 9Z"/>'+
    '<path d="M10 20q2 2 4 0M12 2v1"/>'+(on?'<path d="M2 8q0-3 2-5m18 5q0-3-2-5"/>':'')+'</svg>';
}

let trackerState='off';
function trackerControl() {
  const state=trackerState;
  const info={off:'Turned off. Alerts arrive on time only while Farpost is open.',
    notifications:'Allow Farpost notifications in Android settings to get match alerts.',
    alarms:'Allow Alarms & reminders for Farpost so tracking can start before kickoff.',
    battery:'On. Let Farpost run without battery limits, so your phone cannot pause alerts while it is locked.',
    ready:'On for every match and team you follow, also with the phone locked or Farpost closed. A quiet notification shows the score until full time.'};
  const on=state==='ready' || state==='battery';
  return '<span><strong>Live alerts when closed</strong><small>'+info[state]+'</small></span>'+
    '<button type="button" class="small-btn" data-tracker="'+(state==='ready'?'off':'on')+'">'+
    (state==='ready'?'Turn off':state==='off'?'Turn on':'Finish setup')+'</button>'+
    (state==='off' || state==='ready'?'':'<button type="button" data-tracker="off">Turn off</button>')+
    (on?'<button type="button" data-locked-test>Test with the phone locked</button>':'')+
    '<button type="button" data-alert-log>Alert history</button>';
}

// Someone who already follows matches hears once that a setting is missing. After that it stays in the panel.
function offerTrackerSetup() {
  if (['off','ready'].includes(trackerState) || !subscriptions.size) return;
  try {
    if (localStorage.getItem(alertKey+'-setup')) return;
    localStorage.setItem(alertKey+'-setup','offered');
  } catch { return; }
  announce('Finish setting up alerts','Tap to get them with the phone locked too.',()=>nativeAlert({type:'tracker',enabled:true}));
}

// What the phone really did, so a missing alert can be explained. Nothing leaves the phone.
function showAlertLog({rows,phone,battery,saver}) {
  const time=new Intl.DateTimeFormat('en-GB',{weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  openDialog('Alert history','<section class="alert-log"><p>'+[phone,'Battery use: '+battery,saver && 'Battery saver is on'].filter(Boolean)
    .map(escapeText).join('<br>')+'</p>'+(rows.length?'<ol>'+[...rows].reverse().map(({at,text})=>
      '<li><time>'+time.format(new Date(at))+'</time><span>'+escapeText(text)+'</span></li>').join('')+'</ol>':'<p>No alerts yet.</p>')+'</section>');
}

function teamAlertPanel() {
  return '<details class="panel team-alerts"><summary><span class="match-bell">'+bellIcon(followedClubs.size)+'</span>Team alerts'+
    '<small>'+(followedClubs.size?followedClubs.size+' followed':'Choose teams')+'</small></summary>'+
    '<p>Follow a team for alerts about all its matches. Use a match bell to mute just that game.</p>'+
    (window.TouchlineAlerts?'<section id="trackerControl">'+trackerControl()+'</section>':
      '<section id="desktopControl">'+desktopControls()+'</section>')+
    soundTestPanel()+'<div>'+
    clubFeed.clubs.map(c=>'<button type="button" class="match-bell" data-follow="'+c.code+'" aria-pressed="'+
      followedClubs.has(c.code)+'">'+clubLabel(c.name)+bellIcon(followedClubs.has(c.code))+'</button>').join('')+'</div></details>';
}

function announce(title,detail,action) {
  const tray=$('alertTray') || document.createElement('aside');
  tray.id='alertTray';
  tray.setAttribute('aria-live','polite');
  (document.querySelector('dialog[open]') || document.body).appendChild(tray);
  const card=document.createElement('button');
  card.className='alert-card';
  card.innerHTML='<strong>'+escapeText(title)+'</strong><span>'+escapeText(detail)+'</span>';
  card.onclick=()=>{card.remove();action?.();};
  tray.appendChild(card);
  if (tray.children.length>4) tray.firstChild.remove();
  setTimeout(()=>card.remove(),7500);
}

function saveWatches() {
  try {
    localStorage.setItem(alertKey,JSON.stringify([...subscriptions]));
    localStorage.setItem(alertKey+'-teams',JSON.stringify({clubs:[...followedClubs],muted:[...mutedGames]}));
  } catch { /* Session only. */ }
}

function nativeAlert(data) {
  if (!window.TouchlineAlerts) return false;
  window.TouchlineAlerts.postMessage(JSON.stringify(data));
  return true;
}

function makeWatch(f,manual) {
  const codes=teamCodes(f), [home,away]=codes.map(code=>f.names?f.names.get(code):clubFeed.clubs.find(c=>c.code===code)?.name);
  return {title:home+' vs '+away,manual,league:f.league || league.id,codes,since:Date.now(),kickoff:Date.parse(f.kickoff_time)||0,seen:[],
    [codes[0]]:home,[codes[1]]:away};
}

// A watched match can belong to a league that is not on screen, so it carries its own club codes.
function teamCodes(f) {
  return f.codes || [clubFeed.fplTeams[f.team_h],clubFeed.fplTeams[f.team_a]];
}

function followsMatch(f) {
  return teamCodes(f).some(code=>followedClubs.has(code));
}

const alertSounds={
  FIRST_HALF_START:'alert_kickoff',FIRST_HALF_END:'whistle_halftime',
  SECOND_HALF_START:'alert_second_half',SECOND_HALF_END:'alert_full_time',
  GOAL:'goal_cheer',OWN_GOAL:'goal_cheer',PENALTY_SCORED:'goal_cheer',
  PENALTY_AWARDED:'alert_penalty',PENALTY_WON:'alert_penalty',VAR_PENALTY_AWARDED:'alert_penalty',
  PENALTY_MISSED:'alert_penalty_missed',PENALTY_SAVED:'alert_penalty_missed',
  RED_CARD:'alert_red_card',SECOND_YELLOW:'alert_red_card',SECOND_YELLOW_CARD:'alert_red_card',
  GOAL_DISALLOWED:'alert_var',VAR_GOAL_DISALLOWED:'alert_var',VAR_GOAL_AWARDED:'alert_var',
  VAR_PENALTY_OVERTURNED:'alert_var',VAR_RED_CARD_OVERTURNED:'alert_var',
  LINEUPS:'alert_lineups',REMINDER:'alert_reminder'
};
let activeSound=null;

const testSounds=[
  ['LINEUPS','Lineups'],['REMINDER','Reminder'],
  ['FIRST_HALF_START','Kickoff'],['FIRST_HALF_END','Half time'],
  ['SECOND_HALF_START','Second half'],['SECOND_HALF_END','Full time'],
  ['GOAL','Goal'],['PENALTY_AWARDED','Penalty'],
  ['PENALTY_MISSED','Missed penalty'],['RED_CARD','Red card'],['VAR_GOAL_DISALLOWED','VAR']
];
const soundTestHint='Tap a sound to play it. Tap again to stop.';
let testingSound=null, soundRequest=0;

function soundTestPanel() {
  const options=window.TouchlineAlerts?[...testSounds,['DEFAULT','Other alerts']]:testSounds;
  return '<section class="sound-tests" aria-label="Notification sounds"><strong>Test notification sounds</strong>'+
    '<small id="soundTestStatus" role="status">'+soundTestHint+'</small><div>'+
    options.map(([event,label])=>'<button type="button" data-test-sound="'+event+'" aria-pressed="false" '+
      'aria-label="Test '+label+' sound"><span aria-hidden="true"></span>'+label+'</button>').join('')+
    '</div></section>';
}

function stopSoundTest(status='done',notify=true) {
  const test=testingSound;
  if (!test) return;
  testingSound=null;
  clearTimeout(test.timeout);
  if (test.audio) test.audio.pause();
  else if (notify) nativeAlert({type:'stop-sound'});
  test.button.setAttribute('aria-pressed','false');
  const message=$('soundTestStatus');
  if (message) message.textContent=({
    silent:'This sound is off in Android notification settings.',
    muted:'Your phone is on silent, vibrate or zero notification volume.',
    error:'Unable to play this sound. Check your sound settings.'
  })[status] || soundTestHint;
}

async function testAlertSound(button) {
  const same=testingSound?.button===button;
  stopSoundTest();
  if (same) return;
  const event=button.dataset.testSound;
  const test=testingSound={button,request:++soundRequest};
  button.setAttribute('aria-pressed','true');
  $('soundTestStatus').textContent='Playing '+button.textContent+' · Tap again to stop.';
  test.timeout=setTimeout(()=>{if (testingSound===test) stopSoundTest();},11000);
  try {
    if (nativeAlert({type:'preview-sound',event,request:test.request})) return;
    const track=$('sound-'+alertSounds[event]);
    test.audio=track.cloneNode(false);
    test.audio.onended=()=>{if (testingSound===test) stopSoundTest();};
    await test.audio.play();
  } catch {
    if (testingSound===test) stopSoundTest('error',false);
  }
}

// Streamlit embeds this page in same-origin frames. Use the tab's permission
// and focus state, including when focus is inside another part of the page.
const desktopKey=alertKey+'-desktop';
let desktopOff=false,desktopAsking=false,desktopMessage='';
function notificationHost() {
  if (window.TouchlineAlerts) return null;
  try {
    const host=window.top || window;
    return typeof host.Notification==='function' && host.isSecureContext!==false ? host : null;
  } catch { return null; } // Third-party embeds cannot request this permission.
}

function desktopControls() {
  const host=notificationHost(), permission=host?.Notification.permission;
  const enabled=permission==='granted' && !desktopOff;
  let hint='Get match alerts while you use another tab or minimize the browser.';
  let buttons='<button class="small-btn" type="button" data-desktop="enable">Enable</button>';
  if (!host) {
    hint='Open Farpost directly in a desktop browser that supports notifications.';
    buttons='';
  } else if (permission==='denied') {
    hint='Notifications are blocked. Allow notifications in your browser’s site settings for Farpost.';
    buttons='<button class="small-btn" type="button" data-desktop="refresh">Check again</button>';
  } else if (desktopAsking) {
    hint='Choose Allow in the browser permission prompt.';
    buttons='';
  } else if (enabled) {
    hint='Alerts work in the background, even when minimized. Closing the tab stops them.';
    buttons='<button class="small-btn" type="button" data-desktop="test">Send test</button>'+
      '<button type="button" data-desktop="disable">Turn off</button>';
  }
  return '<span><strong>Desktop notifications</strong><small role="status">'+(desktopMessage || hint)+'</small></span>'+buttons;
}

function refreshDesktop(message='') {
  desktopMessage=message;
  const panel=$('desktopControl');
  if (panel) panel.innerHTML=desktopControls();
}

function saveDesktopChoice(off) {
  desktopOff=off;
  try { localStorage.setItem(desktopKey,off?'off':'on'); } catch { /* Session only. */ }
  refreshDesktop();
}

async function requestWebAlerts(explicit=false) {
  const api=notificationHost()?.Notification;
  if (!api || desktopAsking || (!explicit && (desktopOff || api.permission!=='default'))) return;
  if (api.permission==='granted') return saveDesktopChoice(false);
  if (api.permission==='denied') return refreshDesktop();
  desktopAsking=true;
  refreshDesktop();
  let permission;
  try { permission=await api.requestPermission(); }
  catch { permission='default'; }
  desktopAsking=false;
  if (permission==='granted') saveDesktopChoice(false);
  else refreshDesktop(permission==='default'?'Permission not granted. Select Enable to try again.':'');
}

function desktopAlert(title,body,tag,id,silent=false,test=false) {
  const host=notificationHost();
  if (desktopOff || host?.Notification.permission!=='granted') return false;
  if (!test && !document.hidden && host.document.hasFocus()) return false;
  try {
    const options={body,tag:'touchline-'+tag,icon:$('appIcon')?.href};
    if (silent) options.silent=true;
    const notice=new host.Notification('Farpost · '+title,options);
    notice.onclick=()=>{
      notice.close();
      host.focus();
      if (id) window.dispatchEvent(new CustomEvent('touchline-fixture',{detail:id}));
    };
    notice.onerror=()=>refreshDesktop('Delivery failed. Check your site and Windows notification settings.');
    return true;
  } catch {
    refreshDesktop('Desktop alerts are unavailable in this browser. Try Chrome or Edge on Windows.');
    return false;
  }
}

async function webMatchAlert(eventType,title,body,tag,id) {
  const name=alertSounds[eventType];
  const sound=name && $('sound-'+name);
  let silent=false;
  // A hidden tab's audio.play() can remain pending until the user returns.
  // Never let that hold up the Windows banner.
  const background=document.hidden;
  if (background) desktopAlert(title,body,tag,id,!!sound);
  if (sound) {
    stopSoundTest();
    // Avoid overlapping identical sounds while still displaying every fixture's alert.
    if (activeSound===sound && !sound.paused) silent=true;
    else {
      try {
        activeSound?.pause();
        activeSound=sound;
        sound.currentTime=0;
        await sound.play();
        silent=true;
      } catch { /* Autoplay blocked. Leave the system notification sound enabled. */ }
    }
  }
  if (!background) desktopAlert(title,body,tag,id,silent);
}

function syncTeamWatches() {
  const add=[],remove=[];
  for (const f of fixtureList || clubFeed.upcoming || []) {
    if (isFinal(f)) continue; // pollLive delivers the final whistle before retiring the watch.
    // An older bundled schedule may still list matches that ended weeks ago.
    if (!fixtureList && Date.parse(f.kickoff_time)<Date.now()-4*3600000) continue;
    const id=String(f.code),watch=subscriptions.get(id);
    if (followsMatch(f) && !mutedGames.has(id)) {
      if (watch) continue;
      const next=makeWatch(f,false);
      subscriptions.set(id,next);
      add.push({id,...next});
    } else if (watch?.manual===false) {
      subscriptions.delete(id);
      remove.push(id);
    }
  }
  if (add.length || remove.length) {
    saveWatches();
    nativeAlert({type:'batch',add,remove});
  }
}

function toggleTeam(code) {
  const club=clubFeed.clubs.find(c=>c.code===code);
  if (!club) return;
  const enable=!followedClubs.has(code);
  if (enable) {
    followedClubs.add(code);
    requestWebAlerts();
  } else {
    followedClubs.delete(code);
    for (const f of fixtureList || clubFeed.upcoming || [])
      if (!followsMatch(f)) mutedGames.delete(String(f.code));
  }
  syncTeamWatches();
  saveWatches();
  pollLive();
  return {enable,name:club.name};
}

function toggleBell(id) {
  const f=onAllLeagues()?findMatch(id):(fixtureList || clubFeed.upcoming).find(f=>String(f.code)===id);
  if (!f || isFinal(f)) return;
  const watch=makeWatch(f,!followsMatch(f)),title=watch.title;
  const staged=document.activeElement?.closest?.('#nextMatch');
  if (subscriptions.has(id)) {
    subscriptions.delete(id);
    if (followsMatch(f)) mutedGames.add(id);
    nativeAlert({type:'off',id});
    announce('Match alerts off',title);
  } else {
    mutedGames.delete(id);
    subscriptions.set(id,watch);
    nativeAlert({type:'watch',id,...watch});
    requestWebAlerts();
    announce('Match alerts on',title);
    pollLive();
  }
  saveWatches();
  if (onFixturePage()) drawSchedule();
  if (openGame) paintMatch();
  // The next match shows its bell twice: above the schedule and in its row.
  const bells=[...document.querySelectorAll('[data-watch="'+id+'"]')].filter(b=>!b.closest('dialog') || $('dialog').open);
  (staged && bells[0] || bells.at(-1))?.focus({preventScroll:true});
}

function newIncidents(watch,events,now) {
  const out=[], previous=new Map();
  for (const e of events) {
    const label=alertNames[e.eventType],at=Date.parse(e.isoTimestampUtc);
    if (!label || !Number.isFinite(at) || at<watch.since || at>now+60000) continue;
    // The timeline sometimes publishes both a VAR decision and its equivalent match event.
    const signature=[label,e.teamId,e.playerId].join('|');
    if (Math.abs(at-previous.get(signature))<10000) continue;
    previous.set(signature,at);
    const key=[label,e.periodId||'',e.minutes??'',e.teamId||'',e.playerId||''].join('|');
    if (watch.seen.includes(key)) continue;
    watch.seen.push(key);
    // FotMob's pages can be older, so their events stay news for longer. Keep the same as MatchAlerts.check.
    if (now-at<(watch.league && watch.league!==homeLeague.id?25:15)*60000) out.push({label,key,e});
  }
  return out;
}

// Alerts from a quicker source's bare score. The page adds the scorer later. Keep the same as QuickScores.step.
const scorePeriods=['PreMatch','FirstHalf','HalfTime','SecondHalf','FullTime'];
const scoreMarks=['','FIRST_HALF_START','FIRST_HALF_END','SECOND_HALF_START','SECOND_HALF_END'];
function scoreSteps(state,row,since,kickoff,now) {
  const out=[];
  if (now<kickoff || state.read>=row.read) return out;
  // After a gap of 20 minutes, or for a match followed after kickoff, the first reading only sets the starting point.
  const known=now-state.read<=20*60000, opening=!state.read && since<=kickoff && now<kickoff+15*60000;
  state.read=row.read;
  const seen=known && state.period || 'PreMatch', [home,away]=known?state.scores:[0,0];
  const period=scorePeriods.indexOf(row.period), before=scorePeriods.indexOf(seen);
  if (!known && !opening) {
    Object.assign(state,{scores:row.scores,period:period<0?seen:row.period,low:''});
    return out;
  }
  // A source can drop a goal by mistake, so a lower score counts only when the next reading repeats it.
  const [h,a]=row.scores, lower=h<home || a<away;
  if (lower && state.low!==row.scores.join('-')) Object.assign(state,{scores:[home,away],low:row.scores.join('-')});
  else {
    if (lower) out.push('CORRECTED');
    else {
      if (h>home) out.push('HOME');
      if (a>away) out.push('AWAY');
    }
    Object.assign(state,{scores:[h,a],low:''});
  }
  state.period=seen;
  if (period>before) {
    if (period===1) out.unshift(scoreMarks[1]);
    else out.push(scoreMarks[period]);
    state.period=row.period;
  }
  return out;
}

const scoreKey=scores=>'score|'+scores.join('-');
function quickAlerts(id,row,now=Date.now()) {
  const watch=subscriptions.get(id);
  if (!watch?.codes || !watch.kickoff) return;
  const state=watch.quick ||= {}, [home,away]=state.scores || [0,0], [h,a]=row.scores;
  const reading=state.read, steps=scoreSteps(state,row,watch.since,watch.kickoff,now);
  if (state.read===reading) return;
  const body=watch.title.replace(' vs ',' '+row.scores.join('–')+' '), both=steps.includes('HOME') && steps.includes('AWAY');
  const clock=row.period==='FullTime'?'FT':row.period==='HalfTime'?'HT':row.minute?row.minute+'′':'Live';
  let scored=false;
  for (const step of steps) {
    if (step==='CORRECTED') {
      state.corrected=now;
      // After a goal is taken away, the same score can be reached again by a new goal.
      watch.seen=watch.seen.filter(key=>{
        const [x,y]=key.startsWith('score|')?key.slice(6).split('-').map(Number):[0,0];
        return x<=h && y<=a;
      });
      const key='corrected|'+home+'-'+away+'|'+row.scores.join('-');
      tellIncident(id,watch,key,'Score corrected',body,{eventType:'VAR_GOAL_DISALLOWED',scores:row.scores,quick:true});
    } else if (step==='HOME' || step==='AWAY') {
      if (scored) continue; // Both sides scored since the last reading. One alert shows the new score.
      scored=true;
      // The page must not announce an earlier goal of the same reading afterwards.
      for (let x=home;x<=h;x++) for (let y=away;y<=a;y++) {
        const key=scoreKey([x,y]);
        if ((x!==home || y!==away) && (x!==h || y!==a) && !watch.seen.includes(key)) watch.seen.push(key);
      }
      const team=both?'':String(watch.codes[step==='HOME'?0:1]);
      tellIncident(id,watch,scoreKey(row.scores),both?'Goals':'Goal · '+watch[team],body,
        {eventType:'GOAL',teamId:team,scores:row.scores,clock,quick:true});
    } else tellIncident(id,watch,alertNames[step]+'||||',alertNames[step],body,{eventType:step,scores:row.scores,clock,quick:true});
  }
  saveWatches();
}
function tellIncident(id,watch,key,title,body,e) {
  if (watch.seen.includes(key)) return;
  watch.seen.push(key);
  if (disabledEvents.has(e.eventType)) return;
  announce(title,body);
  if (!nativeAlert({type:'event',id,key,title,body,incident:e})) webMatchAlert(e.eventType,title,body,id+key,id);
}

// Commentary timestamps are UTC, and its "penalty lost" team is the defending side.
// Check it separately: the timeline often includes only the outcome of a kick.
const penaltyPolls=new Map();
const awardTypes=new Set(['PENALTY_AWARDED','PENALTY_WON','VAR_PENALTY_AWARDED']);
const penaltyResults=new Set(['PENALTY_SCORED','PENALTY_SAVED','PENALTY_MISSED','VAR_PENALTY_OVERTURNED']);
function penaltyDecision(id,watch,team,at,now) {
  if (!watch[team] || !Number.isFinite(at) || at<watch.since || at<watch.kickoff ||
      at>now+5000 || now-at>45000 || mutedGames.has(id)) return;
  const prefix='award|'+team+'|';
  if (watch.seen.some(key=>key.startsWith(prefix) && Math.abs(at-Number(key.slice(prefix.length)))<90000)) return;
  const key=prefix+at;
  watch.seen.push(key);
  saveWatches();
  if (disabledEvents.has('PENALTY_AWARDED')) return;
  const title='Penalty awarded · '+watch[team],body=watch.title;
  const incident={eventType:'PENALTY_AWARDED',teamId:team,isoTimestampUtc:new Date(at).toISOString()};
  announce(title,body);
  if (!nativeAlert({type:'event',id,key,title,body,incident}))
    webMatchAlert(incident.eventType,title,body,id+key,id);
}

function checkDecisions(id,watch,timeline,comments=[],now=Date.now()) {
  if (!watch || subscriptions.get(id)!==watch) return;
  let resolved=watch.lastPenaltyResult || 0;
  const awards=[];
  for (const e of timeline) {
    const at=Date.parse(e.isoTimestampUtc);
    if (!Number.isFinite(at) || at>now+5000) continue;
    if (penaltyResults.has(e.eventType)) resolved=Math.max(resolved,at);
    if (awardTypes.has(e.eventType)) awards.push([String(e.teamId),at]);
  }
  const teams=Object.keys(watch).filter(key=>/^\d+$/.test(key));
  for (const row of comments) {
    const at=Date.parse(String(row?.timestamp).replace(' ','T')+'Z');
    if (!Number.isFinite(at) || at>now+5000) continue;
    if (/^penalty (goal|miss|saved?|post|overturned|cancelled)/.test(row.type)) resolved=Math.max(resolved,at);
    const team=String(row.team1);
    if (teams.length!==2 || !teams.includes(team)) continue;
    if (row.type==='penalty lost') awards.push([teams.find(t=>t!==team),at]);
    if (row.type==='penalty won' || row.type==='penalty awarded') awards.push([team,at]);
  }
  if (resolved>(watch.lastPenaltyResult || 0)) {
    watch.lastPenaltyResult=resolved;
    saveWatches();
  }
  for (const [team,at] of awards) if (at>resolved) penaltyDecision(id,watch,team,at,now);
}

// Share the latest page between penalty alerts and the open match. Older pages
// use the provider's cursor and must never trigger notifications.
const recentCommentary=new Map(), commentaryBackoff=new Map();
async function fetchCommentary(id,cursor='') {
  if (!/^\d{7}$/.test(id) || commentaryBackoff.get(id)>Date.now()) return null;
  if (pagedMatches.has(id)) {
    const page=await matchPage(id);
    return page && pageCommentary(page);
  }
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),4500);
  try {
    const query=cursor?'_limit=96&_sort=timestamp:desc&_next='+encodeURIComponent(cursor):
      '_limit=24&_sort=timestamp:desc';
    const response=await fetch(leagueRoot+'v1/matches/'+id+'/commentary?'+query,
      {credentials:'omit',cache:'no-cache',signal:controller.signal});
    if (response.status===429) commentaryBackoff.set(id,Date.now()+60000);
    if (!response.ok) return null;
    const page=await response.json();
    return Array.isArray(page?.data)?page:null;
  } catch { return null; }
  finally { clearTimeout(timer); }
}
function latestCommentary(id,now=Date.now()) {
  const cached=recentCommentary.get(id);
  if (cached && now<cached.until) return cached.request;
  const request=fetchCommentary(id);
  recentCommentary.set(id,{until:now+5000,request});
  if (recentCommentary.size>20) recentCommentary.delete(recentCommentary.keys().next().value);
  return request;
}

async function pollPenalties(id,watch,now) {
  if (!/^\d{7}$/.test(id) || pagedMatches.has(id) || disabledEvents.has('PENALTY_AWARDED') || penaltyPolls.get(id)>now) return;
  penaltyPolls.set(id,now+5000);
  const page=await latestCommentary(id,now);
  if (page) checkDecisions(id,watch,scoreFeeds.get(id)?.timeline || [],page.data);
}

function handleIncidents(id,feed) {
  const watch=subscriptions.get(id);
  if (!watch || !feed.timeline) return;
  const before=watch.seen.length;
  checkDecisions(id,watch,feed.timeline);
  // A page written before a goal was taken away still lists that goal.
  const outdated=feed.page?.at<watch.quick?.corrected;
  const incidents=newIncidents(watch,feed.timeline.filter(e=>!awardTypes.has(e.eventType) && !(outdated && e.scores)),Date.now());
  if (feed.penalties) {
    for (const [team,totals] of Object.entries(feed.penalties)) {
      for (const [label,count] of Object.entries(totals)) {
        // Totals have no timestamp. Never reconstruct an award or replay a first snapshot.
        if (label==='Penalty awarded') continue;
        const prior=watch.penalties?.[team]?.[label] ?? count;
        const key=label+'|total|'+team+'|'+count;
        if (count>prior && !watch.seen.includes(key) && !feed.timeline.some(e=>String(e.teamId)===team &&
            alertNames[e.eventType]===label && Math.abs(Date.now()-Date.parse(e.isoTimestampUtc))<120000)) {
          watch.seen.push(key);
          incidents.push({label,key,e:{teamId:team,eventType:Object.keys(alertNames).find(k=>alertNames[k]===label)}});
        }
      }
    }
    watch.penalties=feed.penalties;
  }
  for (const {label,key,e} of incidents) {
    const goal=e.scores && scoreKey(e.scores), told=goal && watch.seen.includes(goal);
    if (goal && !told) watch.seen.push(goal);
    if (disabledEvents.has(e.eventType)) continue;
    const player=e.playerName || players.find(p=>p.kit===String(e.playerId))?.name;
    const team=watch[e.teamId];
    const title=[label,player || team].filter(Boolean).join(' · ');
    const scores=e.scores || feed.scores, body=scores?watch.title.replace(' vs ',' '+scores.join('–')+' '):watch.title;
    if (!told) announce(title,body);
    // Android adds the scorer to the goal alert that is already out.
    if (!nativeAlert({type:'event',id,key,title,body,incident:e}) && !told) webMatchAlert(e.eventType,title,body,id+key,id);
  }
  if (watch.seen.length!==before || incidents.length) saveWatches();
}

async function checkPulse(f,details,manual=false) {
  const id=String(f.code);
  if (!/^\d{7}$/.test(id)) return false;
  const pending=pulsePending.get(id);
  if (pending) {
    if (!manual) return pending;
    // Finish the scheduled poll first so its older result cannot undo a pull.
    await pending;
    if (openGame?.game.id!==id || !openGame.game.live) return false;
    if (pulsePending.has(id)) return pulsePending.get(id);
  }
  const feed=scoreFeeds.get(id)||{};
  if (feed.retry>Date.now()) return false;
  f={...f,codes:teamCodes(f)};
  if (pagedMatches.has(id)) {
    if (!manual && feed.asked>Date.now()-pageInterval) return false;
    feed.asked=Date.now();
    scoreFeeds.set(id,feed);
    const request=matchPage(id,manual?5000:pageInterval).then(page=>{
      const pulse=page && pagePulse(page);
      if (pulse) feed.page=pulse;
      return acceptPulse(f,pulse && latestScore(pulse,feed.fast),pulse?.timeline,null,feed,manual);
    }).finally(()=>pulsePending.delete(id));
    pulsePending.set(id,request);
    return request;
  }
  async function read(version,suffix='') {
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),6500);
    try {
      // Respect the league's HTTP cache and never overlap a poll for the same match.
      const response=await fetch(leagueRoot+'v'+version+'/matches/'+id+suffix,
        {credentials:'omit',signal:controller.signal,cache:manual?'no-cache':'default'});
      if (response.status===429) feed.retry=Date.now()+60000;
      return response.ok?await response.json():null;
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }
  const request=Promise.all([read(2),read(1,'/timeline'),details && read(3,'/stats')])
    .then(([summary,events,rows])=>acceptPulse(f,summary,events,rows,feed,manual))
    .finally(()=>pulsePending.delete(id));
  pulsePending.set(id,request);
  return request;
}

// The newer of a page's score and the one from the league's quicker source. A finished page is final.
function latestScore({summary,at},fast) {
  if (!fast || summary.period==='FullTime' || at>=fast.at) return summary;
  const side=i=>({...summary[i?'awayTeam':'homeTeam'],score:fast.scores[i]});
  // Some sources do not name the half. Play is on again if the score moved well after the page's half-time whistle.
  const resumed=summary.period==='HalfTime' && fast.at>at+15*60000;
  return {...summary,period:fast.period || (resumed?'Live':summary.period),clock:fast.minute || summary.clock,homeTeam:side(0),awayTeam:side(1)};
}
function receiveScore(f,row,at) {
  const id=String(f.code), feed=scoreFeeds.get(id) || {}, mark=[row.period,row.minute,...row.scores].join();
  quickAlerts(id,{...row,read:at});
  // Without its own time, a score is as new as the last change in it.
  feed.fast={period:row.period,minute:row.minute,scores:row.scores,mark,
    at:row.changed || (feed.fast?.mark===mark?feed.fast.at:at)};
  const [home,away]=teamCodes(f);
  const page=feed.page || {at:0,summary:{matchId:id,seasonId:seasonConfig.id,competitionId:'8',period:'Live',clock:0,
    homeTeam:{id:home},awayTeam:{id:away}}};
  return acceptPulse(f,latestScore(page,feed.fast),feed.page?.timeline,null,feed);
}

function acceptPulse(f,summary,events,rows,feed=scoreFeeds.get(String(f.code))||{},manual=false) {
  const id=String(f.code);
  const [home,away]=teamCodes(f);
  if (!summary || String(summary.matchId)!==id || summary.seasonId!==seasonConfig.id || summary.competitionId!=='8' ||
      Number(summary.homeTeam?.id)!==home || Number(summary.awayTeam?.id)!==away) {
    feed.retry=Math.max(feed.retry||0,Date.now()+10000);
    scoreFeeds.set(id,feed);
    return;
  }
  if (!['FirstHalf','HalfTime','SecondHalf','FullTime','Live'].includes(summary.period)) return;
  const scores=[summary.homeTeam.score,summary.awayTeam.score];
  if (!scores.every(n=>Number.isInteger(n) && n>=0 && n<100)) return;
  const changed=feed.period!==summary.period || feed.scores?.join()!==scores.join() ||
    Date.now()-feed.checked>=pulseLife(id);
  const stats=statsForGame(rows,home,away);
  if (stats && rows.every(r=>Number.isInteger(r.stats?.penaltySave)))
    feed.penalties=Object.fromEntries(rows.map(({teamId,stats:s})=>[teamId,{
      'Penalty saved':s.penaltySave,
      'Penalty missed':(s.attPenMiss||0)+(s.attPenPost||0)
    }]));
  const statsChanged=stats && JSON.stringify(feed.stats)!==JSON.stringify(stats);
  if (stats) feed.stats=stats;
  const eventsChanged=Array.isArray(events) && JSON.stringify(feed.timeline)!==JSON.stringify(events);
  if (eventsChanged) feed.timeline=events;
  Object.assign(feed,{period:summary.period,minute:Number(summary.clock)||0,scores,checked:Date.now()});
  scoreFeeds.set(id,feed);
  handleIncidents(id,feed);
  const stale=Date.now()>=fixtureValidUntil;
  if (!pagedMatches.has(id) && atHome()) fixtureValidUntil=Math.max(fixtureValidUntil,feed.checked+30000);
  if (changed || stale || manual) {
    // The first pulse can beat the full season request on a cold start.
    const current=scoredSchedule();
    if (fixtureList) fixtureList=current;
    syncOpenMatch(current);
    if (onFixturePage()) drawSchedule();
    if (onTablePage()) renderLeagueTable();
    if (!onAllLeagues()) showLiveCount(current.filter(m=>m.started && !isFinal(m)).length);
  }
  if ((statsChanged || eventsChanged) && openGame?.game.id===id) paintMatch();
  return true;
}

// Share the watch and deduplication key between a match bell and either club bell.
const lineupChecks=new Map();
const lineupWindow=2*60*60*1000;
function lineupReady(game,official) {
  const id=game.id,watch=subscriptions.get(id);
  if (!watch || watch.seen.includes('lineups') || !official?.home || !official?.away ||
      !(game.time>Date.now()) || watch.kickoff!==game.time || mutedGames.has(id)) return;
  watch.seen.push('lineups');
  lineupChecks.delete(id);
  saveWatches();
  saveOfficialSheets(game,official);
  if (disabledEvents.has('LINEUPS')) return;
  const title='Official lineups are in',body=watch.title;
  if (nativeAlert({type:'event',key:'lineups',id,title,body,incident:{eventType:'LINEUPS'}})) return;
  const target={id,lineup:true};
  announce(title,body,()=>openAlertFixture(target));
  webMatchAlert('LINEUPS',title,body,'lineups-'+id,target);
}

function receiveWatchedSheets(id,request,data) {
  const check=lineupChecks.get(id);
  if (!check || request!==check.request || !subscriptions.has(id)) return;
  check.next=Date.now()+(pagedMatches.has(id)?60000:10000);
  const {game}=check;
  try {
    const home=leagueSheet(data?.home_team,game.home),away=leagueSheet(data?.away_team,game.away);
    if (!home || !away || ![...home.rows.flat(),...away.rows.flat()].every(p=>p.name.trim())) return;
    lineupReady(game,{home,away});
  } catch { /* Wait for complete sheets from both teams. */ }
}

function pollLineupAlerts(fixtures,now) {
  const ids=[];
  for (const f of fixtures) {
    const id=String(f.code),watch=subscriptions.get(id),time=Date.parse(f.kickoff_time);
    if (!watch || watch.seen.includes('lineups') || mutedGames.has(id) || f.started || isFinal(f) ||
        !(time>now && time-now<=lineupWindow)) {
      lineupChecks.delete(id);
      continue;
    }
    const [home,away]=teamCodes(f), game={id,time,home,away};
    const cached=readOfficialSheets(game);
    if (cached?.home && cached?.away) {lineupReady(game,cached);continue;}
    if (!document.hidden && openPreview?.game.id===id) continue;
    const check=lineupChecks.get(id);
    if (check?.game.time===time && check.next>now) continue;
    const paged=pagedMatches.has(id);
    if (paged && pageQuiet(time,now)) continue;
    lineupChecks.set(id,{game,request:now,next:now+(paged?60000:15000)});
    if (paged) matchPage(id).then(page=>receiveWatchedSheets(id,now,pageSheets(page)));
    else ids.push(id);
  }
  if (!ids.length) return;
  if (embedded) {
    window.parent.postMessage({type:'touchline-check-lineups',ids,request:now},'*');
    return;
  }
  for (const id of ids) {
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),9000);
    fetch(android || pagesHost?'/live/lineups/'+id:leagueRoot+'v3/matches/'+id+'/lineups',
      {cache:'no-store',credentials:'omit',signal:controller.signal})
      .then(response=>response.ok?response.json():null).catch(()=>null)
      .then(data=>receiveWatchedSheets(id,now,data)).finally(()=>clearTimeout(timer));
  }
}

function kickoffReminder(id,watch,kickoff,now) {
  if (disabledEvents.has('REMINDER') || now>=kickoff) return;
  const due=kickoff-reminderMinutes*60000;
  if (!Number.isFinite(due) || now<due || watch.since>due || mutedGames.has(id)) return;
  const key='reminder:'+kickoff;
  if (watch.seen.includes(key)) return;
  watch.seen.push(key);
  saveWatches();
  if (nativeAlert({type:'reminder',id,kickoff})) return;
  const target={id,preview:true};
  const left=Math.ceil((kickoff-now)/60000);
  const title='Kickoff in '+left+(left===1?' minute':' minutes');
  const body=watch.title+' · '+fixtureTime.format(new Date(kickoff));
  announce(title,body,()=>openAlertFixture(target));
  webMatchAlert('REMINDER',title,body,'reminder-'+id,target);
}

function openAlertFixture(detail) {
  const id=typeof detail==='string'?detail:detail?.id;
  if (!/^\d{7}$/.test(id)) return;
  const owner=subscriptions.get(id)?.league || pagedMatches.get(id)?.id || detail?.league;
  const open=document.querySelector('dialog[open]');
  if (open) {
    open.addEventListener('close',()=>openAlertFixture(detail),{once:true});
    dismissDialog(open);
    return;
  }
  if (owner && owner!==league.id) setLeague(owner);
  pendingFixture=id;
  pendingTab=detail?.lineup===true?'Lineup':detail?.preview===true?'Preview':'';
  // A match picked from a list opens from the saved schedule. An alert waits for the latest one.
  pendingKnown=detail?.known===true;
  pendingUntil=Date.now()+60000;
  if (embedded && !onFixturePage()) {
    embeddedView='#fixtures';
    render();
  } else if (!embedded) location.hash='#fixtures';
  if (!onAllLeagues()) window.scrollTo(0,0);
  checkResults(true);
  pollLive();
}

function showPendingFixture(now) {
  if (!pendingFixture || !clubFeed) return;
  if (now>pendingUntil) {pendingFixture='';return;}
  const fixtures=pendingKnown?scoredSchedule():fixtureList || (pendingTab?[...(clubFeed.upcoming || []),...(clubFeed.completed || [])]:[]);
  const games=splitFixtures(fixtures,clubFeed.fplTeams,now);
  const played=[...games.live,...games.finished].find(g=>g.id===pendingFixture);
  const next=pendingTab && games.upcoming.find(g=>g.id===pendingFixture);
  if (!played && !next) return;
  const tab=pendingTab;
  pendingFixture='';
  pendingTab='';
  const names=new Map(clubFeed.clubs.map(c=>[c.code,c.name]));
  if (played) showMatch(played,names);
  else showFixturePreview(next,names,previewTabs.indexOf(tab));
}

function moveKickoff(id,watch,kickoff) {
  if ((kickoff || 0)===(watch.kickoff || 0)) return;
  watch.kickoff=kickoff || 0;
  saveWatches();
  nativeAlert({type:'reschedule',id,kickoff:watch.kickoff});
}

// Bells keep working for matches in leagues that are not on screen.
function pollOtherLeagues(now,offline) {
  const upcoming=[];
  for (const [id,watch] of subscriptions) {
    const {kickoff,codes}=watch;
    if (!watch.league || watch.league===league.id || !kickoff || !codes) continue;
    const f={code:Number(id),codes,kickoff_time:new Date(kickoff).toISOString()};
    if (now<kickoff) {
      kickoffReminder(id,watch,kickoff,now);
      upcoming.push(f);
      if (now<kickoff-30000) continue;
    }
    if (offline || (pagedMatches.has(id) && pageQuiet(kickoff,now))) continue;
    const over=scoreFeeds.get(id)?.timeline?.some(e=>e.eventType==='SECOND_HALF_END');
    if (over || now-kickoff>4*3600000) {
      subscriptions.delete(id);
      saveWatches();
      nativeAlert({type:'off',id});
    } else checkPulse(f,false);
  }
  return upcoming;
}

function pollLive() {
  if (pendingFixture && !document.hidden) showPendingFixture(Date.now());
  pollAllLeagues(Date.now());
  if (!clubFeed) return;
  const offline=navigator.onLine===false;
  const now=Date.now();
  const visible=!document.hidden && (onFixturePage() || onTablePage() || (openGame?.tab==='table' && !openGame.historical));
  for (const f of fixtureList || clubFeed.upcoming || []) {
    const id=String(f.code), watched=subscriptions.has(id), selected=openGame?.game.id===id;
    if (!watched && !visible && (document.hidden || !selected)) continue;
    const kickoff=Date.parse(f.kickoff_time);
    const watch=subscriptions.get(id);
    if (watch) moveKickoff(id,watch,kickoff);
    if (watch && !f.started && !isFinal(f)) kickoffReminder(id,watch,kickoff,now);
    if (offline) continue;
    if (isFinal(f)) {
      if (watched && now-kickoff<4*3600000 && !scoreFeeds.get(id)?.timeline?.some(e=>e.eventType==='SECOND_HALF_END'))
        checkPulse(f,false);
      else if (watched) { subscriptions.delete(id); saveWatches(); nativeAlert({type:'off',id}); }
      continue;
    }
    if (!f.started && pagedMatches.has(id) && pageQuiet(kickoff,now)) continue;
    if (f.started || (kickoff && now>=kickoff-30000 && now<kickoff+3*3600000)) {
      if (watch && now>=kickoff && !(document.hidden && ['ready','battery'].includes(trackerState))) pollPenalties(id,watch,now);
      checkPulse(f,selected || watched);
    }
  }
  if (!offline && ((visible && !onAllLeagues()) || (!document.hidden && openGame?.game.live))) pollScores(fixtureList || clubFeed.upcoming || [],now);
  const elsewhere=pollOtherLeagues(now,offline);
  if (!offline && subscriptions.size && !disabledEvents.has('LINEUPS'))
    pollLineupAlerts([...(fixtureList || clubFeed.upcoming || []),...elsewhere],now);
  if (document.hidden) return;
  document.querySelectorAll('[data-clock]').forEach(el=>{
    const id=el.dataset.clock,feed=scoreFeeds.get(id);
    if (!feed?.checked || now-feed.checked>=pulseLife(id)) return;
    // Writing the same text again would still make the phone lay the page out.
    const label=liveLabel({id,minute:feed.minute},now);
    if (el.textContent!==label) el.textContent=label;
  });
}

function restoreWatches() {
  try {
    for (const [id,watch] of JSON.parse(localStorage.getItem(alertKey)||'[]'))
      if (/^\d{7}$/.test(id) && Array.isArray(watch?.seen)) {
        // Bells saved before other leagues arrived are all for the Premier League.
        watch.league ||= homeLeague.id;
        watch.codes ||= Object.keys(watch).filter(key=>/^\d+$/.test(key)).map(Number)
          .sort(code=>String(watch.title).startsWith(watch[code]+' vs ')?-1:1);
        subscriptions.set(id,watch);
        rememberMatches([{code:id}],leagueOf(watch.league));
      }
    const prefs=JSON.parse(localStorage.getItem(alertKey+'-teams')||'{}');
    for (const code of prefs.clubs || []) if (Number.isInteger(code)) followedClubs.add(code);
    for (const id of prefs.muted || []) if (/^\d{7}$/.test(id)) mutedGames.add(id);
  } catch { /* No saved subscriptions. */ }
}

function bindLiveAlerts() {
  restoreWatches();
  try {
    const raw=localStorage.getItem(settingsKey);
    if (raw) {
      readAlertSettings(raw);
      nativeAlert({type:'settings',minutes:reminderMinutes,disabled:[...disabledEvents]});
    }
  } catch { /* Keep defaults when storage is unavailable. */ }
  if (!window.TouchlineAlerts) {
    try { desktopOff=localStorage.getItem(desktopKey)==='off'; } catch { /* Session only. */ }
    window.addEventListener('storage',event=>{
      if (event.key===settingsKey) {
        try { readAlertSettings(event.newValue); } catch { return; }
        if ($('alertMinutes')) openAlertSettings();
      }
      if (event.key===desktopKey) {
        desktopOff=event.newValue==='off';
        refreshDesktop();
      }
    });
    window.addEventListener('focus',()=>refreshDesktop());
    document.addEventListener('visibilitychange',()=>{if (!document.hidden) refreshDesktop();});
  }
  document.addEventListener('toggle',event=>{
    if (testingSound && !event.target.open && event.target.contains(testingSound.button)) stopSoundTest();
  },true);
  document.addEventListener('visibilitychange',()=>{if (document.hidden) stopSoundTest();});
  document.addEventListener('click',event=>{
    const desktop=event.target.closest('[data-desktop]');
    if (desktop && !window.TouchlineAlerts) {
      const action=desktop.dataset.desktop;
      if (action==='enable') requestWebAlerts(true);
      else if (action==='disable') saveDesktopChoice(true);
      else if (action==='refresh') refreshDesktop();
      else if (action==='test' && desktopAlert('Test notification','Match alerts will appear here when Farpost is in the background.','test',null,false,true))
        refreshDesktop('Test sent. If it doesn’t appear, check Windows notifications and Do not disturb.');
      return;
    }
    const sound=event.target.closest('[data-test-sound]');
    if (sound) {
      testAlertSound(sound);
      return;
    }
    const tracker=event.target.closest('[data-tracker]');
    if (tracker) {
      nativeAlert({type:'tracker',enabled:tracker.dataset.tracker==='on'});
      return;
    }
    if (event.target.closest('[data-locked-test]')) {
      nativeAlert({type:'locked-test'});
      announce('Lock your phone now','Three test alerts arrive: after ten seconds, one minute and three minutes.');
      return;
    }
    if (event.target.closest('[data-alert-log]')) {
      nativeAlert({type:'alert-log'});
      return;
    }
    const team=event.target.closest('[data-follow]');
    if (team) {
      const result=toggleTeam(Number(team.dataset.follow));
      if (!result) return;
      team.setAttribute('aria-pressed',String(result.enable));
      team.querySelector('svg').outerHTML=bellIcon(result.enable);
      const summary=team.closest('details').querySelector('summary');
      summary.querySelector('svg').outerHTML=bellIcon(followedClubs.size);
      summary.querySelector('small').textContent=followedClubs.size?followedClubs.size+' followed':'Choose teams';
      drawSchedule();
      announce(result.enable?'Team alerts on':'Team alerts off',result.name);
      return;
    }
    const button=event.target.closest('[data-watch]');
    if (button) toggleBell(button.dataset.watch);
  });
  if (window.TouchlineAlerts) {
    window.TouchlineAlerts.onmessage=e=>{
      if (typeof e.data==='string' && e.data.startsWith('sheet:')) {
        acceptTrackerSheet(e.data.slice(6));
        return;
      }
      if (typeof e.data==='string' && e.data.startsWith('log:')) {
        showAlertLog(JSON.parse(e.data.slice(4)));
        return;
      }
      const result=/^preview:(\d+):(done|silent|muted|error)$/.exec(e.data);
      if (result) {
        if (testingSound?.request===Number(result[1])) stopSoundTest(result[2],false);
        return;
      }
      if (!['off','ready','battery','alarms','notifications'].includes(e.data)) return;
      trackerState=e.data;
      if ($('trackerControl')) $('trackerControl').innerHTML=trackerControl();
      offerTrackerSetup();
    };
    const refreshTracker=()=>nativeAlert({type:'tracker-status'});
    window.addEventListener('touchline-resume',refreshTracker);
    document.addEventListener('visibilitychange',()=>{if (!document.hidden) refreshTracker();});
    refreshTracker();
  }
  window.addEventListener('touchline-fixture',e=>openAlertFixture(e.detail));
  window.addEventListener('message',event=>{
    if (event.source!==window.parent || event.data?.type!=='touchline-watched-sheets') return;
    for (const [id,data] of Object.entries(event.data.sheets || {}))
      receiveWatchedSheets(id,event.data.request,data);
  });
  window.addEventListener('online',pollLive);
  document.addEventListener('visibilitychange',pollLive);
  setInterval(pollLive,1000);
}
