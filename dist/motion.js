// Page, league, score and table movement, the player's photo and the loading shapes.
// The new content is always in place first and movement is only drawn over it, so a tap never waits.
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
// The page being left keeps its own elements, so leaving costs no second drawing. $ never finds them.
let leavingPage=null, turning=false;
function keepPage() {
  leavingPage?.remove();
  const hero=document.querySelector('.hero'), tools=$('scoutSwitch'), box=hero.getBoundingClientRect();
  const scrolled=allOf(content,'.day-strip,.scroll').filter(el=>el.scrollLeft || el.scrollTop).map(el=>[el,el.scrollLeft,el.scrollTop]);
  const shown=Array.from(hero.children,el=>el.offsetHeight>1), sheet=document.createElement('div'), top=hero.cloneNode(true), body=content.cloneNode(false);
  Array.from(top.children).forEach((el,i)=>shown[i]?el.style.display=getComputedStyle(hero.children[i]).display:el.remove());
  sheet.append(top);
  if (tools.offsetHeight) {
    sheet.append(tools.cloneNode(true));
    sheet.lastChild.style.display='flex';
  }
  body.append(...content.childNodes);
  sheet.append(body);
  sheet.style.cssText='left:'+box.left+'px;top:'+box.top+'px;width:'+box.width+'px';
  const ghost=leavingPage=document.createElement('div');
  ghost.className='leaving-page';
  ghost.inert=true;
  ghost.setAttribute('aria-hidden','true');
  ghost.append(sheet);
  return ()=>{
    document.body.append(ghost);
    for (const [el,left,topEdge] of scrolled) { el.scrollLeft=left; el.scrollTop=topEdge; }
    return ghost;
  };
}
function keepGround() {
  return ['::before','::after'].map(part=>{
    const s=getComputedStyle(document.body,part);
    return {top:-window.scrollY+'px',height:s.height,look:{backgroundImage:s.backgroundImage,backgroundSize:s.backgroundSize,backgroundPosition:s.backgroundPosition,backgroundRepeat:s.backgroundRepeat}};
  });
}
// The old ground fades out above the new one. A fade already running stays on top.
function fadeGround(old,duration) {
  if (JSON.stringify(old.map(g=>g.look))===JSON.stringify(keepGround().map(g=>g.look))) return;
  const layers=old.map(({top,height,look})=>{
    const layer=document.createElement('div');
    layer.className='old-ground';
    Object.assign(layer.style,{top,height},look);
    return layer;
  });
  const running=document.querySelector('.old-ground');
  if (running) running.before(...layers);
  else document.body.append(...layers);
  for (const layer of layers) layer.animate({opacity:[1,0]},{duration,easing:'ease-in-out',fill:'forwards'}).onfinish=()=>layer.remove();
}
// A stadium photo is shown once it has loaded, so the ground never goes blank. Until then the default stadium stays.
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
    const old=canMove() && keepGround();
    change();
    if (old) fadeGround(old,380);
  });
}
const openTab=nav=>{
  const tab=nav.querySelector('[aria-current=page]');
  return tab?.offsetWidth?tab:$('simNav'); // Ideal player and Value sit under Scout on phones.
};
function glideTab(nav,from,to) {
  nav.querySelector('.tab-glide')?.remove();
  const pill=document.createElement('i');
  pill.className='tab-glide';
  Object.assign(pill.style,{left:to.offsetLeft+'px',top:to.offsetTop+'px',width:to.offsetWidth+'px',height:to.offsetHeight+'px'});
  nav.classList.add('gliding');
  nav.prepend(pill);
  const start={transform:'translateX('+(from.left-to.offsetLeft)+'px)'}, end={transform:'none'};
  // Tabs of one width move without a new layout on every frame.
  if (from.width!==to.offsetWidth) { start.width=from.width+'px'; end.width=to.offsetWidth+'px'; }
  pill.animate([start,end],{duration:300,easing:settle}).onfinish=()=>{
    if (!pill.isConnected) return;
    pill.remove();
    nav.classList.remove('gliding');
  };
}
function slideIn(panel,direction,distance=38) {
  panel.animate([{opacity:0,transform:'translateX('+Math.sign(direction)*distance+'px)'},{opacity:1,transform:'none'}],{duration:270,easing:settle});
}
// Slide with a direction between tabs. Without one, fade into another league.
function turnPage(change,direction=0) {
  if (turning) return change();
  if (!direction) scoresSince=Date.now();
  lastChart='';
  if (!canMove()) return change();
  const nav=document.querySelector('.bar nav'), tab=openTab(nav), from={id:tab.id,left:tab.offsetLeft,width:tab.offsetWidth};
  const disc=document.documentElement.dataset.league, ground=keepGround(), leave=keepPage(), main=content.parentElement;
  turning=true;
  try { change(); } finally { turning=false; }
  const ghost=leave(), to=openTab(nav);
  ghost.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateX('+-26*Math.sign(direction)+'px)'}],
    {duration:direction?130:240,easing:'ease-out',fill:'forwards'}).onfinish=()=>{
    ghost.remove();
    if (leavingPage===ghost) leavingPage=null;
  };
  if (direction) slideIn(main,direction);
  else main.animate([{opacity:0,transform:'scale(.985)',transformOrigin:'50% 300px'},{opacity:1,transform:'none',transformOrigin:'50% 300px'}],{duration:380,easing:settle});
  fadeGround(ground,direction?300:520);
  if (to.id!==from.id) glideTab(nav,from,to);
  if (disc!==document.documentElement.dataset.league)
    $('leaguePick').querySelector('.league-disc').animate([{transform:'scale(.6) rotate(-25deg)',opacity:.2},{transform:'none',opacity:1}],{duration:380,easing:settle});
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
      shape.animate([{transform:'scale(.05)',opacity:0},{transform:'none',opacity:1}],{duration:620,delay:140*series,easing:settle,fill:'backwards'});
    }
  },{threshold:.3});
  seen.observe(chart);
}
function drawBars() {
  if (!canMove()) return;
  allOf($('playerBody'),'.player-bar>i').forEach((bar,i)=>bar.animate([{transform:'scaleX(0)'},{transform:'none'}],{duration:520,delay:200+i*30,easing:settle,fill:'backwards'}));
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
    const colour='color-mix(in srgb,'+(old.i>i?'#2ad572':'#ff6b62')+' 24%,transparent)';
    row.animate([{backgroundColor:colour},{backgroundColor:colour,offset:.6},{}],{duration:1500,easing:'ease-out'});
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
function flyPhoto(photo,avatar,frame,back) {
  const from=avatar.getBoundingClientRect(), face=faceOf(photo), img=photo.cloneNode();
  const x=frame.width*face.x, y=frame.width*face.y, scale=from.width/2/(frame.width*face.r);
  img.className='photo-flight';
  img.removeAttribute('onerror');
  img.popover='manual';
  Object.assign(img.style,{left:frame.left+'px',top:frame.top+'px',width:frame.width+'px',height:frame.height+'px'});
  // The name plate covers the bottom of the real photo, so this copy fades out just above the plate.
  const edge=Math.min(100,(frame.plate-frame.top)/frame.height*100);
  img.style.maskImage=img.style.webkitMaskImage='linear-gradient(#000 '+(edge-5)+'%,transparent '+edge+'%)';
  document.body.append(img);
  img.showPopover();
  photo.style.visibility=avatar.style.visibility='hidden';
  const ring=r=>'circle('+r+'px at '+x+'px '+y+'px)', rings=[ring(frame.width*face.r),ring(frame.width*.62),ring(Math.hypot(frame.width,frame.height))];
  const small={transform:'translate('+(from.left+from.width/2-frame.left-x*scale)+'px,'+(from.top+from.height/2-frame.top-y*scale)+'px) scale('+scale+')'}, big={transform:'none'};
  const duration=back?270:400;
  img.animate((back?rings.reverse():rings).map((clipPath,i)=>({clipPath,offset:[0,back?.35:.65,1][i]})),{duration,fill:'forwards'});
  landPhoto?.();
  const land=landPhoto=()=>{
    if (landPhoto===land) landPhoto=null;
    img.remove();
    photo.style.visibility=avatar.style.visibility='';
  };
  img.animate(back?[big,small]:[small,big],{duration,easing:back?'cubic-bezier(.4,.1,.3,1)':settle,fill:'forwards'}).onfinish=land;
}
function photoFrame(dialog,photo) {
  const box=photo.getBoundingClientRect(), plate=dialog.querySelector('.card-plate').getBoundingClientRect().top;
  return {left:box.left,top:box.top,width:box.width,height:box.width*photo.naturalHeight/photo.naturalWidth,plate};
}
function openWithPhoto(dialog,avatar) {
  landPhoto?.();
  const photo=dialog.querySelector('.card-photo'), ready=photo && canMove() && !!HTMLElement.prototype.showPopover && avatarInView(avatar);
  dialog.classList.toggle('photo-opens',ready);
  if (!ready) return;
  const still=photoFrame(dialog,photo), card=dialog.querySelector('.foil-card'), plate=dialog.querySelector('.card-plate');
  dialog.animate({opacity:[0,1]},{duration:190,easing:'ease-out'});
  card.animate([{opacity:0,transform:'scale(.93)'},{opacity:1,transform:'none'}],{duration:380,easing:settle});
  plate.animate([{opacity:0,transform:'translateY(34px)'},{opacity:1,transform:'none'}],{duration:360,delay:110,easing:settle,fill:'backwards'});
  allOf(dialog,'#playerBody>section:not(:empty)').forEach((part,i)=>
    part.animate([{opacity:0,transform:'translateY(18px)'},{opacity:1,transform:'none'}],{duration:300,delay:150+i*35,easing:settle,fill:'backwards'}));
  photo.style.visibility='hidden';
  const loaded=photo.complete && photo.naturalWidth?Promise.resolve():photo.decode();
  const gone=()=>!dialog.open || !photo.isConnected || dialog.classList.contains('closing') || !avatarInView(avatar);
  Promise.race([loaded,new Promise((_,late)=>setTimeout(late,90))]).then(()=>{
    if (gone()) throw 0;
    flyPhoto(photo,avatar,{...still,height:still.width*photo.naturalHeight/photo.naturalWidth},false);
  }).catch(()=>{
    const small=!gone() && flySmallPhoto(photo,avatar,still,card);
    const show=()=>{
      photo.style.visibility='';
      photo.animate({opacity:[0,1]},{duration:200});
      if (small) small.animate({opacity:[1,0]},{duration:260,fill:'forwards'}).onfinish=()=>small.remove();
    };
    // A missing photo moves on to the next size by itself, which loads in turn.
    loaded.then(show,show);
  });
}
// The large photo is still on its way, so the small one grows into the same place and waits there for it.
function flySmallPhoto(photo,avatar,frame,card) {
  const from=avatar.getBoundingClientRect(), img=avatar.tagName==='IMG'?avatar:avatar.querySelector('img'), inner=img.getBoundingClientRect();
  const face=faceOf(photo), size=2*frame.width*face.r, grow=size/from.width, left=frame.left+frame.width*face.x-size/2, top=frame.top+frame.width*face.y-size/2;
  const disc=document.createElement('div'), copy=img.cloneNode(), look=getComputedStyle(img);
  copy.removeAttribute('onerror');
  copy.className='';
  copy.style.cssText='position:absolute;max-width:none;left:'+(inner.left-from.left)*grow+'px;top:'+(inner.top-from.top)*grow+'px;width:'+inner.width*grow+'px;height:'+inner.height*grow+
    'px;object-fit:'+look.objectFit+';object-position:'+look.objectPosition;
  disc.className='photo-flight small-photo';
  disc.popover='manual';
  disc.style.cssText='left:'+left+'px;top:'+top+'px;width:'+size+'px;height:'+size+'px';
  disc.append(copy);
  document.body.append(disc);
  disc.showPopover();
  avatar.style.visibility='hidden';
  const land=landPhoto=()=>{
    if (landPhoto===land) landPhoto=null;
    avatar.style.visibility='';
    disc.remove();
  };
  disc.animate([{transform:'translate('+(from.left-left)+'px,'+(from.top-top)+'px) scale('+1/grow+')'},{transform:'none'}],{duration:400,easing:settle}).onfinish=()=>{
    if (landPhoto!==land) return;
    landPhoto=null;
    avatar.style.visibility='';
    if (!disc.isConnected) return;
    const box=card.getBoundingClientRect();
    disc.removeAttribute('popover');
    disc.style.left=left-box.left+'px';
    disc.style.top=top-box.top+'px';
    card.append(disc);
  };
  return disc;
}
// True when the photo is on its way back, so the screen only needs to fade.
function closeWithPhoto(dialog,avatar) {
  landPhoto?.();
  const photo=dialog.querySelector('.card-photo');
  if (!photo?.naturalWidth || photo.hidden || !HTMLElement.prototype.showPopover || dialog.scrollTop>260 || !avatarInView(avatar)) return false;
  flyPhoto(photo,avatar,photoFrame(dialog,photo),true);
  return true;
}
