// Player screen, stacked above the page or match it was opened from. The match
// below keeps its tab, scroll position and live updates.
let openPlayer=null;
const leagueStats=new Map();

const sumStats=(s,...keys)=>s?keys.reduce((n,key)=>n+(Number(s[key])||0),0):null;
const shareText=(part,all)=>all==null || part==null?null:all?Math.round(100*part/all)+'%':'–';
const ratioText=(part,all)=>all==null || part==null?null:part+' / '+all;
// Prefer the totals used by the player leaders, so both screens always agree.
function seasonTotal(p,key,s,leagueKey) {
  const saved=p.id==null?null:leaderTotal(p,key);
  return saved??sumStats(s,leagueKey);
}
const passesMade=s=>sumStats(s,'successfulShortPasses','successfulLongPasses');
const chancesCreated=s=>sumStats(s,'keyPassesAttemptAssists','goalAssists');
const expectedText=n=>n==null?null:n.toFixed(2);
const aerialRow=['Aerial duels won',(p,s)=>ratioText(sumStats(s,'aerialDuelsWon'),sumStats(s,'aerialDuels'))];

// Label, value, then the scouting metric behind its comparison bar.
// Goalkeeper saves have no bar, because few saves can mean a good defence.
function statGroups(pos) {
  const discipline=[
    ['Yellow cards',(p,s)=>sumStats(s,'yellowCards')],
    ['Red cards',(p,s)=>sumStats(s,'totalRedCards')],
    ['Fouls committed',(p,s)=>sumStats(s,'totalFoulsConceded')],
    ['Fouls won',(p,s)=>sumStats(s,'totalFoulsWon')],
    ['Penalties conceded',(p,s)=>sumStats(s,'penaltiesConceded')],
    ...(pos==='GK'?[]:[['Offsides',(p,s)=>sumStats(s,'offsides')]])
  ];
  const passing=[
    ['Accurate passes',(p,s)=>passesMade(s),'Accurate passes'],
    ['Pass accuracy',(p,s)=>shareText(passesMade(s),sumStats(s,'totalPasses'))],
    ['Accurate long balls',(p,s)=>ratioText(sumStats(s,'successfulLongPasses'),sumStats(s,'successfulLongPasses','unsuccessfulLongPasses')),'Accurate long balls'],
    ['Touches',(p,s)=>sumStats(s,'touches')]
  ];
  if (pos==='GK') return {
    Goalkeeping:[
      ['Saves',(p,s)=>seasonTotal(p,'saves',s,'savesMade')],
      ['Shots saved',(p,s)=>shareText(sumStats(s,'savesMade'),sumStats(s,'savesMade','goalsConceded'))],
      ['Goals conceded',(p,s)=>sumStats(s,'goalsConceded'),'Goals conceded'],
      ['Clean sheets',(p,s)=>seasonTotal(p,'clean_sheets',s,'cleanSheets'),'Clean sheets'],
      ['Penalties saved',(p,s)=>sumStats(s,'penaltiesSaved')],
      ['High claims',(p,s)=>sumStats(s,'catches')],
      ['Punches',(p,s)=>sumStats(s,'punches')]
    ],
    Passing:passing,
    Discipline:discipline
  };
  return {
    Attack:[
      ['Goals',(p,s)=>seasonTotal(p,'goals',s,'goals'),'Goals'],
      ['Expected goals',(p,s)=>expectedText(seasonTotal(p,'expected_goals',s,'expectedGoals')),'Expected goals'],
      // The league counts blocked shots separately.
      ['Shots',(p,s)=>sumStats(s,'totalShots','blockedShots')],
      ['Shots on target',(p,s)=>sumStats(s,'shotsOnTargetIncGoals'),'Shots on target'],
      ['Chances created',(p,s)=>chancesCreated(s),'Chances created'],
      ['Dribbles completed',(p,s)=>sumStats(s,'successfulDribbles'),'Dribbles won'],
      ['Touches in the box',(p,s)=>sumStats(s,'totalTouchesInOppositionBox')],
      ...(pos==='FW'?[aerialRow]:[])
    ],
    Passing:[
      ['Assists',(p,s)=>seasonTotal(p,'assists',s,'goalAssists'),'Assists'],
      ['Expected assists',(p,s)=>expectedText(seasonTotal(p,'expected_assists',s,'expectedAssists')),'Expected assists'],
      ...passing
    ],
    Defence:[
      ['Tackles',(p,s)=>seasonTotal(p,'tackles',s,'totalTackles'),'Tackles'],
      ['Interceptions',(p,s)=>sumStats(s,'interceptions'),'Interceptions'],
      ['Clearances',(p,s)=>sumStats(s,'totalClearances'),'Clearances'],
      ['Blocks',(p,s)=>sumStats(s,'blocks'),'Blocks'],
      ['Ball recoveries',(p,s)=>seasonTotal(p,'recoveries',s,'recoveries'),'Ball recoveries'],
      ['Duels won',(p,s)=>ratioText(sumStats(s,'duelsWon'),sumStats(s,'duels'))],
      ...(pos==='FW'?[]:[aerialRow]),
      ['Clean sheets',(p,s)=>seasonTotal(p,'clean_sheets',s,'cleanSheets')]
    ],
    Discipline:discipline
  };
}

