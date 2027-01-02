const $ = id => document.getElementById(id);
const android = location.hostname === 'appassets.androidplatform.net';
const pagesHost = document.documentElement.hasAttribute('data-pages');
const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const shortNumber=new Intl.NumberFormat('en-GB',{maximumFractionDigits:1});
const money = value => value == null ? '—' : '€' + shortNumber.format(Number(value.toFixed(1))) + 'm';
const role = {MF:'Midfielder', DF:'Defender', FW:'Forward', GK:'Goalkeeper'};
const metrics = {
  MF:['Accurate passes','Chances created','Expected assists','Interceptions','Tackles','Ball recoveries'],
  DF:['Tackles','Interceptions','Clearances','Blocks','Ball recoveries','Accurate passes'],
  FW:['Goals','Assists','Expected goals','Shots on target','Chances created','Dribbles won'],
  GK:['Saves','Goals conceded','Clean sheets','Accurate passes','Accurate long balls']
};
const paths = {
  search:'<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',
  table:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M3 14h18M9 9v11"/>',
  pitch:'<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16M3 9h3v6H3m18-6h-3v6h3"/><circle cx="12" cy="12" r="3"/>',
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
const themeSelect = $('themeSelect');
themeSelect.value = document.documentElement.dataset.theme || 'default';
const appIcon = $('appIcon');
const defaultIcon = appIcon.href;
const inDashboardFrame = location.href.startsWith('about:srcdoc') && window.parent !== window;
if (inDashboardFrame) {
  window.addEventListener('message', event => {
    if (event.source === window.parent && event.data === 'touchline-read-theme') syncThemeIcon();
  });
}
function syncThemeIcon() {
  const theme = themeSelect.value;
  const club = themesById.get(theme);
  themeSelect.setAttribute('aria-label', 'Theme, current selection ' + (club?.name || 'Farpost default'));
  document.querySelector('.club-signature strong').textContent = club?.name || '';
  document.querySelector('.club-signature span').textContent = club?.ground || '';
  appIcon.href = club ? (club.code === 1 ? appIcon.dataset.united : themeAssetBase + 'team-assets/' + club.code + '.svg') : defaultIcon;
  if (inDashboardFrame) {
    window.parent.postMessage({type:'touchline-theme', theme}, '*');
  }
  if (location.origin === 'https://appassets.androidplatform.net') {
    location.href = 'touchline-icon://launcher/' + (club ? club.code : 'default');
  }
}
syncThemeIcon();
function clubThemeMatches(club, query) {
  const name = normalized(club.name + ' ' + (club.also || '')).replace(/&/g, 'and');
  const words = normalized(query).replace(/&/g, 'and').replace(/\butd\b/g, 'united').trim().split(/\s+/);
  return words.every(word => name.includes(word));
}

function setupThemePicker() {
  const dialog = $('themeDialog');
  const search = $('themeSearch');
  const grid = $('themeClubs');
  const empty = $('themeEmpty');
  // One league at a time. A search looks through all of them.
  function filterClubs() {
    const query = search.value.trim(), shown = $('themeLeague').value;
    let count = 0;
    for (const button of grid.children) {
      const club = themesById.get(button.dataset.themeChoice);
      button.hidden = query ? !clubThemeMatches(club, query) : club.league !== shown;
      if (!button.hidden) count++;
    }
    empty.hidden = count > 0;
    grid.scrollTop = 0;
  }
  function prepare() {
    if (!grid.childElementCount) {
      for (const club of teamThemes) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'theme-choice';
        button.dataset.themeChoice = club.id;
        button.style.setProperty('--team-accent', club.accent);
        button.style.setProperty('--badge', themeImage(club.crest));
        button.innerHTML = '<span class="theme-badge" aria-hidden="true"></span><span>' + escapeText(club.name) + '</span>';
        grid.append(button);
      }
    }
    $('themeTools').firstElementChild.innerHTML = picker('themeLeague', 'League', leagues.map(l => [l.id, l.name]),
      themesById.get(themeSelect.value)?.league || league.id);
    $('themeLeague').onchange = () => { search.value = ''; filterClubs(); };
    search.value = '';
    filterClubs();
    for (const button of dialog.querySelectorAll('[data-theme-choice]')) {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === themeSelect.value));
    }
  }
  themeSelect.onclick = () => {
    prepare();
    themeSelect.setAttribute('aria-expanded', 'true');
    dialog.showModal();
    const selected = grid.querySelector('[aria-pressed="true"]');
    if (selected && selected.offsetTop + selected.offsetHeight > grid.offsetTop + grid.clientHeight) {
      selected.scrollIntoView({block:'center'});
    }
  };
  search.oninput = filterClubs;
  search.onkeydown = event => {
    if (event.isComposing) return;
    const matches = grid.querySelectorAll('button:not([hidden])');
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      matches[0]?.focus();
    } else if (event.key === 'Enter' && matches.length === 1) {
      event.preventDefault();
      matches[0].click();
    }
  };
  $('themeClose').onclick = () => dismissDialog(dialog);
  dialog.onclose = () => themeSelect.setAttribute('aria-expanded', 'false');
  dialog.onclick = event => {
    const choice = event.target.closest('[data-theme-choice]');
    if (!choice || dialog.classList.contains('closing')) return;
    dismissDialog(dialog);
    const id = choice.dataset.themeChoice;
    if (id === themeSelect.value) return;
    themeSelect.value = id;
    applyClubTheme(id);
    paintLeague();
    try { localStorage.setItem('touchline-theme', id); } catch { /* Keep this session's selection. */ }
    syncThemeIcon();
    if (!savedClub) clubChanged();
  };
  return prepare;
}
const prepareThemes = setupThemePicker();

