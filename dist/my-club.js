// The fixtures page opens on one club: its next match, place, form, other matches, fitness and transfer news.
// "All matches" beside it is the full schedule. Only what changed is drawn again, the same way as the schedule.
const clubKey='touchline-my-club', clubViewKey='touchline-fixtures-view';
let savedClub=0, clubView=true, choosingClub=false;
try {
  savedClub=Number(localStorage.getItem(clubKey)) || 0;
  clubView=localStorage.getItem(clubViewKey)!=='all';
} catch { /* This session only. */ }
// Until a club has been chosen here, the club of the theme counts.
function myClub() {
  return teamThemes.find(club=>club.code===savedClub) || themesById.get(document.documentElement.dataset.theme) || null;
}
const onClubHome=()=>clubView && onFixturePage() && !everyLeague && (choosingClub || myClub()?.league===league.id);
function saveClubView() {
  try { localStorage.setItem(clubViewKey,clubView?'club':'all'); } catch { /* This session only. */ }
}

function drawClubSwitch() {
  const host=$('clubSwitch'), all=onAllLeagues();
  host.hidden=all;
  if (all) return;
  if (!host.firstChild) {
    host.innerHTML='<button type="button">My club</button><button type="button">All matches</button>';
    const [mine,every]=host.children;
    mine.onclick=()=>showClubView(true);
    every.onclick=()=>showClubView(false);
  }
  const shown=onClubHome();
  for (const [button,on] of [[host.firstChild,shown],[host.lastChild,!shown]])
    if (button.getAttribute('aria-pressed')!==String(on)) button.setAttribute('aria-pressed',String(on));
}
function showClubView(mine,onlyClub=false) {
  const club=myClub(), filter=onlyClub?club.code:0;
  if (mine===onClubHome() && !choosingClub) return;
  clubView=mine;
  choosingClub=mine && !club;
  if (!onlyClub) saveClubView();
  if (mine && club && club.league!==league.id) { setLeague(club.league); return; }
  // "Full list" keeps to this club's matches. "All matches" shows every club again.
  if (!mine && club && fixtureClub!==filter && [0,club.code].includes(fixtureClub)) {
    fixtureClub=filter;
    fixtureHistory=false;
    fixtureScreen=null;
  }
  swapView('content',mine?-1:1,()=>drawPage('#fixtures'));
}
// A new choice, or a new theme while none has been made.
function clubChanged() {
  homeDrawn=null;
  tellWidgets();
  if (onFixturePage() && !everyLeague) drawPage('#fixtures');
}
// The widgets on an Android home screen show the same club.
function tellWidgets() {
  const club=myClub();
  nativeAlert({type:'club',league:club?.league || '',code:club?.code || 0});
}

let homeDrawn=null, homeGames=new Map();
function renderClubHome() {
  stopSoundTest();
  if (choosingClub) return renderClubChoice();
  if (!$('clubHome')) {
    content.innerHTML='<div id="clubHome"></div>';
    $('clubHome').onclick=openFromHome;
    homeDrawn=null;
  }
  drawClubHome();
  loadTransfers();
}
function drawClubHome() {
  const host=$('clubHome'), club=clubFeed?.clubs.find(c=>c.code===myClub()?.code);
  if (!host || !club) return;
  const now=Date.now(), fresh=now<fixtureValidUntil && navigator.onLine!==false;
  const names=new Map(clubFeed.clubs.map(c=>[c.code,c.name]));
  const {live,upcoming,finished}=splitFixtures(scoredSchedule(),clubFeed.fplTeams,now,club.code);
  const next=live[0] || upcoming[0];
  drawStage(next,names,fresh);
  homeGames=new Map([...live,...upcoming,...finished].map(g=>[g.id,{game:g,names}]));
  const sections=clubPageParts({club,names,next,wide:!!sideTable?.matches,standings:displayStandings(),
    games:[...finished.slice(0,1),...upcoming.filter(g=>g!==next).slice(0,2)]});
  drawScores(host,()=>{homeDrawn=patchSections(host,homeDrawn,sections);});
}