// Every league appearance this season, latest first, from the published match reports.
function playerAppearances(feed,kit) {
  const games=[];
  for (const m of feed?.completed || []) {
    const report=feed.matchReports?.[m.code];
    for (const side of report?['home','away']:[]) {
      const sheet=report[side];
      if (!sheet || ![...sheet.rows.flat(),...(sheet.bench || [])].some(p=>p.opta===kit)) continue;
      const home=side==='home', marked=matchSheet(sheet,home,report.events || [],[]);
      creditGoals(marked,(report.events || []).filter(e=>e.home===home));
      const starter=marked.rows.flat().find(p=>p.opta===kit);
      const player=starter || marked.bench.find(p=>p.opta===kit);
      if (!starter && !player.subOn) continue;
      const scores=[m.team_h_score,m.team_a_score];
      games.push({date:m.kickoff_time,player,starter:!!starter,opponent:feed.fplTeams[home?m.team_a:m.team_h],
        scores:home?scores:scores.reverse()});
    }
  }
  return games.sort((a,b)=>b.date.localeCompare(a.date));
}

function averageRating(games) {
  const rated=games.map(g=>g.player.rating).filter(Number.isFinite);
  return rated.length?rated.reduce((a,b)=>a+b)/rated.length:null;
}

// What the player did in the match the screen was opened from.
function matchSummary(p,starter,live) {
  const off=p.subOff && 'Off '+p.subOff+'′', sentOff=['Red card','Second yellow card'].includes(p.card);
  const count=(n,word)=>n?n+' '+word+(n===1?'':'s'):'';
  const part=!starter && !p.subOn?live?'On the bench':'Unused substitute':
    [!starter && 'On '+p.subOn+'′',off || (sentOff?'Sent off':starter?live?'On the pitch':'Full match':'')].filter(Boolean).join(' · ');
  return [part,count(p.goals,'goal'),count(p.assists,'assist'),p.card==='Yellow card' && p.card].filter(Boolean).join(' · ');
}

const ordinal=n=>n+(n%100>10 && n%100<14?'th':['th','st','nd','rd'][n%10] || 'th');
const ratingBadge=n=>Number.isFinite(n)?'<span class="match-rating '+(n>=7?'high':n<6?'low':'mid')+'">'+n.toFixed(1)+'</span>':
  '<span class="match-rating waiting" aria-label="No rating">–</span>';

async function loadLeagueStats(kit) {
  if (!atHome()) return; // The season data already holds every total.
  const saved=leagueStats.get(kit);
  if (saved?.pending || Date.now()-saved?.checked<60000) return;
  leagueStats.set(kit,{...saved,pending:true,failed:false});
  let data=null;
  try {
    const response=await fetch(leagueRoot+'v2/competitions/8/seasons/'+seasonConfig.id+'/players/'+encodeURIComponent(kit)+'/stats',
      {credentials:'omit',signal:AbortSignal.timeout(9000)});
    const body=response.ok?await response.json():null;
    if (String(body?.player?.id)===kit && Number.isFinite(body.stats?.appearances)) data=body;
  } catch { /* Saved totals stay on screen, with a retry. */ }
  leagueStats.set(kit,data?{data,checked:Date.now()}:{...saved,pending:false,failed:true});
  if (openPlayer?.kits[openPlayer.index]===kit) paintPlayer();
}

// Other leagues publish each player's totals with the season data.
function savedStats(kit) {
  const p=players.find(p=>p.kit===kit);
  return p?{data:{player:{country:{country:p.nation}},
    stats:p.detail?Object.fromEntries(detailKeys.map((key,i)=>[key,p.detail[i]])):{appearances:0}}}:{failed:true};
}

