// Only the open match is polled. Ignore responses for a closed or replaced dialog.
let openGame = null, matchRequest = 0, matchTimer;

const recentReports=new Map();

function playerRating(player,stats) {
  const valid=value=>Number.isFinite(value) && value>0 && value<=10;
  if (valid(player?.performance?.rating)) return player.performance.rating;
  if (valid(stats?.rating)) return stats.rating;
  for (const group of Array.isArray(stats?.stats)?stats.stats:[]) {
    for (const field of Object.values(group?.stats || {})) {
      if (field?.key==='rating_title' && valid(field.stat?.value)) return field.stat.value;
    }
  }
  return null;
}

function ratedLineup(official,reported,byOpta) {
  if (!official) return reported;
  const players=[...(reported?.rows.flat() || []),...(reported?.bench || [])];
  const enrich=p=>{
    const match=players.find(q=>q.opta && q.opta===p.opta) || byOpta?.get(p.opta) ||
      players.find(q=>!q.opta && q.number!=null && String(q.number)===String(p.number));
    return {...p,fotmob:match?.fotmob,rating:match?.rating ?? null,subOn:match?.subOn,subOff:match?.subOff};
  };
  return {...official,rows:official.rows.map(row=>row.map(enrich)),bench:official.bench.map(enrich)};
}

function reportFromPage(page, source, game) {
  const {general,header,content} = page || {};
  const status = header?.status;
  if (!source || String(general?.matchId)!==source || Number(general.leagueId)!==league.fotmob ||
      status?.started!==true || status.cancelled || status.utcTime?.slice(0,10)!==game.date) return null;
  const scores = header.teams?.map(t=>t.score);
  if (!game.live && (!status.finished || scores?.join()!==game.scores?.join())) return null;
  const events=[], changes=new Map(), stats={};
  for (const e of content?.matchFacts?.events?.events || []) {
    if (!['Goal','Card','Substitution','MissedPenalty','VAR'].includes(e.type)) continue;
    const time=String(e.time)+(e.overloadTime?'+'+e.overloadTime:'');
    let kind=e.type, detail=e.nameStr || e.player?.name || '';
    if (kind==='Substitution') {
      const [on,off]=e.swap || [];
      if (!on || !off) continue;
      changes.set(on.id+'',{...changes.get(on.id+''),subOn:time});
      changes.set(off.id+'',{...changes.get(off.id+''),subOff:time});
      detail=on.name+' on · '+off.name+' off';
    } else if (kind==='Card') {
      kind=({Yellow:'Yellow card',Red:'Red card',YellowRed:'Second yellow card'})[e.card] || 'Card';
    } else if (kind==='Goal') {
      kind=e.ownGoal?'Own goal':'Goal';
      detail=[detail,e.goalDescription!==kind && e.goalDescription,e.assistStr].filter(Boolean).join(' · ');
    } else if (kind==='MissedPenalty') kind='Missed penalty';
    events.push({time,kind,detail,home:e.isHome,player:e.player?.id ?? e.playerId,assist:e.assistPlayerId,
      on:e.swap?.[0]?.id,off:e.swap?.[1]?.id});
  }
  const labels={BallPossesion:'Possession (%)',expected_goals:'Expected goals',total_shots:'Shots',
    ShotsOnTarget:'Shots on target',big_chance:'Big chances',corners:'Corners',Offsides:'Offsides',
    accurate_passes:'Accurate passes',keeper_saves:'Saves',fouls:'Fouls committed',
    yellow_cards:'Yellow cards',red_cards:'Red cards'};
  for (const group of content?.stats?.Periods?.All?.stats || []) {
    for (const s of group.stats || []) {
      if (Object.hasOwn(labels,s.key) && Array.isArray(s.stats) && s.stats.length===2)
        stats[labels[s.key]]=s.stats;
    }
  }
  const lineup=content?.lineup;
  function sheet(side) {
    if (lineup?.lineupType!=='standard' || side?.starters?.length!==11) return null;
    const shape=[1,...String(side.formation).split('-').map(Number)];
    if (shape.some(n=>!Number.isInteger(n)||n<1) || shape.reduce((a,b)=>a+b,0)!==11) return null;
    function player(p) {
      const rating=playerRating(p,content.playerStats?.[p.id]);
      return {name:p.name,number:p.shirtNumber,fotmob:String(p.id),opta:atHome()?String(content.playerStats?.[p.id]?.optaId || ''):String(p.id),captain:p.isCaptain===true,
        rating:Number.isFinite(rating) && rating>0 && rating<=10?rating:null,...changes.get(String(p.id))};
    }
    const starters=side.starters.map(player);
    return {formation:side.formation,rows:shape.map(size=>starters.splice(0,size).reverse()),bench:(side.subs || []).map(player)};
  }
  const byOpta=new Map();
  for (const [fotmob,player] of Object.entries(content?.playerStats || {})) {
    if (player?.optaId) byOpta.set(String(player.optaId),{fotmob,rating:playerRating(null,player),...changes.get(fotmob)});
  }
  const clock=String(status.liveTime?.long || '').match(/^\d{1,3}:\d{2}$/)?.[0];
  return {source,scores,events,stats,byOpta,clock,home:sheet(lineup?.homeTeam),away:sheet(lineup?.awayTeam)};
}