// Only the Premier League's players load with the page. Other leagues fetch theirs when opened.
let {players, registry, published, stability} = atHome()?bundledSnapshot:{players:[],registry:[],stability:bundledSnapshot.stability};
let detailKeys=[];
let modelPlayers = players;
let modelMatches = players.reduce((n,p)=>n+p.starts,0)/22;
let latestMatches = modelMatches;
let livePlayers = new Map();
function setFlags() {
  for (const player of players) Object.assign(player,valuation(player));
}
setFlags();
function firstReference() {
  const rated=players.filter(p=>p.percentiles);
  return atHome() && rated.find(p=>p.name==='Declan Rice') || rated.sort((a,b)=>b.value-a.value)[0] || players[0];
}
let reference = firstReference();
let snapshotDate = players[0]?.asof || '';
function updateCoverage() {
  const newest = [...livePlayers.values()].map(p=>p.liveDate).sort().pop();
  const pending = latestMatches>modelMatches;
  $('seasonLabel').textContent = seasonConfig.label+' season';
  if (!players.length) return $('coverage').textContent='Loading player data…';
  $('coverage').textContent = seasonConfig.label+' · '+players.length+' players · '+
    (pending ? (newest?'Latest player totals · '+newest:'Player totals pending')+' · Models updating' :
      'Match data through '+snapshotDate)+' · '+modelMatches+' matches in model';
}
updateCoverage();
const ageText = p => p.age == null ? '—' : Math.floor(p.age);
const rateText = rate => rate == null ? '—' : rate.toFixed(2);
const gapText = gap => gap == null ? '—' : (gap>=0?'+':'−')+money(Math.abs(gap));
let selectedId, onlyCheaper = true, budget = Infinity, simPage = 0, valPage = 0;
let ageLimit='', minuteFloor=900, contractLimit='', sameStyle=false, strictBudget=true, showBars=false;
let allLeagues=false, styleFocus='', levelFilter='';
let flagFilter = 'All flags', positionFilter = 'All positions', query = '';
let shortlistSize = 10, fullRoster = false;
const pageSize = () => isValue() ? 8 : shortlistSize;
let embeddedView = '#fixtures';
const embedded = location.href.startsWith('about:srcdoc');
const currentView = () => embedded ? embeddedView : location.hash || '#fixtures';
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
// Only user-initiated changes call this. Live data can repaint without restarting motion.
const panelAnimations = new WeakMap();
function revealPanel(panel, direction=0) {
  if (!panel?.animate) return;
  panelAnimations.get(panel)?.cancel();
  if (!window.matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
  const offset=direction ? 'translateX('+Math.sign(direction)*8+'px)' : 'translateY(4px)';
  panelAnimations.set(panel,panel.animate([
    {opacity:0.58,transform:offset},
    {opacity:1,transform:'none'}
  ],{duration:160,easing:'cubic-bezier(.2,.75,.25,1)'}));
}
const formatMinutes = n => shortNumber.format(n);
function sampleSummary(p) {
  if (!p) return '<span class="sample-summary">Minutes unavailable <span class="sample-badge">Unrated</span></span>';
  const tone = p.confidence==='Low sample'?'low':p.confidence==='Larger sample'?'large':'';
  return '<span class="sample-summary"><span>'+formatMinutes(p.minutes)+' min this season</span>'+
    '<span class="sample-badge '+tone+'">'+escapeText(p.confidence)+'</span>'+
    '<small>'+formatMinutes(p.weightedMinutes)+' weighted min</small></span>';
}
function minutesControl() {
  return '<label class="minutes-control">Minimum weighted minutes <output id="minutesValue" for="minuteFloor">'+formatMinutes(minuteFloor)+'</output>'+
    '<input id="minuteFloor" aria-label="Minimum weighted minutes" type="range" min="300" max="1800" step="50" value="'+minuteFloor+'"></label>'+
    '<button class="small-btn" id="stabilityPick">Use stability pick · '+formatMinutes(stability.default)+'</button>';
}
function bindMinutes(refresh) {
  const slider=$('minuteFloor');
  slider.disabled=isValue() && fullRoster;
  $('stabilityPick').disabled=slider.disabled;
  slider.oninput=()=>{$('minutesValue').textContent=formatMinutes(Number(slider.value));};
  function setFloor(value, focusId) {
    minuteFloor=value;
    simPage=valPage=0;
    refresh();
    $(focusId).focus({preventScroll:true});
  }
  slider.onchange=()=>setFloor(Number(slider.value),'minuteFloor');
  $('stabilityPick').onclick=()=>setFloor(stability.default,'stabilityPick');
}
// Playing styles for all five leagues, in one feed that loads when the finder first opens.
let styles=null, stylesChecked=0, stylesLoading=false, stylesFailed=false;
function acceptStyles(data) {
  if (data?.schema!==1 || data.season!==seasonConfig.label || !Array.isArray(data.players) || !data.players.length ||
      styles && !(Date.parse(data.published)>Date.parse(styles.published))) return false;
  const pools=Object.values(data.pools || {});
  if (!pools.length || !pools.every(q=>q.matrix?.length===q.metrics?.length && q.matrix.every(row=>row.length===q.metrics.length) &&
      q.size>0 && q.power>0 && Array.isArray(q.areas))) return false;
  if (!data.players.every(p=>data.pools[p.pool] && p.z?.length===data.pools[p.pool].metrics.length && p.z.every(Number.isFinite) &&
      typeof p.name==='string' && typeof p.club==='string' && Number.isFinite(p.weightedMinutes))) return false;
  styles=data;
  return true;
}
async function loadStyles() {
  if (stylesLoading || Date.now()-stylesChecked<30*60*1000) return;
  stylesLoading=true;
  stylesFailed=false;
  const path='leagues/similarity-v1.json';
  // Reading a megabyte holds the page up, so a copy that is already here is not read twice.
  const read=(url,options)=>fetch(url,{signal:AbortSignal.timeout?.(20000),...options}).then(r=>r.ok?r.text():'')
    .then(text=>!text || styles && text.includes('"published":"'+styles.published+'"')?null:JSON.parse(text)).catch(()=>null);
  const show=data=>{
    if (!acceptStyles(data)) return;
    if (currentView()==='#similarity') renderSimilarity();
    else warmUp([warmFinder]);
  };
  if (!styles) show(await read(themeAssetBase+path));
  show(await read(feedRepo+'static/'+path,{cache:'no-cache',credentials:'omit'}));
  stylesLoading=false;
  stylesChecked=Date.now();
  stylesFailed=!styles;
  if (stylesFailed && currentView()==='#similarity') renderSimilarity();
}
// The reference player's profile, or nothing when they have played too little.
const styleOf=p=>styles?.players.find(x=>x.league===league.id && x.id===p?.id);
let ranked={};
function matches(profile) {
  const pool=styles?.pools[profile?.pool];
  const filters={budget,strictBudget,onlyCheaper,ageLimit,
    minuteFloor,contractLimit,sameStyle,level:profile?.level==null?'':levelFilter,
    focus:pool?.areas.includes(styleFocus)?styleFocus:'',leagueId:allLeagues?'':league.id};
  const key=JSON.stringify([profile?.league,profile?.id,filters]);
  if (ranked.styles!==styles || ranked.key!==key) ranked={styles,key,list:findReplacements(styles?.players || [],profile,pool,filters)};
  return ranked.list;
}
// A player from another league's list keeps that league's photos, and never borrows the one on screen.
const fromHome=p=>p.league?p.league===homeLeague.id:atHome();
// Only the Premier League publishes its own photos. FotMob lists a few players without an ID, who have none.
function kitUrl(p) {
  if (!fromHome(p)) return p.fotmob || p.kit?portraitUrl({fotmob:p.fotmob || p.kit}):'';
  return 'https://resources.premierleague.com/premierleague25/photos/players/110x140/'+encodeURIComponent(p.kit)+'.png';
}
function portraitUrl(p) {
  return p.fotmob ? 'https://images.fotmob.com/image_resources/playerimages/'+encodeURIComponent(p.fotmob)+'.png' : kitUrl(p);
}
let clubCodes = new Map(players.map(p=>[p.club,p.clubCode]));

const clubLabels=new Map();
// Bundled at 320 pixels for large crests and 128 for lists, so they stay sharp, cost little to draw and work offline.
const crestUrl=(code,small='')=>themeAssetBase+'team-assets/'+small+code+'.png';
function clubLabel(name,code=clubCodes.get(name)) {
  if (clubLabels.has(name)) return clubLabels.get(name);
  const crest = code ? '<img class="club-crest" decoding="async" src="'+crestUrl(code,'small/')+'" width="18" height="18" alt="" onerror="this.hidden=true">' : '';
  // The longest club name may break, so that it does not push a table's points off a phone.
  const text=escapeText(name).replace('chenglad','chen\u00adglad');
  const label='<span class="club-label">'+crest+'<span>'+text+'</span></span>';
  clubLabels.set(name,label);
  return label;
}
// For the few places that show a club's crest larger than 32 pixels.
const largeClubLabel=name=>clubLabel(name).replace('team-assets/small/','team-assets/');
function crestImage(code) {
  return '<img class="crest" alt="" decoding="async" src="'+crestUrl(code)+'" onerror="this.hidden=true">';
}
// Lineups show small headshots. Season data covers players whose lineup lists no FotMob ID.
function lineupPhoto(p) {
  const kit=String(p.opta || p.id || ''), known=players.find(x=>x.kit===kit);
  const fotmob=p.fotmob || known?.fotmob;
  return fotmob?portraitUrl({fotmob}):kit?kitUrl({kit}):'';
}
// Club colours as custom properties. Pale kits need dark lettering.
// Clubs without a theme of their own use the colour and ground in their league's feed.
const shade=(hex,part)=>'#'+[1,3,5].map(i=>Math.round(parseInt(hex.slice(i,i+2),16)*part).toString(16).padStart(2,'0')).join('');
function clubLook(code) {
  const theme=teamThemes.find(t=>t.code===code);
  if (theme) return theme;
  const club=clubFeed?.clubs.find(c=>c.code===code), color=club?.color || styles?.colours?.[code];
  if (!/^#[0-9a-f]{6}$/i.test(color)) return undefined;
  return {code,ground:club?.ground?.name,kit:color,kitDeep:shade(color,.42)};
}
function kitStyle(code) {
  const club=clubLook(code);
  if (!club) return '';
  const [r,g,b]=[1,3,5].map(i=>parseInt(club.kit.slice(i,i+2),16)/255);
  return '--kit:'+club.kit+';--kit-deep:'+club.kitDeep+';--on-kit:'+(.3*r+.59*g+.11*b>.55?'#0d1512':'#fff');
}
// The largest photo available. A few Premier League players only have the smaller one or a FotMob headshot.
const largeHead=p=>portraitUrl(p).replace('.png','_large.png');
const cardPhotoUrl=p=>fromHome(p)?kitUrl(p).replace('110x140','500x500'):largeHead({fotmob:p.fotmob || p.kit});
function nextCardPhoto(img) {
  const size=['kit','head'].find(key=>img.dataset[key]);
  if (!size) { img.hidden=true; return; }
  img.classList.toggle('kit-size',size==='kit');
  img.classList.toggle('head-only',size==='head');
  img.src=img.dataset[size];
  delete img.dataset[size];
}
// The foil behind every player card: club colours, squad number and photo.
function cardArt(p,number) {
  const home=fromHome(p);
  return '<span class="card-foil" aria-hidden="true">'+(number==null?'':'<b>'+escapeText(number)+'</b>')+'</span>'+
    '<img class="card-photo'+(home?'':' head-only')+'" alt="" src="'+cardPhotoUrl(p)+'"'+(home?' data-kit="'+kitUrl(p)+'"':'')+
    (home && p.fotmob?' data-head="'+largeHead(p)+'"':'')+' onerror="nextCardPhoto(this)">'+
    '<span class="card-sheen" aria-hidden="true"></span>';
}
const squadNumber=p=>clubFeed?.clubs.find(c=>c.code===p.clubCode)?.squad.players.find(x=>String(x.id)===p.kit)?.number;
function scoutCard(p,tag) {
  return '<div class="foil-card" style="'+kitStyle(p.clubCode)+'">'+cardArt(p,squadNumber(p))+'<span class="card-tag">'+tag+'</span>'+
    '<div class="card-plate"><h3>'+escapeText(p.name)+'</h3><p>'+clubLabel(p.club,p.clubCode)+'<b>'+money(p.value)+'</b></p></div></div>';
}
const levelText=p=>p.level==null?'—':'<span class="level" title="Better rated than '+p.level+'% of players in this position across the five leagues">'+p.level+'</span>';
const scoreText=score=>Math.round(score*100)+'%';
function playerPanel(profile,other,score) {
  const shown=profile || reference, leagueName=p=>escapeText(leagueOf(p.league || league.id).name);
  const style=p=>escapeText(p.style || (p.status==='u'?'No longer in the squad':'Season squad'));
  const facts=[['Role',p=>escapeText(p.role || role[p.pos])],other && other.league!==league.id && ['League',leagueName],['Age',ageText],
    ['Style',style],profile && profile.pool!=='GK' && ['Level',levelText],['Sample',sampleSummary]].filter(Boolean).map(([label,value])=>
    '<tr><th scope="row">'+label+'</th><td>'+value(shown)+'</td>'+(other?'<td>'+value(other)+'</td>':'')+'</tr>').join('');
  const sure=other && matchConfidence(profile,other);
  return '<section class="panel versus"><div class="panel-head"><h2 class="section-name">'+icon('person')+'Reference player</h2><button class="small-btn" id="change">'+icon('switch')+'Change</button></div>'+
    '<div class="card-pair">'+scoutCard(reference,'Reference')+(other?scoutCard(other,scoreText(score)+' match'):'')+'</div>'+
    '<table class="versus-facts"><tbody>'+facts+(sure?'<tr><th scope="row">Confidence</th><td colspan="2"><span class="confidence '+sure.toLowerCase()+'">'+sure+'</span></td></tr>':'')+'</tbody></table></section>';
}
// FotMob headshots are a fifth of the size of the league's photos and just as sharp in a small circle.
function avatarFallback(img) {
  const kit=img.dataset.kit;
  if (!kit) { img.hidden=true; return; }
  delete img.dataset.kit;
  img.className='kit-avatar';
  img.src=kit;
}
function playerAvatar(player) {
  const photo=portraitUrl(player), headshot=photo.includes('fotmob');
  const initials = player.name.trim().split(/\s+/).filter((_, i, names) => i === 0 || i === names.length - 1)
    .map(word => word[0]).join('');
  return '<span class="series-avatar" aria-hidden="true"><span>'+escapeText(initials)+'</span>'+(photo?'<img class="'+(headshot?'':'kit-avatar')+'" alt="" decoding="async" src="'+photo+'"'+
    (headshot && fromHome(player)?' data-kit="'+kitUrl(player)+'"':'')+' onerror="avatarFallback(this)">':'')+'</span>';
}
function chartLegend(other) {
  function entry(player, label) {
    return '<div class="series-entry '+label.toLowerCase()+'">'+playerAvatar(player)+'<div>'+escapeText(player.name)+'<small>'+label+'</small></div></div>';
  }
  return '<div class="chart-legend">'+entry(reference,'Reference')+(other ? entry(other,'Comparison') : '')+'</div>';
}
function radar(profile,other) {
  if (!profile) {
    if (!styles && !stylesFailed) return '<section class="panel"><div class="panel-head"><h2 class="section-name">'+icon('profile')+'Playing style</h2></div>'+
      skeleton('chart','Loading playing styles…')+skeleton('lines')+'</section>';
    const reason = !styles ? 'Playing styles couldn’t load.' : reference.minutes === 0 ? 'No league minutes this season.' : 'A playing style needs about 300 league minutes.';
    const rows = metrics[reference.pos].map((name,i)=>'<tr><td>'+name+'</td><td>'+rateText(reference.stats[i])+'</td></tr>').join('');
    return '<section class="panel"><div class="panel-head"><h2>Season performance</h2></div><p class="empty">'+reason+(styles?' '+reference.starts+' starts · '+reference.goals+' goals · '+reference.assists+' assists.':'')+
      (stylesFailed?' <button class="small-btn" id="stylesRetry">Retry</button>':'')+'</p>'+table(['Action','Per 90'],rows)+'</section>';
  }
  const pool=styles.pools[profile.pool], cohort=styles.players.filter(p=>p.pool===profile.pool && p.status!=='u');
  const chartToggle='<button class="small-btn" id="chartToggle">'+(showBars?'Show radar':'All stats')+'</button>';
  const head='<section class="panel"><div class="panel-head"><h2 class="section-name">'+icon('profile')+'Playing style</h2>'+chartToggle+'</div>';
  const reasons=other?matchReasons(pool,profile,other):'';
  if(showBars) {
    const series=[profile,other].filter(Boolean);
    const bars=pool.areas.map(area=>'<h3 class="bar-area">'+area+'</h3>'+pool.metrics.map((m,i)=>m.group!==area || m.hidden?'':
      '<div class="stat-bars"><b>'+m.label+'</b>'+series.map((p,j)=>{
        const share=Math.round(actionPercentile(cohort,p,i)*100);
        return '<div class="stat-bar"><span>'+escapeText(p.name)+'</span><progress class="series-'+j+'" max="100" value="'+share+'" aria-label="More than '+share+'% of the position"></progress><span>'+actionText(m,p.z[i])+'</span></div>';
      }).join('')+'</div>').join('')).join('');
    return head+'<div class="bar-panel">'+bars+'</div>'+chartLegend(other)+reasons+'</section>';
  }
  const series=[profile,other].filter(Boolean).map((p,i)=>({name:p.name,percentiles:areaPercentiles(pool,cohort,p),color:i?'#b7a2f8':'var(--accent)'})).reverse();
  const description = 'Playing style of ' + reference.name + (other ? ' and ' + other.name : '')+', against the same position in five leagues';
  return head+'<div class="chart-wrap">'+percentileRadar(pool.areas, series, description)+chartLegend(other)+'</div>'+reasons+'</section>';
}
const actionText=(metric,z)=>{const rate=actionRate(metric,z);return metric.percent?Math.round(Math.min(1,rate)*100)+'%':rate.toFixed(2);};
function matchReasons(pool,a,b) {
  const {alike,different}=explainMatch(pool,a,b);
  const line=r=>'<li><span>'+r.metric.label+'</span><b>'+actionText(r.metric,r.a)+'</b><b>'+actionText(r.metric,r.b)+'</b></li>';
  const same=a.role===b.role && a.pool!=='GK'?'<p class="same-role">Both play as '+(/^[AEIOU]/.test(a.role)?'an ':'a ')+escapeText(a.role.toLowerCase())+'.</p>':'';
  return '<div class="match-reasons"><div><h3>Why they match</h3>'+same+(alike.length?'<ul>'+alike.map(line).join('')+'</ul>':same?'':'<p>Close overall, without one action that stands out for both.</p>')+'</div>'+
    '<div><h3>Biggest differences</h3>'+(different.length?'<ul>'+different.map(line).join('')+'</ul>':'<p>None worth noting.</p>')+'</div>'+
    '<small>'+escapeText(a.name)+' first, then '+escapeText(b.name)+'. Per 90 minutes, recent matches count more.</small></div>';
}

function percentileRadar(names, series, description) {
  const n = names.length, cx=151, cy=92, radius=65;
  const point = (i,r) => [cx+Math.sin(i*2*Math.PI/n)*radius*r,cy-Math.cos(i*2*Math.PI/n)*radius*r];
  const polygon = values => values.map((v,i) => point(i,v).join(',')).join(' ');
  let drawing = [.25,.5,.75,1].map(r => '<polygon points="'+polygon(names.map(()=>r))+'" fill="none" stroke="#ffffff30"/>').join('');
  names.forEach((name,i) => {
    const [x,y] = point(i,1), [lx,ly]=point(i,1.14), align = Math.abs(lx-cx)<1?'middle':lx>cx?'start':'end';
    drawing += '<path d="M'+cx+' '+cy+'L'+x+' '+y+'" stroke="#ffffff24"/><text x="'+lx+'" y="'+(ly+(ly>cy?8:-1))+'" text-anchor="'+align+'">'+name+'</text>';
  });
  for (const {name, percentiles, color, profileRates, dashed} of series) {
    drawing += '<polygon points="'+polygon(percentiles)+'" fill="'+color+'" fill-opacity=".14" stroke="'+color+'" stroke-width="2"'+(dashed?' stroke-dasharray="4 3"':'')+'/>';
    drawing += percentiles.map((value, i) => {
      const [x,y] = point(i,value);
      const rate = profileRates ? ' · adjusted per 90 · '+rateText(profileRates[i]) : '';
      return '<circle cx="'+x+'" cy="'+y+'" r="3" fill="'+color+'"><title>'+escapeText(name)+' · '+names[i]+rate+' ('+(100*value).toFixed(1)+' percentile)</title></circle>';
    }).join('');
  }
  return '<svg class="radar" viewBox="-22 0 346 185" role="img" aria-label="'+escapeText(description)+'">'+drawing+'</svg>';
}
function pagination(page,total,size=pageSize()) {
  const pages=Math.max(1,Math.ceil(total/size));
  return '<div class="list-foot"><span>'+ (total ? (page*size+1)+'–'+Math.min((page+1)*size,total)+' of '+total : '0 results')+'</span><div><button class="more" id="prev" '+(!page?'disabled':'')+'>Previous</button><button class="more" id="next" '+(page+1>=pages?'disabled':'')+'>Next</button></div></div>';
}
function setPagination(valueMode) {
  const change = amount => {if (valueMode){valPage+=amount;renderValueTable();} else {simPage+=amount;renderSimilarity();}};
  $('prev').onclick=()=>change(-1);$('next').onclick=()=>change(1);
}
// Wide tables become one labelled card per row on phones.
function table(headers,rows,stacked=false) {
  if (stacked) rows=rows.replace(/<tr[\s\S]*?<\/tr>/g,row=>{
    let i=0;
    return row.replace(/<td/g,()=>'<td data-label="'+headers[i++]+'"');
  });
  return '<div class="scroll"><table'+(stacked?' class="stacked"':'')+'><thead><tr>'+headers.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
}
const levelChoices=[['','Any level'],['similar','Similar or better'],['better','Better only']];
function finderPage() {
  const profile=styleOf(reference), pool=styles?.pools[profile?.pool];
  const key=p=>p.league+'-'+p.id, results=matches(profile);
  const best = results.find(r=>key(r.p)===selectedId) || results[0], selected=best?.p;
  selectedId=selected && key(selected);
  const keeper=profile?.pool==='GK';
  const rows=results.slice(simPage*shortlistSize,(simPage+1)*shortlistSize).map(({p,score},i)=>{
    const active=p===selected, percentage=scoreText(score);
    return '<tr class="'+(active?'selected':'')+'"><td class="rank">'+String(simPage*shortlistSize+i+1).padStart(2,'0')+'</td><td><div class="leader">'+playerAvatar(p)+'<div><span class="pname">'+escapeText(p.name)+'</span><span class="sub">'+clubLabel(p.club,p.clubCode)+' · '+escapeText(p.role)+(p.league===league.id?'':' · '+escapeText(leagueOf(p.league).name))+'</span></div></div></td><td>'+ageText(p)+'</td><td>'+sampleSummary(p)+'</td><td>'+(p.contract||'Unknown')+'</td><td><span class="score"><span class="track"><i style="width:'+percentage+'"></i></span>'+percentage+'</span></td><td>'+levelText(p)+'</td><td>'+money(p.value)+'</td><td class="'+(reference.value>p.value?'green':'')+'">'+(p.value==null||reference.value==null?'—':(p.value>reference.value?'−':'')+money(Math.abs(reference.value-p.value)))+'</td><td><button class="row-btn" data-compare="'+key(p)+'" aria-pressed="'+active+'" aria-label="Compare '+escapeText(p.name)+'">'+(active?'Comparing':'Compare')+'</button></td></tr>';
  }).join('');
  const empty=!styles?'Playing styles couldn’t load.':!profile?'Matches need about 300 league minutes, with a game this season.':'No players meet these filters.';
  return '<div class="cards">'+playerPanel(profile,selected,best?.score)+radar(profile,selected)+'</div><section class="results style-results"><div class="result-head"><div class="result-title"><h2>Similar players</h2><span class="count">'+results.length+'</span></div><div class="controls"><label class="toggle-label"><input id="cheaper" type="checkbox" '+(onlyCheaper?'checked':'')+'>Cheaper only</label><label class="budget-label">Budget (€m)<input class="filter" id="budget" aria-label="Maximum market value" type="number" min="0" step="any" placeholder="Any" value="'+(Number.isFinite(budget)?budget:'')+'"></label></div></div>'+
    '<div class="scout-filters style-filters"><label>Search in'+picker('searchIn','Search in',[['',league.name],['all','All five leagues']],allLeagues?'all':'')+'</label><label>What matters most'+picker('styleFocus','What matters most',[['','Whole style'],...(pool?.areas || []).map(a=>[a,a])],styleFocus)+'</label>'+(keeper?'':'<label>Level'+picker('levelFilter','Level',levelChoices,levelFilter)+'</label>')+'</div>'+
    '<div class="scout-filters"><label>Age under<input id="ageLimit" type="number" min="16" max="60" placeholder="Any age" value="'+ageLimit+'"></label>'+minutesControl()+'<label>Contract expires by<input id="contractLimit" type="date" value="'+contractLimit+'"></label><label class="toggle-label"><input id="sameStyle" type="checkbox" '+(sameStyle?'checked':'')+'>Same style cluster</label><label class="toggle-label"><input id="strictBudget" type="checkbox" '+(strictBudget?'checked':'')+'>Strictly below budget</label><label>Players per page'+namedPicker('shortlistSize','Players shown',[5,10,20,50],shortlistSize)+'</label></div>'+
    table(['Rank','Player','Age','Minutes / sample','Contract expiry','Style match','Level','Market value','Savings','Compare'],rows,true)+(results.length?'':!styles && !stylesFailed?skeleton('rows'):'<p class="empty">'+empty+'</p>')+pagination(simPage,results.length)+'</section>';
}
function renderSimilarity() {
  loadStyles();
  content.innerHTML=finderPage();
  for (const [id,change] of [['searchIn',v=>{allLeagues=v==='all';}],['styleFocus',v=>{styleFocus=v;}],['levelFilter',v=>{levelFilter=v;}]]) {
    if ($(id)) $(id).onchange=e=>{change(e.target.value);simPage=0;selectedId=null;renderSimilarity();$(id)?.focus({preventScroll:true});};
  }
  if ($('stylesRetry')) $('stylesRetry').onclick=()=>{stylesChecked=0;stylesFailed=false;renderSimilarity();};
  bindCards();
  bindMinutes(renderSimilarity);
  for(const id of ['ageLimit','contractLimit','sameStyle','strictBudget']) {
    $(id).onchange=e=>{
      if(!e.target.reportValidity())return;
      if(id==='ageLimit')ageLimit=e.target.value;
      if(id==='contractLimit')contractLimit=e.target.value;
      if(id==='sameStyle')sameStyle=e.target.checked;
      if(id==='strictBudget')strictBudget=e.target.checked;
      simPage=0;renderSimilarity();$(id).focus({preventScroll:true});
    };
  }
  $('shortlistSize').onchange=e=>{shortlistSize=Number(e.target.value);simPage=0;renderSimilarity();};
  $('cheaper').onchange=e=>{onlyCheaper=e.target.checked;simPage=0;renderSimilarity();};
  $('budget').onchange=e=>{if(!e.target.reportValidity())return;budget=e.target.value===''?Infinity:Number(e.target.value);simPage=0;renderSimilarity();};
  setPagination(false);
  drawChart(content);
}
// Comparing another player changes the two cards and two rows, so the rest of the page stays as it is.
function comparePlayer(id) {
  selectedId=id;
  const next=document.createElement('template');
  next.innerHTML=finderPage();
  content.querySelector('.cards').replaceWith(next.content.querySelector('.cards'));
  const rows=next.content.querySelectorAll('[data-compare]');
  content.querySelectorAll('[data-compare]').forEach((button,i)=>{
    if (button.getAttribute('aria-pressed')!==rows[i].getAttribute('aria-pressed')) button.closest('tr').replaceWith(rows[i].closest('tr'));
  });
  bindCards();
  content.querySelector('[data-compare="'+id+'"]').focus({preventScroll:true});
  drawChart(content);
}
function bindCards() {
  $('change').onclick=pickPlayer;
  content.querySelectorAll('[data-compare]').forEach(btn=>btn.onclick=()=>comparePlayer(btn.dataset.compare));
  if ($('chartToggle')) $('chartToggle').onclick=()=>{
    showBars=!showBars;
    renderSimilarity();
    lastChart='';
    revealPanel(content.querySelector('.chart-wrap,.bar-panel'));
    drawChart(content);
    $('chartToggle').focus({preventScroll:true});
  };
}
const normalized = str => str.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const searchLabels=new WeakMap();
function searchLabel(p) {
  if (!searchLabels.has(p)) searchLabels.set(p,normalized(p.name+' '+(p.alias || '')+' '+p.club));
  return searchLabels.get(p);
}
const contains = (p,q) => !q || searchLabel(p).includes(normalized(q.trim()));
function openDialog(title,html,player) {
  const heading = $('dialogTitle');
  heading.textContent = title;
  if (player) heading.insertAdjacentHTML('afterbegin', playerAvatar(player));
  $('dialogBody').innerHTML='<div class="modal-content">'+html+'</div>';
  if (!$('dialog').open) $('dialog').showModal();
}
function dismissDialog(dialog,after) {
  if (!dialog.open || dialog.classList.contains('closing')) return;
  const finish=()=>{
    dialog.classList.remove('closing');
    if (dialog.open) dialog.close();
    after?.();
  };
  if (!dialog.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return finish();
  dialog.classList.add('closing');
  // Closing a player back to a lineup or list returns the photo. Closing both screens does not.
  const view=dialog===$('playerDialog') && openPlayer, avatar=view && view.avatar(view.kits[view.index]);
  const photo=avatar && !(after && avatar.closest('dialog')) && closeWithPhoto(dialog,avatar);
  const move=dialog.animate(photo?{opacity:[1,0]}:[
    {opacity:1,transform:'none'},
    {opacity:0,transform:'translateY(14px)'}
  ],{duration:photo?190:android?120:145,easing:'cubic-bezier(.4,0,1,1)'});
  move.onfinish=finish;
}
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismissDialog(dialog);});
  dialog.addEventListener('click',event=>{
    if (event.target!==dialog) return;
    const box=dialog.getBoundingClientRect();
    if (event.clientX<box.left || event.clientX>box.right || event.clientY<box.top || event.clientY>box.bottom)
      dismissDialog(dialog);
  });
}

