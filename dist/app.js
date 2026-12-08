const $ = id => document.getElementById(id);
const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money = value => value == null ? '—' : '€' + Number(value.toFixed(1)).toLocaleString('en-GB') + 'm';
const role = {MF:'Midfielder', DF:'Defender', FW:'Forward', GK:'Goalkeeper'};
const metrics = {
  MF:['Accurate passes','Chances created','Expected assists','Interceptions','Tackles','Ball recoveries'],
  DF:['Tackles','Interceptions','Clearances','Blocks','Ball recoveries','Accurate passes'],
  FW:['Goals','FPL assists','Expected goals','Shots on target','Chances created','Dribbles won'],
  GK:['Saves','Goals conceded','Clean sheets','Accurate passes','Accurate long balls']
};
const paths = {
  radar:'<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="m12 12 7-7"/>',
  trend:'<path d="m3 16 6-6 4 4 8-9m-6 0h6v6"/>',
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v5m10-5v5M3 11h18"/>',
  person:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
  switch:'<path d="M4 8h15l-4-4M20 16H5l4 4"/>',
  profile:'<path d="m12 2 9 6v9l-9 5-9-5V8Z"/><path d="m12 7 5 4-2 6-6-1-1-5Z"/>'
};
const icon = key => '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[key]+'</svg>';
document.querySelectorAll('[data-icon]').forEach(el => el.innerHTML = icon(el.dataset.icon));