function playerFitness(p) {
  const report=clubFeed?.clubs.find(c=>c.code===p.clubCode)?.medical.players.find(m=>String(m.id)===p.kit);
  const [tone,label]=report?[report.status==='Out'?'out':'doubt',report.status]:
    ({a:['fit','Available'],d:['doubt','Doubtful'],i:['out','Injured'],s:['out','Suspended']})[p.status] || ['out','Unavailable'];
  const note=report?.note || p.news;
  return '<div class="player-fitness '+tone+'"><b>'+label+'</b>'+(note?'<span>'+escapeText(note)+'</span>':'')+'</div>';
}

function scoutingDetails(p) {
  const cells=[['Style profile',p.style||'Unrated'],['Market value',money(p.value)],['Value date / snapshot',p.marketDate||'Unknown'],
    ['Model estimate',money(p.estimate)],['Model flag',p.flag],['Contract expiry',p.contract||'Unknown'],
    ['Comparable '+seasonConfig.previousLabel+' minutes',formatMinutes(p.previousMinutes)],['Weighted minutes',formatMinutes(p.weightedMinutes)],
    ['Sample',p.confidence],...metrics[p.pos].map((label,i)=>[label+' · current / adjusted',rateText(p.stats[i])+' / '+rateText(p.profileRates?.[i])])];
  return '<div class="metric-grid">'+cells.map(([label,value])=>'<span>'+label+'</span><b>'+escapeText(value)+'</b>').join('')+'</div>'+
    (p.liveDate?'<p class="source-line">'+(p.advanced?'Adjusted rates':'Advanced actions and adjusted rates')+' through '+clubDate(snapshotDate)+'</p>':'');
}