function leagueSheet(side,code) {
  if (Number(side?.teamId)!==code || !Array.isArray(side?.formation?.lineup) || !Array.isArray(side.players)) return null;
  const lineup=side.formation.lineup;
  const starters=new Set(lineup.flat().map(String));
  if (starters.size!==11 || lineup.flat().length!==11 || lineup[0].length!==1 ||
      lineup.slice(1).map(row=>row.length).join('-')!==side.formation.formation) return null;
  const roster=new Map(side.players.map(p=>[String(p.id),{opta:String(p.id),
    name:p.knownName || [p.firstName,p.lastName].filter(Boolean).join(' '),number:p.shirtNum,captain:p.isCaptain===true}]));
  if ([...starters].some(id=>!roster.has(id))) return null;
  return {formation:side.formation.formation,rows:lineup.map(row=>row.map(id=>roster.get(String(id))).reverse()),
    bench:[...roster.values()].filter(p=>!starters.has(p.opta))};
}

// Shown while there is no match report. The fantasy feed lists who did what, and the league's timeline adds when.
function fixtureActions(game,timeline=[]) {
  const labels={goals_scored:'Goal',own_goals:'Own goal',red_cards:'Red card',yellow_cards:'Yellow card',
    penalties_missed:'Missed penalty',penalties_saved:'Penalty save'};
  const types={goals_scored:['GOAL','PENALTY_SCORED'],own_goals:['OWN_GOAL'],yellow_cards:['YELLOW_CARD'],
    red_cards:['RED_CARD','SECOND_YELLOW','SECOND_YELLOW_CARD']};
  const events=[];
  for (const action of game.actions || []) {
    if (!Object.hasOwn(labels,action.identifier)) continue;
    for (const side of ['h','a']) for (const entry of action[side] || []) {
      const p=players.find(p=>p.id===String(entry.element));
      if (!p) continue;
      const event={kind:labels[action.identifier],home:side==='h',opta:p.kit,detail:p.name};
      const times=timeline.filter(e=>String(e.playerId)===p.kit && types[action.identifier]?.includes(e.eventType)).map(leagueMinute);
      if (times.length===entry.value) events.push(...times.map(time=>({...event,time})));
      else events.push({...event,detail:p.name+(entry.value>1?' × '+entry.value:'')});
    }
  }
  return events;
}

function eventMinute(e) {
  const [m,a=0]=String(e.time).split('+').map(Number);
  return m*100+a;
}

function timelineEntry(e,home,away,index=0) {
  const type=e.kind.toLowerCase();
  const team=e.home===true?home:e.home===false?away:'';
  return '<li class="'+matchEventTone(type)+'"><button type="button" class="timeline-link" data-incident="'+index+
    '" title="View in Commentary"><b>'+(e.time?escapeText(e.time)+'′':'–')+'</b>'+
    '<span class="timeline-symbol">'+matchEventIcon(type)+'</span><span class="timeline-description"><strong>'+escapeText(e.kind)+
    '</strong><span>'+escapeText(e.detail)+'</span></span>'+(team?clubLabel(team):'')+'</button></li>';
}

