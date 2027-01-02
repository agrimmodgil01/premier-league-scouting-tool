// Transfers page: what the press reports, every done deal, and both club by club.
// The Worker reads the sources, for the app and Streamlit too. Outlets are listed there with their addresses.
const outlets=[
  {id:'ornstein',name:'The Athletic'},
  {id:'athletic',name:'The Athletic'},
  {id:'bbc',name:'BBC Sport'},
  {id:'espn',name:'ESPN'},
  {id:'guardian',name:'The Guardian'},
  {id:'independent',name:'The Independent'},
  {id:'tmarkt',name:'Transfermarkt'},
  {id:'kicker',name:'kicker',lang:'German',league:'bundesliga'},
  {id:'as',name:'Diario AS',lang:'Spanish',league:'laliga'}
];
const transferViews=[['rumours','Rumours'],['confirmed','Confirmed'],['loans','Loans'],['clubs','By club']];
const transferStep=20, cardStep=10, transferLife=5*60000, day=24*3600000;
let transferView='rumours', transferLimit=transferStep, transferClub=0, drawnTransfers={};
// What each source last answered, and when it was last asked.
const stories=new Map(), deals=new Map(), transferReads=new Map();
const transferPage=()=>transferView==='confirmed'?cardStep:transferStep;
const onTransfers=()=>currentView()==='#transfers';
const leagueOutlets=source=>outlets.filter(o=>!o.league || o.league===source.id);

/* Which clubs and players a headline is about */
const plainName=text=>text.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
// Names that contain one of our clubs but belong to another side.
const otherClubs=['Inter Miami','Bayern II','Barcelona SC','Everton de Vina','Union Saint-Gilloise','Union SG','Racing Club','Paris FC Women'];
let clubWords;
const clubsNamed=new Map();
function storyClubs(text) {
  let clubs=clubsNamed.get(text);
  if (!clubs) {
    if (clubsNamed.size>1500) clubsNamed.clear();
    clubsNamed.set(text,clubs=findClubs(text));
  }
  return clubs;
}
function findClubs(text) {
  if (!clubWords) {
    const names=new Map(otherClubs.map(name=>[name,null]));
    for (const club of teamThemes) for (const name of [club.name,...club.press || []]) names.set(plainName(name),club);
    // The longest name that fits wins, so "Real Sociedad" is never read as another club.
    const list=[...names.keys()].sort((a,b)=>b.length-a.length).map(name=>name.replaceAll('.','\\.'));
    clubWords={names,find:new RegExp('(^|[^\\p{L}\\p{N}])('+list.join('|')+')(?![\\p{L}\\p{N}])','gu')};
  }
  const found=new Set();
  for (const match of plainName(text).matchAll(clubWords.find)) found.add(clubWords.names.get(match[2]));
  found.delete(null);
  return [...found];
}
// A story belongs to a league when it names one of its clubs or the league itself. One about the whole market follows in every league.
function storyScope(story,source) {
  const clubs=storyClubs(story.title+' . '+story.text);
  if (clubs.length) return clubs.some(club=>club.league===source.id)?'league':null;
  const named=leagues.filter(l=>story.title.includes(l.name));
  return named.includes(source)?'league':!named.length && /\btransfer/i.test(story.title)?'europe':null;
}
// Only a full name, or a surname that fits one player at a club in the headline, brings up a photo.
const plainWords=text=>' '+plainName(text).replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' ';
// Every player's name in the form headlines are compared in, built once for each new player list.
let playerWords={};
function storyPlayer(title,clubs) {
  if (playerWords.list!==players) playerWords={list:players,found:new Map(),names:players.map(p=>{
    const surname=p.name.split(' ').at(-1);
    return {p,full:p.name.includes(' ')?plainWords(p.name):null,surname:surname.length>3?plainWords(surname):null};
  })};
  const {found}=playerWords;
  if (!found.has(title)) found.set(title,findPlayer(title,clubs));
  return found.get(title);
}
function findPlayer(title,clubs) {
  const line=plainWords(title), {names}=playerWords;
  const full=names.filter(n=>n.full && line.includes(n.full));
  if (full.length) return full.length===1?full[0].p:null;
  const codes=new Set(clubs.map(club=>club.code));
  const close=names.filter(n=>n.surname && codes.has(n.p.clubCode) && line.includes(n.surname));
  return close.length===1?close[0].p:null;
}
function leagueStories(source=league) {
  const seen=new Set();
  return leagueOutlets(source).flatMap(outlet=>(stories.get(outlet.id) || []).map(story=>({...story,outlet,scope:storyScope(story,source)})))
    .filter(story=>story.scope && !seen.has(story.title) && seen.add(story.title))
    .sort((a,b)=>(a.scope==='europe')-(b.scope==='europe') || b.at-a.at);
}