// A menu opens and closes at once. Only its contents fade in: animating the height lays out the whole page on every frame.
document.addEventListener('click',event=>{
  const menu=event.target.closest('summary')?.parentElement;
  if (event.defaultPrevented || menu?.tagName!=='DETAILS' || menu.open || !canMove()) return;
  // The browser opens it right after this tap, and this runs before the frame that shows it.
  requestAnimationFrame(()=>{
    if (!menu.open) return;
    try {
      menu.animate({opacity:[.25,1],transform:['translateY(-6px)','none']},{duration:120,easing:settle,pseudoElement:'::details-content'});
    } catch { /* Older WebViews cannot move this part alone. It is already open. */ }
  });
});
$('close').onclick=()=>dismissDialog($('dialog'));
bindPlayerScreen();
bindLeagues();
bindMenus();
// Search the entire roster, but only build buttons as the user approaches them.
let pickerSource, sortedPlayers;
function pickPlayer() {
  openDialog('Select reference player','<input id="pickQuery" class="search pick-search" placeholder="Search player or club" aria-label="Search reference players"><div id="pickList" class="pick-list"></div>');
  const list=$('pickList'), input=$('pickQuery');
  let options=[],shown=0;
  function appendPage() {
    if (shown>=options.length) return;
    const batch=options.slice(shown,shown+24);
    shown+=batch.length;
    list.insertAdjacentHTML('beforeend',batch.map(p=>'<button class="pick" data-pick="'+p.id+'"><span><strong>'+escapeText(p.name)+'</strong><small class="sub">'+clubLabel(p.club)+' · '+role[p.pos]+'</small>'+sampleSummary(p)+'</span><span>'+money(p.value)+'</span></button>').join(''));
  }
  function search() {
    if (pickerSource!==players) {
      sortedPlayers=players.slice().sort((a,b)=>a.name.localeCompare(b.name));
      pickerSource=players;
    }
    const term=normalized(input.value.trim());
    options=term?sortedPlayers.filter(p=>searchLabel(p).includes(term)):sortedPlayers;
    shown=0;
    list.innerHTML=options.length?'':'<p>No matching players.</p>';
    list.scrollTop=0;
    appendPage();
  }
  list.addEventListener('scroll',()=>{
    if (shown<options.length && list.scrollHeight-list.scrollTop<=list.clientHeight*2.5) appendPage();
  },{passive:true});
  list.onfocusin=e=>{if (e.target===list.lastElementChild) appendPage();};
  input.oninput=search;
  search();
  input.focus();
  $('pickList').onclick=e=>{const btn=e.target.closest('[data-pick]');if(!btn)return;reference=players.find(p=>p.id===btn.dataset.pick);if(reference.value==null)onlyCheaper=false;selectedId=null;simPage=0;dismissDialog($('dialog'),()=>{renderSimilarity();$('change').focus({preventScroll:true});});};
}
function bindDetails(rows,back) {
  const buttons=Array.from(rows.querySelectorAll('[data-detail]')), ids=buttons.map(b=>b.dataset.detail);
  buttons.forEach(b=>b.onclick=()=>showPlayerDetails(b.dataset.detail,ids,back,true));
}
function renderValueTable(){
  const filtered=players.filter(p=>(fullRoster || (p.percentiles && p.weightedMinutes>=minuteFloor))&&(flagFilter==='All flags'||p.flag===flagFilter)&&(positionFilter==='All positions'||role[p.pos]===positionFilter)&&contains(p,query))
    .sort((a,b)=>Number(a.gap==null)-Number(b.gap==null) || (flagFilter==='Overvalued'?a.gap-b.gap:b.gap-a.gap) || a.name.localeCompare(b.name));
  $('valCount').textContent=filtered.length;
  const rows=filtered.slice(valPage*pageSize(),(valPage+1)*pageSize()).map(p=>'<tr><td><div class="leader">'+playerAvatar(p)+'<div><span class="pname">'+escapeText(p.name)+'</span><span class="sub">'+clubLabel(p.club)+'</span></div></div></td><td><span class="role">'+p.pos+'</span></td><td>'+ageText(p)+'</td><td>'+sampleSummary(p)+'</td><td>'+money(p.value)+'</td><td>'+money(p.estimate)+'</td><td>'+gapText(p.gap)+'</td><td class="'+(p.flag==='Undervalued'?'green':p.flag==='Overvalued'?'pink':'')+'">'+p.flag+'</td><td><button class="row-btn" data-detail="'+p.id+'">Details</button></td></tr>').join('');
  $('valRows').innerHTML=table(['Player','Position','Age','Minutes / sample','Market value','Model value','Difference','Flag','Profile'],rows,true)+(rows?'':'<p class="empty">No players match this search and filter combination.</p>')+pagination(valPage,filtered.length);
  setPagination(true);
  bindDetails($('valRows'),'Value estimator');
}
function renderValuation(){
  const cohort=fullRoster?players:players.filter(p=>p.percentiles && p.weightedMinutes>=minuteFloor);
  const cards=[['Players in sample',cohort.length,''],['Flagged undervalued',cohort.filter(p=>p.flag==='Undervalued').length,'green'],['Flagged overvalued',cohort.filter(p=>p.flag==='Overvalued').length,'pink']];
  content.innerHTML='<div class="value-grid">'+cards.map(([label,v,cls])=>'<div class="value-card panel"><small>'+label+'</small><strong class="'+cls+'">'+v+'</strong></div>').join('')+'</div><section class="results"><div class="result-head"><div class="result-title"><h2>Player valuations</h2><span class="count" id="valCount"></span></div><div class="controls"><input class="search lookup" id="query" aria-label="Search player or club" placeholder="Search player or club">'+namedPicker('pos','Position',['All positions',...Object.values(role)],positionFilter)+namedPicker('flag','Valuation flag',['All flags','Undervalued','Overvalued','Within range','Unrated'],flagFilter)+'</div></div><div class="scout-filters">'+minutesControl()+'<label class="toggle-label"><input type="checkbox" id="fullRoster" '+(fullRoster?'checked':'')+'>Include full roster</label></div><div id="valRows"></div></section>';
  bindMinutes(renderValuation);
  $('fullRoster').onchange=e=>{fullRoster=e.target.checked;valPage=0;renderValuation();};
  $('query').value=query;$('query').oninput=e=>{query=e.target.value;valPage=0;renderValueTable();};
  $('pos').onchange=e=>{positionFilter=e.target.value;valPage=0;renderValueTable();};
  $('flag').onchange=e=>{flagFilter=e.target.value;valPage=0;renderValueTable();};renderValueTable();
}
function styleMethod() {
  const share=key=>styles?.tests[key]?Math.round(styles.tests[key].top5*100)+'%':'—';
  return '<h3>Style match</h3><p>Every player in the five leagues has a profile of 37 actions and shares from each match, such as line-breaking passes, duels and touches in the box, plus where they line up. A match counts half after about six months, so recent games matter most. Last season fills in small samples. Each league’s own averages are removed first.</p>'+
    '<p>The comparison was learned from players seen in two separate sets of matches. Actions that stay the same for one player count more, and actions that always move together count once. 90% is typical for one player compared with their own earlier matches, and 25% for two random players in the position.</p>'+
    '<p>Tested on players it had not learned from, it found the same player among the five closest of all five leagues '+share('sameClub')+' of the time a season later, and '+share('newClub')+' after a change of club. Confidence follows the less seen player: '+share('sample300')+' within a season from 300 weighted minutes, '+share('sample600')+' from 600 and '+share('sample900')+' from 900. Goalkeepers are harder to tell apart, at '+share('keepers')+'.</p>'+
    '<h3>Level</h3><p>Level is a place among everyone in the same position across the five leagues, from average match ratings. It allows for the strength of each league, measured from '+(styles?.movers ?? '—')+' players who changed league. Ratings say little about a goalkeeper’s next season, so goalkeepers have no level.</p>'+
    '<p>Match data cannot show runs without the ball, sprint speed or how a player fits a coach’s plan.</p>';
}
$('methods').onclick=()=>{
  const errors=players.filter(p=>p.gap!=null).map(p=>Math.abs(p.gap)/p.value).sort((a,b)=>a-b);
  const median=errors[Math.floor(errors.length/2)];
  const sources=atHome()?'FPL supplies league totals and fantasy assists. <a href="https://github.com/olbauday/FPL-Core-Insights">FPL Core Insights</a> supplies match events. Rates use minutes from the same provider as the action.':
    '<a href="https://www.fotmob.com/leagues/'+league.fotmob+'">FotMob</a> supplies squads, injuries and every match statistic. Players who left during the season keep their totals.';
  const values=seasonConfig.valuesUrl?'<a href="'+escapeText(seasonConfig.valuesUrl.split('/resolve/')[0])+'">Transfermarkt export</a> from '+clubDate(seasonConfig.valuesDate):'';
  const records=atHome()?'Market values and contracts come from dated Transfermarkt records linked by player and club in <a href="https://github.com/oladeeayo/pl-catalogue">pl-catalogue</a>. '+(values?'Values also use a '+values+'. ':'')+'Details show the value date or observation date. The <a href="'+escapeText(seasonConfig.registerUrl)+'">official squad register</a> includes senior, under-21 and scholar registrations. ':
    (values?'Market values come from a '+values+', matched by name and date of birth. ':'')+'Contract dates come from FotMob. ';
  openDialog('Scouting methodology','<h3>Season and coverage</h3><p>'+players.length+' players from all '+league.clubs+' '+escapeText(league.name)+' clubs in '+seasonConfig.label+', including players with zero minutes and unavailable players. Match data through '+snapshotDate+'. Rankings use current minutes plus half of last season’s same-position '+escapeText(league.name)+' minutes. A current appearance and complete current rates are required. '+sources+' A dash indicates an unavailable figure.</p>'+
  '<h3>Sample size and stability</h3><p>Current minutes count twice as much as '+seasonConfig.previousLabel+' minutes. A 600-minute player with 1,500 comparable minutes last year has 1,350 weighted minutes. Low sample means fewer than 600 weighted minutes, moderate means 600–1,199, and larger means 1,200 or more. These badges describe exposure. The 900-minute slider default can be lowered to 300.</p>'+
  '<p>Each pooled action rate is shrunk toward the current position’s minutes-weighted mean. Prior strength was fitted per action from odd and even '+seasonConfig.previousLabel+' gameweeks. Passing uses less shrinkage than goals and assists. The radar and value model use adjusted rates. Details show both observed and adjusted rates.</p>'+
  '<p>Across '+Object.values(stability.matched).reduce((a,b)=>a+b,0)+' returning players, median next-season correlations at 300, 600, 900 and 1,200 minutes were '+Object.values(stability.medianR).map(v=>v.toFixed(2)).join(', ')+'. The stability pick is the lowest tested threshold within 0.03 of the best result.</p>'+
  styleMethod()+
  '<h3>Roles and contracts</h3><p>Three k-means clusters per position are named from their characteristic actions. '+records+'Unavailable values and dates are excluded from filters that require them.</p>'+
  '<h3>Market value estimates</h3><p>Each position has a ridge regression on log market value using age, age squared, log minutes and per-90 performance. Each estimate is fitted with the player held out. The median absolute percentage error across the season is '+(median==null?'unavailable':Math.round(median*100)+'%')+'.</p>'+
  '<h3>Reading the flags</h3><p>A model estimate at least 20% above the market value flags a player as undervalued. An estimate at least 20% below flags them as overvalued. Contracts, injuries and negotiating conditions can affect an actual transfer fee.</p>'+
  '<details><summary>Stadium photography credits</summary><p>Photos are resized, cropped and shaded for display. Each image retains its linked license.</p><ul>' +
  teamThemes.filter(club => club.credit).map(({ground,name,credit}) => '<li><a href="'+escapeText(credit.source)+'">'+escapeText(ground)+'</a> ('+escapeText(name)+') · '+escapeText(credit.author)+' · <a href="'+escapeText(credit.licenseUrl)+'">'+escapeText(credit.license)+'</a></li>').join('') +
  '<li><a href="https://commons.wikimedia.org/wiki/File:Oldtrafford_1.jpg">Old Trafford panorama</a> · Pure-football · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a></li><li><a href="https://commons.wikimedia.org/wiki/File:Old_Trafford_inside_20060726_1.jpg">Old Trafford interior</a> · André Zahn · <a href="https://creativecommons.org/licenses/by-sa/2.0/de/">CC BY-SA 2.0 DE</a></li></ul></details>');
};
let registerQuery = '', registerClub = 'All clubs', registerGroup = 'All registrations', registerPage = 0;
function renderRegister() {
  const profiles = new Map(players.map(p=>[p.id,p]));
  const clubs = [...new Set(registry.map(r=>r.club))].sort();
  content.innerHTML = '<section class="results"><div class="result-head"><div class="result-title"><h2>'+(atHome()?'Registered players':'Squad players')+'</h2><span class="count" id="regCount"></span></div><div class="controls"><input class="search lookup" id="regQuery" aria-label="Search registered players" placeholder="Search player or club">'+namedPicker('regClub','Club',['All clubs',...clubs],registerClub)+namedPicker('regGroup',atHome()?'Squad list':'Position',atHome()?['All registrations','Senior','Under-21']:['All positions',...Object.values(role)],registerGroup)+'</div></div><div id="regRows"></div></section>';
  $('regQuery').value=registerQuery;
  function rows() {
    const filtered = registry.filter(r=>(registerClub==='All clubs'||r.club===registerClub) &&
      (registerGroup.startsWith('All ')||r.group===registerGroup) && contains(r,registerQuery));
    const size=20, start=registerPage*size;
    $('regCount').textContent=filtered.length;
    const records=filtered.slice(start,start+size).map(r=>'<tr><td><strong>'+escapeText(r.name)+'</strong></td><td>'+clubLabel(r.club)+'</td><td>'+r.group+(r.loan?' · Loan':'')+(r.number!=null?' · #'+escapeText(r.number):'')+'</td><td>'+sampleSummary(profiles.get(r.player))+'</td><td>'+(r.player?'<button class="row-btn" data-detail="'+r.player+'">Details</button>':'—')+'</td></tr>').join('');
    $('regRows').innerHTML=table([atHome()?'Registered name':'Player','Club',atHome()?'Squad list':'Position','Minutes / sample','Scouting profile'],records,true)+'<div class="list-foot"><span>'+(filtered.length?(start+1)+'–'+Math.min(start+size,filtered.length)+' of '+filtered.length:'No registrations found')+'</span><div><button class="more" id="regPrev">Previous</button><button class="more" id="regNext">Next</button></div></div>';
    $('regPrev').disabled=registerPage===0;
    $('regNext').disabled=start+size>=filtered.length;
    $('regPrev').onclick=()=>{registerPage--;rows();};
    $('regNext').onclick=()=>{registerPage++;rows();};
    bindDetails($('regRows'),atHome()?'Squad register':'Squad lists');
  }
  $('regQuery').oninput=e=>{registerQuery=e.target.value;registerPage=0;rows();};
  $('regClub').onchange=e=>{registerClub=e.target.value;registerPage=0;rows();};
  $('regGroup').onchange=e=>{registerGroup=e.target.value;registerPage=0;rows();};
  rows();
}
let idealPosition = 'MF', idealPage = 0;
let idealAgeLimit = null, idealBudget = null;
const idealTargets = Object.fromEntries(Object.entries(metrics).map(([pos, names]) => [pos, names.map(() => 50)]));

