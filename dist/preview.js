let openPreview=null;
const previewTabs=['Preview','H2H','Table'];

function headToHead(home,away,finished) {
  const key=Math.min(home,away)+'-'+Math.max(home,away);
  const meetings=(leagueHistory[key] || []).map(([date,h,a,x,y])=>({date,home:h,away:a,scores:[x,y]}));
  for (const game of finished) {
    if ((game.home===home && game.away===away) || (game.home===away && game.away===home)) meetings.push(game);
  }
  meetings.sort((a,b)=>b.date.localeCompare(a.date));
  const counts=[0,0,0];
  for (const g of meetings) {
    const diff=(g.scores[0]-g.scores[1])*(g.home===home?1:-1);
    counts[diff===0?1:diff>0?0:2]++;
  }
  return {meetings,counts};
}

function previewHeader(game,names,standings) {
  const dated=Number.isFinite(game.time);
  const when=dated?new Date(game.time):null;
  const day=dated?when.toLocaleDateString('en-GB',{weekday:'short',day:'numeric',month:'short',year:'numeric'}):'Date to be confirmed';
  const zone=dated?new Intl.DateTimeFormat('en-GB',{timeZoneName:'short'}).formatToParts(when)
    .find(p=>p.type==='timeZoneName')?.value:'';
  const team=code=>{
    const row=standings?.rows.find(r=>r.code===code);
    return '<div class="score-team">'+clubLabel(names.get(code))+
      (row?'<small class="preview-rank">#'+row.position+' · '+row.points+' pts</small>':'')+'</div>';
  };
  return '<div class="preview-date">'+escapeText(day)+(dated && game.provisional?' · Provisional':'')+'</div>'+
    '<div class="match-scoreboard">'+team(game.home)+'<div><b>'+(dated?fixtureTime.format(when):'TBC')+
    '</b><small>'+escapeText(zone || 'Kickoff')+'</small></div>'+team(game.away)+'</div>';
}

function previewForm(game,names,ground) {
  const stadium=ground || teamThemes.find(t=>t.code===game.home)?.ground;
  const pin='<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">'+
    '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.7"/></svg>';
  const venue=stadium?'<a href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(stadium+', England')+
    '" target="_blank" rel="noopener noreferrer" title="Open in Google Maps">'+pin+'<strong>'+escapeText(stadium)+
    '</strong><span aria-hidden="true">↗</span></a>'+(!ground?'<small>Usual home ground · venue unconfirmed</small>':''):'Venue to be confirmed';
  function side(code) {
    const team=clubFeed.clubs.find(c=>c.code===code);
    const rows=formFor(team).slice(0,5).map(m=>{
      const home=m.home===code, [x,y]=home?m.scores:[m.scores[1],m.scores[0]];
      const outcome=x===y?'D':x>y?'W':'L';
      return '<div class="form-game"><b class="outcome '+outcome+'">'+outcome+'</b><div>'+
        clubLabel(names.get(home?m.away:m.home))+'<small>'+(home?'Home':'Away')+' · '+clubDate(m.date).slice(0,-5)+
        '</small></div><strong>'+x+' – '+y+'</strong></div>';
    }).join('');
    return '<section class="panel"><h3>'+clubLabel(team.name)+'</h3>'+(rows || '<p class="empty">No results yet</p>')+'</section>';
  }
  return '<div class="preview-venue">'+venue+'</div><div class="preview-caption"><strong>Last five league games</strong>'+
    '<small>Latest first</small></div><div class="preview-form">'+side(game.home)+side(game.away)+'</div>';
}

function previewHistory(game,names,expanded) {
  const {finished}=splitFixtures(fixtureList || clubFeed.completed || [],clubFeed.fplTeams,Date.now());
  const {meetings,counts}=headToHead(game.home,game.away,finished);
  const credit='<p class="source-line">1992/93–2025/26 · <a href="https://github.com/seanelvidge/England-football-results" target="_blank" rel="noopener">English Football League Data by Sean Elvidge</a> · '+
    '<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a> · filtered and reformatted</p>';
  if (!meetings.length) return '<p class="empty">No previous Premier League meetings.</p>'+credit;
  const labels=[names.get(game.home),'Draws',names.get(game.away)];
  const total=counts.map((n,i)=>'<div><b>'+n+'</b><span>'+escapeText(labels[i])+(i===1?'':' wins')+'</span></div>').join('');
  const bars=counts.map(n=>'<i style="flex:'+n+'"></i>').join('');
  const rows=meetings.slice(0,expanded?undefined:5).map(m=>{
    const [h,a]=m.scores;
    return '<div class="meeting"><small>'+clubDate(m.date)+'</small><span class="'+(h>a?'winner':'')+'">'+
      clubLabel(names.get(m.home))+'</span><b>'+h+' – '+a+'</b><span class="'+(a>h?'winner':'')+'">'+clubLabel(names.get(m.away))+'</span></div>';
  }).join('');
  return '<div class="h2h-total">'+total+'</div><div class="h2h-bar" aria-hidden="true">'+bars+'</div>'+
    '<div class="preview-caption"><strong>Premier League meetings</strong><small>Since 1992/93</small></div>'+
    '<div class="panel">'+rows+'</div>'+(meetings.length>5?'<button id="allMeetings" class="small-btn fixture-more">'+
    (expanded?'Show latest five':'Show all '+meetings.length+' meetings')+'</button>':'')+credit;
}

