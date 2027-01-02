// Page, league, score and table movement, the player's photo and the loading shapes.
// The new content is always in place first and movement is only drawn over it, so a tap never waits.
// Animate only transform and opacity, which the graphics chip moves alone, and never read a size after changing
// the page: both would make the phone lay out or paint the whole page again.
const settle='cubic-bezier(.3,.7,.2,1)';
const canMove=()=>!document.hidden && !!document.body.animate && window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
const allOf=(host,query)=>Array.from(host.querySelectorAll(query));

/* Loading shapes. They appear only when loading takes longer than a moment, and the text is for screen readers. */
const bone=(width,height,kind='')=>'<span class="bone '+kind+'" style="width:'+(typeof width==='number'?width+'px':width)+';height:'+height+'px"></span>';
const times=(n,part)=>Array.from({length:n},(_,i)=>part(i)).join('');
const boneHead='<div class="panel-head">'+bone(140,20)+bone(90,13)+'</div>';
const boneList=n=>times(n,i=>'<div class="bone-row tall">'+bone(38,38,'round')+'<span class="grow">'+bone([120,96,140][i%3],14)+bone([90,110,76][i%3],12)+'</span>'+bone(38,14)+bone(24,18)+'</div>');
const boneShapes={
  fixtures:()=>times(3,n=>'<div class="bone-day"><div class="bone-head">'+bone(170,20)+bone(86,13)+'</div><div class="panel">'+times(n?4:2,i=>
    '<div class="bone-row">'+'<span class="side">'+bone(i%2?64:84,14)+bone(28,28,'round')+'</span>'+bone(44,18)+'<span class="side">'+bone(28,28,'round')+bone(i%2?88:60,14)+'</span></div>')+'</div></div>'),
  table:()=>'<div class="panel">'+boneHead+times(12,i=>'<div class="bone-row low">'+bone(14,13)+bone(22,22,'round')+'<span class="grow">'+bone([110,84,132,96][i%4],14)+'</span>'+times(3,()=>bone(18,13))+bone(24,15)+'</div>')+'</div>',
  people:()=>'<div class="panel">'+boneList(9)+'</div>',
  rows:()=>boneList(5),
  lines:()=>times(6,i=>'<div class="bone-row low">'+bone(34,13)+'<span class="grow">'+bone(['70%','52%','62%'][i%3],13)+'</span></div>'),
  pitch:()=>'<div class="bone-pitch">'+[1,4,3,3].map(n=>'<div>'+times(n,()=>bone(46,46,'round'))+'</div>').join('')+'</div>',
  chart:()=>'<div class="bone-chart">'+bone(150,150,'round')+'<span class="grow">'+bone(110,14)+bone(80,14)+'</span></div>',
  squad:()=>'<div class="panel"><div class="bone-row tall">'+bone(46,46,'round')+'<span class="grow">'+bone(120,20)+'</span>'+bone(110,42,'pill')+'</div></div>'+
    '<div class="panel">'+boneHead+boneShapes.pitch()+'</div>',
  finder:()=>'<div class="panel">'+boneHead+'<div class="bone-pair">'+bone('50%',244)+bone('50%',244)+'</div>'+boneShapes.lines()+'</div>',
  stage:()=>'<div class="stage-title">'+bone(190,16)+'</div><div class="stage-match"><div class="stage-team">'+bone(84,84,'round')+bone(84,17)+'</div><div class="stage-centre">'+bone(108,44)+bone(64,13)+
    '</div><div class="stage-team">'+bone(84,84,'round')+bone(74,17)+'</div></div><div class="stage-actions">'+bone(190,50,'pill')+bone(104,50,'pill')+'</div>'
};
const skeleton=(shape,label='')=>'<div class="skeleton for-'+shape+'">'+(label?'<p class="bone-label" role="status">'+label+'</p>':'')+'<div aria-hidden="true">'+boneShapes[shape]()+'</div></div>';