let {players, registry, published} = bundledSnapshot;
function setFlags() {
  for (const player of players) {
    if (player.value == null || player.estimate == null) {
      player.gap = null;
      player.flag = 'Unrated';
      continue;
    }
    player.gap = player.estimate - player.value;
    player.flag = player.gap/player.value >= .2 ? 'Undervalued' : player.gap/player.value <= -.2 ? 'Overvalued' : 'Within range';
  }
}
setFlags();
function similarity(a,b) {
  const dot = a.reduce((acc,x,i) => acc+x*b[i],0);
  return Math.min(1,dot/(Math.hypot(...a)*Math.hypot(...b)));
}
let reference = players.find(p => p.name === 'Declan Rice' && p.percentiles) || players.find(p => p.percentiles) || players[0];
let snapshotDate = players[0].asof;
function updateCoverage() {
$('coverage').textContent = '2026/27 · '+players.length+' roster entries · Match data through '+snapshotDate;
}
updateCoverage();
const ageText = p => p.age == null ? '—' : Math.floor(p.age);
const rateText = rate => rate == null ? '—' : rate.toFixed(2);
const gapText = gap => gap == null ? '—' : (gap>=0?'+':'−')+money(Math.abs(gap));
let selectedId, onlyCheaper = true, budget = Infinity, simPage = 0, valPage = 0;
let ageLimit='', minuteFloor=900, contractLimit='', sameStyle=false, strictBudget=true, showBars=false;
let flagFilter = 'All flags', positionFilter = 'All positions', query = '';
let shortlistSize = 10;
const pageSize = () => isValue() ? 8 : shortlistSize;
let embeddedView = '#similarity';
const embedded = location.href.startsWith('about:srcdoc');
const isValue = () => (embedded ? embeddedView : location.hash) === '#valuation';
if (embedded) {
  document.querySelectorAll('a[href^="#"]').forEach(link => {
    link.addEventListener('click', event => {
      event.preventDefault();
      embeddedView = link.getAttribute('href');
      render();
      window.scrollTo(0, 0);
    });
  });
}
const content = $('content');
function matches() {
  if (!reference.percentiles) return [];
  return players.filter(p => p !== reference && p.percentiles && p.pos === reference.pos && p.status !== 'u'
    && (!Number.isFinite(budget) || (p.value != null && (strictBudget?p.value<budget:p.value<=budget)))
    && (!onlyCheaper || (p.value != null && reference.value != null && p.value < reference.value))
    && (!ageLimit || (p.age != null && p.age < Number(ageLimit)))
    && p.minutes >= minuteFloor && (!contractLimit || (p.contract && p.contract <= contractLimit))
    && (!sameStyle || p.style===reference.style))
    .map(p => ({p,score:similarity(p.percentiles,reference.percentiles)}))
    .sort((a,b) => b.score-a.score || a.p.value-b.p.value);
}
function kitUrl(p) {
  return 'https://resources.premierleague.com/premierleague25/photos/players/110x140/'+encodeURIComponent(p.kit)+'.png';
}
function portraitUrl(p) {
  return p.fotmob ? 'https://images.fotmob.com/image_resources/playerimages/'+encodeURIComponent(p.fotmob)+'.png' : kitUrl(p);
}
let clubCodes = new Map(players.map(p=>[p.club,p.clubCode]));
function clubLabel(name) {
  const code = clubCodes.get(name);
  const crest = code ? '<img class="club-crest" src="https://resources.premierleague.com/premierleague/badges/50/t'+code+'.png" width="18" height="18" alt="" onerror="this.hidden=true">' : '';
  return '<span class="club-label">'+crest+'<span>'+escapeText(name)+'</span></span>';
}
function playerPanel() {
  const p = reference;
  const headshot = portraitUrl(p);
  const picture = kitUrl(p);
  const fallback = p.fotmob ? ' data-fallback="'+escapeText(headshot)+'"' : '';
  return '<section class="panel"><div class="panel-head"><h2 class="section-name">'+icon('person')+'Reference player</h2><button class="small-btn" id="change">'+icon('switch')+'Change</button></div>'+
    '<div class="player"><img alt="" src="'+picture+'"'+fallback+' onerror="if(this.dataset.fallback){this.className=\'head-only\';this.src=this.dataset.fallback;delete this.dataset.fallback}else{this.hidden=true}"><span class="position">'+role[p.pos]+'</span><h3>'+escapeText(p.name)+'</h3><span class="club">'+clubLabel(p.club)+'<span class="playing-style">'+escapeText(p.style || (p.status==='u' ? 'Unavailable in FPL' : 'Season squad'))+'</span></span></div>'+
    '<div class="facts"><div><small>Age</small><strong>'+ageText(p)+'</strong></div><div><small>Market value</small><strong>'+money(p.value)+'</strong></div><div><small>Minutes played</small><strong>'+p.minutes.toLocaleString('en-GB')+'</strong></div></div></section>';
}
function chartLegend(other) {
  function entry(player, label) {
    const initials = player.name.trim().split(/\s+/).filter((_, i, names) => i === 0 || i === names.length - 1)
      .map(word => word[0]).join('');
    const avatar = '<span class="series-avatar" aria-hidden="true"><span>'+escapeText(initials)+'</span><img alt="" src="'+portraitUrl(player)+'" onerror="this.hidden=true"></span>';
    return '<div class="series-entry '+label.toLowerCase()+'">'+avatar+'<div>'+escapeText(player.name)+'<small>'+label+'</small></div></div>';
  }
  return '<div class="chart-legend">'+entry(reference,'Reference')+(other ? entry(other,'Comparison') : '')+'</div>';
}
function radar(other) {
  if (!reference.percentiles) {
    const reason = reference.minutes < 900 ? 'Rankings start at 900 league minutes.' : 'A complete position profile is unavailable.';
    const rows = metrics[reference.pos].map((name,i)=>'<tr><td>'+name+'</td><td>'+rateText(reference.stats[i])+'</td></tr>').join('');
    return '<section class="panel"><div class="panel-head"><h2>Season performance</h2></div><p class="empty">'+reason+' '+reference.starts+' starts · '+reference.goals+' goals · '+reference.assists+' FPL assists.</p>'+table(['Action','Per 90'],rows)+'</section>';
  }
  const chartToggle='<button class="small-btn" id="chartToggle">'+(showBars?'Show radar':'Percentile bars')+'</button>';
  const rateTable = other ? '<details class="rates"><summary>Compare per-90 rates</summary>' +
    table(['Action', escapeText(reference.name), escapeText(other.name)], metrics[reference.pos].map((name,i) =>
      '<tr><td>'+name+'</td><td>'+reference.stats[i].toFixed(2)+'</td><td>'+other.stats[i].toFixed(2)+'</td></tr>').join('')) + '</details>' : '';
  if(showBars) {
    const series=[reference,other].filter(Boolean);
    const bars=metrics[reference.pos].map((label,i)=>'<div class="stat-bars"><b>'+label+'</b>'+series.map((p,j)=>'<div class="stat-bar"><span>'+escapeText(p.name)+'</span><progress class="series-'+j+'" max="100" value="'+(p.percentiles[i]*100)+'"></progress><span>'+Math.round(p.percentiles[i]*100)+'</span></div>').join('')+'</div>').join('');
    return '<section class="panel"><div class="panel-head"><h2>Position percentiles</h2>'+chartToggle+'</div><div class="bar-panel">'+bars+'</div>'+chartLegend(other)+rateTable+'</section>';
  }
  const names = metrics[reference.pos], n = names.length, cx=151, cy=92, radius=65;
  const point = (i,r) => [cx+Math.sin(i*2*Math.PI/n)*radius*r,cy-Math.cos(i*2*Math.PI/n)*radius*r];
  const polygon = values => values.map((v,i) => point(i,v).join(',')).join(' ');
  let drawing = [.25,.5,.75,1].map(r => '<polygon points="'+polygon(names.map(()=>r))+'" fill="none" stroke="#40494b"/>').join('');
  names.forEach((name,i) => {
    const [x,y] = point(i,1), [lx,ly]=point(i,1.14), align = Math.abs(lx-cx)<1?'middle':lx>cx?'start':'end';
    drawing += '<path d="M'+cx+' '+cy+'L'+x+' '+y+'" stroke="#373e41"/><text x="'+lx+'" y="'+(ly+(ly>cy?8:-1))+'" text-anchor="'+align+'">'+name+'</text>';
  });
  for (const [p,color] of [[other,'#b7a2f8'],[reference,'#c2fa68']]) {
    if (!p) continue;
    drawing += '<polygon points="'+polygon(p.percentiles)+'" fill="'+color+'" fill-opacity=".14" stroke="'+color+'" stroke-width="2"/>';
    drawing += p.percentiles.map((v,i) => {const [x,y]=point(i,v);return '<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+color+'"><title>'+escapeText(p.name)+' · '+names[i]+' per 90 · '+rateText(p.stats[i])+' ('+Math.round(100*v)+' percentile)</title></circle>';}).join('');
  }
  return '<section class="panel"><div class="panel-head"><h2 class="section-name">'+icon('profile')+'Performance profile</h2>'+chartToggle+'</div>'+
    '<div class="chart-wrap"><svg class="radar" viewBox="0 0 302 185" role="img" aria-label="Performance percentiles for '+escapeText(reference.name)+(other?' and '+escapeText(other.name):'')+'">'+drawing+'</svg>'+chartLegend(other)+'</div>'+rateTable+'</section>';
}
function selectOptions(options, value) {
  return options.map(x => '<option'+(x===value?' selected':'')+'>'+escapeText(x)+'</option>').join('');
}
function pagination(page,total) {
  const size=pageSize(), pages=Math.max(1,Math.ceil(total/size));
  return '<div class="list-foot"><span>'+ (total ? (page*size+1)+'–'+Math.min((page+1)*size,total)+' of '+total : '0 results')+'</span><div><button class="more" id="prev" '+(!page?'disabled':'')+'>Previous</button><button class="more" id="next" '+(page+1>=pages?'disabled':'')+'>Next</button></div></div>';
}
function setPagination(valueMode) {
  const change = amount => {if (valueMode){valPage+=amount;renderValueTable();} else {simPage+=amount;renderSimilarity();}};
  $('prev').onclick=()=>change(-1);$('next').onclick=()=>change(1);
}
function table(headers,rows) {
  return '<div class="scroll"><table><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}
function renderSimilarity() {
  const results = matches();
  const selected = results.find(r=>r.p.id===selectedId)?.p || results[0]?.p;
  selectedId=selected?.id;
  const rows=results.slice(simPage*shortlistSize,(simPage+1)*shortlistSize).map(({p,score},i)=>{
    const active=p===selected, percentage=(score*100).toFixed(1)+'%';
    return '<tr class="'+(active?'selected':'')+'"><td class="rank">'+String(simPage*shortlistSize+i+1).padStart(2,'0')+'</td><td><span class="pname">'+escapeText(p.name)+'</span><span class="sub">'+clubLabel(p.club)+' · '+escapeText(p.style)+'</span></td><td><span class="role">'+p.pos+'</span></td><td>'+ageText(p)+'</td><td>'+p.minutes.toLocaleString('en-GB')+'</td><td>'+(p.contract||'Unknown')+'</td><td><span class="score"><span class="track"><i style="width:'+percentage+'"></i></span>'+percentage+'</span></td><td>'+money(p.value)+'</td><td class="'+(reference.value>p.value?'green':'')+'">'+(p.value==null||reference.value==null?'—':(p.value>reference.value?'−':'')+money(Math.abs(reference.value-p.value)))+'</td><td><button class="row-btn" data-compare="'+p.id+'" aria-pressed="'+active+'" aria-label="Compare '+escapeText(p.name)+'">'+(active?'Comparing':'Compare')+'</button></td></tr>';
  }).join('');
  content.innerHTML='<div class="cards">'+playerPanel()+radar(selected)+'</div><section class="results"><div class="result-head"><div class="result-title"><h2>Similar players</h2><span class="count">'+results.length+'</span></div><div class="controls"><label class="toggle-label"><input id="cheaper" type="checkbox" '+(onlyCheaper?'checked':'')+'>Cheaper only</label><label class="budget-label">Budget (€m)<input class="filter" id="budget" aria-label="Maximum market value" type="number" min="0" step="any" placeholder="Any" value="'+(Number.isFinite(budget)?budget:'')+'"></label></div></div>'+
    '<div class="scout-filters"><label>Age under<input id="ageLimit" type="number" min="16" max="60" placeholder="Any age" value="'+ageLimit+'"></label><label>Minimum minutes<input id="minuteFloor" type="number" min="900" max="4000" value="'+minuteFloor+'"></label><label>Contract expires by<input id="contractLimit" type="date" value="'+contractLimit+'"></label><label class="toggle-label"><input id="sameStyle" type="checkbox" '+(sameStyle?'checked':'')+'>Same style cluster</label><label class="toggle-label"><input id="strictBudget" type="checkbox" '+(strictBudget?'checked':'')+'>Strictly below budget</label><label>Players per page<select id="shortlistSize" class="filter">'+selectOptions([5,10,20,50],shortlistSize)+'</select></label></div>'+
    table(['Rank','Player','Position','Age','Minutes','Contract expiry','Similarity','Market value','Savings','Compare'],rows)+(results.length?'':'<p class="empty">'+(!reference.percentiles?'Rankings require 900 minutes and a complete position profile.':'No players meet these filters.')+'</p>')+pagination(simPage,results.length)+'</section>';
  if ($('chartToggle')) $('chartToggle').onclick=()=>{showBars=!showBars;renderSimilarity();$('chartToggle').focus({preventScroll:true});};
  for(const id of ['ageLimit','minuteFloor','contractLimit','sameStyle','strictBudget']) {
    $(id).onchange=e=>{
      if(!e.target.reportValidity())return;
      if(id==='ageLimit')ageLimit=e.target.value;
      if(id==='minuteFloor')minuteFloor=Number(e.target.value)||900;
      if(id==='contractLimit')contractLimit=e.target.value;
      if(id==='sameStyle')sameStyle=e.target.checked;
      if(id==='strictBudget')strictBudget=e.target.checked;
      simPage=0;renderSimilarity();$(id).focus({preventScroll:true});
    };
  }
  $('change').onclick=pickPlayer;
  $('shortlistSize').onchange=e=>{shortlistSize=Number(e.target.value);simPage=0;renderSimilarity();};
  $('cheaper').onchange=e=>{onlyCheaper=e.target.checked;simPage=0;renderSimilarity();};
  $('budget').onchange=e=>{if(!e.target.reportValidity())return;budget=e.target.value===''?Infinity:Number(e.target.value);simPage=0;renderSimilarity();};
  content.querySelectorAll('[data-compare]').forEach(btn=>btn.onclick=()=>{selectedId=btn.dataset.compare;renderSimilarity();content.querySelector('[data-compare="'+selectedId+'"]').focus({preventScroll:true});});
  setPagination(false);
}
const normalized = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const contains = (p,q) => normalized(p.name+' '+p.alias+' '+p.club).includes(normalized(q.trim()));
function openDialog(title,html) {
  $('dialogTitle').textContent=title;$('dialogBody').innerHTML='<div class="modal-content">'+html+'</div>';
  $('dialog').showModal();
}
$('close').onclick=()=>$('dialog').close();
$('dialog').onclick=e=>{if(e.target===$('dialog')){const box=e.target.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)e.target.close();}};
function pickPlayer() {
  openDialog('Select reference player','<input id="pickQuery" class="search pick-search" placeholder="Search player or club" aria-label="Search reference players"><div id="pickList" class="pick-list"></div>');
  const list=()=>{
    const options=players.filter(p=>contains(p,$('pickQuery').value)).sort((a,b)=>a.name.localeCompare(b.name));
    $('pickList').innerHTML=options.map(p=>'<button class="pick" data-pick="'+p.id+'"><span><strong>'+escapeText(p.name)+'</strong><small class="sub">'+clubLabel(p.club)+' · '+role[p.pos]+'</small></span><span>'+money(p.value)+'</span></button>').join('')||'<p>No matching players.</p>';
    $('pickList').scrollTop=0;
  };
  $('pickQuery').oninput=list;list();$('pickQuery').focus();
  $('pickList').onclick=e=>{const btn=e.target.closest('[data-pick]');if(!btn)return;reference=players.find(p=>p.id===btn.dataset.pick);if(reference.value==null)onlyCheaper=false;selectedId=null;simPage=0;$('dialog').close();renderSimilarity();$('change').focus({preventScroll:true});};
}
function renderValueTable(){
  const filtered=players.filter(p=>(flagFilter==='All flags'||p.flag===flagFilter)&&(positionFilter==='All positions'||role[p.pos]===positionFilter)&&contains(p,query))
    .sort((a,b)=>Number(a.gap==null)-Number(b.gap==null) || (flagFilter==='Overvalued'?a.gap-b.gap:b.gap-a.gap) || a.name.localeCompare(b.name));
  $('valCount').textContent=filtered.length;
  const rows=filtered.slice(valPage*pageSize(),(valPage+1)*pageSize()).map(p=>'<tr><td><span class="pname">'+escapeText(p.name)+'</span><span class="sub">'+clubLabel(p.club)+'</span></td><td><span class="role">'+p.pos+'</span></td><td>'+ageText(p)+'</td><td>'+money(p.value)+'</td><td>'+money(p.estimate)+'</td><td>'+gapText(p.gap)+'</td><td class="'+(p.flag==='Undervalued'?'green':p.flag==='Overvalued'?'pink':'')+'">'+p.flag+'</td><td><button class="row-btn" data-detail="'+p.id+'">Details</button></td></tr>').join('');
  $('valRows').innerHTML=table(['Player','Position','Age','Market value','Model value','Difference','Flag','Profile'],rows)+(rows?'':'<p class="empty">No players match this search and filter combination.</p>')+pagination(valPage,filtered.length);
  setPagination(true);
  $('valRows').querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>showPlayerDetails(b.dataset.detail));
}
function showPlayerDetails(id){
    const p=players.find(x=>x.id===id);
    const cells=[['FPL status',({a:'Available',u:'Unavailable',i:'Injured',s:'Suspended',d:'Doubtful'})[p.status]||'Unknown'],['Style profile',p.style||'Unrated'],['Starts',p.starts],['Goals',p.goals],['FPL assists',p.assists],['Value date / snapshot',p.marketDate||'Unknown'],['Contract expiry',p.contract||'Unknown'],['Market value',money(p.value)],['Model estimate',money(p.estimate)],['Model flag',p.flag],['Minutes played',p.minutes.toLocaleString('en-GB')],...metrics[p.pos].map((k,i)=>[k+' / 90',rateText(p.stats[i])])];
    openDialog(p.name,'<p>'+clubLabel(p.club)+' · '+role[p.pos]+' · Age '+ageText(p)+'</p>'+(p.news?'<p>'+escapeText(p.news)+'</p>':'')+'<div class="metric-grid">'+cells.map(([k,v])=>'<span>'+k+'</span><b>'+v+'</b>').join('')+'</div>');
}
function renderValuation(){
  const cards=[['Squad players',players.length,''],['Flagged undervalued',players.filter(p=>p.flag==='Undervalued').length,'green'],['Flagged overvalued',players.filter(p=>p.flag==='Overvalued').length,'pink']];
  content.innerHTML='<div class="value-grid">'+cards.map(([label,v,cls])=>'<div class="value-card panel"><small>'+label+'</small><strong class="'+cls+'">'+v+'</strong></div>').join('')+'</div><section class="results"><div class="result-head"><div class="result-title"><h2>Player valuations</h2><span class="count" id="valCount"></span></div><div class="controls"><input class="search lookup" id="query" aria-label="Search player or club" placeholder="Search player or club"><select class="filter" id="pos" aria-label="Position">'+selectOptions(['All positions',...Object.values(role)],positionFilter)+'</select><select class="filter" id="flag" aria-label="Valuation flag">'+selectOptions(['All flags','Undervalued','Overvalued','Within range','Unrated'],flagFilter)+'</select></div></div><div id="valRows"></div></section>';
  $('query').value=query;$('query').oninput=e=>{query=e.target.value;valPage=0;renderValueTable();};
  $('pos').onchange=e=>{positionFilter=e.target.value;valPage=0;renderValueTable();};
  $('flag').onchange=e=>{flagFilter=e.target.value;valPage=0;renderValueTable();};renderValueTable();
}
$('methods').onclick=()=>{
  const errors=players.filter(p=>p.gap!=null).map(p=>Math.abs(p.gap)/p.value).sort((a,b)=>a-b);
  const median=errors[Math.floor(errors.length/2)];
  openDialog('Scouting methodology','<h3>Season and coverage</h3><p>'+players.length+' FPL roster entries from all 20 clubs in 2026/27, including players with zero minutes and unavailable players. Match data through '+snapshotDate+'. Rankings use 900 or more minutes. FPL supplies league totals and fantasy assists. <a href="https://github.com/olbauday/FPL-Core-Insights">FPL Core Insights</a> supplies match events. Rates use minutes from the same provider as the action. A dash indicates an unavailable figure.</p>'+
  '<h3>Playing-style similarity</h3><p>Each per-90 metric becomes a percentile among players in the same position. Cosine similarity compares the shape of those profiles. A score of 100% means their vectors point in the same direction. The radar shows how often a player records each action. For keepers, a higher goals-conceded percentile means more goals conceded.</p>'+
  '<h3>Roles and contracts</h3><p>Three k-means clusters per position are named from their characteristic actions. Market values and contracts come from dated Transfermarkt records linked by player and club in <a href="https://github.com/oladeeayo/pl-catalogue">pl-catalogue</a>. Values also use the <a href="https://huggingface.co/datasets/minmaxxxer/transfermarkt-player-market-values-2026-11">November Transfermarkt export</a>. Details show the value date or observation date. The <a href="https://www.premierleague.com/en/news/4706139">official squad register</a> includes senior, under-21 and scholar registrations. Unavailable values and dates are excluded from filters that require them.</p>'+
  '<h3>Market value estimates</h3><p>Each position has a ridge regression on log market value using age, age squared, log minutes and per-90 performance. Each estimate is fitted with the player held out. The median absolute percentage error across the season is '+(median==null?'unavailable':Math.round(median*100)+'%')+'.</p>'+
  '<h3>Reading the flags</h3><p>A model estimate at least 20% above the market value flags a player as undervalued. An estimate at least 20% below flags them as overvalued. Contracts, injuries and negotiating conditions can affect an actual transfer fee.</p>');
};
let registerQuery = '', registerClub = 'All clubs', registerGroup = 'All registrations', registerPage = 0;
function renderRegister() {
  const clubs = [...new Set(registry.map(r=>r.club))].sort();
  content.innerHTML = '<section class="results"><div class="result-head"><div class="result-title"><h2>Registered players</h2><span class="count" id="regCount"></span></div><div class="controls"><input class="search lookup" id="regQuery" aria-label="Search registered players" placeholder="Search player or club"><select class="filter" id="regClub" aria-label="Registered club">'+selectOptions(['All clubs',...clubs],registerClub)+'</select><select class="filter" id="regGroup" aria-label="Registration group">'+selectOptions(['All registrations','Senior','Under-21'],registerGroup)+'</select></div></div><div id="regRows"></div></section>';
  $('regQuery').value=registerQuery;
  function rows() {
    const filtered = registry.filter(r=>(registerClub==='All clubs'||r.club===registerClub) &&
      (registerGroup==='All registrations'||r.group===registerGroup) && contains({name:r.name,alias:'',club:r.club},registerQuery));
    const size=20, start=registerPage*size;
    $('regCount').textContent=filtered.length;
    const records=filtered.slice(start,start+size).map(r=>'<tr><td><strong>'+escapeText(r.name)+'</strong></td><td>'+clubLabel(r.club)+'</td><td>'+r.group+(r.loan?' · Loan':'')+'</td><td>'+(r.player?'<button class="row-btn" data-detail="'+r.player+'">Details</button>':'—')+'</td></tr>').join('');
    $('regRows').innerHTML=table(['Registered name','Club','Squad list','Scouting profile'],records)+'<div class="list-foot"><span>'+(filtered.length?(start+1)+'–'+Math.min(start+size,filtered.length)+' of '+filtered.length:'No registrations found')+'</span><div><button class="more" id="regPrev">Previous</button><button class="more" id="regNext">Next</button></div></div>';
    $('regPrev').disabled=registerPage===0;
    $('regNext').disabled=start+size>=filtered.length;
    $('regPrev').onclick=()=>{registerPage--;rows();};
    $('regNext').onclick=()=>{registerPage++;rows();};
    $('regRows').querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>showPlayerDetails(b.dataset.detail));
  }
  $('regQuery').oninput=e=>{registerQuery=e.target.value;registerPage=0;rows();};
  $('regClub').onchange=e=>{registerClub=e.target.value;registerPage=0;rows();};
  $('regGroup').onchange=e=>{registerGroup=e.target.value;registerPage=0;rows();};
  rows();
}
function render(){
  const view = embedded ? embeddedView : location.hash;
  const register = view === '#register', value = isValue();
  $('heading').textContent=register?'Squad register':value?'Transfer value estimator':'Player similarity finder';
  $('subtitle').textContent=register?'Senior players, under-21s and scholars on the published summer registration lists.':value?'Search the full season roster and compare recorded market values with available estimates.':'Find players with a similar playing style at a lower market value.';
  $('simNav').setAttribute('aria-current',!register && !value?'page':'false');
  $('valNav').setAttribute('aria-current',value?'page':'false');
  $('registerNav').setAttribute('aria-current',register?'page':'false');
  if(register)renderRegister();else if(value)renderValuation();else renderSimilarity();
}
window.addEventListener('hashchange',render);render();