function playerSections(view,kit) {
  const entry=atHome()?leagueStats.get(kit):savedStats(kit), s=entry?.data?.stats, profile=entry?.data?.player;
  const sheets=view.inMatch && openGame?.sheets || [];
  const listed=sheets.flatMap(x=>x?[...x.rows.flat(),...x.bench]:[]).find(q=>String(q.opta || q.id)===kit);
  const known=players.find(p=>p.kit===kit);
  const position=Object.keys(role).find(pos=>role[pos]===profile?.position);
  // A new signing can appear in a lineup before the season data lists them.
  const p=known || {id:null,kit,name:listed?.name || view.names.get(kit) || profile?.name || 'Player',pos:position};
  const club=clubFeed?.clubs.find(c=>c.code===p.clubCode);
  const number=squadNumber(p) ?? listed?.number;
  const facts=[number!=null && '#'+number,role[p.pos],known?.age!=null && Math.floor(known.age),profile?.country?.country].filter(Boolean);

  const games=view.games, average=averageRating(games);
  const art='<div class="foil-card" style="'+kitStyle(p.clubCode)+'">'+cardArt(p,number)+
    (average==null?'':'<span class="card-rating"><b>'+average.toFixed(1)+'</b>Avg rating</span>')+(club?crestImage(club.code):'')+'</div>';
  const starts=s?.starts ?? known?.starts;
  const pair=p.pos==='GK'?[['clean_sheets','Clean sheets','cleanSheets'],['saves','Saves','savesMade']]:
    [['goals','Goals','goals'],['assists','Assists','goalAssists']];
  const totals=pair.map(([key,label,leagueKey])=>({key,label,value:seasonTotal(p,key,s,leagueKey)}));
  const tile=(value,label)=>'<div><b>'+(value??'–')+'</b><span>'+label+'</span></div>';
  // The card's text sits apart from the photo, so late stats never reload the picture.
  const plate='<div class="card-plate"><h2 id="playerName">'+escapeText(p.name)+'</h2><p>'+(known?clubLabel(p.club):'')+
    '<span>'+escapeText(facts.join(' · '))+'</span></p><div class="player-tiles">'+totals.map(t=>tile(t.value,t.label)).join('')+
    tile(s?.appearances ?? games.length,'Apps')+tile(starts,'Starts')+'</div></div>';

  function rank({key,label}) {
    const pos=p.pos==='GK'?'GK':null, row=known && rankLeaders(players,key,null,pos).find(r=>r.p.id===p.id);
    return row?.rank<=10?'<div class="player-rank"><b>'+ordinal(row.rank)+'</b><span>for '+label.toLowerCase()+(pos?' among goalkeepers':' in the league')+'</span></div>':'';
  }
  const highlights=known?'<div class="player-highlights">'+totals.map(rank).join('')+playerFitness(p)+'</div>':'';

  const starter=listed && sheets.some(x=>x?.rows.flat().includes(listed));
  const match=listed?'<div class="player-match"><div><b>In this match</b><span>'+escapeText(matchSummary(listed,starter,openGame.game.live))+'</span></div>'+
    (starter || listed.subOn?ratingBadge(listed.rating):'')+'</div>':'';

  const names=new Map(clubFeed?.clubs.map(c=>[c.code,c.name]));
  const form=games.length?'<h3>Last '+(games.length>1?Math.min(5,games.length)+' appearances':'appearance')+' <small>Latest first</small></h3><ol class="player-form">'+
    games.slice(0,5).map(g=>{
      const [own,other]=g.scores, result=own>other?'W':own<other?'L':'D', opponent=names.get(g.opponent) || '';
      const rating=g.player.rating, tone=!Number.isFinite(rating)?'waiting':rating>=7?'high':rating<6?'low':'mid';
      return '<li class="'+tone+'" title="'+escapeText(opponent+' · '+clubDate(g.date))+'">'+ratingBadge(rating)+'<span class="form-club">'+clubLabel(opponent)+'</span>'+
        '<span>'+result+' '+own+'–'+other+'</span><span class="form-marks">'+contributionMarks(g.player)+'</span></li>';
    }).join('')+'</ol>':'';

  const groups=statGroups(p.pos), tab=groups[view.tab]?view.tab:p.pos==='DF'?'Defence':Object.keys(groups)[0];
  const group={GK:'goalkeepers',DF:'defenders',MF:'midfielders',FW:'forwards'}[p.pos];
  let bars=false;
  const rows=groups[tab].map(([label,value,metric])=>{
    const text=value(p,s);
    if (text==null) return '';
    const percentile=known?.percentiles?.[metrics[p.pos].indexOf(metric)];
    // Conceding less is better.
    const share=percentile==null?null:Math.round(100*(metric==='Goals conceded'?1-percentile:percentile));
    if (share!=null) bars=true;
    return '<tr><th scope="row">'+label+'</th><td>'+(typeof text==='number'?formatMinutes(text):text)+'</td><td>'+
      (share==null?'':'<span class="player-bar" role="img" aria-label="Better than '+share+'% of '+group+'" title="Better than '+share+'% of '+group+'"><i style="width:'+share+'%"></i></span>')+'</td></tr>';
  }).join('');
  const note=s || !atHome()?'':entry?.failed?'<p class="player-note">Detailed stats couldn’t load. <button type="button" class="small-btn" data-player-retry>Retry</button></p>':
    skeleton('lines','Loading detailed stats…');
  const idle=!(s?.appearances || known?.minutes || games.length) && (known || s || entry?.failed);
  const stats=idle?'<p class="player-note">No league appearances this season yet.</p>':'<h3>Season stats'+(bars?' <small>Bars: per 90, against other '+group+'</small>':'')+'</h3><div class="player-tabs" role="group" aria-label="Season stats">'+
    Object.keys(groups).map(name=>'<button type="button" data-player-tab="'+name+'" aria-pressed="'+(name===tab)+'">'+name+'</button>').join('')+'</div>'+
    (rows?'<table class="player-stats"><tbody>'+rows+'</tbody></table>':'')+note;

  const scouting=known?'<details'+(view.scouting?' open':'')+'><summary>Scouting profile</summary>'+scoutingDetails(p)+'</details>'+
    '<button type="button" class="small-btn" data-player-similar>Find similar players</button>':'';
  const source=known?'<p class="source-line">'+formatMinutes(p.minutes)+' minutes · Totals through '+clubDate(p.liveDate || snapshotDate)+
    (p.pos==='GK' || !atHome()?'':' · FPL assists')+'</p>':'';
  return [art,plate,highlights,match,form,stats,scouting,source];
}

// Replace only the sections that changed, so photos, focus and scrolling stay put.
function paintPlayer() {
  const view=openPlayer, body=$('playerBody');
  if (!view || !body) return;
  const kit=view.kits[view.index];
  if (view.painted!==kit || view.feed!==clubFeed) {
    view.games=playerAppearances(clubFeed,kit);
    view.feed=clubFeed;
  }
  if (view.painted!==kit) {
    view.painted=kit;
    view.parts=[];
  }
  const sections=body.querySelectorAll('section');
  playerSections(view,kit).forEach((html,i)=>{
    if (view.parts[i]===html) return;
    view.parts[i]=html;
    sections[i].innerHTML=html;
    const details=sections[i].querySelector('details');
    if (details) details.ontoggle=()=>{if (details.isConnected) view.scouting=details.open;};
  });
  const many=view.kits.length>1;
  $('playerSteps').hidden=!many;
  $('playerCount').textContent=(view.index+1)+' of '+view.kits.length;
  $('playerPrev').disabled=view.index===0;
  $('playerNext').disabled=view.index===view.kits.length-1;
}