const chevron='<svg class="home-go" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';
const homeHead=(title,link='',go='')=>'<div class="day-head"><h2 class="section-name">'+title+'</h2>'+
  (link?'<button type="button" class="home-link" data-go="'+go+'">'+link+'</button>':'')+'</div>';
// The latest match is on the right, as in the widgets.
function formDots(club) {
  const results=formFor(club).slice(0,5).reverse().map(g=>{
    const own=g.home===club.code?0:1, gap=g.scores[own]-g.scores[1-own];
    return gap>0?'W':gap<0?'L':'D';
  });
  const words={W:'won',D:'drawn',L:'lost'};
  return results.length?'<span class="form-dots" role="img" aria-label="Last '+results.length+': '+results.map(r=>words[r]).join(', ')+'">'+
    results.map(r=>'<i class="'+r+'">'+r+'</i>').join('')+'</span>':'';
}
// Every part of the page as its own piece of markup. Wide screens get a table and one column for the news.
function clubPageParts({club,names,next,games,standings,wide}) {
  const place=standings?.rows.find(r=>r.code===club.code), dots=formDots(club);
  const matches='<section class="home-matches">'+homeHead('Matches','Full list','list')+'<div class="panel">'+games.map(g=>homeGame(g,club,names)).join('')+'</div>'+
    (wide && dots?'<p class="home-five">Last five '+dots+'</p>':'')+'</section>';
  const fitness=homeFitness(club,wide?2:4), news=homeNews(club,wide?2:3);
  const foot=homeFoot(next);
  if (wide) return [homeTable(club,names,standings),matches,
    '<section class="home-news">'+homeHead('Club news','All rumours','rumours')+'<div class="panel">'+fitness.rows+news+'</div></section>',foot];
  return [place?'<button type="button" class="panel home-place" data-go="table" aria-label="'+ordinal(place.position)+' place, '+place.points+' points. Open the table">'+
      '<span><b>'+ordinal(place.position)+'</b>place</span><span><b>'+place.points+'</b>'+(place.points===1?'point':'points')+'</span>'+dots+chevron+'</button>':
      '<p class="empty">Standings are unavailable.</p>',
    matches,'<section class="home-fitness">'+homeHead('Fitness',fitness.more,'squad')+'<div class="panel">'+fitness.rows+'</div></section>',
    '<section class="home-news">'+homeHead('Transfer news','All rumours','rumours')+'<div class="panel">'+news+'</div></section>',foot];
}
function homeGame(game,club,names) {
  const home=game.home===club.code, other=home?game.away:game.home, dated=Number.isFinite(game.time);
  const day=dated?(game.scores && !game.live?'':shortDay.format(game.time)+' ')+dealDay.format(game.time):'Date to be confirmed';
  const ended=!!game.scores && !game.live;
  const [own,theirs]=ended?home?game.scores:[...game.scores].reverse():[];
  const result=own>theirs?'W':own<theirs?'L':'D';
  const row='<button type="button" class="home-row" data-result="'+game.id+'"><img alt="" decoding="async" width="28" height="28" src="'+crestUrl(other,'small/')+'" onerror="this.hidden=true">'+
    '<span><strong>'+escapeText(names.get(other))+'</strong><small>'+(home?'Home':'Away')+' · '+day+(ended || !dated?'':', '+fixtureTime.format(game.time))+'</small></span>'+
    (ended?'<b>'+own+' – '+theirs+'</b><i class="form-dot '+result+'" aria-label="'+({W:'Won',L:'Lost',D:'Drawn'})[result]+'">'+result+'</i>':'')+'</button>';
  return ended?row:'<div class="watch-row">'+row+bellButton(game,names)+'</div>';
}
function homeTable(club,names,standings) {
  if (!standings) return '<p class="empty">Standings are unavailable.</p>';
  const at=standings.rows.findIndex(r=>r.code===club.code), from=Math.max(0,Math.min(at-2,standings.rows.length-5));
  return '<section class="home-table">'+homeHead('Table','Full table','table')+'<div class="panel">'+standings.rows.slice(from,from+5).map(r=>{
    const gap=r.goalsFor-r.goalsAgainst, name=names.get(r.code);
    return '<button type="button" class="home-row'+(r.code===club.code?' own':'')+'" data-open-squad="'+r.code+'" aria-label="'+escapeText(ordinal(r.position)+', '+name+', '+r.points+' points')+'">'+
      '<b>'+r.position+'</b><img alt="" decoding="async" width="22" height="22" src="'+crestUrl(r.code,'small/')+'" onerror="this.hidden=true"><span>'+escapeText(name)+'</span>'+
      '<small>'+(gap>0?'+':'')+gap+'</small><b>'+r.points+'</b></button>';
  }).join('')+'</div></section>';
}
const playerAt=(club,entry)=>players.find(p=>p.kit===entry.id) || players.find(p=>p.clubCode===club.code && p.name===entry.name);
function homeFitness(club,limit) {
  const list=club.medical.players.slice().sort((a,b)=>b.status.localeCompare(a.status) || a.name.localeCompare(b.name));
  const rows=list.slice(0,limit).map(entry=>{
    const player=playerAt(club,entry), tag=player?.kit?'button type="button" data-fit="'+escapeText(player.kit)+'"':'div';
    return '<'+tag+' class="home-row">'+playerAvatar(player || {name:entry.name,kit:entry.id,league:league.id})+
      '<span><strong>'+escapeText(entry.name)+'</strong><small>'+escapeText(entry.note.replace(' - ',' · '))+'</small></span>'+
      '<i class="fit-tag '+(entry.status==='Out'?'out':'doubt')+'">'+entry.status+'</i></'+tag.split(' ')[0]+'>';
  }).join('');
  return {rows:rows || '<p class="home-none">No injured or doubtful players listed.</p>',more:list.length>limit?'All '+list.length:''};
}