function leagueMinute(e) {
  const offset=e.seconds===0 && ['GOAL','PENALTY_SCORED','OWN_GOAL'].includes(e.eventType)?0:1;
  const minute=Number(e.minutes)+offset, end=String(e.periodId)==='1'?45:90;
  return minute>end?end+'+'+(minute-end):String(minute);
}

// Annotate a copy on every refresh so corrections also remove old markers.
function matchSheet(sheet,home,events,timeline) {
  if (!sheet) return null;
  const copy=p=>({...p});
  const rows=sheet.rows.map(row=>row.map(copy)),bench=(sheet.bench || []).map(copy);
  const roster=[...rows.flat(),...bench];
  const byOpta=id=>roster.find(p=>p.opta && String(p.opta)===String(id));
  const byPlayer=(id,name)=>roster.find(p=>id!=null?String(p.fotmob)===String(id):p.name===name);
  function card(p,kind) {
    if (p && (!p.card || kind!=='Yellow card')) p.card=kind;
  }
  function swap(on,off,time) {
    if (!on || !off || on===off) return;
    off.subOff=time;
    on.subOn=time;
  }
  for (const e of events) {
    if (e.home!=null && e.home!==home) continue;
    if (e.kind==='Substitution') {
      const [on,off]=e.detail.split(' on · ');
      swap(byPlayer(e.on,on),byPlayer(e.off,off?.replace(/ off$/,'')),e.time);
    } else if (e.kind.endsWith(' card')) card(byPlayer(e.player,e.detail),e.kind);
  }
  // Each player keeps their original spot, even if a substitute later comes off.
  const cards={YELLOW_CARD:'Yellow card',RED_CARD:'Red card',SECOND_YELLOW:'Second yellow card',SECOND_YELLOW_CARD:'Second yellow card'};
  for (const e of timeline) {
    const p=byOpta(e.playerId);
    if (!p) continue;
    if (cards[e.eventType]) card(p,cards[e.eventType]);
    if (e.eventType==='PLAYER_SUBSTITUTE_OFF') p.subOff ||= leagueMinute(e);
    if (e.eventType==='PLAYER_SUBSTITUTE_ON') p.subOn ||= leagueMinute(e);
  }
  return {...sheet,rows,bench};
}

function creditGoals(sheet,goals) {
  if (!sheet) return;
  const team=[...sheet.rows.flat(),...sheet.bench];
  for (const p of team) {p.goals=0;p.assists=0;}
  function find(id,name) {
    if (id!=null) return team.find(p=>String(p.fotmob)===String(id));
    const matches=team.filter(p=>p.name===name);
    return matches.length===1?matches[0]:null;
  }
  for (const e of goals) {
    if (e.kind!=='Goal') continue;
    const scorer=e.opta?team.find(p=>p.opta===e.opta):find(e.player,e.detail.split(' · ')[0]);
    const assistant=find(e.assist,e.detail.split(' · assist by ')[1]);
    if (scorer) scorer.goals++;
    if (assistant && assistant!==scorer) assistant.assists++;
  }
}

