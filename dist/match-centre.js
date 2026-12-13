// Only the open match is polled. Ignore responses for a closed or replaced dialog.
let openGame = null, matchRequest = 0, matchTimer;

function reportFromPage(page, source, game) {
  const {general,header,content} = page || {};
  const status = header?.status;
  if (!source || String(general?.matchId)!==source || Number(general.leagueId)!==47 ||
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
    events.push({time,kind,detail,home:e.isHome});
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
      const rating=p.performance?.rating;
      return {name:p.name,number:p.shirtNumber,fotmob:String(p.id),captain:p.isCaptain===true,
        rating:Number.isFinite(rating) && rating>0 && rating<=10?rating:null,...changes.get(String(p.id))};
    }
    const starters=side.starters.map(player);
    return {formation:side.formation,rows:shape.map(size=>starters.splice(0,size).reverse()),bench:(side.subs || []).map(player)};
  }
  return {source,scores,events,stats,home:sheet(lineup?.homeTeam),away:sheet(lineup?.awayTeam)};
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

function fixtureActions(game) {
  const labels={goals_scored:'Goal',own_goals:'Own goal',red_cards:'Red card',yellow_cards:'Yellow card',
    penalties_missed:'Missed penalty',penalties_saved:'Penalty save'};
  const events=[];
  for (const action of game.actions || []) {
    if (!Object.hasOwn(labels,action.identifier)) continue;
    for (const side of ['h','a']) for (const entry of action[side] || []) {
      const p=players.find(p=>p.id===String(entry.element));
      if (p) events.push({kind:labels[action.identifier],home:side==='h',detail:p.name+(entry.value>1?' × '+entry.value:'')});
    }
  }
  return events;
}

function syncOpenMatch(fixtures) {
  if (!openGame?.game.live || !$('dialog').open) return;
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
    report=reportFromPage(data.report,clubFeed.matchSources?.[game.id],game);
    current.home=leagueSheet(data.lineups?.home_team,game.home) || current.home;
    current.away=leagueSheet(data.lineups?.away_team,game.away) || current.away;
  } catch { /* Keep the previous verified sections if a source changes its format. */ }
  if (report) {
    current.report=report;
    current.checked=Date.now();
  }
  current.pending=false;
  current.delayed=!report;
  paintMatch();
}

async function pollMatch() {
  clearTimeout(matchTimer);
  if (!openGame || !$('dialog').open || document.hidden) return;
  const {game}=openGame;
  const id=game.id,source=clubFeed.matchSources?.[id],request=++matchRequest;
  if (game.live) matchTimer=setTimeout(pollMatch,30000);
  if (embedded) {
    window.parent.postMessage({type:'touchline-check-match',id,request},'*');
    setTimeout(()=>{
      if (request===matchRequest && openGame?.pending) receiveMatch({id,request});
    },25000);
    return;
  }
  const read=async(path,html=false)=>{
    if (location.hostname!=='appassets.androidplatform.net') return null;
    const response=await fetch('/live/'+path,{cache:'no-store'});
    if (!response.ok) return null;
    if (!html) return response.json();
    const match=(await response.text()).match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
    return match?JSON.parse(match[1]).props.pageProps:null;
  };
  const [report,lineups]=await Promise.all([read('match/'+source,true).catch(()=>null),read('lineups/'+id).catch(()=>null)]);
  receiveMatch({id,request,report,lineups});
}

function bindMatchUpdates() {
  if (embedded) window.addEventListener('message',event=>{
    if (event.source===window.parent && event.data?.type==='touchline-match') receiveMatch(event.data);
  });
  $('dialog').addEventListener('close',()=>{
    clearTimeout(matchTimer);
    openGame=null;
  });
  const resume=()=>{if (openGame?.game.live || openGame?.delayed) pollMatch();};
  document.addEventListener('visibilitychange',resume);
  window.addEventListener('online',resume);
}

function showMatch(game,names) {
  const stored=clubFeed.matchReports?.[game.id];
  const report=!game.live && stored?.scores?.join()===game.scores?.join()?stored:null;
  openGame={game:{...game},names,report,pending:!report,tab:'lineups',benches:new Set()};
  openDialog('Premier League','<div class="match-detail"><div class="match-scoreboard"></div>'+
    '<div class="match-switch" aria-label="Match details"><button data-match-view="lineups">Lineups</button>'+
    '<button data-match-view="events">Timeline</button><button data-match-view="stats">Stats</button></div>'+
    '<div id="matchView"></div><div id="matchCredit"></div></div>');
  $('dialog').querySelectorAll('[data-match-view]').forEach(b=>b.onclick=()=>{
    openGame.tab=b.dataset.matchView;
    paintMatch();
    $('dialog').scrollTop=0;
  });
  $('dialog').scrollTop=0;
  paintMatch();
  if (!report) pollMatch();
}