// Whatever replaces loading shapes fades in, wherever it is drawn.
function watchLoading() {
  const waiting=node=>node.nodeType===1 && (node.matches('.skeleton') || node.querySelector('.skeleton'));
  const watcher=new MutationObserver(changes=>{
    const filled=new Set(changes.filter(c=>c.target.isConnected && Array.from(c.removedNodes).some(n=>!n.isConnected && waiting(n))).map(c=>c.target));
    for (const host of filled) {
      if (!canMove() || waiting(host)) continue;
      host.animate({opacity:[0,1]},{duration:220,easing:'ease-out'});
      drawChart(host);
    }
  });
  for (const id of ['nextMatch','content','dialogBody','playerBody']) watcher.observe($(id),{childList:true,subtree:true});
}

/* Changing tab or league */
let turning=false, entering=null;
// The ground is drawn behind everything as part of the page, so only a photo that arrives later fades in.
let groundShown='', groundWanted='';
function changeGround(image,change) {
  const root=document.documentElement, path=image.match(/^url\("(.+)"\)$/)?.[1];
  groundWanted=image;
  if (image===groundShown || !path || root.hasAttribute('data-club-theme') || !canMove()) {
    groundShown=image;
    change();
    return;
  }
  if (!root.hasAttribute('data-stage')) for (const name of ['--glow-home','--glow-away','--ground-image']) root.style.removeProperty(name);
  const photo=new Image();
  photo.src=path;
  photo.decode().catch(()=>{}).then(()=>{
    if (groundWanted!==image || groundShown===image) return;
    groundShown=image;
    change();
    if (canMove() && root.hasAttribute('data-stage')) document.body.animate({opacity:[.4,1]},{duration:240,easing:'ease-out',pseudoElement:'::before'});
  });
}
// Phones glide the dock's highlight in CSS alone. Tabs on wide screens differ in width, so their places are read
// before the page changes: reading them afterwards would lay the whole page out twice.
const wideTabs=window.matchMedia('(min-width:1021px)');
const openTab=nav=>nav.querySelector('[aria-current=page]')?.id;
function glideTab(nav,places,from,to) {
  nav.querySelector('.tab-glide')?.remove();
  const pill=document.createElement('i'), start=places.get(from), end=places.get(to);
  pill.className='tab-glide';
  Object.assign(pill.style,{left:end.left+'px',top:end.top+'px',width:end.width+'px',height:end.height+'px'});
  nav.classList.add('gliding');
  nav.prepend(pill);
  pill.animate([{transform:'translateX('+(start.left-end.left)+'px) scaleX('+start.width/end.width+')',transformOrigin:'0 50%'},{transform:'none',transformOrigin:'0 50%'}],
    {duration:180,easing:settle}).onfinish=()=>{
    if (!pill.isConnected) return;
    pill.remove();
    nav.classList.remove('gliding');
  };
}
// The page can be read from the first frame, so a tab feels instant.
function slideIn(panel,direction,distance=14) {
  return panel.animate([{opacity:.35,transform:'translateX('+Math.sign(direction)*distance+'px)'},{opacity:1,transform:'none'}],{duration:130,easing:settle});
}
// Slide with a direction between tabs. Without one, fade into another league.
// A tapped tab opens at its top, so whatever lies below the first screen waits until the page has settled.
let arriving;
function drawTopFirst() {
  content.classList.add('arriving');
  clearTimeout(arriving);
  arriving=setTimeout(()=>content.classList.remove('arriving'),170);
}
// The same for a switch within a page, unless it has been scrolled. Call it before the page changes.
function swapView(panel,direction,change) {
  const place=tabsPlace($(panel));
  // With the heading partly or wholly out of view, a little more of the list fits on the first screen.
  const y=window.scrollY, pinned=place!==null;
  content.classList.toggle('lower',pinned || y>=80);
  if (canMove() && (pinned || y<250)) drawTopFirst();
  change();
  if (place!==null) window.scrollTo(0,place);
  revealPanel($(panel),direction);
}
function turnPage(change,direction=0,tapped=false) {
  if (turning) return change();
  if (!direction) scoresSince=Date.now();
  lastChart='';
  if (!canMove()) return change();
  const nav=wideTabs.matches && document.querySelector('.bar nav'), from=nav && openTab(nav), main=content.parentElement;
  const places=nav && !nav.classList.contains('gliding') && new Map(Array.from(nav.querySelectorAll('a'),a=>[a.id,{left:a.offsetLeft,top:a.offsetTop,width:a.offsetWidth,height:a.offsetHeight}]));
  entering?.cancel();
  if (tapped) drawTopFirst();
  turning=true;
  try { change(); } finally { turning=false; }
  entering=direction?slideIn(main,direction):main.animate({opacity:[.2,1]},{duration:160,easing:'ease-out'});
  const to=nav && openTab(nav);
  if (places && from && to && from!==to) glideTab(nav,places,from,to);
  drawChart(content);
}