const isGoal=e=>e.kind==='Goal' || e.kind==='Own goal';
// Goals in the league's timeline, which has them minutes before the match report. Own goals count for the other side, as in the report.
function leagueGoals(game,timeline,roster) {
  const league=[];
  for (const e of timeline) {
    if (!['GOAL','OWN_GOAL','PENALTY_SCORED'].includes(e.eventType)) continue;
    const own=e.eventType==='OWN_GOAL',id=String(e.playerId);
    const name=roster.find(p=>String(p.opta)===id)?.name || players.find(p=>p.kit===id)?.name;
    if (!name || ![game.home,game.away].includes(Number(e.teamId))) continue;
    league.push({home:(Number(e.teamId)===game.home)!==own,time:leagueMinute(e),opta:id,credited:true,
      kind:own?'Own goal':'Goal',detail:name+(e.eventType==='PENALTY_SCORED'?' · Penalty':'')});
  }
  return league;
}
// The report's entry for each league goal, if it has one. The two sources can be a minute apart.
function reportedGoals(latest,published,roster) {
  const found=latest.map(()=>null);
  const played=e=>String(e.time).split('+').reduce((sum,n)=>sum+Number(n),0);
  for (const apart of [0,1]) latest.forEach((goal,i)=>{
    const player=roster.find(p=>p.opta===goal.opta);
    found[i]??=published.find(e=>!found.includes(e) && e.kind===goal.kind && Math.abs(played(e)-played(goal))<=apart &&
      (e.player!=null?String(e.player)===player?.fotmob:e.detail.split(' · ')[0]===player?.name)) || null;
  });
  return found;
}
// The report's events, and at once any goal that it does not have yet.
function timelineEvents(game,report,timeline,roster) {
  const league=leagueGoals(game,timeline,roster), side=home=>league.filter(e=>e.home===home);
  const totals=game.scores || report?.scores, complete=[true,false].map((home,i)=>side(home).length===totals?.[i]);
  let events;
  if (report?.events?.length) {
    events=[...report.events];
    [true,false].forEach((home,i)=>{
      if (!complete[i]) return;
      const latest=side(home), published=report.events.filter(e=>isGoal(e) && e.home===home), found=reportedGoals(latest,published,roster);
      const added=latest.filter((_,j)=>!found[j]);
      // Any other count means that the sources disagree about a goal, which the report then settles.
      if (published.length+added.length===totals[i]) events.push(...added);
    });
  } else {
    events=fixtureActions(game,timeline);
    if (complete.every(Boolean)) events=[...events.filter(e=>!isGoal(e)),...league];
  }
  const minute=e=>e.time?eventMinute(e):Infinity;
  return events.sort((a,b)=>minute(a)-minute(b) || 0);
}

function scoringSummary(game,report,timeline,roster,sheets=[]) {
  const goals=(report?.events || []).filter(isGoal), league=leagueGoals(game,timeline,roster);
  return [true,false].map((home,i)=>{
    const total=(game.scores || report?.scores)?.[i];
    const published=goals.filter(e=>e.home===home),latest=league.filter(e=>e.home===home);
    // Avoid showing a rescinded goal while the two feeds catch up.
    // Keep published assists when a new goal reaches the league timeline first.
    const list=published.length===total?published:latest.length===total?reportedGoals(latest,published,roster).map((e,j)=>e || latest[j]):
      published.length<total?published:[];
    creditGoals(sheets[i],list);
    return list.sort((a,b)=>eventMinute(a)-eventMinute(b)).map(e=>{
      const tag=e.kind==='Own goal'?' (OG)':/penalty/i.test(e.detail)?' (pen)':'';
      return '<span>'+escapeText(e.detail.split(' · ')[0])+tag+' <time>'+escapeText(e.time)+'′</time></span>';
    }).join('');
  });
}

function syncOpenMatch(fixtures) {
  if (openPreview) syncPreview(fixtures);
  if (!openGame || !$('dialog').open) return;
  if (!openGame.game.live) {
    // Another fixture may still be in play when this match finishes.
    if (openGame.tab==='table') paintMatch();
    return;
  }
  const game=openGame.game;
  const f=fixtures.find(f=>String(f.code)===game.id);
  if (!f) return;
  if ([f.team_h_score,f.team_a_score].every(n=>Number.isInteger(n) && n>=0))
    game.scores=[f.team_h_score,f.team_a_score];
  game.minute=Number.isInteger(f.minutes) && f.minutes>0?f.minutes:null;
  game.actions=f.stats;
  if (isFinal(f)) {
    game.live=false;
    clearTimeout(matchTimer);
    pollMatch();
  }
  paintMatch();
}