/* Dates and deals */
const dealDay=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short'});
const windowDay=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
const dealYear=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Europe/Paris'});
function storyAge(at,now=Date.now()) {
  const minutes=Math.max(0,Math.floor((now-at)/60000));
  return minutes<1?'Just now':minutes<60?minutes+' min ago':minutes<24*60?Math.floor(minutes/60)+'h ago':
    minutes<48*60?'Yesterday':dealDay.format(at);
}
// The window that is open, or the next one. The last one stays until the season ends.
function transferWindow(source=league,now=Date.now()) {
  const dated=(source.windows || []).map(({opens,closes})=>{
    const timed=closes.includes('T'), start=Date.parse(opens), end=timed?Date.parse(closes):Date.parse(closes)+day;
    const month=new Date(start).getUTCMonth();
    return {start,end,timed,name:month>=10 || month<2?'January window':'Summer window',
      // Deals for a window are announced in the weeks before it opens.
      since:start-31*day,left:Math.max(0,Math.round((Date.parse(closes.slice(0,10))-Math.floor(now/day)*day)/day))};
  });
  return dated.find(w=>now<w.end) || dated.at(-1);
}
function windowCard(now=Date.now()) {
  const shown=transferWindow(league,now);
  if (!shown) return '';
  const open=now>=shown.start && now<shown.end, last=shown.timed?shown.end:shown.end-day;
  const time=shown.timed?' at '+new Date(last).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZoneName:'short'}):'';
  // A date without a time is the same day everywhere. With one, it follows the phone's own clock.
  const date=(shown.timed?dealDay:windowDay).format(last);
  const note=now>=shown.end?'Closed on '+date:now<shown.start?'Opens on '+windowDay.format(shown.start):'Closes '+date+time;
  const part=Math.min(1,Math.max(.03,(now-shown.start)/(shown.end-shown.start)));
  return '<section class="panel window-card"><div><strong>'+shown.name+(open?' is open':now<shown.start?'':' is closed')+'</strong><span>'+note+'</span></div>'+
    (open?'<div class="window-left">'+(shown.left?'<b>'+shown.left+'</b><span>'+(shown.left===1?'day':'days')+' left</span>':'<b>Today</b><span>last day</span>')+'</div>'+
      '<i aria-hidden="true"><i style="transform:scaleX('+part.toFixed(3)+')"></i></i>':'')+'</section>';
}
// FotMob numbers every club. Only Premier League clubs have a different code here.
const dealClub=id=>teamThemes.find(t=>(t.fotmob ?? t.code)===id);
function dealSide({id,name}) {
  const club=dealClub(id), src=club?crestUrl(club.code,'small/'):id>2?'https://images.fotmob.com/image_resources/logo/teamlogo/'+Number(id)+'_small.png':'';
  return '<span class="club-label">'+(src?'<img class="club-crest" decoding="async" loading="lazy" src="'+src+'" width="18" height="18" alt="" onerror="this.hidden=true">':'')+
    '<span>'+escapeText(name)+'</span></span>';
}
const moveArrow='<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="to"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';
const dealFee=deal=>deal.loan?'Loan':deal.fee?money(deal.fee/1e6):deal.free?'Free':'Undisclosed';
const dealTerm=deal=>deal.loan?deal.until?'Until '+dealYear.format(Date.parse(deal.until)):'On loan':'Permanent';
const feeTag=deal=>'<span class="fee-tag'+(deal.loan?' loan':deal.fee?' paid':'')+'">'+dealFee(deal)+'</span>';
// The photo is FotMob's own, so a player new to the league has one too.
const dealPhoto=deal=>playerAvatar({name:deal.name,fotmob:deal.id,league:'fotmob'});