/* Charts draw themselves once, when they come into view. Live updates repaint them without moving. */
let lastChart='';
function drawChart(host) {
  const chart=host.querySelector('.radar'), key=chart?.getAttribute('aria-label');
  if (!chart || key===lastChart) return;
  lastChart=key;
  if (!canMove() || !window.IntersectionObserver) return;
  const shapes=allOf(chart,'polygon[fill-opacity],circle');
  for (const shape of shapes) { shape.style.transformOrigin='151px 92px'; shape.style.opacity=0; }
  const seen=new IntersectionObserver(entries=>{
    if (!entries.some(e=>e.isIntersecting)) return;
    seen.disconnect();
    let series=-1;
    for (const shape of shapes) {
      if (shape.tagName==='polygon') series++;
      shape.style.opacity='';
      shape.animate([{transform:'scale(.05)',opacity:0},{transform:'none',opacity:1}],{duration:400,delay:90*series,easing:settle,fill:'backwards'});
    }
  },{threshold:.3});
  seen.observe(chart);
}
function drawBars() {
  if (!canMove()) return;
  allOf($('playerBody'),'.player-bar>i').forEach(bar=>bar.animate([{transform:'scaleX(0)'},{transform:'none'}],{duration:360,delay:120,easing:settle,fill:'backwards'}));
}

/* Scores */
// Saved scores catch up in the first moments of a visit, which is not a goal going in.
let scoresSince=Date.now();
document.addEventListener('visibilitychange',()=>{if (!document.hidden) scoresSince=Date.now();});
function readScores(host) {
  const found=new Map();
  for (const text of allOf(host,'.fixture-centre b,.stage-centre b,.match-scoreboard>div>b')) {
    const id=text.closest('[data-result]')?.dataset.result || text.nextElementSibling?.dataset.clock;
    const score=text.dataset.score || text.textContent.match(/^(\d+) – (\d+)$/)?.slice(1).join();
    if (id && score) found.set(id,{text,score:score.split(',').map(Number)});
  }
  return found;
}
function drawScores(host,draw) {
  const before=!turning && canMove()?readScores(host):new Map();
  draw();
  if (!before.size) return;
  for (const [id,{text,score}] of readScores(host)) {
    const old=before.get(id)?.score;
    if (old && old.join()!==score.join()) rollScore(text,old,score);
  }
}
function rollScore(text,old,score) {
  text.dataset.score=score.join();
  text.innerHTML=score.map((n,i)=>n===old[i]?n:'<span class="digit"><span aria-hidden="true">'+old[i]+'</span><span>'+n+'</span></span>').join(' – ');
  const timing={duration:520,easing:'cubic-bezier(.25,1.1,.35,1)',fill:'forwards'};
  for (const digit of allOf(text,'.digit')) {
    digit.firstChild.animate([{transform:'none',opacity:1},{transform:'translateY(-105%)',opacity:.2}],timing);
    digit.lastChild.animate([{transform:'translateY(105%)'},{transform:'none'}],timing).onfinish=()=>{
      text.textContent=score.join(' – ');
      delete text.dataset.score;
    };
  }
  const side=score[0]-old[0]===1 && score[1]===old[1]?0:score[1]-old[1]===1 && score[0]===old[0]?1:-1, label=text.nextElementSibling;
  if (side<0 || !label?.dataset.clock || Date.now()-scoresSince<15000) return;
  const crest=allOf(text.closest('.fixture-row,.stage-match,.match-scoreboard'),'.club-crest,.crest')[side], row=text.closest('.watch-row');
  crest?.animate([{transform:'none'},{transform:'scale(1.28)',offset:.35},{transform:'none'}],{duration:620,easing:settle});
  // The clock rewrites this label every second, so the word sits over it.
  label.style.setProperty('--label-size',getComputedStyle(label).fontSize);
  label.dataset.goal='';
  setTimeout(()=>{delete label.dataset.goal;},1600);
  if (!row) return;
  const light=document.createElement('span'), code=Number(crest?.getAttribute('src').match(/(\d+)\.png$/)?.[1]);
  light.className='goal-light';
  light.style.background='linear-gradient('+(side?270:90)+'deg,'+(clubLook(code)?.kit || 'var(--accent)')+',transparent 75%)';
  row.append(light);
  light.animate([{opacity:0},{opacity:.75,offset:.2},{opacity:0}],{duration:1500,easing:'ease-out',fill:'forwards'}).onfinish=()=>light.remove();
}