function receiveMatch(data) {
  const current=openGame;
  if (!current || !$('dialog').open || data.id!==current.game.id || data.request!==matchRequest) return;
  const game=current.game;
  let report=null;
  try {
    if (data.lineups) {
      const home=leagueSheet(data.lineups.home_team,game.home);
      const away=leagueSheet(data.lineups.away_team,game.away);
      if (validOfficial(home)) current.home=home;
      if (validOfficial(away)) current.away=away;
      saveOfficialSheets(game,{home,away});
    }
  } catch { /* Malformed team sheets must not prevent live rating updates. */ }
  try {
    report=reportFromPage(data.report,clubFeed.matchSources?.[game.id],game);
  } catch { /* Keep the previous verified sections if a source changes its format. */ }
  if (data.sheetOnly) { paintMatch(); return; }
  if (report) {
    current.report=report;
    current.checked=Date.now();
    if (game.live) recentReports.set(sheetKey(game),{report,checked:current.checked});
  }
  current.pending=false;
  current.delayed=!report;
  // A quicker score source can end the match before its page does. Keep looking for the finished report.
  if (!report && !game.live && pagedMatches.has(game.id)) matchTimer=setTimeout(pollMatch,60000);
  paintMatch();
}

async function pollMatch() {
  clearTimeout(matchTimer);
  if (!openGame || !$('dialog').open || document.hidden) return;
  const {game}=openGame;
  const id=game.id,source=clubFeed.matchSources?.[id],request=++matchRequest;
  if (game.live) matchTimer=setTimeout(pollMatch,30000);
  if (embedded && !pagedMatches.has(id)) {
    window.parent.postMessage({type:'touchline-check-match',id,request},'*');
    setTimeout(()=>{
      if (request===matchRequest && openGame?.pending) receiveMatch({id,request});
    },25000);
    return;
  }
  const read=async(path,html=false)=>{
    if (!android && !pagesHost) return null;
    const response=await fetch('/live/'+path,{cache:'no-store'});
    if (!response.ok) return null;
    if (!html || pagesHost) return response.json();
    const match=(await response.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    return match?JSON.parse(match[1]).props.pageProps:null;
  };
  // Don't block a live rating refresh on a second request for the same starting XI.
  const cached=readOfficialSheets(game);
  if (!cached?.home || !cached?.away || Date.now()-cached.saved>300000) {
    (pagedMatches.has(id)?matchPage(id).then(pageSheets):read('lineups/'+id)).then(lineups=>{
      if (lineups) receiveMatch({id,request,lineups,sheetOnly:true});
    }).catch(()=>{});
  }
  const report=await (pagedMatches.has(id)?matchPage(id):read('match/'+source,true).catch(()=>null));
  receiveMatch({id,request,report});
}

function bindMatchUpdates() {
  if (embedded) window.addEventListener('message',event=>{
    if (event.source!==window.parent || event.data?.type!=='touchline-match') return;
    if (event.data.preview) receivePreviewLineups(event.data);
    else receiveMatch(event.data);
  });
  $('dialog').addEventListener('close',()=>{
    if ($('dialog').open) return;
    stopPreview();
    stopCommentary(openGame);
    clearTimeout(matchTimer);
    openGame=null;
    // Release detached tab trees and long picker lists as soon as the dialog closes.
    $('dialogBody').replaceChildren();
  });
  const resume=()=>{
    if (openPreview) resumePreview();
    if (openGame?.tab==='commentary') {
      if (document.hidden) stopCommentary(openGame);
      else startCommentary(openGame);
    }
    if (openGame?.game.live || openGame?.delayed) pollMatch();
  };
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',resume);
  window.addEventListener('offline',()=>{
    if (openGame?.tab==='commentary') showCommentary(openGame);
  });
}

function scoreRefreshState(button,phase,label) {
  clearTimeout(button.resetTimer);
  button.dataset.phase=phase;
  button.querySelector('span').textContent=label;
  button.disabled=phase==='busy';
  if (phase!=='pull' && phase!=='ready') button.style.removeProperty('--turn');
  if (phase==='done' || phase==='error')
    button.resetTimer=setTimeout(()=>scoreRefreshState(button,'idle','Refresh score'),2400);
}

async function refreshMatchScore(button) {
  const match=openGame;
  if (!match?.game.live || !button.isConnected || button.hidden || button.disabled) return;
  if (navigator.onLine===false) {
    scoreRefreshState(button,'error','Offline · Retry');
    return;
  }
  scoreRefreshState(button,'busy','Refreshing…');
  const before=match.game.scores?.join();
  let ok=false;
  try {
    const fixture=scoredSchedule().find(f=>String(f.code)===match.game.id);
    if (fixture) ok=await checkPulse(fixture,true,true);
  } catch { /* Preserve the last verified score on connection errors. */ }
  if (openGame!==match || !match.game.live || !button.isConnected) return;
  const label=before===match.game.scores?.join()?'Score checked':'Score updated';
  scoreRefreshState(button,ok?'done':'error',ok?label:'Couldn’t refresh · Retry');
}

// A new result can appear between archive publications. Reuse any live
// timeline first, then fetch only the missing finish times for nearby games.
const resultTimes=new Map(),whistleRetries=new Map();
function resultWhistle(f) {
  const id=String(f.code),kickoff=Date.parse(f.kickoff_time);
  const parse=stamp=>{
    const end=Date.parse(stamp);
    return end>=kickoff+90*60000 && end<kickoff+6*3600000?end:NaN;
  };
  const fromEvents=events=>Array.isArray(events)?
    parse(events.findLast(e=>e?.eventType==='SECOND_HALF_END')?.isoTimestampUtc):NaN;
  const end=parse(clubFeed.finalWhistles?.[id]) || resultTimes.get(id) || fromEvents(scoreFeeds.get(id)?.timeline);
  if (end) return end;
  if (/^\d{7}$/.test(id) && !pagedMatches.has(id) && navigator.onLine!==false && (whistleRetries.get(id)||0)<=Date.now()) {
    whistleRetries.set(id,Date.now()+30000);
    fetch(leagueRoot+'v1/matches/'+id+'/timeline',{credentials:'omit',signal:AbortSignal.timeout(8000)})
      .then(r=>r.ok?r.json():null).then(events=>{
        const time=fromEvents(events);
        if (!time) return;
        resultTimes.set(id,time);
        if (openGame?.historical && openGame.tab==='table') paintMatch();
      }).catch(()=>{}); // Keep the labelled fallback, retry on the next schedule update.
  }
  return NaN;
}

// The ground and both clubs' colours behind a match dialog.
function stageDialog(game) {
  const [home,away]=[game.home,game.away].map(clubLook), style=$('dialog').style;
  style.setProperty('--ground-image',groundImage(home));
  style.setProperty('--glow-home',home?.kit || 'transparent');
  style.setProperty('--glow-away',away?.kit || 'transparent');
}

function showMatch(game,names) {
  stopPreview();
  stopCommentary(openGame);
  if (game.live && navigator.onLine!==false) latestCommentary(game.id);
  const stored=clubFeed.matchReports?.[game.id];
  const recent=game.live && recentReports.get(sheetKey(game));
  const report=recent?.report || (!game.live && stored?.scores?.join()===game.scores?.join()?stored:null);
  openGame={game:{...game},historical:!game.live,names,report,pending:!report,tab:'lineups',benches:new Set(),panels:new Map(),checked:recent?.checked,...readOfficialSheets(game)};
  openDialog(league.name,'<div class="match-detail"><div class="match-scoreboard"></div>'+
    (game.live?'<button type="button" id="scoreRefresh" class="score-refresh" title="Pull down or tap to refresh the score">'+
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+
      '<path d="M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 14-3l3 4M3 14l3 4a8.5 8.5 0 0 0 14-3"/></svg>'+
      '<span aria-live="polite">Refresh score</span></button>':'')+
    '<div class="match-switch live-tabs with-table" aria-label="Match details"><button data-match-view="lineups">Lineups</button>'+
    '<button data-match-view="events">Timeline</button><button data-match-view="stats">Stats</button>'+
    '<button data-match-view="commentary">Commentary</button>'+
    '<button data-match-view="table">Table</button></div>'+
    '<div id="matchView"></div><div id="matchCredit"></div></div>');
  stageDialog(game);
  bindSideSwitch($('matchView'),openGame);
  const refresh=$('scoreRefresh');
  if (refresh) refresh.onclick=()=>refreshMatchScore(refresh);
  const tabs=Array.from($('dialog').querySelectorAll('[data-match-view]'));
  function selectTab(index,event) {
    const previous=tabs.findIndex(t=>t.dataset.matchView===openGame.tab);
    if (index===previous) return;
    if (openGame.tab==='commentary') {
      stopCommentary(openGame);
      $('playList')?.querySelector('.selected-play')?.classList.remove('selected-play');
    }
    openGame.seek=event?commentaryTarget(openGame,event):null;
    openGame.tab=tabs[index].dataset.matchView;
    paintMatch();
    if (openGame.tab==='commentary') startCommentary(openGame);
    revealPanel($('matchView'),index-previous);
    $('dialog').scrollTop=0;
  }
  tabs.forEach((b,index)=>b.onclick=()=>selectTab(index));
  bindMatchSwipe($('matchView').parentElement,step=>{
    const next=tabs.findIndex(t=>t.dataset.matchView===openGame.tab)+step;
    if (tabs[next]) selectTab(next);
  });
  $('matchView').addEventListener('click',event=>{
    const row=event.target.closest('[data-incident]');
    if (!row || openGame?.tab!=='events') return;
    const incident=openGame.timeline[row.dataset.incident];
    if (incident) selectTab(tabs.findIndex(t=>t.dataset.matchView==='commentary'),incident);
  });
  $('dialog').scrollTop=0;
  paintMatch();
  if (game.live || !report) pollMatch();
}

function paintMatch() {
  if (!openGame || !$('matchView') || !$('dialog').open) return;
  const {game:g,names,report,tab,pending,delayed,checked,benches}=openGame;
  if (!g.live && $('scoreRefresh')) $('scoreRefresh').hidden=true;
  const home=names.get(g.home), away=names.get(g.away), scroll=$('dialog').scrollTop;
  const fresh=Date.now()<fixtureValidUntil && navigator.onLine!==false;
  const status=!g.live?'Full time':!fresh?'Last score':liveLabel(g);
  const scores=g.scores || report?.scores;
  const title=escapeText(league.name)+' · '+clubDate(g.date)+(g.live?bellButton(g,names):'');
  if (openGame.title!==title) {
    openGame.title=title;
    $('dialogTitle').innerHTML=title;
  }
  const header=$('dialog').querySelector('.match-scoreboard');
  const timeline=scoreFeeds.get(g.id)?.timeline || [];
  const sheets=['home','away'].map((side,i)=>{
    const code=i?g.away:g.home;
    const sheet=(g.live?ratedLineup(openGame[side],report?.[side],report?.byOpta):report?.[side] || openGame[side]) ||
      clubFeed.clubs.find(c=>c.code===code)?.matches.find(m=>m.id===g.id);
    const result=matchSheet(sheet,!i,report?.events || [],timeline);
    if (result && g.live) {
      for (const p of [...result.rows.flat(),...result.bench.filter(p=>p.subOn)]) p.liveRating=true;
    }
    return result;
  });
  const roster=sheets.flatMap(s=>s?[...s.rows.flat(),...s.bench]:[]);
  const scorers=scoringSummary(g,report,timeline,roster,sheets);
  openGame.sheets=sheets;
  paintPlayer();
  const standings=tab!=='table'?null:openGame.historical?
    historicalTable(clubFeed,scoredSchedule(),g,resultWhistle):displayStandings();
  const team=(name,i)=>'<div class="score-team">'+largeClubLabel(name)+
    matchRank(standings,i?g.away:g.home)+'<div class="scorers">'+scorers[i]+'</div></div>';
  const banner=team(home,0)+'<div><b>'+escapeText(scores?scores.join(' – '):'vs')+'</b><small '+(g.live?'data-clock="'+g.id+'" ':'')+'class="'+
    (g.live && fresh?'live-text':'')+'">'+status+'</small></div>'+team(away,1);
  if (openGame.banner!==banner) {
    drawScores(header.parentElement || header,()=>{header.innerHTML=banner;});
    openGame.banner=banner;
  }
  $('dialog').querySelectorAll('[data-match-view]').forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.matchView)));
  function side(code,sheet) {
    return '<section><h3>'+escapeText(names.get(code))+'<small>'+escapeText(sheet?.formation || '')+'</small></h3>'+
      (sheet?lineupPitch(sheet,true)+benchList(sheet,true):pending?skeleton('pitch','Loading lineup…'):'<p>Confirmed lineup unavailable.</p>')+'</section>';
  }
  let html='';
  if (tab==='lineups') {
    html=sideSwitch(names,g)+'<div class="match-sides" data-show="0">'+side(g.home,sheets[0])+side(g.away,sheets[1])+'</div>';
  } else if (tab==='table') {
    html=standings?leagueTableMarkup([g.home,g.away],standings):
      '<p class="empty">Standings for this result are unavailable. Reconnect to refresh the season results.</p>';
  } else if (tab==='commentary') {
    html='<section class="play-feed" aria-label="Minute-by-minute commentary">'+
      '<div class="play-bar"><span id="playStatus">Connecting…</span><button type="button" id="playLatest" hidden></button></div>'+
      '<div id="playSeek" role="status" hidden></div>'+
      '<ol id="playList" aria-label="Match commentary, newest first"></ol></section>';
  } else if (tab==='events') {
    const events=timelineEvents(g,report,timeline,roster);
    openGame.timeline=events;
    html=events.length?'<ol class="match-log">'+events.map((e,i)=>timelineEntry(e,home,away,i)).join('')+'</ol>':
      pending?skeleton('lines','Checking events…'):'<p class="empty">No events reported yet.</p>';
  } else {
    const rows=Object.entries({...report?.stats,...(g.live?scoreFeeds.get(g.id)?.stats:{})});
    html=rows.length?'<div class="match-stats">'+rows.map(([key,[a,b]])=>{
      const left=parseFloat(a)||0,right=parseFloat(b)||0,share=left+right>0?100*left/(left+right):50;
      return '<div><b>'+escapeText(a??'–')+'</b><span>'+escapeText(key)+'</span><b>'+escapeText(b??'–')+
        '</b><i style="--share:'+Math.min(100,Math.max(0,share))+'%"></i></div>';
    }).join('')+'</div>':pending?skeleton('lines','Loading statistics…'):'<p class="empty">Team statistics have not been published yet.</p>';
  }
  if (openGame.html!==html) {
    swapMatchPanel($('matchView'),openGame,html);
    openGame.html=html;
    if (openGame.side) $('matchView').querySelector('[data-side="1"]')?.click();
    $('matchView').querySelectorAll('.match-sides>section').forEach((section,i)=>{
      const bench=section.querySelector('details');
      if (!bench) return;
      bench.open=benches.has(i);
      bench.ontoggle=()=>{if (bench.isConnected) bench.open?benches.add(i):benches.delete(i);};
    });
  }
  if (tab==='table') {
    $('matchCredit').innerHTML='';
    $('dialog').scrollTop=scroll;
    return;
  }
  if (tab==='commentary') {
    $('matchCredit').innerHTML='<p class="source-line">'+(atHome()?'Premier League match commentary':'Written from FotMob match events and shots')+' · Newest first</p>';
    showCommentary(openGame);
    $('dialog').scrollTop=scroll;
    return;
  }
  const mismatch=report && scores && report.scores?.join()!==scores.join();
  // Outside England a quicker source can have the score before the page with the report, so that needs no note.
  const waiting=pagedMatches.has(g.id) && (delayed || mismatch);
  const note=pending?'Checking match report…':waiting?'Match report':delayed?'Match report delayed.':mismatch?'Report catching up with the score.':
    checked?'Report checked '+fixtureTime.format(checked):'Full-time report';
  const source=clubFeed.matchSources?.[g.id] || report?.source;
  $('matchCredit').innerHTML='<p class="source-line">'+note+(source?' · <a href="https://www.fotmob.com/match/'+
    encodeURIComponent(source)+'" target="_blank" rel="noopener">FotMob</a>':'')+
    (g.live && report?.clock?' · Ratings at '+report.clock:'')+
    (g.live && tab==='lineups' && html.includes('match-rating waiting')?' · Dash = no rating yet':'')+(delayed && !waiting?' <button id="retryReport">Retry</button>':'')+'</p>';
  if ($('retryReport')) $('retryReport').onclick=()=>{openGame.pending=true;paintMatch();pollMatch();};
  $('dialog').scrollTop=scroll;
}
