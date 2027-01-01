// Table page: club standings and player leaders behind one switch.
// Feed key, menu label, decimal places and a note where the count needs explaining.
const leaderStats=[
  ['goals','Goals',0],
  ['assists','Assists',0,'Assists follow the Fantasy Premier League count, which can differ from the official one.'],
  ['expected_goals','Expected goals',2],
  ['expected_assists','Expected assists',2],
  ['clean_sheets','Clean sheets',0,'Counts players with at least 60 minutes whose side conceded no goals while they were on.'],
  ['saves','Saves',0],
  ['tackles','Tackles',0],
  ['recoveries','Ball recoveries',0]
];
const leaderStep=20;
let tableView='clubs', leaderStat='goals', leaderClub='All clubs', leaderPosition='All positions', leaderLimit=leaderStep;

const leaderTotal=(p,key)=>key==='goals' || key==='assists'?p[key]:p.totals?p.totals[key] || 0:null;

// Equal totals share a rank. Fewer minutes come first among them.
function rankLeaders(list,key,club=null,pos=null) {
  const ranked=list.map(p=>({p,total:leaderTotal(p,key)}))
    .filter(({p,total})=>total>0 && (!club || p.club===club) && (!pos || p.pos===pos))
    .sort((a,b)=>b.total-a.total || a.p.minutes-b.p.minutes || a.p.name.localeCompare(b.p.name));
  ranked.forEach((row,i)=>{row.rank=i && row.total===ranked[i-1].total?ranked[i-1].rank:i+1;});
  return ranked;
}

function renderTablePage() {
  content.innerHTML='<div class="match-switch table-switch" role="group" aria-label="Table view"><button id="clubTable">Clubs</button>'+
    '<button id="playerTable">Players</button></div><div id="tableBoard"></div>';
  function show(view) {
    if (view===tableView) return;
    tableView=view;
    swapView('tableBoard',view==='players'?1:-1,drawTableView);
  }
  $('clubTable').onclick=()=>show('clubs');
  $('playerTable').onclick=()=>show('players');
  drawTableView();
}

function drawTableView() {
  const leaders=tableView==='players';
  $('clubTable').setAttribute('aria-pressed',String(!leaders));
  $('playerTable').setAttribute('aria-pressed',String(leaders));
  $('heading').textContent=leaders?'Player leaders':league.name+' table';
  if (!leaders) return renderLeagueTable();
  $('subtitle').textContent='Season totals for every '+league.name+' player.';
  const clubs=[...new Set(players.map(p=>p.club))].sort((a,b)=>a.localeCompare(b));
  $('tableBoard').innerHTML='<section class="results leaders"><div class="controls">'+
    '<label>Stat'+picker('leaderStat','Stat',leaderStats,leaderStat)+'</label>'+
    '<label>Club'+namedPicker('leaderClub','Club',['All clubs',...clubs],leaderClub)+'</label>'+
    '<label>Position'+namedPicker('leaderPosition','Position',['All positions',...Object.values(role)],leaderPosition)+'</label>'+
    '</div><div id="leaderRows"></div></section>';
  $('leaderStat').onchange=$('leaderClub').onchange=$('leaderPosition').onchange=()=>{
    leaderStat=$('leaderStat').value;
    leaderClub=$('leaderClub').value;
    leaderPosition=$('leaderPosition').value;
    leaderLimit=leaderStep;
    drawLeaders();
  };
  $('leaderRows').onclick=event=>{
    if (event.target.closest('#moreLeaders')) {
      const first=leaderLimit;
      leaderLimit+=leaderStep;
      drawLeaders();
      $('leaderRows').querySelectorAll('[data-leader]')[first]?.focus({preventScroll:true});
      return;
    }
    const id=event.target.closest('tr')?.querySelector('[data-leader]')?.dataset.leader;
    if (id) showPlayerDetails(id,Array.from($('leaderRows').querySelectorAll('[data-leader]'),b=>b.dataset.leader),'Player leaders');
  };
  drawLeaders();
}

// League photos cover almost every player and share one framing. Initials show without one.
// Only the rows change after an update, so an open menu stays open.
function drawLeaders() {
  const host=$('leaderRows');
  if (!host) return;
  if (!players.length) {
    host.innerHTML=skeleton('rows','Loading '+escapeText(league.name)+' players…');
    return;
  }
  const [key,label,digits,homeNote]=leaderStats.find(([key])=>key===leaderStat);
  const note=key==='assists' && !atHome()?'':homeNote;
  const ranked=rankLeaders(players,key,leaderClub==='All clubs'?null:leaderClub,
    Object.keys(role).find(pos=>role[pos]===leaderPosition));
  const rows=ranked.slice(0,leaderLimit).map(({p,total,rank})=>'<tr'+(rank===1?' class="first"':'')+'><td>'+rank+'</td>'+
    '<td><div class="leader">'+playerAvatar(p)+'<div><button class="pname" data-leader="'+p.id+'">'+escapeText(p.name)+'</button>'+
    '<span class="sub">'+clubLabel(p.club)+'</span></div></div></td>'+
    '<td>'+role[p.pos]+'</td><td>'+formatMinutes(p.minutes)+'</td><td>'+total.toFixed(digits)+'</td></tr>');
  const missing=!players.some(p=>leaderTotal(p,key)!=null);
  const newest=players.reduce((day,p)=>p.liveDate>day?p.liveDate:day,snapshotDate);
  const foot='<div class="list-foot"><span>Matches through '+clubDate(newest)+(note?'. '+note:'')+'</span>'+
    (ranked.length>leaderLimit?'<button class="more" id="moreLeaders">Show more</button>':'')+'</div>';
  // "Show more" adds below the rows already there, so their photos never load or draw again.
  const last=host.leaders, body=host.querySelector('tbody');
  host.leaders={label,rows};
  if (body && last?.label===label && last.rows.length<rows.length && last.rows.every((row,i)=>row===rows[i])) {
    body.insertAdjacentHTML('beforeend',rows.slice(last.rows.length).join(''));
    host.querySelector('.list-foot').outerHTML=foot;
    return;
  }
  const focused=host.contains(document.activeElement) && document.activeElement.dataset.leader;
  host.innerHTML=(rows.length?table(['#','Player','Position','<abbr title="Minutes">Mins</abbr>',label],rows.join('')):
    '<p class="empty">'+(missing?'These totals arrive with the next season update.':'No players match these filters yet.')+'</p>')+foot;
  if (focused) host.querySelector('[data-leader="'+focused+'"]')?.focus({preventScroll:true});
}