/* League table rows travel to their new places. */
function drawTable(host,html) {
  const shown=host.querySelector('.league-table');
  if (shown && host.tableHtml===html) return;
  const scroll=shown?.querySelector('.scroll'), left=scroll?.scrollLeft, top=scroll?.scrollTop;
  // Measured inside the table, so a note appearing above it does not move the rows.
  const places=()=>{
    const body=host.querySelector('.league-table tbody'), edge=body?.getBoundingClientRect().top;
    return new Map(Array.from(body?.rows || [],(row,i)=>[row.querySelector('.club-label')?.textContent,{row,i,top:row.getBoundingClientRect().top-edge}]));
  };
  const before=shown && !turning && canMove()?places():new Map();
  host.innerHTML=html;
  host.tableHtml=html;
  const list=(left || top) && host.querySelector('.league-table .scroll');
  if (list) { list.scrollLeft=left; list.scrollTop=top; }
  if (!before.size) return;
  for (const [club,{row,i,top:place}] of places()) {
    const old=before.get(club), gap=old?old.top-place:0;
    if (Math.abs(gap)<1) continue;
    const playing=row.querySelector('.live-result');
    row.style.zIndex=playing?2:1;
    row.animate([{transform:'translateY('+gap+'px)'},{transform:'none'}],{duration:520,easing:settle}).onfinish=()=>{row.style.zIndex='';};
    if (!playing || old.i===i) continue;
    const light=document.createElement('span');
    light.className='goal-light';
    light.style.background=old.i>i?'#2ad5723d':'#ff6b623d';
    row.cells[0].append(light);
    light.animate({opacity:[1,1,0]},{duration:1500,easing:'ease-out',fill:'forwards'}).onfinish=()=>light.remove();
  }
}

