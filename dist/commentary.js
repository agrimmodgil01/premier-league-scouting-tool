// The public league feed includes translations of each action. Select English
// using language metadata when present, otherwise match football phrases, never array order.
const commentaryPhrases=/\b(?:attempt|goal|saved|header|substitution|replaces|foul by|free kick|conceded by|is caught offside|yellow card|red card|hand ball|handball|match ends|lineups|half begins|half ends|half starts|delay|penalty|added time|injury|hit[s]? the|decision|disallowed|booked|crossbar|kicks? off|assisted by|the ball|the post|the box|stoppage time|offside,|corner,)\b/i;
const commentaryTitles={
  'goal':'GOAL!', 'penalty goal':'GOAL! · Penalty', 'own goal':'Own goal!',
  'penalty lost':'Penalty!', 'penalty won':'Penalty!', 'penalty awarded':'Penalty!',
  'penalty saved':'Penalty saved!', 'penalty miss':'Penalty missed!',
  'red card':'Red card', 'second yellow card':'Second yellow', 'yellow card':'Yellow card',
  'substitution':'Substitution', 'attempt saved':'Save!', 'var':'VAR decision',
  'end 1':'Half-time', 'end 2':'Full-time', 'end 14':'Full-time'
};
function commentaryItem(row) {
  if (!row || typeof row.type!=='string' || typeof row.comment!=='string' || typeof row.timestamp!=='string') return null;
  const text=row.comment.trim().replace(/\s+/g,' ');
  const lang=row.language || row.langId || row.lang;
  if (!text || text.length>2000 || (lang?!/^en(?:[-_]|$)/i.test(lang):
    !commentaryPhrases.test(text) && !/^(Offside,|Corner,|First Half|Second Half)/i.test(text))) return null;
  const at=Date.parse(row.timestamp.includes('T')?row.timestamp:row.timestamp.replace(' ','T')+'Z');
  if (!Number.isFinite(at)) return null;
  let type=row.type.toLowerCase();
  if (type==='secondyellow card') type='second yellow card';
  if (type==='contentious referee decisions' || /^VAR decision/i.test(text)) type='var';
  if (/^Penalty missed/i.test(text)) type='penalty miss';
  const min=String(row.time || '').replace(/['’′\s]/g,'');
  const minute=/^\d{1,3}(\+\d{1,2})?$/.test(min)?min+'′':
    type==='start'?(/second half/i.test(text)?'46′':'1′'):type==='end 14'?'FT':'';
  // The team charged with conceding a penalty is not the team taking it.
  const team=String(row.team1 || '');
  const key=[at,type,team,row.player1 || '',row.player2 || ''].join('|');
  let body=text.replace(/^goal!\s*/i,'').trim() || text;
  body=body.charAt(0).toUpperCase()+body.slice(1);
  if (!/[.!?…]$/.test(body)) body+='.';
  return {key,at,type,team,minute,body,player:String(row.player1 || ''),other:String(row.player2 || ''),
    title:commentaryTitles[type] || ''};
}

function mergeCommentary(state,page) {
  let changed=false;
  for (const row of page.data) {
    const item=commentaryItem(row);
    if (!item) continue;
    const previous=state.rows.get(item.key);
    if (previous?.body===item.body && previous.minute===item.minute) continue;
    state.rows.set(item.key,item);
    changed=true;
  }
  return changed;
}

// Major incidents can reach the timeline first. Replace the brief notice
// with the full account as soon as it arrives, including corrected decisions.
const quickEvents={
  GOAL:'goal',PENALTY_SCORED:'penalty goal',OWN_GOAL:'own goal',RED_CARD:'red card',
  SECOND_YELLOW_CARD:'second yellow card',SECOND_YELLOW:'second yellow card',YELLOW_CARD:'yellow card',
  PENALTY_MISSED:'penalty miss',PENALTY_SAVED:'penalty saved',PLAYER_SUBSTITUTE_ON:'substitution'
};
function commentaryRows(match,state,timeline,now=Date.now()) {
  const rows=[...state.rows.values()];
  for (const e of timeline) {
    const type=quickEvents[e.eventType],at=Date.parse(e.isoTimestampUtc);
    if (!type || !Number.isFinite(at) || at>now+5000 || at<now-120000) continue;
    if (rows.some(r=>r.type===type && r.team===String(e.teamId) && Math.abs(r.at-at)<10000)) continue;
    const team=match.names.get(Number(e.teamId));
    if (!team) continue;
    const player=players.find(p=>String(p.kit)===String(e.playerId))?.name;
    const minute=leagueMinute(e);
    rows.push({key:'flash|'+at+'|'+type+'|'+e.playerId,at,type,player:String(e.playerId || ''),team:String(e.teamId),title:commentaryTitles[type],
      minute:/^\d+(\+\d+)?$/.test(minute)?minute+'′':'',body:player?player+' · '+team:team});
  }
  // The league sends both "second half ends" and "match ends" at full time.
  const final=rows.find(r=>r.type==='end 14');
  const lastHalf=rows.find(r=>r.type==='end 2');
  if (final && lastHalf) rows.splice(rows.indexOf(lastHalf),1);
  return rows.sort((a,b)=>b.at-a.at);
}

// Shared by Timeline, live flashes and full commentary entries.
const playSymbols={
  ball:'<circle cx="12" cy="12" r="11" fill="currentColor"/><path fill="#181d20" d="m12 7 5 3-2 6H9l-2-6zM7 3q5-3 10 0l-5 2zM2 7l3 4-3 4q-2-4 0-8m20 0-3 4 3 4q2-4 0-8M4 19l5-1 2 5q-5-1-7-4m16 0-5-1-2 5q5-1 7-4"/>',
  card:'<rect x="5.5" y="3" width="13" height="18" rx="2.3" transform="rotate(11 12 12)" fill="currentColor"/>',
  second:'<rect x="3" y="3" width="12" height="17" rx="2" fill="#ffda46" transform="rotate(-9 9 11)"/><rect x="9" y="5" width="12" height="17" rx="2" fill="#ff565c" stroke="#182023" transform="rotate(10 15 13)"/>',
  swap:'<path stroke="#52df92" stroke-width="2.7" d="M3 7h17m-4-4 4 4-4 4"/><path stroke="#ff696e" stroke-width="2.7" d="M21 17H4m4-4-4 4 4 4"/>',
  save:'<path d="M9 22c-2-5-5-6-6-10q0-3 3-1l2 2-2-8q0-3 3-1l2 6-1-7q1-3 3-1l1 8V4q2-3 3 0l.3 7 1-4q2-2 2.5 1L20 15l-3 7zM8 19h10"/>',
  flag:'<path d="M5 22V3m0 1h14l-4 4 4 4H5M2 22h7"/>',
  offside:'<path d="M3 21 8 3l14 4-2.5 9-14-4"/><path fill="currentColor" d="m8 3 7 2-1.3 4.5-7-2zm5.7 6.5 7 2-1.2 4.5-7-2z"/>',
  penalty:'<path d="M2 19V5h20v14m-16-9V5h12v5zM6 21a8 8 0 0 1 12 0"/><circle cx="12" cy="14" r="1.5" fill="currentColor"/>',
  var:'<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8m-6-13 5 3-5 3z"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  whistle:'<path d="M7 7h4v3h3V7h8v5h-9a5.6 5.6 0 1 1-6-5Z"/><circle cx="7.5" cy="12.5" r="2"/><path d="M10 4 9 2m5 2 1-2"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  resume:'<path d="M6 4v16l13-8Z" fill="currentColor"/>',
  injury:'<path fill="currentColor" d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"/>'
};
const playTypes=new Map([
  ['ball',['goal','penalty goal','own goal']],['card',['yellow card','red card','card']],
  ['second',['second yellow card']],['swap',['substitution']],['save',['attempt saved','penalty saved','penalty save']],
  ['penalty',['missed penalty']],
  ['flag',['corner']],['offside',['offside']],['var',['var','var decision','var review']],
  ['clock',['added time']],['whistle',['start','end 1','end 2','end 14']],
  ['pause',['start delay']],['resume',['end delay']],['injury',['injury']]
].flatMap(([icon,types])=>types.map(type=>[type,icon])));
function matchEventIcon(type) {
  const icon=playTypes.get(type) || (type.startsWith('penalty ')?'penalty':null);
  if (!icon) return '';
  return '<svg aria-hidden="true" class="play-icon '+icon+'" viewBox="0 0 24 24" fill="none" '+
    'stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+
    (icon==='ball' || icon==='card'?'<g stroke="none">'+playSymbols[icon]+'</g>':playSymbols[icon])+'</svg>';
}

function matchEventTone(type) {
  return /goal/.test(type)?'goal':/yellow/.test(type)?'yellow':
    type==='red card'?'red':type==='substitution'?'swap':'';
}

function commentaryMarkup(item) {
  const tone=matchEventTone(item.type);
  const source=item.fromTimeline?'<small class="timeline-source">From Timeline</small>':'';
  const heading=item.title?'<strong>'+escapeText(item.title)+source+'</strong>':'';
  return '<li class="play '+tone+'"><span class="play-minute"><time>'+escapeText(item.minute)+'</time>'+
    matchEventIcon(item.type)+'</span><div>'+
    heading+'<p>'+escapeText(item.body)+'</p></div></li>';
}

// Timeline reports use FotMob IDs (or names in archives). Commentary uses Opta IDs.
const incidentNames=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
function commentaryTarget(match,event) {
  const {game,report}=match;
  const kind=event.kind.toLowerCase();
  const roster=['home','away'].flatMap(side=>{
    const sheet=report?.[side] || match[side];
    return [...(sheet?.rows?.flat() || []),...(sheet?.bench || [])];
  });
  const [first,second]=event.detail.split(' on · ');
  const names=[first.split(' · ')[0].replace(/ × \d+$/,''),second?.replace(/ off$/,'')].map(s=>incidentNames(s || ''));
  const ids=[event.on ?? event.player,event.off].map((id,i)=>{
    const player=roster.find(p=>id!=null?String(p.fotmob)===String(id):names[i] && incidentNames(p.name)===names[i]);
    return String(player?.opta || '');
  });
  if (event.opta) ids[0]=String(event.opta);
  // An own goal is credited to the opposition in the report.
  const home=kind==='own goal' && (!event.opta || event.credited)?!event.home:event.home;
  const team=event.home==null?'':String(home?game.home:game.away);
  const label=(event.time?event.time+'′ · ':'')+event.kind+' · '+event.detail;
  const fallback={key:'timeline',type:kind,title:event.kind,body:event.detail,fromTimeline:true,
    minute:event.time?event.time+'′':''};
  return {kind,team,ids,names,time:event.time,label,fallback};
}

function findCommentary(target,rows,loaded) {
  const {kind,ids,names,team,time}=target;
  const minute=s=>String(s).replace('′','').split('+').reduce((sum,n)=>sum+Number(n),0);
  let best=null,rank=-Infinity;
  for (const row of rows) {
    const type=row.type;
    if (!(type===kind || (kind==='goal' && type==='penalty goal') ||
        (kind==='missed penalty' && ['penalty miss','penalty saved'].includes(type)) ||
        (kind==='penalty save' && type==='penalty saved') ||
        (kind==='var' && type.startsWith('var ')))) continue;
    const gap=time?Math.abs(minute(time)-minute(row.minute)):0;
    if (time && (!row.minute || !Number.isFinite(gap) || gap>(kind==='var'?5:1))) continue;
    const primary=ids[0] && ids[0]===row.player;
    const outgoing=kind==='substitution' && ids[1] && ids[1]===row.other;
    const byName=names[0] && (' '+incidentNames(row.body)+' ').includes(' '+names[0]+' ');
    const identity=primary || outgoing || byName;
    if (!identity) {
      if (!loaded || !time || (team && row.team && row.team!==team && kind!=='penalty save')) continue;
      if (kind!=='var' && kind!=='penalty save' && (gap || (ids[0] && row.player) || kind==='substitution')) continue;
    }
    const score=(primary?40:0)+(outgoing?20:0)+(byName?10:0)+(team===row.team?3:0)-gap;
    if (score>rank) {best=row;rank=score;}
    else if (score===rank && time) best=null;
  }
  return best;
}

// Some incidents (e.g. staff bookings) appear only in the match report.
// Show the labelled source row in this view only, never in the feed cache.
function selectedCommentary(match,rows) {
  const target=match.seek,notice=$('playSeek');
  if (!target) {notice.hidden=true;return null;}
  const state=match.commentary;
  const loaded=state.history?state.history.done:state.checked && !state.cursor;
  let row=(target.key && rows.find(r=>r.key===target.key)) || findCommentary(target,rows,loaded);
  if (!row && loaded) {
    row=target.fallback;
    const index=target.time?rows.findIndex(r=>r.minute!=='FT' &&
      (!r.minute || eventMinute({time:r.minute.replace('′','')})<eventMinute(target))):0;
    rows.splice(index<0?rows.length:index,0,row);
  }
  notice.hidden=!!row || !!state.history?.failed;
  if (!row) {
    notice.textContent='Finding event · '+target.label;
    return null;
  }
  target.key=row.key;
  return row;
}

function seekCommentary(match,node) {
  const target=match.seek;
  node.classList.add('selected-play');
  if (target.positioned) return;
  // Wait for the tab switch and its scroll reset. Scroll the dialog only.
  requestAnimationFrame(()=>{
    if (target.positioned || match.seek!==target || !node.isConnected || !commentaryActive(match)) return;
    const dialog=$('dialog'),box=dialog.getBoundingClientRect(),item=node.getBoundingClientRect();
    const top=dialog.querySelector('.dialog-top').offsetHeight+dialog.querySelector('.live-tabs').offsetHeight+
      dialog.querySelector('.play-bar').offsetHeight+10;
    dialog.scrollTop+=item.top-box.top-top;
    node.tabIndex=-1;
    node.focus({preventScroll:true});
    target.positioned=true;
  });
}

const commentaryClock=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function showCommentary(match,force=false) {
  const state=match.commentary,list=$('playList'),bar=$('playStatus'),jump=$('playLatest');
  if (!state || match!==openGame || match.tab!=='commentary' || !list || !bar || !jump) return;
  const rows=commentaryRows(match,state,state.history?[]:scoreFeeds.get(match.game.id)?.timeline || []);
  const live=match.game.live;
  const history=state.history;
  const status=history?.done?'Full time · '+rows.length+' updates':
    history?.failed?(navigator.onLine===false?'Offline':rows.length?'History incomplete':'History unavailable'):
    history?'Loading match history…':!live?'Full time':navigator.onLine===false?'Offline · waiting for connection':
    state.delayed?'Updates delayed · retrying':state.checked?'Live · checked '+commentaryClock.format(state.checked):'Connecting…';
  if (bar.textContent!==status) bar.textContent=status;
  bar.classList.toggle('current',!!(live && state.checked && !state.delayed && navigator.onLine!==false));
  const fresh=rows.filter(r=>r.at>state.top).length;
  if (!history && !force && (!match.seek || match.seek.positioned) && fresh && state.top && $('dialog').scrollTop>64) {
    jump.hidden=false;
    jump.textContent='↑ '+fresh+' new';
    return;
  }
  jump.hidden=!history?.failed;
  if (history?.failed) jump.textContent='Retry';
  state.top=rows[0]?.at || 0;
  const selected=selectedCommentary(match,rows);
  if (!rows.length) {
    $('playSeek').hidden=true;
    const message=history?.done?'No commentary was published for this match.':
      history?.failed?'Could not load match commentary.':
      state.delayed?'Commentary unavailable. Retrying automatically…':
      !state.checked?'Checking for commentary…':'Waiting for the first update.';
    if (list.textContent!==message) list.innerHTML='<li class="play-empty">'+message+'</li>';
    return;
  }
  // Reuse unchanged rows so a new entry does not rebuild the whole match.
  if (list.querySelector('.play-empty')) list.replaceChildren();
  const existing=new Map(Array.from(list.children,node=>[node.dataset.key,node]));
  rows.forEach((item,i)=>{
    let node=existing.get(item.key);
    existing.delete(item.key);
    if (!node || node.play!==item) {
      const holder=document.createElement('template');
      holder.innerHTML=commentaryMarkup(item);
      const next=holder.content.firstElementChild;
      next.dataset.key=item.key;
      next.play=item;
      if (node) node.replaceWith(next);
      node=next;
    }
    if (list.children[i]!==node) list.insertBefore(node,list.children[i] || null);
  });
  for (const node of existing.values()) node.remove();
  if (selected) seekCommentary(match,list.children[rows.indexOf(selected)]);
}

function commentaryActive(match) {
  return openGame===match && $('dialog').open && match.tab==='commentary' && !document.hidden;
}
function stopCommentary(match) {
  if (!match?.commentary) return;
  const state=match.commentary;
  clearTimeout(state.timer);
  clearTimeout(state.olderTimer);
  state.generation++;
  if (state.scroll) {
    $('dialog').removeEventListener('scroll',state.scroll);
    state.scroll=null;
  }
}
// Results are read once, page by page. Keep the cursor when switching tabs
// or losing connectivity, and never send historical events to live alerts.
async function loadCommentaryHistory(match,current) {
  const state=match.commentary;
  const history=state.history ||= {cursor:'',seen:new Set()};
  history.failed=false;
  $('playLatest').onclick=()=>startCommentary(match);
  showCommentary(match,true);
  while (current() && !history.done) {
    let page=navigator.onLine===false?null:await fetchCommentary(match.game.id,history.cursor);
    // Retry a transient timeout once. fetchCommentary respects the league's rate limit.
    if (!page && current() && navigator.onLine!==false) {
      page=await fetchCommentary(match.game.id,history.cursor);
    }
    if (!current()) return;
    const next=page?.pagination?._next;
    if (!page || (next && history.seen.has(next))) {
      history.failed=true;
      showCommentary(match);
      return;
    }
    mergeCommentary(state,page);
    history.done=!next;
    if (next) {
      history.seen.add(next);
      history.cursor=next;
    }
    showCommentary(match);
  }
}
function startCommentary(match) {
  if (!commentaryActive(match)) return;
  const state=match.commentary ||= {rows:new Map(),generation:0,top:0};
  stopCommentary(match);
  const generation=state.generation,id=match.game.id;
  const current=()=>commentaryActive(match) && generation===state.generation;
  if (!match.game.live) return loadCommentaryHistory(match,current);
  const jump=$('playLatest'),dialog=$('dialog');
  jump.onclick=()=>{dialog.scrollTop=0;showCommentary(match,true);};
  if (!state.scroll) {
    state.scroll=()=>{
      if (dialog.scrollTop<=64 && match.tab==='commentary' && !$('playLatest')?.hidden) showCommentary(match,true);
    };
    dialog.addEventListener('scroll',state.scroll,{passive:true});
  }
  showCommentary(match,true);
  // Load prior minutes separately so pagination never holds up the live page.
  async function older() {
    if (!current() || !state.cursor || navigator.onLine===false) return;
    const cursor=state.cursor;
    const page=await fetchCommentary(id,cursor);
    if (!current()) return;
    if (page) {
      mergeCommentary(state,page);
      state.cursor=page.pagination?._next;
      if (state.cursor===cursor) state.cursor=null;
      showCommentary(match);
    }
    state.olderTimer=state.cursor?setTimeout(older,page?500:10000):null;
  }
  async function refresh() {
    if (!current()) return;
    const now=Date.now();
    const page=navigator.onLine===false?null:await latestCommentary(id,now);
    if (!current()) return;
    state.delayed=!page;
    if (page) {
      const previous=state.lastPage;
      mergeCommentary(state,page);
      state.checked=(recentCommentary.get(id)?.until || now+5000)-5000;
      const stamps=page.data.map(row=>row?.timestamp).filter(t=>typeof t==='string');
      if (!previous || (stamps.length && !stamps.includes(previous))) {
        state.cursor=page.pagination?._next || null;
      }
      if (stamps.length) state.lastPage=stamps[0];
      if (state.cursor && !state.olderTimer) state.olderTimer=setTimeout(older,0);
    }
    showCommentary(match);
    if (!match.game.live) {
      state.finalChecks=(state.finalChecks || 0)+1;
      if (state.finalChecks>=3 || [...state.rows.values()].some(r=>r.type==='end 14')) return;
    }
    const next=recentCommentary.get(id)?.until || now+5000;
    state.timer=setTimeout(refresh,Math.max(250,next-Date.now()));
  }
  state.olderTimer=null;
  refresh();
}