function renderIdealResults() {
  const targets = idealTargets[idealPosition];
  const ranked = players.filter(p => p.pos === idealPosition && p.status !== 'u' && p.percentiles && p.weightedMinutes >= minuteFloor
      && (idealAgeLimit === null || (Number.isFinite(p.age) && p.age < idealAgeLimit))
      && (idealBudget === null || (Number.isFinite(p.value) && p.value < idealBudget)))
    .map(p => ({p, fit: idealFit(p.percentiles, targets)}))
    .sort((a, b) => b.fit - a.fit || b.p.weightedMinutes - a.p.weightedMinutes || a.p.name.localeCompare(b.p.name));
  const size = 8;
  idealPage = Math.min(idealPage, Math.max(0, Math.ceil(ranked.length / size) - 1));
  const start = idealPage * size;
  const count=$('idealCount'), host=$('idealRows');
  if (count.textContent!==String(ranked.length)) count.textContent=ranked.length;
  // Retain portraits, focus and unchanged rows when the slider changes a score.
  let list=host.querySelector('.ideal-list');
  if (!list || host.dataset.total!==String(ranked.length) || host.dataset.page!==String(idealPage)) {
    host.dataset.total=ranked.length;
    host.dataset.page=idealPage;
    host.innerHTML=(ranked.length?'<ol class="ideal-list" start="'+(start+1)+'"></ol>':
      '<p class="empty">No players meet these filters. Try a higher age or budget limit, fewer minimum minutes, or another position.</p>')+
      pagination(idealPage,ranked.length,size);
    $('prev').onclick=()=>{idealPage--;renderIdealResults();};
    $('next').onclick=()=>{idealPage++;renderIdealResults();};
    list=host.querySelector('.ideal-list');
  }
  if (!list) return;
  const rows=new Map(Array.from(list.children,li=>[li.dataset.player,li]));
  ranked.slice(start,start+size).forEach(({p,fit},i)=>{
    let li=rows.get(p.id);
    if (!li) {
      li=document.createElement('li');
      li.className='ideal-match';
      li.dataset.player=p.id;
      li.innerHTML='<span class="rank"></span><div><button class="ideal-name" data-fit-player="'+p.id+'">'+
        playerAvatar(p)+'<span>'+escapeText(p.name)+'</span></button><span class="sub">'+clubLabel(p.club)+' · Age '+
        ageText(p)+' · '+money(p.value)+'</span>'+sampleSummary(p)+'</div><strong class="ideal-score"></strong>';
    }
    rows.delete(p.id);
    const rank=String(start+i+1),score=fit.toFixed(1)+'%';
    if (li.firstElementChild.textContent!==rank) li.firstElementChild.textContent=rank;
    if (li.lastElementChild.textContent!==score) li.lastElementChild.textContent=score;
    if (list.children[i]!==li) list.insertBefore(li,list.children[i] || null);
    li.querySelector('button').onclick=()=>{
      const comparison = metrics[idealPosition].map((name, i) => '<tr><td>' + name + '</td><td>' + targets[i] +
        '</td><td>' + (100 * p.percentiles[i]).toFixed(1) + '</td></tr>').join('');
      const chart = percentileRadar(metrics[p.pos], [
        {...p, color:'#b7a2f8'},
        {name:'Your target', percentiles:targets.map(value => value / 100), color:'var(--accent)', dashed:true}
      ], p.name + ' compared with your target profile on a 0–100 percentile scale');
      openDialog(p.name, '<p>' + clubLabel(p.club) + ' · ' + fit.toFixed(1) + '% fit</p>' +
        '<figure class="ideal-radar">' + chart + '<figcaption><span>Your target</span><span>' + escapeText(p.name) + '</span></figcaption></figure>' +
        table(['Attribute', 'Target percentile', 'Player percentile'], comparison), p);
    };
  });
  for (const li of rows.values()) li.remove();
}