/* The page */
const readMore=story=>'Read on '+escapeText(story.outlet.name)+(story.outlet.lang?' <small>in '+story.outlet.lang+'</small>':'')+
  '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>';
function storyRow(story) {
  const clubs=storyClubs(story.title), player=storyPlayer(story.title,clubs);
  const badge=clubs.find(club=>club.league===league.id) || clubs[0] || storyClubs(story.text).find(club=>club.league===league.id);
  return '<a class="story" href="'+escapeText(story.url)+'" target="_blank" rel="noopener noreferrer">'+
    (player?playerAvatar(player):'<span class="story-badge'+(badge?'':' league-disc')+'" aria-hidden="true">'+'<img alt="" decoding="async" src="'+(badge?crestUrl(badge.code,'small/'):leagueLogo(league))+'" onerror="this.hidden=true"></span>')+
    '<span class="story-text"><span class="story-source"><b>'+escapeText(story.outlet.name)+'</b>'+(story.by?'<span>'+escapeText(story.by)+'</span>':'')+
    '<time datetime="'+new Date(story.at).toISOString()+'">'+storyAge(story.at)+'</time></span>'+
    '<strong'+(story.outlet.lang?' lang="'+(story.outlet.lang==='German'?'de':'es')+'"':'')+'>'+escapeText(story.title)+'</strong>'+
    (clubs.length?'<span class="story-clubs">'+clubs.slice(0,3).map(club=>clubLabel(club.name,club.code)).join('')+'</span>':'')+
    '<span class="story-link">'+readMore(story)+'</span></span></a>';
}
// Players by FotMob ID and by name with club, built once for each new player list.
let knownPlayers={};
function playerIndex() {
  if (knownPlayers.list!==players) {
    const index=new Map(), add=(key,p)=>index.set(key,index.has(key)?null:p);
    for (const p of players) {
      if (p.fotmob) add(String(p.fotmob),p);
      add(p.clubCode+' '+plainName(p.name),p);
    }
    knownPlayers={list:players,index};
  }
  return knownPlayers.index;
}
// A deal's player in the season data, by ID, or by name at a club in this league.
function dealPlayer(deal) {
  const clubs=[deal.from,deal.to].map(side=>dealClub(side.id)).filter(club=>club?.league===league.id);
  if (!clubs.length) return null;
  const index=playerIndex(), name=plainName(deal.name);
  return [String(deal.id),...clubs.map(club=>club.code+' '+name)].map(key=>index.get(key)).find(Boolean);
}
// The Premier League's own photo is twice as detailed as FotMob's.
function officialPhoto(deal) {
  const player=atHome()?dealPlayer(deal):null;
  return player?.kit?cardPhotoUrl(player):'';
}
// Steps through the players in the list on screen. One with two deals shows the deal that was tapped.
function showDeal(row) {
  const rows=Array.from(row.parentElement.children), list=drawnTransfers.list, tapped=list[rows.indexOf(row)];
  if (!tapped) return;
  const kitOf=deal=>dealPlayer(deal)?.kit || visitorKit(deal), kits=list.map(kitOf), deals=new Map(), places=new Map();
  for (const i of [rows.indexOf(row),...list.keys()]) if (!deals.has(kits[i])) { deals.set(kits[i],list[i]); places.set(kits[i],rows[i]); }
  showPlayer(kitOf(tapped),{kits:[...new Set(kits)],deals,back:'Transfers',avatar:kit=>places.get(kit)?.querySelector('.card-photo:not([hidden]),.series-avatar')});
}
// Any part of a row opens the player. The name is the button that a keyboard or screen reader uses.
const dealName=deal=>'<button type="button" class="deal-name">'+escapeText(deal.name)+'</button>';
// One card for each deal, in the colours of the club in this league.
function dealCard(deal) {
  const ours=[deal.to,deal.from].map(side=>dealClub(side.id)).find(club=>club?.league===league.id);
  const official=officialPhoto(deal), head=deal.id?largeHead({fotmob:deal.id}):'';
  const crest=({id,name})=>{
    const club=dealClub(id), src=club?crestUrl(club.code,'small/'):id>2?'https://images.fotmob.com/image_resources/logo/teamlogo/'+Number(id)+'.png':'';
    return src?'<img decoding="async" loading="lazy" src="'+src+'" width="36" height="36" alt="" onerror="this.hidden=true">':'<span class="no-crest">'+icon('person')+'</span>';
  };
  const until=deal.until && Date.parse(deal.until), sameYear=until && new Date(until).getUTCFullYear()<=new Date().getUTCFullYear();
  const facts=[['Fee',dealFee(deal)],['Market value',deal.value?money(deal.value/1e6):'—'],
    ['Deal',deal.loan?until?'To '+(sameYear?windowDay:dealYear).format(until):'On loan':'Permanent']];
  const initials=deal.name.trim().split(/\s+/).filter((_,i,all)=>!i || i===all.length-1).map(word=>word[0]).join('');
  return '<li class="deal-card" data-deal style="'+(ours?kitStyle(ours.code):'')+'"><div class="deal-art">'+
    '<img class="card-photo'+(official?'':' head-only')+'"'+(official || head?'':' hidden')+' alt="" decoding="async" loading="lazy" width="164" height="164" src="'+escapeText(official || head)+'"'+(official && head?' data-head="'+head+'"':'')+' onerror="nextCardPhoto(this)">'+
    '<b class="deal-initials" aria-hidden="true">'+escapeText(initials)+'</b>'+
    '<div class="deal-title"><span>'+dealDay.format(Date.parse(deal.date))+'</span><h3>'+dealName(deal)+'</h3>'+
    '<div class="deal-crests" aria-hidden="true">'+crest(deal.from)+moveArrow+crest(deal.to)+'</div>'+
    '<p>'+escapeText(deal.from.name)+' <span class="deal-to">to '+escapeText(deal.to.name)+'</span></p></div></div>'+
    '<dl>'+facts.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+value+'</dd></div>').join('')+'</dl></li>';
}
const dealRow=deal=>'<li class="deal" data-deal>'+dealPhoto(deal)+'<div><div class="deal-top"><strong>'+dealName(deal)+'</strong>'+feeTag(deal)+'</div>'+
  '<div class="deal-clubs">'+dealSide(deal.from)+'<span>'+moveArrow+dealSide(deal.to)+'</span></div>'+
  '<div class="deal-foot"><span>'+dealTerm(deal)+'</span><span>'+dealDay.format(Date.parse(deal.date))+'</span></div></div></li>';