/* The player's photo grows out of the list or lineup, and returns to it. */
// Where the face sits in each kind of large photo, as parts of its width.
const faceOf=photo=>photo.classList.contains('head-only')?{x:.5,y:.46,r:.5}:photo.classList.contains('kit-size')?{x:.5,y:.3,r:.27}:{x:.5,y:.27,r:.235};
let landPhoto=null;
function avatarInView(avatar) {
  const face=avatar?.isConnected && (avatar.tagName==='IMG'?avatar:avatar.querySelector('img')), box=face && avatar.getBoundingClientRect();
  const around=avatar?.closest('dialog')?.getBoundingClientRect(), low=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--dock')) || 0;
  return !!face && !face.hidden && face.naturalWidth>0 && box.width>0 && box.top>(around?around.top+50:0) && box.bottom<(around?around.bottom:innerHeight-low);
}
// The round photo itself travels, so each frame only moves and scales a picture that is already drawn.
function flyPhoto(dialog,photo,avatar,back) {
  const from=avatar.getBoundingClientRect(), img=avatar.tagName==='IMG'?avatar:avatar.querySelector('img'), inner=img.getBoundingClientRect(), frame=photo.getBoundingClientRect();
  const face=faceOf(photo), size=2*frame.width*face.r, grow=size/from.width, left=frame.left+frame.width*face.x-size/2, top=frame.top+frame.width*face.y-size/2;
  const disc=document.createElement('div'), copy=img.cloneNode(), look=getComputedStyle(img);
  copy.removeAttribute('onerror');
  copy.className='';
  copy.style.cssText='position:absolute;max-width:none;left:'+(inner.left-from.left)*grow+'px;top:'+(inner.top-from.top)*grow+'px;width:'+inner.width*grow+'px;height:'+inner.height*grow+
    'px;object-fit:'+look.objectFit+';object-position:'+look.objectPosition;
  disc.className='photo-flight';
  disc.popover='manual';
  disc.style.cssText='left:'+left+'px;top:'+top+'px;width:'+size+'px;height:'+size+'px';
  disc.append(copy);
  document.body.append(disc);
  disc.showPopover();
  avatar.style.visibility='hidden';
  const small={transform:'translate('+(from.left-left)+'px,'+(from.top-top)+'px) scale('+1/grow+')'}, big={transform:'none'};
  const land=landPhoto=()=>{
    if (landPhoto===land) landPhoto=null;
    avatar.style.visibility='';
    if (back) photo.style.visibility='';
    disc.remove();
  };
  disc.animate(back?[big,small]:[small,big],{duration:back?220:260,easing:settle,fill:'forwards'}).onfinish=()=>{
    if (landPhoto!==land || back) return land();
    landPhoto=null;
    avatar.style.visibility='';
    if (!disc.isConnected) return;
    // It waits on the card, which can scroll, until the large photo has loaded.
    const card=dialog.querySelector('.foil-card'), box=card.getBoundingClientRect();
    disc.removeAttribute('popover');
    disc.style.left=left-box.left+'px';
    disc.style.top=top-box.top+'px';
    card.append(disc);
  };
  return disc;
}
function openWithPhoto(dialog,avatar) {
  landPhoto?.();
  const photo=dialog.querySelector('.card-photo'), ready=photo && canMove() && !!HTMLElement.prototype.showPopover && avatarInView(avatar);
  dialog.classList.toggle('photo-opens',ready);
  if (!ready) return;
  const disc=flyPhoto(dialog,photo,avatar,false), still=new Promise(done=>setTimeout(done,200));
  dialog.animate({opacity:[0,1]},{duration:150,easing:'ease-out'});
  photo.style.visibility='hidden';
  const show=()=>still.then(()=>{
    photo.style.visibility='';
    photo.animate({opacity:[0,1]},{duration:160});
    disc.animate({opacity:[1,0]},{duration:200,fill:'forwards'}).onfinish=()=>disc.remove();
  });
  // A missing photo moves on to the next size by itself, which loads in turn.
  photo.decode().then(show,show);
}
// True when the photo is on its way back, so the screen only needs to fade.
function closeWithPhoto(dialog,avatar) {
  landPhoto?.();
  const photo=dialog.querySelector('.card-photo');
  if (!photo?.naturalWidth || photo.hidden || !HTMLElement.prototype.showPopover || dialog.scrollTop>260 || !avatarInView(avatar)) return false;
  flyPhoto(dialog,photo,avatar,true);
  photo.style.visibility='hidden';
  return true;
}