function renderIdeal() {
  const targets = idealTargets[idealPosition];
  const sliders = metrics[idealPosition].map((name, i) => `<div class="ideal-attribute">
    <label for="ideal-stat-${i}">${name}</label><output for="ideal-stat-${i}">${targets[i]}</output>
    <input type="range" id="ideal-stat-${i}" data-stat="${i}" min="0" max="100" value="${targets[i]}">
  </div>`).join('');
  content.innerHTML = `<div class="ideal-layout">
    <section class="panel"><div class="panel-head"><h2 class="section-name">${icon('profile')}Target profile</h2>
    ${picker('idealPosition','Position',Object.entries(role),idealPosition)}</div>
    <div class="ideal-controls"><p>Set each per-90 attribute to a percentile within this position. 50 is typical.${idealPosition === 'GK' ? ' Set goals conceded low to target keepers who concede fewer.' : ''}</p>
    ${sliders}<button class="small-btn" id="idealReset">Reset to 50</button></div>
    <div class="scout-filters">
    <label>Age under<input id="idealAgeLimit" type="number" min="1" step="1" inputmode="numeric" placeholder="Any age" value="${idealAgeLimit ?? ''}"></label>
    <label>Budget under (€m)<input id="idealBudget" type="number" min="0" step="any" inputmode="decimal" placeholder="Any budget" value="${idealBudget ?? ''}"></label>
    ${minutesControl()}</div></section>
    <section class="panel"><div class="panel-head"><h2 class="section-name">Closest matches <span class="count" id="idealCount"></span></h2></div>
    <p class="ideal-help">Fit starts at 100% and falls by one point per percentile point of average difference. Select a player to compare attributes.</p>
    <div id="idealRows"></div></section></div>`;
  $('idealPosition').onchange = e => { idealPosition = e.target.value; idealPage = 0; renderIdeal(); $('idealPosition').focus(); };
  // Many touch events can arrive before one frame. Render just the latest profile.
  const host=$('idealRows');
  let frame=0;
  function scheduleRanking() {
    if (frame) return;
    frame=requestAnimationFrame(()=>{
      frame=0;
      if (host.isConnected) renderIdealResults();
    });
  }
  function updateLimits() {
    const age = $('idealAgeLimit'), budget = $('idealBudget');
    if (!age.reportValidity() || !budget.reportValidity()) return;
    idealAgeLimit = age.value === '' ? null : age.valueAsNumber;
    idealBudget = budget.value === '' ? null : budget.valueAsNumber;
    idealPage = 0;
    scheduleRanking();
  }
  $('idealAgeLimit').oninput = updateLimits;
  $('idealBudget').oninput = updateLimits;
  content.querySelectorAll('[data-stat]').forEach(input => {
    input.oninput = () => {
      targets[Number(input.dataset.stat)] = Number(input.value);
      input.parentElement.querySelector('output').value = input.value;
      idealPage = 0;
      scheduleRanking();
    };
  });
  $('idealReset').onclick = () => { targets.fill(50); idealPage = 0; renderIdeal(); $('idealReset').focus(); };
  bindMinutes(() => { idealPage = 0; renderIdeal(); });
  renderIdealResults();
}

