// The first visit to a page or menu costs about twice as much as the next one: its code, styles and pictures are all new.
// So each is drawn once out of sight, in the quiet moments just after the app opens.
let lastTouch=-Infinity;
for (const type of ['pointerdown','pointermove','pointerup','keydown','scroll'])
  document.addEventListener(type,()=>{lastTouch=performance.now();},{capture:true,passive:true});

// Nothing is shown, focused or read out, and the page is as it was before the next frame.
function rehearse(html,then) {
  const stage=document.createElement('div');
  stage.className='rehearsal';
  stage.inert=true;
  stage.innerHTML=html.replace(/ id="[^"]*"/g,'');
  content.after(stage);
  then?.(stage);
  stage.offsetHeight;
  stage.remove();
}
function rehearseDialog(dialog,fill) {
  if (dialog.open) return;
  fill?.();
  dialog.classList.add('rehearsing');
  dialog.setAttribute('open','');
  dialog.offsetHeight;
  dialog.removeAttribute('open');
  dialog.classList.remove('rehearsing');
}

const warmSteps=[
  loadTransfers,
  ()=>{if (!navigator.connection?.saveData) loadStyles();},
  ()=>{
    const button=document.querySelector('.picker'), dialog=$('menuDialog');
    if (embedded || !button || dialog.open || document.activeElement!==document.body) return;
    fillMenu(button);
    dialog.classList.add('rehearsing');
    dialog.showModal();
    dialog.offsetHeight;
    dialog.close();
    dialog.classList.remove('rehearsing');
  },
  // The slide of a first tap is new to the phone as well.
  ()=>rehearse('',stage=>slideIn(stage,1).cancel()),
  ()=>rehearseDialog($('leagueDialog'),drawLeagues),
  ()=>{if (currentView()!=='#clubs' && clubFeed) rehearse(clubPage(clubFeed.clubs.find(c=>c.code===selectedClub) || clubFeed.clubs[0],new Map(clubFeed.clubs.map(c=>[c.code,c.name]))));},
  ()=>{if (currentView()!=='#table') rehearse(leagueTableMarkup());},
  warmSchedule,
  prepareThemesOnce,
  ()=>rehearseDialog($('themeDialog')),
  ()=>rehearseDialog($('dialog')),
  ()=>{reportsNaming(clubFeed,'');},
  warmPlayer,
  ()=>{if (stageMatch) rehearse(previewHeader(stageMatch.game,stageMatch.names)+previewForm(stageMatch));}
];
// "All matches" behind the My club page.
function warmSchedule() {
  if (!onClubHome() || !clubFeed) return;
  const names=new Map(clubFeed.clubs.map(c=>[c.code,c.name])), now=Date.now();
  const games=splitFixtures(scoredSchedule(),clubFeed.fplTeams,now).upcoming.slice(0,fixtureLimit);
  rehearse(fixturePage()+'<section class="fixture-day"><div class="panel">'+games.map(g=>fixtureRow(g,'scheduled',names,{now})).join('')+'</div></section>');
}
// Ranking every player takes the longest, and needs the playing styles first.
function warmFinder() {
  if (currentView()!=='#similarity' && players.length) rehearse(finderPage());
}
// The player screen without its pictures, so nothing is downloaded for a player nobody has opened.
function warmPlayer() {
  const kit=players.find(p=>p.minutes && p.kit)?.kit, sections=$('playerBody').querySelectorAll('section');
  if (!kit || openPlayer) return;
  rehearseDialog($('playerDialog'),()=>playerSections({names:new Map(),games:playerAppearances(clubFeed,kit)},kit)
    .forEach((html,i)=>{sections[i].innerHTML=html.replace(/ (src|onerror)="[^"]*"/g,'');}));
  for (const section of sections) section.textContent='';
}
// Headlines arrive later than everything else. Matching them to clubs and players is the slow part of their page.
function warmTransfers() {
  if (!onTransfers()) rehearse(windowCard()+leagueStories().slice(0,transferStep).map(storyRow).join(''));
}
// Looked up when it runs: app.js, which makes the theme picker, loads after this file.
function prepareThemesOnce() {prepareThemes();}

// One short step at a time, and never while someone is touching the screen or has a menu open.
function warmUp(steps=[...warmSteps]) {
  const whenIdle=window.requestIdleCallback || (run=>setTimeout(run,50));
  const next=()=>whenIdle(()=>{
    if (!steps.length) return;
    if (document.hidden) return document.addEventListener('visibilitychange',next,{once:true});
    if (performance.now()-lastTouch<350 || document.querySelector('dialog[open]')) return setTimeout(next,400);
    try { steps.shift()(); } catch { /* The real visit draws it anyway. */ }
    next();
  });
  next();
}
