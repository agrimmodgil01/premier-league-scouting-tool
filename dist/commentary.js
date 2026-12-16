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
  const type=String(row.type || '').toLowerCase();
  const min=String(row.time || '').replace(/['’′\s]/g,'');
  const minute=/^\d{1,3}(\+\d{1,2})?$/.test(min)?min+'′':
    type==='start'?(/second half/i.test(text)?'46′':'1′'):type==='end 14'?'FT':'';
  // The team charged with conceding a penalty is not the team taking it.
  const team=String(row.team1 || '');
  const key=[at,type,team,row.player1 || '',row.player2 || ''].join('|');
  let body=text.replace(/^goal!\s*/i,'').trim() || text;
  body=body.charAt(0).toUpperCase()+body.slice(1);
  if (!/[.!?…]$/.test(body)) body+='.';
  return {key,at,type,team,minute,body,title:commentaryTitles[type] || ''};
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
    rows.push({key:'flash|'+at+'|'+type,at,type,team:String(e.teamId),title:commentaryTitles[type],
      minute:/^\d+(\+\d+)?$/.test(minute)?minute+'′':'',body:player?player+' · '+team:team});
  }
  // The league sends both "second half ends" and "match ends" at full time.
  const final=rows.find(r=>r.type==='end 14');
  const lastHalf=rows.find(r=>r.type==='end 2');
  if (final && lastHalf) rows.splice(rows.indexOf(lastHalf),1);
  return rows.sort((a,b)=>b.at-a.at);
}

function commentaryMarkup(item) {
  const tone=/goal/.test(item.type)?'goal':/yellow/.test(item.type)?'yellow':
    item.type==='red card'?'red':item.type==='substitution'?'sub':'';
  const heading=item.title?'<strong>'+escapeText(item.title)+'</strong>':'';
  return '<li class="play '+tone+'"><time>'+escapeText(item.minute)+'</time><div>'+
    heading+'<p>'+escapeText(item.body)+'</p></div></li>';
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
  if (!history && !force && fresh && state.top && $('dialog').scrollTop>64) {
    jump.hidden=false;
    jump.textContent='↑ '+fresh+' new';
    return;
  }
  jump.hidden=!history?.failed;
  if (history?.failed) jump.textContent='Retry';
  state.top=rows[0]?.at || 0;
  if (!rows.length) {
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