function paintMatch() {
  if (!openGame || !$('matchView') || !$('dialog').open) return;
  const {game:g,names,report,tab,pending,delayed,checked,benches}=openGame;
  const home=names.get(g.home), away=names.get(g.away), scroll=$('dialog').scrollTop;
  const fresh=Date.now()<fixtureValidUntil && navigator.onLine!==false;
  const status=!g.live?'Full time':!fresh?'Last score':liveLabel(g);
  const scores=g.scores || report?.scores;
  const title='Premier League · '+clubDate(g.date)+(g.live?bellButton(g,names):'');
  if (openGame.title!==title) {
    openGame.title=title;
    $('dialogTitle').innerHTML=title;
  }
  const header=$('dialog').querySelector('.match-scoreboard');
  const banner=clubLabel(home)+'<div><b>'+escapeText(scores?scores.join(' – '):'vs')+'</b><small '+(g.live?'data-clock="'+g.id+'" ':'')+'class="'+
    (g.live && fresh?'live-text':'')+'">'+status+'</small></div>'+clubLabel(away);
  if (header.innerHTML!==banner) header.innerHTML=banner;
  $('dialog').querySelectorAll('[data-match-view]').forEach(b=>b.setAttribute('aria-pressed',String(tab===b.dataset.matchView)));
  function side(code,sheet) {
    sheet=sheet || clubFeed.clubs.find(c=>c.code===code)?.matches.find(m=>m.id===g.id);
    return '<section><h3>'+escapeText(names.get(code))+'<small>'+escapeText(sheet?.formation || '')+'</small></h3>'+
      (sheet?lineupPitch(sheet,true)+benchList(sheet,true):'<p>'+(pending?'Loading lineup…':'Confirmed lineup unavailable.')+'</p>')+'</section>';
  }
  let html='';
  if (tab==='lineups') {
    html='<div class="match-sides">'+side(g.home,report?.home || openGame.home)+side(g.away,report?.away || openGame.away)+'</div>';
  } else if (tab==='events') {
    const minute=e=>{const [m,a=0]=String(e.time).split('+').map(Number);return m*100+a;};
    const events=report?.events?.length?[...report.events].sort((a,b)=>minute(a)-minute(b)):fixtureActions(g);
    html=events.length?'<ol class="match-log">'+events.map(e=>{
      const tone=e.kind==='Substitution'?'swap':e.kind.includes('yellow') || e.kind==='Yellow card'?'yellow':
        e.kind==='Red card'?'red':e.kind.toLowerCase().includes('goal')?'goal':'other';
      const team=e.home===true?home:e.home===false?away:'';
      return '<li class="'+tone+'"><b>'+(e.time?escapeText(e.time)+'′':'–')+'</b><div><strong>'+escapeText(e.kind)+
        '</strong><span>'+escapeText(e.detail)+'</span></div>'+(team?clubLabel(team):'')+'</li>';
    }).join('')+'</ol>':'<p class="empty">'+(pending?'Checking events…':'No events reported yet.')+'</p>';
  } else {
    const rows=Object.entries({...report?.stats,...(g.live?scoreFeeds.get(g.id)?.stats:{})});
    html=rows.length?'<div class="match-stats">'+rows.map(([key,[a,b]])=>{
      const left=parseFloat(a)||0,right=parseFloat(b)||0,share=left+right>0?100*left/(left+right):50;
      return '<div><b>'+escapeText(a??'–')+'</b><span>'+escapeText(key)+'</span><b>'+escapeText(b??'–')+
        '</b><i style="--share:'+Math.min(100,Math.max(0,share))+'%"></i></div>';
    }).join('')+'</div>':'<p class="empty">'+(pending?'Loading statistics…':'Team statistics have not been published yet.')+'</p>';
  }
  if (openGame.html!==html) {
    openGame.html=html;
    $('matchView').innerHTML=html;
    $('matchView').querySelectorAll('.match-sides>section').forEach((section,i)=>{
      const bench=section.querySelector('details');
      if (!bench) return;
      bench.open=benches.has(i);
      bench.ontoggle=()=>{if (bench.isConnected) bench.open?benches.add(i):benches.delete(i);};
    });
  }
  const mismatch=report && scores && report.scores?.join()!==scores.join();
  const note=pending?'Checking match report…':delayed?'Match report delayed.':mismatch?'Report catching up with the score.':
    checked?'Report checked '+fixtureTime.format(checked):'Full-time report';
  const source=clubFeed.matchSources?.[g.id] || report?.source;
  $('matchCredit').innerHTML='<p class="source-line">'+note+(source?' · <a href="https://www.fotmob.com/match/'+
    encodeURIComponent(source)+'" target="_blank" rel="noopener">FotMob</a>':'')+
    (g.live?' · Ratings appear as published.':'')+(delayed?' <button id="retryReport">Retry</button>':'')+'</p>';
  if ($('retryReport')) $('retryReport').onclick=()=>{openGame.pending=true;paintMatch();pollMatch();};
  $('dialog').scrollTop=scroll;
}