let renderedView=null, linkTapped=false;
const pageOrder=['#fixtures','#clubs','#table','#transfers','#similarity','#ideal','#valuation','#register'];
function render(){
  const view=currentView(), tapped=linkTapped;
  linkTapped=false;
  const draw=()=>everyLeague && view!=='#fixtures' && league!==chosenLeague?setLeague(chosenLeague.id):drawPage(view);
  if (!renderedView || renderedView===view) return draw();
  turnPage(()=>{
    draw();
    if (tapped) window.scrollTo(0,0);
  },pageOrder.indexOf(view)-pageOrder.indexOf(renderedView) || 1,tapped);
}
// A new tab opens at its top. Tapping the open tab again goes back up. The browser's back button keeps its own place.
document.addEventListener('click',event=>{
  const link=event.target.closest?.('a[href^="#"]');
  if (!link) return;
  const view=link.getAttribute('href'), other=view!==currentView();
  if (other) linkTapped=true;
  else window.scrollTo({top:0,behavior:canMove()?'smooth':'auto'});
  if (event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  // Draw within the tap itself. The browser's own hashchange event arrives a frame or more later.
  event.preventDefault();
  if (!other) return;
  history.pushState(null,'',view);
  render();
});
function openSquad(code) {
  selectedClub=code;
  selectedMatch='';
  linkTapped=true;
  if (embedded) embeddedView='#clubs';
  else history.pushState(null,'','#clubs');
  render();
}
document.addEventListener('click',event=>{
  const row=event.target.closest?.('tr[data-squad]');
  if (row) openSquad(Number(row.dataset.squad));
});
function drawPage(view){
  if (view!=='#fixtures') stopSoundTest();
  const register = view === '#register', value = isValue(), clubs = view === '#clubs';
  $('heading').textContent=clubs?'Current squads':register?atHome()?'Squad register':'Squad lists':value?'Transfer value estimator':'Player similarity finder';
  $('subtitle').textContent=clubs?'Explore each club’s recent starting lineups, squad and injury news.':register?atHome()?'Senior players, under-21s and scholars on the published summer registration lists.':'Every player in each '+league.name+' squad.':value?'Search the full season roster and compare recorded market values with available estimates.':'Find players with the same playing style, from what they do on the pitch.';
  const standings = view === '#table';
  const fixtures = view === '#fixtures';
  if (fixtures) {
    $('heading').textContent='Fixtures';
    $('subtitle').textContent=everyLeague?'Every match in Europe’s top five leagues.':'Follow live '+league.name+' matches and see who plays next.';
  }
  const ideal = view === '#ideal';
  if (ideal) {
    $('heading').textContent = 'Find your ideal player';
    $('subtitle').textContent = 'Choose a position and shape a profile to find the closest '+league.name+' players.';
  }
  const transfers = view === '#transfers';
  if (transfers) {
    $('heading').textContent='Transfers';
    $('subtitle').textContent='Rumours with sources, and done deals.';
  }
  // The phone layout groups the scouting tools and styles each page's stage.
  document.documentElement.dataset.view=view.slice(1);
  for (const link of $('scoutSwitch').children) link.setAttribute('aria-current',link.getAttribute('href')===view?'page':'false');
  $('tableNav').setAttribute('aria-current',standings?'page':'false');
  $('fixturesNav').setAttribute('aria-current',fixtures?'page':'false');
  $('idealNav').setAttribute('aria-current',ideal?'page':'false');
  $('simNav').setAttribute('aria-current',!register && !value && !clubs && !standings && !ideal && !fixtures && !transfers?'page':'false');
  $('transfersNav').setAttribute('aria-current',transfers?'page':'false');
  $('clubsNav').setAttribute('aria-current',clubs?'page':'false');
  $('valNav').setAttribute('aria-current',value?'page':'false');
  $('registerNav').setAttribute('aria-current',register?'page':'false');
  if(fixtures) renderFixtures();
  else if(transfers) renderTransfers();
  else if(!players.length && !clubs && !standings)content.innerHTML=skeleton(view==='#similarity'?'finder':'people','Loading '+escapeText(league.name)+' players…');
  else if(ideal)renderIdeal();else if(standings)renderTablePage();else if(clubs)renderClubs();else if(register)renderRegister();else if(value)renderValuation();else renderSimilarity();
  if (everyLeague && renderedView!==view) {
    paintLeague();
    if (!fixtures && clubFeed) showLiveCount(scoredSchedule().filter(f=>f.started && !isFinal(f)).length);
  }
  renderedView=view;
}
window.addEventListener('hashchange',render);render();watchLoading();watchScroll();tellWidgets();

const cacheKey = 'touchline-season-'+seasonConfig.key+'-v1';
// Decide eligibility once per gesture. A scroll that reaches the top must never dismiss the dialog.
function enablePullToClose(dialog,allowDismiss=true) {
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)');
  let pull=null, motion=null;
  function reset() {
    if (pull?.refresh && !pull.refresh.disabled) scoreRefreshState(pull.refresh,'idle','Refresh score');
    pull=null;
    motion?.cancel();
    motion=null;
    dialog.style.transform='';
    dialog.classList.remove('swipe-away');
  }
  function settle(dismiss) {
    if (pull?.refresh) {
      const button=pull.refresh;
      reset();
      if (dismiss) refreshMatchScore(button);
      return;
    }
    const distance=pull?.distance || 0;
    pull=null;
    if (!distance || reduced.matches || !dialog.animate) {
      reset();
      if (dismiss) dialog.close();
      return;
    }
    if (dismiss) dialog.classList.add('swipe-away');
    motion=dialog.animate([
      {transform:dialog.style.transform},
      {transform:dismiss?'translateY(100dvh)':'translateY(0)'}
    ],{duration:dismiss?205:165,easing:dismiss?'cubic-bezier(.32,0,.65,1)':'cubic-bezier(.2,.8,.25,1)',fill:'forwards'});
    motion.onfinish=()=>{
      reset();
      if (dismiss && dialog.open) dialog.close();
    };
  }
  const atTop=()=>dialog.scrollTop<=0 &&
    !Array.from(dialog.querySelectorAll('.pick-list, #themeClubs, .scroll')).some(list=>list.scrollTop>0);
  dialog.addEventListener('close',reset);
  dialog.addEventListener('touchstart',event=>{
    if (pull) settle(false);
    if (motion || dialog.classList.contains('closing') || event.touches.length!==1 || !atTop() ||
        event.target.closest('input, textarea, select, [contenteditable]')) return;
    const {clientX:x,clientY:y}=event.touches[0];
    const box=dialog.getBoundingClientRect();
    if (x<box.left || x>box.right || y<box.top || y>box.bottom) return;
    // On a live match the body refreshes. The Android title bar still dismisses.
    const refresh=event.target.closest('.match-detail') && dialog.querySelector('.score-refresh:not([hidden])');
    if (refresh?.disabled || (!refresh && !allowDismiss)) return;
    pull={x,y,refresh,distance:0,dragging:false,threshold:refresh?72:Math.min(100,Math.max(64,box.height*.14))};
  },{passive:true});
  dialog.addEventListener('touchmove',event=>{
    if (!pull) return;
    if (event.touches.length!==1 || !event.cancelable) return settle(false);
    const dx=event.touches[0].clientX-pull.x, dy=event.touches[0].clientY-pull.y;
    if (!pull.dragging) {
      if (Math.max(Math.abs(dx),Math.abs(dy))<5) return;
      if (dy<=Math.abs(dx)*1.4 || !atTop()) {pull=null;return;}
      pull.dragging=true;
    }
    event.preventDefault();
    pull.distance=Math.max(0,dy);
    if (pull.refresh) {
      const ready=pull.distance>=pull.threshold,phase=ready?'ready':'pull';
      if (pull.refresh.dataset.phase!==phase)
        scoreRefreshState(pull.refresh,phase,ready?'Release to refresh':'Pull to refresh');
      if (!reduced.matches) pull.refresh.style.setProperty('--turn',Math.min(1,pull.distance/pull.threshold)*270+'deg');
      return;
    }
    if (!reduced.matches) dialog.style.transform='translateY('+pull.distance*.8+'px)';
  },{passive:false});
  dialog.addEventListener('touchend',event=>{
    if (!pull?.dragging) {pull=null;return;}
    // Avoid triggering the tapped control or changing horizontal fixture tabs after a pull.
    event.preventDefault();
    event.stopPropagation();
    settle(pull.distance>=pull.threshold && atTop());
  },{capture:true,passive:false});
  dialog.addEventListener('touchcancel',()=>{if (pull) settle(false);});
}
if (android) document.querySelectorAll('dialog').forEach(dialog=>enablePullToClose(dialog));
else enablePullToClose($('dialog'),false);

