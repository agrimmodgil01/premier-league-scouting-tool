// Every drop-down in the app. The phone's own list ignores the theme, so a button opens one of ours instead:
// a sheet from the bottom on phones, a small panel beside the button on wider screens.
// The button keeps the chosen value and fires "change", like a <select>.
const menus=new Map();
function picker(id,title,items,current) {
  const choices=items.map(([value,label])=>[String(value),String(label)]);
  const chosen=choices.find(([value])=>value===String(current)) || choices[0] || ['',''];
  menus.set(id,{title,choices});
  return '<button type="button" class="filter picker" id="'+id+'" value="'+escapeText(chosen[0])+'" aria-haspopup="dialog" aria-label="'+
    escapeText(title+': '+chosen[1])+'">'+escapeText(chosen[1])+'</button>';
}
// Lists whose labels are also their values.
const namedPicker=(id,title,names,current)=>picker(id,title,names.map(name=>[name,name]),current);

function fillMenu(button) {
  const menu=menus.get(button.id), list=$('menuList');
  $('menuTitle').textContent=menu.title;
  list.setAttribute('aria-label',menu.title);
  list.innerHTML=menu.choices.map(([value,label],i)=>'<button type="button" role="option" class="menu-row" data-choice="'+i+
    '" aria-selected="'+(value===button.value)+'">'+(clubCodes.has(label)?clubLabel(label):'<span>'+escapeText(label)+'</span>')+
    '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.6 4.6L19 7.5"/></svg></button>').join('');
}
function openMenu(button) {
  const dialog=$('menuDialog'), list=$('menuList');
  if (!menus.has(button.id) || dialog.open) return;
  fillMenu(button);
  dialog.dataset.menu=button.id;
  dialog.removeAttribute('style');
  dialog.showModal();
  if (window.matchMedia('(min-width:621px)').matches) placeMenu(dialog,button.getBoundingClientRect());
  const row=list.querySelector('[aria-selected=true]') || list.firstElementChild;
  row?.scrollIntoView({block:'center'});
  row?.focus({preventScroll:true});
}

// Below the button, or above it when there is more room there.
function placeMenu(dialog,box) {
  const gap=8, edge=12, below=innerHeight-box.bottom-gap-edge, above=box.top-gap-edge;
  const up=below<Math.min(dialog.scrollHeight,260) && above>below;
  const width=Math.max(box.width,250), left=box.left+width>innerWidth-edge?box.right-width:box.left;
  Object.assign(dialog.style,{width:width+'px',maxHeight:Math.min(400,up?above:below)+'px',
    left:Math.max(edge,left)+'px',
    top:up?'auto':box.bottom+gap+'px',bottom:up?innerHeight-box.top+gap+'px':'auto'});
}

function chooseFromMenu(row) {
  const dialog=$('menuDialog'), id=dialog.dataset.menu, menu=menus.get(id);
  const [value,label]=menu.choices[row.dataset.choice];
  dismissDialog(dialog,()=>{
    const button=$(id); // The page may have been redrawn while the menu was open.
    if (!button || button.value===value) return;
    button.value=value;
    button.textContent=label;
    button.setAttribute('aria-label',menu.title+': '+label);
    button.dispatchEvent(new Event('change',{bubbles:true}));
  });
}

// Arrow keys move through the list, and typing a letter jumps to the next match.
function menuKey(event) {
  const rows=[...$('menuList').children], at=rows.indexOf(document.activeElement);
  let next={ArrowDown:at+1,ArrowUp:at-1,Home:0,End:rows.length-1}[event.key];
  if (next===undefined && event.key.length===1 && event.key!==' ' && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const starts=row=>normalized(row.textContent).startsWith(normalized(event.key));
    next=rows.findIndex((row,i)=>i>at && starts(row));
    if (next<0) next=rows.findIndex(starts);
    if (next<0) return;
  }
  if (next===undefined) return;
  event.preventDefault();
  rows[Math.max(0,Math.min(rows.length-1,next))]?.focus();
}

function bindMenus() {
  document.addEventListener('click',event=>{
    const button=event.target.closest('.picker');
    if (button) openMenu(button);
  });
  document.addEventListener('keydown',event=>{
    if (!['ArrowDown','ArrowUp'].includes(event.key) || !event.target.matches?.('.picker')) return;
    event.preventDefault();
    openMenu(event.target);
  });
  $('menuClose').onclick=()=>dismissDialog($('menuDialog'));
  $('menuList').onclick=event=>{
    const row=event.target.closest('[data-choice]');
    if (row) chooseFromMenu(row);
  };
  $('menuList').onkeydown=menuKey;
  window.addEventListener('resize',()=>{if ($('menuDialog').open && $('menuDialog').style.width) $('menuDialog').close();});
}
