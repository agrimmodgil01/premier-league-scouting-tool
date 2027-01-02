// What the bars do while a page scrolls. On the way down the heading and the menu shrink to small capsules,
// and on the way up they open again. Rows fade out before they reach either.
// Scrolling itself must stay free: the listener below only compares two numbers, the browser reports when something
// passes an edge, and a bar changes only its opacity and transform, at the moment it opens or closes.
// A phone held sideways has no room to keep the tabs at the top.
const roomForTabs=window.matchMedia('(max-width:1020px) and (min-height:481px)');
const scrolling={last:0,turn:0,down:false,past:false,moved:false,end:false,stuck:false,tabs:null,at:-Infinity};

// The direction counts once it has been kept for a few pixels, so a resting finger changes nothing.
function scrollStep(state,y) {
  y=Math.max(0,y);
  if (y===state.last) return false;
  if (y>state.last!==state.last>state.turn) state.turn=state.last;
  state.last=y;
  const gone=y-state.turn, down=gone>12?true:gone<-20?false:state.down;
  if (down===state.down) return false;
  state.down=down;
  return true;
}
function paintBars() {
  const wide=wideTabs.matches, {past,moved,end,stuck,tabs,down}=scrolling, small=down && !end && (wide?moved:past);
  const bar=document.querySelector('.bar');
  bar.parentElement.classList.toggle('moved',moved);
  bar.parentElement.classList.toggle('away',small);
  $('pagePill').classList.toggle('shown',wide?small:past);
  $('dockPill').classList.toggle('shown',small);
  $('topShade').classList.toggle('shown',past);
  $('topShade').classList.toggle('tall',stuck && !small);
  tabs?.classList.toggle('tucked',stuck && small);
}
function openBars() {
  scrolling.turn=scrolling.last;
  scrolling.down=false;
  paintBars();
}

const scoutPages=['similarity','ideal','valuation','register'];
const pageNames={fixtures:'Fixtures',clubs:'Squads',table:'Table',transfers:'Transfers',similarity:'Similarity finder',ideal:'Ideal player',valuation:'Value estimator'};
function setText(element,text) {
  if (element.textContent!==text) element.textContent=text;
}
let dayInView=null;
function namePage() {
  const root=document.documentElement, view=root.dataset.view, pill=$('pagePill'), [,title,detail]=pill.children;
  const disc=pill.firstElementChild, dock=$('dockPill');
  if (disc.dataset.shown!==root.dataset.league) {
    disc.replaceWith(document.querySelector('.league-pick .league-disc').cloneNode(true));
  }
  setText(title,pageNames[view] || $('registerNav').lastElementChild.textContent);
  setText(detail,view==='fixtures'?onClubHome()?myClub()?.name || '':dayInView?.isConnected?dayInView.querySelector('h2').textContent:'':
    view==='clubs'?clubFeed?.clubs.find(c=>c.code===selectedClub)?.name || '':
    view==='table'?tableView==='players'?'Players':$('tableBoard')?.querySelector('h2')?.textContent || '':
    view==='transfers'?scrolling.tabs?.querySelector('[aria-pressed=true]')?.textContent || '':'');
  if (dock.dataset.shown===view) return;
  dock.dataset.shown=view;
  const scout=scoutPages.includes(view), link=document.querySelector('.bar nav a[href="#'+(scout?'similarity':view)+'"]');
  dock.firstElementChild.innerHTML=link?.querySelector('[data-icon]').innerHTML || '';
  setText(dock.lastElementChild,scout?'Scout':pageNames[view]);
}

// Tabs and days are drawn again by live updates, so a scroll that starts looks for new ones.
let watchTabs, watchDays;
const daysSeen=new Set();
function readPage() {
  const tabs=$('content').querySelector(':scope>.match-switch,.fixture-layout .match-switch') ||
    (scoutPages.includes(document.documentElement.dataset.view)?$('scoutSwitch'):null);
  if (tabs!==scrolling.tabs) {
    scrolling.tabs?.classList.remove('tucked');
    watchTabs.disconnect();
    Object.assign(scrolling,{tabs,stuck:false});
    if (tabs) watchTabs.observe(tabs);
  }
  for (const day of daysSeen) {
    if (day.isConnected) continue;
    watchDays.unobserve(day);
    daysSeen.delete(day);
  }
  for (const day of $('content').querySelectorAll('.fixture-day')) {
    if (daysSeen.has(day)) continue;
    daysSeen.add(day);
    watchDays.observe(day);
  }
  namePage();
}
function onScroll() {
  const now=performance.now(), started=now-scrolling.at>250;
  scrolling.at=now;
  if (started) readPage();
  if (scrollStep(scrolling,window.scrollY)) paintBars();
}
// Choosing a tab that has stayed at the top shows its list from the start. Call it before the list changes.
function tabsPlace(panel) {
  const {tabs,stuck}=scrolling;
  if (!stuck || !tabs?.isConnected) return null;
  const edge=tabs.getBoundingClientRect(), gap=parseFloat(getComputedStyle(tabs).marginBottom);
  return Math.round(window.scrollY+panel.getBoundingClientRect().top-edge.bottom-gap);
}