function displayPlayers() {
  players = livePlayers.size ? modelPlayers.map(p=>livePlayers.has(p.id)?{...p,...livePlayers.get(p.id)}:p) : modelPlayers;
  reference = players.find(p=>p.id===reference?.id) || firstReference();
  setFlags();
  updateCoverage();
  const view = currentView();
  if (!['#clubs','#table','#fixtures','#transfers'].includes(view)) {
    const focused = document.activeElement;
    const cursor = focused?.selectionStart;
    render();
    const input = focused?.id && $(focused.id);
    if (input && input!==focused) {
      input.focus({preventScroll:true});
      if (cursor!=null && input.setSelectionRange) input.setSelectionRange(cursor,cursor);
    }
  }
  if (view==='#table') drawLeaders();
  if (view==='#transfers') drawTransfers();
  paintPlayer();
}

function refreshTotals(finals, roster, week, fetchReports=true) {
  if (finals.length < modelMatches || finals.length < latestMatches) return;
  latestMatches = finals.length;
  if (!atHome()) {
    // These leagues publish new player totals with the next data update.
    updateCoverage();
    if (latestMatches>modelMatches) checkSeason();
    return;
  }
  if (latestMatches === modelMatches) return;
  const updates = playerUpdates(modelPlayers,finals,clubFeed.fplTeams,roster,week);
  let changed = false;
  for (const [id,values] of updates) {
    if (JSON.stringify(livePlayers.get(id))===JSON.stringify(values)) continue;
    livePlayers.set(id,values);
    changed = true;
  }
  if (changed) displayPlayers();
  else updateCoverage();
  checkSeason();
  if (fetchReports) {
    const before = matchReports.size, version = published;
    loadReports(finals,clubFeed.fplTeams,modelPlayers).then(()=>{
      if (before!==matchReports.size && version===published && latestMatches===finals.length)
        refreshTotals(finals,roster,week,false);
    });
  }
}

