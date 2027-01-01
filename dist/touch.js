// Light spreads from the fingertip in the league's or theme's colour, behind the button's own text.
const touchable='.leaders tbody tr,tr[data-squad],button:not(.club-link),a[href],summary,[data-player],label:has(>input[type=checkbox])';
const calm=window.matchMedia('(prefers-reduced-motion: reduce)');

function lightUp(host,x,y) {
  const box=host.getBoundingClientRect(), glow=document.createElement('touch-glow'), look=getComputedStyle(host);
  glow.setAttribute('aria-hidden','true');
  // Anything with square corners would show the glow as a box. Table rows fill their full width.
  if (!parseFloat(look.borderTopLeftRadius) && !host.matches('tr')) glow.className='loose';
  glow.style.cssText='--x:'+(x-box.left)+'px;--y:'+(y-box.top)+'px;--size:'+Math.round(Math.min(900,Math.max(150,box.width*1.9)))+'px';
  const moved=look.position==='static';
  if (moved) host.style.position='relative';
  host.classList.add('lit');
  host.append(glow);
  const clear=()=>{
    glow.remove();
    if (host.querySelector(':scope>touch-glow')) return;
    host.classList.remove('lit');
    host.style.removeProperty('position');
    if (!host.getAttribute('style')) host.removeAttribute('style');
  };
  setTimeout(clear,calm.matches?260:640);
}

// A finger may be starting a scroll, so wait a moment before lighting up. A quick tap lights up when it ends.
let touch=null;
function endTouch(tapped) {
  if (!touch) return;
  clearTimeout(touch.timer);
  const {host,x,y,lit}=touch;
  touch=null;
  if (tapped && !lit) lightUp(host,x,y);
  setTimeout(()=>host.classList.remove('pressed'),tapped?110:0);
}
function startTouch(event) {
  endTouch(false);
  const host=event.target.closest?.(touchable);
  if (!host || !event.isPrimary || event.button || host.matches(':disabled') || event.target.closest('input[type=range]')) return;
  const now=touch={host,x:event.clientX,y:event.clientY,lit:false};
  const begin=()=>{
    now.lit=true;
    host.classList.add('pressed');
    lightUp(host,now.x,now.y);
  };
  if (event.pointerType==='mouse') begin();
  else now.timer=setTimeout(begin,70);
}
document.addEventListener('pointerdown',startTouch,{passive:true});
document.addEventListener('pointermove',event=>{
  if (touch && Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>10) endTouch(false);
},{passive:true});
document.addEventListener('pointerup',()=>endTouch(true),{passive:true});
document.addEventListener('pointercancel',()=>endTouch(false),{passive:true});