const feedUrl = 'https://raw.githubusercontent.com/agrimmodgil01/premier-league-scouting-tool/main/dist/season-v1.json';
const cacheKey = 'touchline-season-2026-27-v1';
const android = location.hostname === 'appassets.androidplatform.net';

function applySnapshot(data) {
  if (data?.schema !== 1 || data.season !== '2026/27' ||
      !(Date.parse(data.published) > Date.parse(published)) ||
      !Array.isArray(data.players) || !data.players.length || !Array.isArray(data.registry) || !data.registry.length) return false;
  const validPlayer = p => p && /^\d+$/.test(p.id) && typeof p.name === 'string' && typeof p.club === 'string' &&
    Number.isInteger(p.minutes) && Number.isInteger(p.clubCode) && typeof p.asof === 'string' && p.asof >= snapshotDate &&
    Object.hasOwn(metrics,p.pos) && Array.isArray(p.stats) && p.stats.length === metrics[p.pos].length &&
    p.stats.every(v=>v===null || Number.isFinite(v)) && (p.value===null || Number.isFinite(p.value)) &&
    (p.estimate===null || Number.isFinite(p.estimate)) && (!p.contract || /^\d{4}-\d{2}-\d{2}$/.test(p.contract)) &&
    (p.percentiles===null || Array.isArray(p.percentiles) && p.percentiles.length===p.stats.length && p.percentiles.every(Number.isFinite));
  if (!data.players.every(validPlayer) || !data.registry.every(r=>r && typeof r.name==='string' &&
      typeof r.club==='string' && ['Senior','Under-21'].includes(r.group) && (r.player===null || /^\d+$/.test(r.player)))) return false;
  players = data.players;
  registry = data.registry;
  published = data.published;
  snapshotDate = players[0].asof;
  clubCodes = new Map(players.map(p=>[p.club,p.clubCode]));
  reference = players.find(p=>p.id===reference.id) || players.find(p=>p.percentiles) || players[0];
  setFlags();
  simPage=valPage=registerPage=0;
  updateCoverage();
  render();
  return true;
}

if (android) {
  try { applySnapshot(JSON.parse(localStorage.getItem(cacheKey))); } catch { /* Use the bundled season. */ }
}
let lastCheck = 0;
async function checkSeason() {
  if (document.hidden || Date.now()-lastCheck < 10*60*1000) return;
  lastCheck = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), 15000);
  try {
    const response = await fetch(feedUrl, {cache:'no-cache', credentials:'omit', signal:controller.signal});
    if (!response.ok) return;
    const raw = await response.text();
    if (applySnapshot(JSON.parse(raw)) && android) localStorage.setItem(cacheKey,raw);
  } catch { /* Network and storage failures leave the current dashboard usable. */ }
  finally { clearTimeout(timer); }
}
checkSeason();
document.addEventListener('visibilitychange',checkSeason);
window.addEventListener('online',()=>{lastCheck=0;checkSeason();});
setInterval(checkSeason,30*60*1000);