/* Match screen: once the score has gone under the title, a small copy takes the title's place. */
let watchScore, watchMatchTabs, scoreChanges;
function copyScore() {
  const board=$('dialogBody').querySelector('.match-scoreboard'), centre=board?.children[1];
  if (!centre) return;
  const [home,away]=board.querySelectorAll('.club-label img'), score=centre.querySelector('b'), label=centre.querySelector('small');
  const text=score.dataset.score?.split(',').join(' – ') || score.textContent, side=crest=>crest?'<img alt="" src="'+escapeText(crest.getAttribute('src'))+'">':'';
  $('scorePill').innerHTML=side(home)+'<b>'+escapeText(text)+'</b>'+side(away)+
    '<small'+(label.dataset.clock?' data-clock="'+escapeText(label.dataset.clock)+'"':'')+' class="'+label.className+'">'+escapeText(label.textContent)+'</small>';
  watchScore.disconnect();
  watchScore.observe(score);
}
function watchMatch() {
  const top=$('scorePill').parentElement, body=$('dialogBody'), host=body.querySelector('.match-detail');
  watchScore.disconnect();
  watchMatchTabs.disconnect();
  scoreChanges.disconnect();
  top.classList.remove('scored','tall');
  if (!host) return;
  // The score arrives in the board a moment after the screen opens, and again with every goal.
  scoreChanges.observe(host.querySelector('.match-scoreboard') || host.firstElementChild,{childList:true});
  watchMatchTabs.observe(host.querySelector('.match-switch'));
  copyScore();
}

function watchScroll() {
  if (!window.IntersectionObserver) return;
  const hero=document.querySelector('.hero'), footer=document.querySelector('footer'), dialog=$('dialog'), top=$('scorePill').parentElement;
  // A frame inside another page needs its own document named as the edge.
  const edges=new IntersectionObserver(entries=>{
    for (const {target,isIntersecting:seen} of entries) {
      if (target===hero) scrolling.past=!seen;
      else if (target===footer) scrolling.end=seen;
      else scrolling.moved=!seen;
    }
    paintBars();
  },{root:document,rootMargin:'-50px 0px 0px'});
  for (const edge of [hero,footer,$('scrollMark')]) edges.observe(edge);
  // Tabs that have stopped at the top are cut off by one pixel here. At the bottom of the screen they are only arriving.
  const isStuck=entry=>entry.intersectionRatio<1 && entry.boundingClientRect.top<entry.rootBounds.top;
  watchTabs=new IntersectionObserver(entries=>{
    scrolling.stuck=roomForTabs.matches && isStuck(entries.at(-1));
    paintBars();
  },{root:document,rootMargin:'-63px 0px 0px',threshold:[.9,1]});
  const inView=new Set();
  watchDays=new IntersectionObserver(entries=>{
    for (const {target,isIntersecting} of entries) isIntersecting?inView.add(target):inView.delete(target);
    dayInView=[...inView].filter(day=>day.isConnected).sort((a,b)=>a.compareDocumentPosition(b)&4?-1:1)[0] || dayInView;
    namePage();
  },{root:document,rootMargin:'-80px 0px -70%'});
  window.addEventListener('scroll',onScroll,{passive:true});
  for (const size of [wideTabs,roomForTabs]) size.addEventListener?.('change',()=>{
    scrolling.stuck=false;
    paintBars();
  });
  $('dockPill').onclick=openBars;
  $('pagePill').onclick=()=>wideTabs.matches?openBars():window.scrollTo({top:0,behavior:canMove()?'smooth':'auto'});
  // Moving through the page with a keyboard opens whatever is focused.
  document.querySelector('.bar').addEventListener('focusin',openBars);

  watchScore=new IntersectionObserver(entries=>top.classList.toggle('scored',!entries.at(-1).isIntersecting),{root:dialog,rootMargin:'-62px 0px 0px'});
  watchMatchTabs=new IntersectionObserver(entries=>top.classList.toggle('tall',isStuck(entries.at(-1))),{root:dialog,rootMargin:'-61px 0px 0px',threshold:[.9,1]});
  scoreChanges=new MutationObserver(copyScore);
  new MutationObserver(watchMatch).observe($('dialogBody'),{childList:true});
}