function paintPreview() {
  if (!openPreview || !$('previewPanel')) return;
  const p=openPreview,{game,names,tab}=p;
  $('dialogTitle').textContent='Premier League'+(game.round?' · Matchweek '+game.round:'');
  const header=previewHeader(game,names,tab===2?(liveStandings || clubFeed.standings):null);
  if (p.header!==header) {
    $('previewHeader').innerHTML=header;
    p.header=header;
  }
  const html=tab===0?previewForm(game,names,p.ground):tab===1?previewHistory(game,names,p.expanded):
    leagueTableMarkup([game.home,game.away]);
  if (p.html===html) return;
  p.html=html;
  $('previewPanel').innerHTML=html;
  if ($('allMeetings')) $('allMeetings').onclick=()=>{
    p.expanded=!p.expanded;
    paintPreview();
    if (!p.expanded) $('dialog').scrollTop=0;
  };
}

async function checkVenue(p) {
  if (document.hidden || navigator.onLine===false || openPreview!==p || p.request) return;
  const {game}=p;
  const controller=new AbortController();
  p.request=controller;
  const timeout=setTimeout(()=>controller.abort(),9000);
  try {
    const response=await fetch(leagueRoot+'v2/matches/'+game.id,{cache:'no-store',credentials:'omit',signal:controller.signal});
    if (!response.ok) return;
    const data=await response.json();
    if (openPreview!==p || String(data.matchId)!==game.id || data.competitionId!=='8' || data.seasonId!=='2026' ||
        Number(data.homeTeam?.id)!==game.home || Number(data.awayTeam?.id)!==game.away) return;
    p.ground=typeof data.ground==='string'?data.ground.trim():'';
    paintPreview();
  } catch { /* Keep the last confirmed venue during a connection failure. */ }
  finally { clearTimeout(timeout); p.request=null; }
}

function stopPreview() {
  if (!openPreview) return;
  clearInterval(openPreview.timer);
  openPreview.request?.abort();
  openPreview=null;
}

function syncPreview(fixtures) {
  if (!openPreview || !$('dialog').open) return;
  const p=openPreview;
  const match=fixtures.find(f=>String(f.code)===p.game.id);
  if (!match) return;
  const {live,finished,upcoming}=splitFixtures([match],clubFeed.fplTeams,Date.now());
  if (live.length || finished.length) {
    $('dialog').scrollTop=0;
    showMatch(live[0] || finished[0],p.names);
    return;
  }
  if (!upcoming.length) return;
  const next=upcoming[0];
  if (next.home!==p.game.home || next.away!==p.game.away) {
    showFixturePreview(next,p.names);
    return;
  }
  const changed=!Object.is(next.time,p.game.time);
  p.game=next;
  if (changed) checkVenue(p);
  paintPreview();
}

function swipeStep(dx,dy) {
  return Math.abs(dx)>=48 && Math.abs(dx)>1.6*Math.abs(dy)?-Math.sign(dx):0;
}

function showFixturePreview(game,names) {
  stopPreview();
  const p=openPreview={game,names,tab:0,expanded:false};
  const tabs=previewTabs.map((title,i)=>'<button role="tab" aria-controls="previewPanel" id="previewTab'+i+'">'+title+'</button>').join('');
  openDialog('Premier League','<div class="match-detail" id="preview"><div id="previewHeader"></div>'+
    '<div class="match-switch" role="tablist" aria-label="Fixture details">'+tabs+'</div>'+
    '<div id="previewPanel" role="tabpanel" tabindex="0"></div></div>');
  const buttons=$('preview').querySelectorAll('[role=tab]');
  function select(i,focus=false) {
    if (i<0 || i>=buttons.length || openPreview!==p) return;
    const direction=i-p.tab;
    p.tab=i;
    buttons.forEach((b,j)=>{
      b.setAttribute('aria-selected',String(j===i));
      b.tabIndex=i===j?0:-1;
    });
    $('previewPanel').setAttribute('aria-labelledby',buttons[i].id);
    paintPreview();
    if (direction) revealPanel($('previewPanel'),direction);
    if (focus) buttons[i].focus();
    $('dialog').scrollTop=0;
  }
  buttons.forEach((b,i)=>{
    b.onclick=()=>select(i);
    b.onkeydown=e=>{
      const next={ArrowLeft:(i+2)%3,ArrowRight:(i+1)%3,Home:0,End:2}[e.key];
      if (next!==undefined) {e.preventDefault();select(next,true);}
    };
  });
  const root=$('preview');
  let start=null;
  root.addEventListener('touchstart',e=>{start=e.touches.length===1?e.touches[0]:null;},{passive:true});
  root.addEventListener('touchcancel',()=>{start=null;});
  root.addEventListener('touchend',e=>{
    if (!start) return;
    const end=e.changedTouches[0],step=swipeStep(end.clientX-start.clientX,end.clientY-start.clientY);
    start=null;
    if (step) select(p.tab+step);
  },{passive:true});
  select(0);
  checkVenue(p);
  p.timer=setInterval(()=>checkVenue(p),60000);
  if (Date.now()-fixtureChecked>=30000) checkResults(true);
  else scheduleResults(30000);
}