function applySnapshot(data) {
  if (data?.schema !== 1 || data.season !== seasonConfig.label || (data.league || homeLeague.id)!==league.id ||
      !(Date.parse(data.published) > (Date.parse(published) || 0)) ||
      !Array.isArray(data.players) || !data.players.length || !Array.isArray(data.registry) || !data.registry.length) return false;
  const validPlayer = p => p && /^\d+$/.test(p.id) && typeof p.name === 'string' && typeof p.club === 'string' &&
    Number.isInteger(p.minutes) && Number.isInteger(p.clubCode) && typeof p.asof === 'string' && p.asof >= snapshotDate &&
    Object.hasOwn(metrics,p.pos) && Array.isArray(p.stats) && p.stats.length === metrics[p.pos].length &&
    p.stats.every(v=>v===null || Number.isFinite(v)) && (p.value===null || Number.isFinite(p.value)) &&
    (p.estimate===null || Number.isFinite(p.estimate)) && (!p.contract || /^\d{4}-\d{2}-\d{2}$/.test(p.contract)) &&
    (p.percentiles===null || Array.isArray(p.percentiles) && p.percentiles.length===p.stats.length && p.percentiles.every(Number.isFinite));
  if (!data.stability || ![300,600,900,1200].includes(data.stability.default) || !data.players.every(p=>Number.isFinite(p.weightedMinutes) && Number.isFinite(p.previousMinutes) && typeof p.confidence==='string' && (!p.percentiles || Array.isArray(p.profileRates) && p.profileRates.length===p.stats?.length && p.profileRates.every(Number.isFinite)))) return false;
  if (!data.players.every(validPlayer) || !data.registry.every(r=>r && typeof r.name==='string' &&
      typeof r.club==='string' && (atHome()?['Senior','Under-21']:Object.values(role)).includes(r.group) && (r.player===null || /^\d+$/.test(r.player)))) return false;
  const count = data.players.reduce((n,p)=>n+p.starts,0)/22;
  if (!Number.isInteger(count) || count<modelMatches ||
      !data.players.every(p=>Number.isInteger(p.clubMatches) && p.clubMatches>=0 && p.clubMatches<=league.rounds)) return false;
  modelPlayers = data.players;
  modelMatches = count;
  latestMatches = Math.max(latestMatches,count);
  if (count>=latestMatches) livePlayers.clear();
  else for (const p of modelPlayers) {
    const live = livePlayers.get(p.id);
    if (live && p.minutes>=live.minutes) livePlayers.delete(p.id);
  }
  registry = data.registry;
  published = data.published;
  stability = data.stability;
  detailKeys = data.detailKeys || [];
  snapshotDate = modelPlayers[0].asof;
  clubCodes = new Map(modelPlayers.map(p=>[p.club,p.clubCode]));
  clubLabels.clear();
  displayPlayers();
  return true;
}

if (android && atHome()) {
  try { applySnapshot(JSON.parse(localStorage.getItem(cacheKey))); } catch { /* Use the bundled season. */ }
}
let lastCheck = 0;
// Players and past meetings for a league outside England. The app holds a copy and the newest is checked next.
async function openLeagueData() {
  const source=league;
  const read=file=>fetch(leagueFeed(file,source).bundled).then(r=>r.ok?r.json():null).catch(()=>null);
  const [season,history]=await Promise.all([read('season-v1.json'),read('h2h.json')]);
  if (source!==league) return;
  if (season) applySnapshot(season);
  if (history) {
    Object.assign(leagueHistory,history.pairs);
    leagueSince=history.since;
    if (openPreview) paintPreview();
  }
  lastCheck=0;
  checkSeason();
}

// Swap every league-specific list in place. Bells, followed clubs and live scores carry on across leagues.
const openedLeagues=new Map();
function setLeague(id) {
  const next=leagueOf(id);
  if (next===league) return;
  // A match picked from All leagues borrows its league while that page stays on screen.
  if (onAllLeagues()) swapLeague(next);
  else turnPage(()=>swapLeague(next));
}
function swapLeague(next) {
  for (const dialog of document.querySelectorAll('dialog[open]')) dialog.close();
  openedLeagues.set(league.id,{clubs:clubFeed,season:{schema:1,season:seasonConfig.label,league:league.id,
    players:modelPlayers,registry,published,stability,detailKeys}});
  league=next;
  const listed=onAllLeagues();
  if (!listed) {
    chosenLeague=league;
    try { localStorage.setItem(leagueKey,league.id); } catch { /* This session only. */ }
  }
  const saved=openedLeagues.get(league.id);

  clubFeed=null; liveForm=new Map(); liveStandings=null; clubsFailed=false; selectedClub=3; selectedMatch='';
  scoreReads.clear();
  resultsRequest=0; resultsChecked=0; fixtureRequestStarted=0; clubsChecked=0;
  clearTimeout(resultsTimer); resultsTimer=null;
  fixtureList=null; fixtureChecked=0; fixtureValidUntil=0; fixtureClub=0; fixtureRound=0; fixtureLimit=12;
  fixtureHistory=false; fixtureScreen=null; fixtureMarkup=null; homeDrawn=null; clubStories={code:0,list:[]}; stageMarkup=''; stageMatch=null; fixtureWaiting=true;
  setTimeout(()=>{
    if (league===next) fixtureWaiting=false;
    if (onFixturePage() && !fixtureChecked) drawSchedule();
  },20000);
  if (!listed) $('liveCount').hidden=true;
  $('nextMatch').replaceChildren();
  document.documentElement.removeAttribute('data-stage');

  players=modelPlayers=[]; registry=[]; published=undefined; snapshotDate=''; detailKeys=[];
  modelMatches=latestMatches=0; livePlayers=new Map(); reference=undefined; selectedId=null;
  simPage=valPage=idealPage=registerPage=0; query=registerQuery='';
  transferLimit=transferPage(); transferClub=0;
  leaderClub='All clubs'; registerClub='All clubs'; registerGroup=atHome()?'All registrations':'All positions';
  clubCodes=new Map(); clubLabels.clear();

  paintLeague();
  const season=saved?.season.players.length?saved.season:atHome()?bundledSnapshot:null;
  if (season) applySnapshot({schema:1,season:seasonConfig.label,league:league.id,...season});
  updateCoverage();
  render();
  Promise.resolve(saved?.clubs?acceptClubs(saved.clubs):loadClubs()).then(()=>{
    if (league!==next) return;
    if (pendingFixture) showPendingFixture(Date.now());
    checkResults(true);
    refreshClubFeed(true);
    if (atHome()) {lastCheck=0;checkSeason();} else openLeagueData();
  });
  if (!listed) window.scrollTo(0,0);
}
async function checkSeason() {
  if (document.hidden || Date.now()-lastCheck < (latestMatches>modelMatches?60000:5*60*1000)) return;
  lastCheck = Date.now();
  const source = league;
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), 15000);
  try {
    const response = await fetch(leagueFeed('season-v1.json').remote, {cache:'no-cache', credentials:'omit', signal:controller.signal});
    if (!response.ok) return;
    const raw = await response.text();
    if (source===league && applySnapshot(JSON.parse(raw)) && android && atHome()) localStorage.setItem(cacheKey,raw);
  } catch { /* Network and storage failures leave the current dashboard usable. */ }
  finally { clearTimeout(timer); }
}
if (atHome()) checkSeason(); // Other leagues check once their saved copy is open.
document.addEventListener('visibilitychange',checkSeason);
window.addEventListener('online',()=>{lastCheck=0;checkSeason();});
setInterval(checkSeason,5*60*1000);
// The bundled data is enough to open. Live scores and newer data arrive afterwards.
Promise.allSettled([startClubUpdates(),atHome()?null:openLeagueData()]).then(()=>{
  window.closeLaunch?.();
  warmUp();
});
