// Whatever a finger presses dims at once and comes back as it lifts. Only opacity changes, and it never fades:
// a fade, a glow or an added element each cost a phone far more than the two frames this needs.
const touchable='.leaders tbody tr,tr[data-squad],[data-deal],button:not(.club-link,.deal-name),a[href],summary,[data-player],label:has(>input[type=checkbox])';
const dim=host=>host.animate({opacity:[.6,.6]},{duration:1,fill:'forwards'});

// A finger may be starting a scroll, so wait a moment before dimming. A quick tap dims as it ends.
let touch=null;
function endTouch(tapped) {
  if (!touch) return;
  const {host,timer,held}=touch, shown=held || tapped && dim(host);
  touch=null;
  clearTimeout(timer);
  if (shown) setTimeout(()=>shown.cancel(),tapped?90:0);
}
function startTouch(event) {
  endTouch(false);
  const host=event.target.closest?.(touchable);
  if (!host?.animate || !event.isPrimary || event.button || host.matches(':disabled') || event.target.closest('input[type=range]')) return;
  const now=touch={host,x:event.clientX,y:event.clientY,held:null};
  const begin=()=>{now.held=dim(host);};
  if (event.pointerType==='mouse') begin();
  else now.timer=setTimeout(begin,50);
}
document.addEventListener('pointerdown',startTouch,{passive:true});
document.addEventListener('pointermove',event=>{
  if (touch && Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>10) endTouch(false);
},{passive:true});
document.addEventListener('pointerup',()=>endTouch(true),{passive:true});
document.addEventListener('pointercancel',()=>endTouch(false),{passive:true});