// Each club's signings, departures and stories since this window's first deals. The busiest clubs come first.
function clubBusiness() {
  const since=transferWindow()?.since ?? 0, done=(deals.get(league.id) || []).filter(d=>Date.parse(d.date)>=since), talk=leagueStories().map(story=>({story,clubs:storyClubs(story.title)}));
  return teamThemes.filter(t=>t.league===league.id).map(club=>({club,
    joined:done.filter(d=>dealClub(d.to.id)===club),left:done.filter(d=>dealClub(d.from.id)===club),
    talk:talk.filter(t=>t.clubs.includes(club)).map(t=>t.story)}))
    .sort((a,b)=>(b.joined.length+b.left.length+b.talk.length)-(a.joined.length+a.left.length+a.talk.length) || a.club.name.localeCompare(b.club.name));
}
function clubBoard() {
  const count=(n,kind)=>'<b class="'+(n?kind:'none')+'">'+n+'</b>';
  const move=(kind,label,deal,other)=>'<li><span class="move '+kind+'">'+label+'</span><span><strong>'+escapeText(deal.name)+'</strong><small>'+escapeText(other.name)+'</small></span>'+feeTag(deal)+'</li>';
  return '<section class="panel club-moves"><div class="moves-head" aria-hidden="true"><span>In</span><span>Out</span><span>Rumours</span></div>'+
    clubBusiness().map(({club,joined,left,talk})=>{
      const quiet=!joined.length && !left.length && !talk.length, open=club.code===transferClub && !quiet;
      return '<div><button type="button" class="club-row" data-moves="'+club.code+'"'+(quiet?' disabled':'')+' aria-expanded="'+open+'" aria-label="'+
        escapeText(club.name)+': '+joined.length+' in, '+left.length+' out, '+talk.length+(talk.length===1?' rumour':' rumours')+'">'+
        clubLabel(club.name,club.code)+count(joined.length,'in')+count(left.length,'out')+count(talk.length,'talk')+'</button>'+
        (open?'<ul>'+joined.map(d=>move('in','In',d,d.from)).join('')+left.map(d=>move('out','Out',d,d.to)).join('')+
          talk.map(story=>'<li><a href="'+escapeText(story.url)+'" target="_blank" rel="noopener noreferrer"><span class="move talk">Report</span><span><strong>'+escapeText(story.title)+'</strong><small class="story-link">'+readMore(story)+'</small></span></a></li>').join('')+'</ul>':'')+'</div>';
    }).join('')+'</section>';
}
function renderTransfers() {
  content.innerHTML='<div id="transferWindow"></div><div class="match-switch transfer-switch" role="group" aria-label="Transfers view">'+
    transferViews.map(([id,label])=>'<button type="button" data-transfers="'+id+'">'+label+'</button>').join('')+'</div><div id="transferBoard"></div>';
  drawnTransfers={};
  content.querySelector('.transfer-switch').onclick=event=>{
    const view=event.target.closest('[data-transfers]')?.dataset.transfers;
    if (!view || view===transferView) return;
    const order=transferViews.map(([id])=>id), direction=order.indexOf(view)-order.indexOf(transferView);
    transferView=view;
    transferLimit=transferPage();
    swapView('transferBoard',direction,drawTransfers);
  };
  $('transferBoard').onclick=event=>{
    const club=event.target.closest('[data-moves]'), deal=event.target.closest('[data-deal]');
    if (deal) showDeal(deal);
    else if (club) {
      transferClub=Number(club.dataset.moves)===transferClub?0:Number(club.dataset.moves);
      drawTransfers();
      $('transferBoard').querySelector('[data-moves="'+club.dataset.moves+'"]').focus({preventScroll:true});
    } else if (event.target.closest('#moreTransfers')) {
      transferLimit+=transferPage();
      drawTransfers();
    } else if (event.target.closest('#retryTransfers')) {
      transferReads.clear();
      loadTransfers();
    }
  };
  drawTransfers();
  loadTransfers();
}
// Loading, nothing to show, or a source that could not be reached.
function transferState() {
  const wanted=transferView==='rumours'?leagueOutlets(league).map(o=>'rumours/'+o.id):['transfers/'+league.fotmob];
  const reads=wanted.map(path=>transferReads.get(path));
  if (reads.some(read=>!read || read.busy)) return skeleton('people','Loading transfers…');
  return reads.every(read=>read.failed)?'<section class="panel"><p class="empty">Transfers could not be loaded. <button type="button" class="small-btn" id="retryTransfers">Try again</button></p></section>':
    '<section class="panel"><p class="empty">'+(transferView==='rumours'?'No '+escapeText(league.name)+' stories from these outlets in the last three weeks.':'No deals yet.')+'</p></section>';
}
function drawTransfers() {
  const host=$('transferBoard');
  if (!host) return;
  for (const button of content.querySelectorAll('[data-transfers]')) button.setAttribute('aria-pressed',String(button.dataset.transfers===transferView));
  const list=transferView==='rumours'?leagueStories():(deals.get(league.id) || []).filter(d=>transferView!=='loans' || d.loan);
  const more=list.length>transferLimit?'<button type="button" class="more" id="moreTransfers">Show more</button>':'';
  const foot=note=>'<div class="list-foot"><span>'+note+'</span>'+more+'</div>';
  const card=windowCard(), shown=list.slice(0,transferLimit);
  const rows=transferView==='rumours'?shown.map((story,i)=>(story.scope==='europe' && list[i-1]?.scope!=='europe'?'<h2 class="stories-head">Across Europe</h2>':'')+storyRow(story)):
    transferView==='clubs'?[]:shown.map(transferView==='confirmed'?dealCard:dealRow);
  const last=drawnTransfers, next={view:transferView,rows,list:shown,
    foot:rows.length?foot(transferView==='rumours'?'Headlines belong to the outlets named. Tap one to read the full story.':
      'Deals from <a href="https://www.fotmob.com/leagues/'+league.fotmob+'/transfers" target="_blank" rel="noopener">FotMob</a>'):'',
    html:rows.length?'':transferView==='clubs' && (deals.has(league.id) || leagueStories().length)?clubBoard():transferState()};
  drawnTransfers=next;
  next.card=card;
  if (card!==last.card) $('transferWindow').innerHTML=card;
  if (!rows.length) {
    if (next.html!==last.html) host.innerHTML=next.html;
    return;
  }
  // Rows already on screen stay as they are, so their photos never load or draw again. "Show more" adds below them.
  const kept=last.view===next.view && last.rows?.length && last.rows.every((row,i)=>row===rows[i]);
  if (!kept) {
    const list={rumours:'<div class="stories transfer-rows"></div>',confirmed:'<ul class="deal-cards transfer-rows"></ul>',loans:'<ul class="deals transfer-rows"></ul>'}[transferView];
    host.innerHTML=transferView==='confirmed'?list+'<section class="panel cards-foot"></section>':'<section class="panel">'+list+'</section>';
  }
  if (!kept || rows.length>last.rows.length) host.querySelector('.transfer-rows').insertAdjacentHTML('beforeend',rows.slice(kept?last.rows.length:0).join(''));
  if (!kept || next.foot!==last.foot) {
    host.querySelector('.list-foot')?.remove();
    host.querySelector('.panel').insertAdjacentHTML('beforeend',next.foot);
  }
}
// Each source arrives on its own, so a slow one never holds the others back.
let warmingTransfers;
function loadTransfers() {
  if (document.hidden) return;
  const source=league;
  const read=(path,keep)=>{
    const last=transferReads.get(path), now=Date.now();
    if (last?.busy || last && now-last.at<(last.failed?60000:transferLife)) return;
    transferReads.set(path,{at:now,busy:true});
    livePage(path).catch(()=>null).then(data=>{
      const kept=!!data && keep(data);
      transferReads.set(path,{at:Date.now(),failed:!kept});
      if (source!==league) return;
      if (onTransfers()) return drawTransfers();
      clearTimeout(warmingTransfers);
      warmingTransfers=setTimeout(()=>warmUp([warmTransfers,newsArrived]),300);
    });
  };
  read('transfers/'+source.fotmob,({deals:list})=>Array.isArray(list) && !!deals.set(source.id,list));
  for (const {id} of leagueOutlets(source)) read('rumours/'+id,({items})=>Array.isArray(items) && !!stories.set(id,items));
}
const readingNews=()=>onTransfers() || onClubHome();
document.addEventListener('visibilitychange',()=>{if (readingNews()) loadTransfers();});
setInterval(()=>{if (readingNews()) loadTransfers();},60000);
