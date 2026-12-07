const $ = id => document.getElementById(id);
const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const money = value => '€' + Number(value.toFixed(1)).toLocaleString('en-GB') + 'm';
const role = {MF:'Midfielder', DF:'Defender', FW:'Forward', GK:'Goalkeeper'};
const metrics = {
  MF:['Accurate passes','Chances created','Expected assists','Interceptions','Tackles','Ball recoveries'],
  DF:['Tackles','Interceptions','Clearances','Blocks','Ball recoveries','Accurate passes'],
  FW:['Goals','Assists','Expected goals','Shots on target','Big chances created','Dribbles won'],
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

for (const player of players) {
  player.gap = player.estimate - player.value;
  player.flag = player.gap/player.value >= .2 ? 'Undervalued' : player.gap/player.value <= -.2 ? 'Overvalued' : 'Within range';
}
function similarity(a,b) {
  const dot = a.reduce((acc,x,i) => acc+x*b[i],0);
  return Math.min(1,dot/(Math.hypot(...a)*Math.hypot(...b)));
}
let reference = players.find(p => p.name === 'Rodri');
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
  return players.filter(p => p !== reference && p.pos === reference.pos && (strictBudget?p.value<budget:p.value<=budget)
    && (!onlyCheaper || p.value < reference.value) && (!ageLimit || p.age < Number(ageLimit))
    && p.minutes >= minuteFloor && (!contractLimit || (p.contract && p.contract <= contractLimit))
    && (!sameStyle || p.style===reference.style))
    .map(p => ({p,score:similarity(p.percentiles,reference.percentiles)}))
    .sort((a,b) => b.score-a.score || a.p.value-b.p.value);
}
function portraitUrl(player) {
  return player.name === 'Rodri' ? 'rodri.png' : 'https://images.fotmob.com/image_resources/playerimages/'+encodeURIComponent(player.id)+'.png';
}
const clubCodes = new Map(Object.entries({
  Arsenal: 3, 'Aston Villa': 7, Bournemouth: 91, Brentford: 94,
  'Brighton and Hove Albion': 36, Burnley: 90, Chelsea: 8, 'Crystal Palace': 31,
  Everton: 11, Fulham: 54, 'Leeds United': 2, Liverpool: 14,
  'Manchester City': 43, 'Manchester United': 1, 'Newcastle United': 4,
  'Nottingham Forest': 17, Sunderland: 56, 'Tottenham Hotspur': 6,
  'West Ham United': 21, 'Wolverhampton Wanderers': 39
}));
function clubLabel(name) {
  const code = clubCodes.get(name);
  const crest = code ? '<img class="club-crest" src="https://resources.premierleague.com/premierleague/badges/50/t'+code+'.png" width="18" height="18" alt="" onerror="this.hidden=true">' : '';
  return '<span class="club-label">'+crest+'<span>'+escapeText(name)+'</span></span>';
}
function playerPanel() {
  const p = reference;
  const headshot = portraitUrl(p);
  const kitId = kitPortraitIds[p.id];
  const picture = kitId ? 'https://resources.premierleague.com/premierleague25/photos/players/110x140/'+encodeURIComponent(kitId)+'.png' : headshot;
  const fallback = kitId ? ' data-fallback="'+escapeText(headshot)+'"' : ' class="head-only"';
  return '<section class="panel"><div class="panel-head"><h2 class="section-name">'+icon('person')+'Reference player</h2><button class="small-btn" id="change">'+icon('switch')+'Change</button></div>'+
    '<div class="player"><img alt="" src="'+picture+'"'+fallback+' onerror="if(this.dataset.fallback){this.className=\'head-only\';this.src=this.dataset.fallback;delete this.dataset.fallback}else{this.hidden=true}"><span class="position">'+role[p.pos]+'</span><h3>'+escapeText(p.name)+'</h3><span class="club">'+clubLabel(p.club)+'<span class="playing-style">'+escapeText(p.style)+'</span></span></div>'+
    '<div class="facts"><div><small>Age</small><strong>'+Math.floor(p.age)+'</strong></div><div><small>Market value</small><strong>'+money(p.value)+'</strong></div><div><small>Minutes played</small><strong>'+p.minutes.toLocaleString('en-GB')+'</strong></div></div></section>';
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
    drawing += p.percentiles.map((v,i) => {const [x,y]=point(i,v);return '<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+color+'"><title>'+escapeText(p.name)+' · '+names[i]+' per 90 · '+p.stats[i].toFixed(2)+' ('+Math.round(100*v)+' percentile)</title></circle>';}).join('');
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
    return '<tr class="'+(active?'selected':'')+'"><td class="rank">'+String(simPage*shortlistSize+i+1).padStart(2,'0')+'</td><td><span class="pname">'+escapeText(p.name)+'</span><span class="sub">'+clubLabel(p.club)+' · '+escapeText(p.style)+'</span></td><td><span class="role">'+p.pos+'</span></td><td>'+Math.floor(p.age)+'</td><td>'+p.minutes.toLocaleString('en-GB')+'</td><td>'+(p.contract||'Unknown')+'</td><td><span class="score"><span class="track"><i style="width:'+percentage+'"></i></span>'+percentage+'</span></td><td>'+money(p.value)+'</td><td class="'+(reference.value>p.value?'green':'')+'">'+(p.value>reference.value?'−':'')+money(Math.abs(reference.value-p.value))+'</td><td><button class="row-btn" data-compare="'+p.id+'" aria-pressed="'+active+'" aria-label="Compare '+escapeText(p.name)+'">'+(active?'Comparing':'Compare')+'</button></td></tr>';
  }).join('');
  content.innerHTML='<div class="cards">'+playerPanel()+radar(selected)+'</div><section class="results"><div class="result-head"><div class="result-title"><h2>Similar players</h2><span class="count">'+results.length+'</span></div><div class="controls"><label class="toggle-label"><input id="cheaper" type="checkbox" '+(onlyCheaper?'checked':'')+'>Cheaper only</label><label class="budget-label">Budget (€m)<input class="filter" id="budget" aria-label="Maximum market value" type="number" min="0" step="any" placeholder="Any" value="'+(Number.isFinite(budget)?budget:'')+'"></label></div></div>'+
    '<div class="scout-filters"><label>Age under<input id="ageLimit" type="number" min="16" max="60" placeholder="Any age" value="'+ageLimit+'"></label><label>Minimum minutes<input id="minuteFloor" type="number" min="900" max="4000" value="'+minuteFloor+'"></label><label>Contract expires by<input id="contractLimit" type="date" value="'+contractLimit+'"></label><label class="toggle-label"><input id="sameStyle" type="checkbox" '+(sameStyle?'checked':'')+'>Same style cluster</label><label class="toggle-label"><input id="strictBudget" type="checkbox" '+(strictBudget?'checked':'')+'>Strictly below budget</label><label>Players per page<select id="shortlistSize" class="filter">'+selectOptions([5,10,20,50],shortlistSize)+'</select></label></div>'+
    table(['Rank','Player','Position','Age','Minutes','Contract expiry','Similarity','Market value','Savings','Compare'],rows)+(results.length?'':'<p class="empty">No players meet these filters. Widen the age, budget or contract window.</p>')+pagination(simPage,results.length)+'</section>';
  $('chartToggle').onclick=()=>{showBars=!showBars;renderSimilarity();$('chartToggle').focus({preventScroll:true});};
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
const contains = (p,q) => normalized(p.name+' '+p.club).includes(normalized(q.trim()));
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
  $('pickList').onclick=e=>{const btn=e.target.closest('[data-pick]');if(!btn)return;reference=players.find(p=>p.id===btn.dataset.pick);selectedId=null;simPage=0;$('dialog').close();renderSimilarity();$('change').focus({preventScroll:true});};
}
function renderValueTable(){
  const filtered=players.filter(p=>(flagFilter==='All flags'||p.flag===flagFilter)&&(positionFilter==='All positions'||role[p.pos]===positionFilter)&&contains(p,query))
    .sort((a,b)=>flagFilter==='Overvalued'?a.gap-b.gap:b.gap-a.gap);
  $('valCount').textContent=filtered.length;
  const rows=filtered.slice(valPage*pageSize(),(valPage+1)*pageSize()).map(p=>'<tr><td><span class="pname">'+escapeText(p.name)+'</span><span class="sub">'+clubLabel(p.club)+'</span></td><td><span class="role">'+p.pos+'</span></td><td>'+Math.floor(p.age)+'</td><td>'+money(p.value)+'</td><td>'+money(p.estimate)+'</td><td>'+(p.gap>=0?'+':'−')+money(Math.abs(p.gap))+'</td><td class="'+(p.flag==='Undervalued'?'green':p.flag==='Overvalued'?'pink':'')+'">'+p.flag+'</td><td><button class="row-btn" data-detail="'+p.id+'">Details</button></td></tr>').join('');
  $('valRows').innerHTML=table(['Player','Position','Age','Market value','Model value','Difference','Flag','Profile'],rows)+(rows?'':'<p class="empty">No players match this search and filter combination.</p>')+pagination(valPage,filtered.length);
  setPagination(true);
  $('valRows').querySelectorAll('[data-detail]').forEach(b=>b.onclick=()=>{
    const p=players.find(x=>x.id===b.dataset.detail);
    const cells=[['Style profile',p.style],['Contract expiry',p.contract||'Unknown'],['Market value',money(p.value)],['Model estimate',money(p.estimate)],['Model flag',p.flag],['Minutes played',p.minutes.toLocaleString('en-GB')],...metrics[p.pos].map((k,i)=>[k+' / 90',p.stats[i].toFixed(2)])];
    openDialog(p.name,'<p>'+clubLabel(p.club)+' · '+role[p.pos]+' · Age '+Math.floor(p.age)+'</p><div class="metric-grid">'+cells.map(([k,v])=>'<span>'+k+'</span><b>'+v+'</b>').join('')+'</div>');
  });
}
function renderValuation(){
  const cards=[['Players valued',players.length,''],['Flagged undervalued',players.filter(p=>p.flag==='Undervalued').length,'green'],['Flagged overvalued',players.filter(p=>p.flag==='Overvalued').length,'pink']];
  content.innerHTML='<div class="value-grid">'+cards.map(([label,v,cls])=>'<div class="value-card panel"><small>'+label+'</small><strong class="'+cls+'">'+v+'</strong></div>').join('')+'</div><section class="results"><div class="result-head"><div class="result-title"><h2>Player valuations</h2><span class="count" id="valCount"></span></div><div class="controls"><input class="search lookup" id="query" aria-label="Search player or club" placeholder="Search player or club"><select class="filter" id="pos" aria-label="Position">'+selectOptions(['All positions',...Object.values(role)],positionFilter)+'</select><select class="filter" id="flag" aria-label="Valuation flag">'+selectOptions(['All flags','Undervalued','Overvalued','Within range'],flagFilter)+'</select></div></div><div id="valRows"></div></section>';
  $('query').value=query;$('query').oninput=e=>{query=e.target.value;valPage=0;renderValueTable();};
  $('pos').onchange=e=>{positionFilter=e.target.value;valPage=0;renderValueTable();};
  $('flag').onchange=e=>{flagFilter=e.target.value;valPage=0;renderValueTable();};renderValueTable();
}
$('methods').onclick=()=>{
  const errors=players.map(p=>Math.abs(p.gap)/p.value).sort((a,b)=>a-b);
  const median=errors[Math.floor(errors.length/2)];
  openDialog('Scouting methodology','<h3>Season and coverage</h3><p>'+players.length+' Premier League players with at least 900 minutes and a recorded market value in 2025/26. Values are end-of-season Transfermarkt estimates in euros. Performance data comes from FotMob. <a href="https://github.com/shubhs1111/player-value-analyzer/blob/main/dashboard_v2/players.csv" target="_blank" rel="noopener">Season dataset</a></p>'+
  '<h3>Playing-style similarity</h3><p>Each per-90 metric becomes a percentile among players in the same position. Cosine similarity compares the shape of those profiles. A score of 100% means their vectors point in the same direction. The radar shows how often a player records each action. For keepers, a higher goals-conceded percentile means more goals conceded.</p>'+
  '<h3>Roles and contracts</h3><p>Three k-means clusters per position are named from their characteristic actions. Contract dates are matched by player and club in the season-end snapshot. The expiry filter excludes unknown dates. <a href="https://github.com/dcaribou/transfermarkt-datasets">Contract source</a></p>'+
  '<h3>Market value estimates</h3><p>Each position has a ridge regression on log market value using age, age squared, log minutes and per-90 performance. Each estimate is fitted with the player held out. The median absolute percentage error across the season is '+Math.round(median*100)+'%.</p>'+
  '<h3>Reading the flags</h3><p>A model estimate at least 20% above the market value flags a player as undervalued. An estimate at least 20% below flags them as overvalued. Contracts, injuries and negotiating conditions can affect an actual transfer fee.</p>');
};
function render(){
  const value=isValue();
  $('heading').textContent=value?'Transfer value estimator':'Player similarity finder';
  $('subtitle').textContent=value?'Compare market values with performance-based estimates.':'Find players with a similar playing style at a lower market value.';
  $('simNav').setAttribute('aria-current',value?'false':'page');$('valNav').setAttribute('aria-current',value?'page':'false');
  if(value)renderValuation();else renderSimilarity();
}
window.addEventListener('hashchange',render);render();