function stepPlayer(step) {
  const view=openPlayer, next=view?.index+step;
  if (!view?.kits[next]) return;
  view.index=next;
  paintPlayer();
  $('playerDialog').scrollTop=0;
  landPhoto?.();
  if (canMove()) slideIn($('playerBody'),step,34);
  drawBars();
  loadLeagueStats(view.kits[next]);
}

function showPlayer(kit,{kits=[kit],names=new Map(),back='Back',inMatch=false,scouting=false,avatar=()=>null}={}) {
  openPlayer={kits,index:Math.max(0,kits.indexOf(kit)),names,inMatch,scouting,avatar,tab:null,games:[],parts:[]};
  $('playerBack').querySelector('span').textContent=back;
  paintPlayer();
  const dialog=$('playerDialog'), opening=!dialog.open;
  if (opening) dialog.showModal();
  dialog.scrollTop=0;
  if (opening) openWithPhoto(dialog,avatar(kit));
  drawBars();
  loadLeagueStats(kit);
}

// Lists of players from the season data: leaders, valuations and the register.
function showPlayerDetails(id,ids,back,scouting=false) {
  const kits=ids.map(id=>players.find(p=>p.id===id)?.kit).filter(Boolean);
  const kit=players.find(p=>p.id===id)?.kit;
  // The same row's small photo, wherever the list has been redrawn since.
  const avatar=kit=>{
    const id=players.find(p=>p.kit===kit)?.id;
    return content.querySelector(':is([data-leader="'+id+'"],[data-detail="'+id+'"])')?.closest('tr').querySelector('.series-avatar');
  };
  if (kit) showPlayer(kit,{kits,back,scouting,avatar});
}

function findSimilar(kit) {
  const p=players.find(p=>p.kit===kit);
  if (!p) return;
  reference=p;
  if (p.value==null) onlyCheaper=false;
  selectedId=null;
  simPage=0;
  for (const dialog of [$('dialog'),$('playerDialog')]) if (dialog.open) dialog.close();
  if (embedded) embeddedView='#similarity';
  if (embedded || location.hash==='#similarity') render();
  else location.hash='#similarity';
  window.scrollTo(0,0);
}

function bindPlayerScreen() {
  const dialog=$('playerDialog'), body=$('playerBody');
  // Lineups are redrawn while matches are live, so listen above them.
  document.addEventListener('click',event=>{
    const picked=event.target.closest?.('[data-player]');
    if (!picked) return;
    const entries=Array.from(picked.closest('.match-sides>section, #squadLineup').querySelectorAll('[data-player]'));
    const lineup=picked.closest('#squadLineup')?'squadLineup':'matchView';
    showPlayer(picked.dataset.player,{kits:[...new Set(entries.map(el=>el.dataset.player))],
      names:new Map(entries.map(el=>[el.dataset.player,el.dataset.name])),
      back:lineup==='squadLineup'?'Squad':'Lineups',inMatch:!!picked.closest('#matchView'),
      avatar:kit=>{const entry=$(lineup)?.querySelector('[data-player="'+kit+'"]');return entry?.querySelector('.token') || entry?.querySelector('img');}});
  });
  $('playerBack').onclick=()=>dismissDialog(dialog);
  $('playerClose').onclick=()=>dismissDialog(dialog,()=>dismissDialog($('dialog')));
  $('playerPrev').onclick=()=>stepPlayer(-1);
  $('playerNext').onclick=()=>stepPlayer(1);
  dialog.addEventListener('keydown',event=>{
    const step={ArrowLeft:-1,ArrowRight:1}[event.key];
    if (step) {event.preventDefault();stepPlayer(step);}
  });
  dialog.addEventListener('close',()=>{openPlayer=null;dialog.classList.remove('photo-opens');});
  bindMatchSwipe(body,stepPlayer);
  body.onclick=event=>{
    const kit=openPlayer?.kits[openPlayer.index], tab=event.target.closest('[data-player-tab]')?.dataset.playerTab;
    if (tab) {
      openPlayer.tab=tab;
      paintPlayer();
      drawBars();
      body.querySelector('[data-player-tab="'+tab+'"]').focus({preventScroll:true});
    } else if (event.target.closest('[data-player-retry]')) {
      loadLeagueStats(kit);
      paintPlayer();
    } else if (event.target.closest('[data-player-similar]')) findSimilar(kit);
  };
}