// Matching headlines to clubs is the slow part, so the list is kept until new ones arrive.
let clubStories={code:0,list:[]};
function storiesFor(club) {
  if (clubStories.code!==club.code) clubStories={code:club.code,list:leagueStories().filter(story=>storyClubs(story.title).some(c=>c.code===club.code))};
  return clubStories.list;
}
function newsArrived() {
  clubStories={code:0,list:[]};
  if (onClubHome()) drawClubHome();
}
function homeNews(club,limit) {
  const list=storiesFor(club).slice(0,limit);
  if (list.length) return list.map(story=>'<a class="home-row" href="'+escapeText(story.url)+'" target="_blank" rel="noopener noreferrer"><span>'+
    '<strong'+(story.outlet.lang?' lang="'+(story.outlet.lang==='German'?'de':'es')+'"':'')+'>'+escapeText(story.title)+'</strong>'+
    '<small>'+escapeText([story.outlet.name,story.by,storyAge(story.at)].filter(Boolean).join(' · '))+'</small></span>'+chevron+'</a>').join('');
  const reads=leagueOutlets(league).map(o=>transferReads.get('rumours/'+o.id));
  if (reads.some(read=>!read || read.busy)) return skeleton('lines','Loading transfer news…');
  return '<p class="home-none">'+(reads.every(read=>read.failed)?'Transfer news could not be loaded.':'No '+escapeText(club.name)+' stories in the last three weeks.')+'</p>';
}
// The photo behind the page belongs to the theme's club, or to the home side of the next match.
function homeFoot(next) {
  const photo=themesById.get(document.documentElement.dataset.theme) || (next && clubLook(next.home)), credit=photo?.credit;
  return '<div class="home-foot">'+(android?'<button type="button" class="small-btn" data-go="widgets">Home screen widgets</button>':'')+
    '<button type="button" class="small-btn" data-go="choose">Change club</button>'+
    (credit?'<small>Photo: <a href="'+escapeText(credit.source)+'" target="_blank" rel="noopener">'+escapeText(credit.author)+'</a>, '+escapeText(credit.license)+'</small>':'')+'</div>';
}

function openView(view) {
  if (embedded) embeddedView=view;
  else history.pushState(null,'',view);
  linkTapped=true;
  render();
}
function openFromHome(event) {
  const target=event.target.closest('[data-result],[data-go],[data-fit],[data-open-squad]');
  if (!target) return;
  const {result,go,fit,openSquad:squad}=target.dataset;
  if (result) {
    const {game,names}=homeGames.get(result) || {};
    if (!game) return;
    if (game.live || isOver(game)) showMatch(game,names);
    else showFixturePreview(game,names);
  } else if (fit) showPlayer(fit,{kits:Array.from($('clubHome').querySelectorAll('[data-fit]'),row=>row.dataset.fit),back:'My club',
    avatar:kit=>$('clubHome')?.querySelector('[data-fit="'+kit+'"] .series-avatar')});
  else if (squad) openSquad(Number(squad));
  else if (go==='squad') openSquad(myClub().code);
  else if (go==='table') { tableView='clubs'; openView('#table'); }
  else if (go==='rumours') { transferView='rumours'; transferLimit=transferPage(); openView('#transfers'); }
  else if (go==='list') showClubView(false,true);
  else if (go==='choose') { choosingClub=true; window.scrollTo(0,0); drawPage('#fixtures'); }
  else if (go==='widgets') openWidgets();
}
const isOver=game=>!!game.scores && !game.live;

/* Choosing a club */
function renderClubChoice() {
  const chosen=myClub()?.code;
  drawStage(null);
  $('heading').textContent='Choose your club';
  $('subtitle').textContent='Fixtures opens with its next match, form, fitness and news. For a club in another league, change the league above.';
  content.innerHTML='<div class="club-choice" role="group" aria-label="'+escapeText(league.name)+' clubs">'+
    teamThemes.filter(club=>club.league===league.id).sort((a,b)=>a.name.localeCompare(b.name)).map(club=>
      '<button type="button" data-choose="'+club.code+'" aria-pressed="'+(club.code===chosen)+'"><img alt="" decoding="async" width="44" height="44" src="'+crestUrl(club.code,'small/')+'"><span>'+escapeText(club.name)+'</span></button>').join('')+'</div>';
  content.firstChild.onclick=event=>{
    const code=Number(event.target.closest('[data-choose]')?.dataset.choose);
    if (!code) return;
    savedClub=code;
    choosingClub=false;
    clubView=true;
    try { localStorage.setItem(clubKey,String(code)); } catch { /* This session only. */ }
    saveClubView();
    window.scrollTo(0,0);
    swapView('content',1,clubChanged);
  };
}

/* Android: the three home screen widgets, drawn here the way they look there */
const widgetKinds=[['scoreboard','Scoreboard','Score and scorers'],['card','Club card','Next match, position and form'],['matchday','Matchday list','Your match and others that day']];
function openWidgets() {
  openDialog('Home screen widgets','<div class="widget-list">'+widgetKinds.map(([kind,name,about])=>
    '<section><div class="widget-head"><div><h3>'+name+'</h3><p>'+about+'</p></div><button type="button" class="primary" data-add-widget="'+kind+'" aria-label="Add '+name+'">Add</button></div>'+
    '<img alt="'+name+' widget" decoding="async" src="/live/widget/'+kind+'?'+Date.now()+'" width="716" height="'+(kind==='matchday'?464:344)+'" onerror="this.hidden=true"></section>').join('')+
    '<p class="source-line">Each one shows '+escapeText(myClub().name)+' and can be made smaller. You can also add them by holding a finger on your home screen and choosing Widgets.</p></div>');
  $('dialogBody').querySelector('.widget-list').onclick=event=>{
    const kind=event.target.closest('[data-add-widget]')?.dataset.addWidget;
    if (kind) nativeAlert({type:'widget',kind});
  };
}
