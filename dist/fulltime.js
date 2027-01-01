// Shared web and Android updates. Always work from a fixed snapshot, never add a game twice.
function isFinal(f) {
  return f?.finished === true || (f?.finished_provisional === true && f.started === true && f.minutes === 90);
}

function finalTable(finals, feed, official) {
  const base = feed.standings;
  const byCode = new Map(base.rows.map(r=>[r.code, {
    code:r.code, played:0, won:0, drawn:0, lost:0, goalsFor:0, goalsAgainst:0,
    points:r.points - 3*r.won - r.drawn // retain league adjustments until official positions arrive
  }]));
  let matchweek = 0;
  for (const f of finals) {
    matchweek = Math.max(matchweek,f.event || 0);
    const home = byCode.get(feed.fplTeams[f.team_h]), away = byCode.get(feed.fplTeams[f.team_a]);
    for (const [team,gf,ga] of [[home,f.team_h_score,f.team_a_score],[away,f.team_a_score,f.team_h_score]]) {
      team.played++;
      team.goalsFor+=gf;
      team.goalsAgainst+=ga;
      team[gf>ga?'won':gf<ga?'lost':'drawn']++;
      team.points+=gf>ga?3:gf===ga?1:0;
    }
  }
  if (!atHome()) matchweek = roundReached(finals);
  const matches = r=>r && ['played','won','drawn','lost','goalsFor','goalsAgainst'].every(k=>byCode.get(r.code)?.[k]===r[k]);
  const entries = official?.tables?.[0]?.entries;
  if (official?.season?.id===seasonConfig.id && official.competition?.id==='8' && official.live===false &&
      Number.isInteger(official.matchweek) && Array.isArray(entries) && entries.length===byCode.size) {
    const rows = entries.map(e=>({...e?.overall,code:Number(e?.team?.id)}));
    if (new Set(rows.map(r=>r.code)).size===byCode.size && rows.every(r=>byCode.has(r.code) && matches(r) &&
        Number.isInteger(r.points) && Number.isInteger(r.position) && r.position>=1 && r.position<=byCode.size)) {
      return {matchweek:official.matchweek,rows:rows.sort((a,b)=>a.position-b.position),verified:new Date().toISOString()};
    }
  }
  if (base.rows.every(matches)) return base;
  if (base.rows.some(r=>r.played>byCode.get(r.code).played)) return null;
  const names = new Map(feed.clubs.map(c=>[c.code,c.name]));
  const rows = [...byCode.values()].sort((a,b)=>b.points-a.points ||
    (b.goalsFor-b.goalsAgainst)-(a.goalsFor-a.goalsAgainst) || b.goalsFor-a.goalsFor ||
    names.get(a.code).localeCompare(names.get(b.code)));
  rows.forEach((r,i)=>r.position=i+1);
  return {rows,matchweek,provisional:true,verified:new Date().toISOString()};
}

// Replay just the completed results at the selected final whistle. A rearranged
// fixture can have a lower matchweek number than games played before it.
function historicalTable(feed,fixtures,game,whistle) {
  const games=new Map();
  for (const f of [...(feed.completed || []),...fixtures]) {
    const home=feed.fplTeams[f.team_h],away=feed.fplTeams[f.team_a];
    if (!isFinal(f) || !Number.isSafeInteger(f.code) || !home || !away || home===away ||
        !Number.isFinite(Date.parse(f.kickoff_time)) ||
        ![f.team_h_score,f.team_a_score].every(n=>Number.isInteger(n) && n>=0 && n<100)) continue;
    games.set(String(f.code),f);
  }
  const match=games.get(String(game.id));
  if (!match || feed.fplTeams[match.team_h]!==game.home || feed.fplTeams[match.team_a]!==game.away) return null;
  const start=Date.parse(match.kickoff_time),end=whistle(match);
  const results=[];
  let approximate=!Number.isFinite(end);
  for (const f of games.values()) {
    const kickoff=Date.parse(f.kickoff_time);
    // A later kickoff that could not have finished by the cutoff needs no lookup.
    if (kickoff+6*3600000<=(end || start)) results.push(f);
    else if (kickoff+90*60000<=(end || start+6*3600000)) {
      const time=f===match?end:whistle(f);
      if (!Number.isFinite(time)) approximate=true;
      if (time<=end) results.push(f);
    }
  }
  // Until the timeline is published, explicitly label the kickoff-group fallback.
  const finals=approximate?[...games.values()].filter(f=>Date.parse(f.kickoff_time)<=start):results;
  // Start at zero so today's points, deductions and games cannot leak backwards.
  const rows=feed.clubs.map(({code})=>({code,played:0,won:0,drawn:0,points:0}));
  const table=finalTable(finals,{...feed,standings:{rows}});
  return {rows:table.rows,matchweek:match.event || table.matchweek,
    history:{time:approximate?start:end,approximate,count:finals.length}};
}

// Build a display-only table from the current scores. Never write partial
// results into the official standings, player totals or last-five form.
function projectedTable(feed,fixtures) {
  const games=new Map();
  for (const f of fixtures) {
    const home=feed.fplTeams[f.team_h],away=feed.fplTeams[f.team_a];
    if (!Number.isSafeInteger(f.code) || !home || !away || home===away ||
        ![f.team_h_score,f.team_a_score].every(n=>Number.isInteger(n) && n>=0 && n<100)) continue;
    if (isFinal(f) || (f.started===true && !isFinal(games.get(f.code)))) games.set(f.code,f);
  }
  const all=[...games.values()],finals=all.filter(isFinal),playing=all.filter(f=>!isFinal(f));
  // A full-time pulse can arrive before the next league standings response.
  const settled=finalTable(finals,feed);
  if (!settled || !playing.length) return settled || feed.standings;
  const current=finalTable(all,{...feed,standings:settled});
  const ranks=new Map(settled.rows.map(r=>[r.code,r.position]));
  const scores=new Map();
  for (const f of playing) {
    const h=feed.fplTeams[f.team_h],a=feed.fplTeams[f.team_a];
    scores.set(h,{gf:f.team_h_score,ga:f.team_a_score,opponent:a});
    scores.set(a,{gf:f.team_a_score,ga:f.team_h_score,opponent:h});
  }
  return {...current,liveCount:playing.length,rows:current.rows.map(row=>({
    ...row,change:ranks.get(row.code)-row.position,score:scores.get(row.code)
  }))};
}

// Season totals in the feed under their FPL names. Zeros are left out.
const totalKeys = ['expected_goals','expected_assists','clean_sheets','saves','tackles','recoveries'];
const liveActions = {
  GK:['saves','goals_conceded','clean_sheets'],
  DF:['tackles',null,null,null,'recoveries'],
  MF:[null,null,'expected_assists',null,'tackles','recoveries'],
  FW:['goals_scored','assists','expected_goals']
};

const reportActions = {
  GK:[null,null,null,'gk_accurate_passes','gk_accurate_long_balls'],
  DF:[null,'interceptions','clearances','blocks',null,'accurate_passes'],
  MF:['accurate_passes','chances_created',null,'interceptions'],
  // The reports have no dribbles. Keep the published rate until the next refresh.
  FW:[null,null,null,'shots_on_target','chances_created',null]
};
const matchReports = new Map(), lastReportCheck = new Map();

function numericRows(text, limit) {
  // The source columns used here contain only identifiers, dates and numbers.
  // Ignore trailing descriptive columns, which can contain commas.
  const [heading,...lines] = text.trim().split(/\r?\n/);
  const columns = heading.split(',').slice(0,limit);
  return lines.map(line=>{
    const values = line.split(',',limit);
    if (values.length!==columns.length || values.some(v=>v.includes('"'))) throw new Error('Unexpected columns');
    return Object.fromEntries(columns.map((key,i)=>[key,values[i]]));
  });
}

function indexReports(games,codes,fixturesText,statsText) {
  const fixtures = numericRows(fixturesText,10), rows = numericRows(statsText,45);
  for (const f of games) {
    const match = fixtures.find(r=>r.finished==='True' && Number(r.gameweek)===f.event &&
      Number(r.home_team)===codes[f.team_h] && Number(r.away_team)===codes[f.team_a] &&
      r.kickoff_time.slice(0,10)===f.kickoff_time.slice(0,10) && r.home_score && r.away_score &&
      Number(r.home_score)===f.team_h_score && Number(r.away_score)===f.team_a_score);
    if (!match?.match_id?.startsWith(seasonConfig.matchPrefix)) continue;
    const records = rows.filter(r=>r.match_id===match.match_id);
    const minutes = records.reduce((total,r)=>total+Number(r.minutes_played),0);
    if (!(minutes>=1600 && minutes<=1980) || new Set(records.map(r=>r.player_id)).size!==records.length) continue;
    matchReports.set(f.code,new Map(records.map(r=>[r.player_id,r])));
  }
}

async function loadReports(finals,codes,base) {
  const played = new Map(base.map(p=>[p.clubCode,p.clubMatches]));
  const pending = new Map();
  for (const f of [...finals].sort((a,b)=>a.kickoff_time.localeCompare(b.kickoff_time))) {
    const club = codes[f.team_h];
    played.set(club,played.get(club)-1);
    const away = codes[f.team_a];
    played.set(away,played.get(away)-1);
    if (played.get(club)>=0 || matchReports.has(f.code) || !Number.isInteger(f.event)) continue;
    if (!pending.has(f.event)) pending.set(f.event,[]);
    pending.get(f.event).push(f);
  }
  await Promise.all([...pending].map(async ([week,games])=>{
    const key = games.map(f=>f.code).join();
    if (Date.now()-(lastReportCheck.get(key)||0)<60000) return;
    lastReportCheck.set(key,Date.now());
    const root = seasonConfig.matchesUrl+'/By%20Tournament/Premier%20League/GW'+week+'/';
    async function csv(name) {
      const response = await fetch(root+name+'.csv',{credentials:'omit',cache:'no-cache',signal:AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error('Report not ready');
      return response.text();
    }
    try {
      const files = await Promise.all([csv('fixtures'),csv('playermatchstats')]);
      indexReports(games,codes,...files);
    } catch { /* Retry independently of full-time totals. */ }
  }));
}

function advancedRates(p,stats,minutes,games) {
  if (!games.every(f=>matchReports.has(f.code))) return false;
  const rows = games.map(f=>matchReports.get(f.code).get(p.id)).filter(r=>Number(r?.minutes_played)>0);
  const exposure = p.reportMinutes + rows.reduce((n,r)=>n+Number(r.minutes_played),0);
  if (!exposure || Math.abs(exposure-minutes)>Math.max(10,minutes*.05)) return false;
  for (const [i,key] of reportActions[p.pos].entries()) {
    if (!key) continue;
    if (p.reportMinutes && p.stats[i]==null) return false;
    const old = Math.round((p.stats[i] || 0)*p.reportMinutes/90);
    const value = rows.reduce((n,r)=>n+Number(r[key]),old);
    if (!Number.isFinite(value) || value<0) return false;
    stats[i] = Math.round(value*90000/exposure)/1000;
  }
  return true;
}

function playerUpdates(base, finals, codes, roster, week) {
  const groups = new Map(), updates = new Map();
  for (const p of base) {
    if (!groups.has(p.clubCode)) groups.set(p.clubCode,[]);
    groups.get(p.clubCode).push(p);
  }
  const index = data=>new Map((Array.isArray(data?.elements)?data.elements:[]).map(p=>[String(p.id),p]));
  const totals = index(roster), weekly = index(week);
  const counts = ['minutes','starts','goals_scored','assists'];
  const valid = s=>s && counts.every(k=>Number.isSafeInteger(s[k]) && s[k]>=0);
  for (const [code,group] of groups) {
    const games = finals.filter(f=>codes[f.team_h]===code || codes[f.team_a]===code)
      .sort((a,b)=>b.kickoff_time.localeCompare(a.kickoff_time));
    const missing = games.length-group[0].clubMatches;
    if (!(missing>0)) continue;
    const last = games[0];
    const candidates = group.map(p=>[p,totals.get(p.id)]).filter(([p,s])=>valid(s) &&
      String(s.code)===p.kit && codes[s.team]===code && s.minutes>=p.minutes && s.starts>=p.starts);
    const sum = (pairs,k)=>pairs.reduce((n,[p,s])=>n+s[k]-p[k],0);
    const ready = candidates.length===group.length && sum(candidates,'starts')===11*missing &&
      sum(candidates,'minutes')>=800*missing && sum(candidates,'minutes')<=990*missing;
    let pairs = candidates;
    if (!ready) {
      // Event totals can precede the season roster. Reject aggregated double gameweeks.
      if (missing!==1 || !last.id) continue;
      pairs = [];
      for (const p of group) {
        const row = weekly.get(p.id);
        if (row?.explain?.length!==1 || row.explain[0].fixture!==last.id || !valid(row.stats)) continue;
        pairs.push([p,row.stats]);
      }
      const minutes = pairs.reduce((n,[,s])=>n+s.minutes,0);
      if (pairs.reduce((n,[,s])=>n+s.starts,0)!==11 || minutes<800 || minutes>990) continue;
    }
    for (const [p,s] of pairs) {
      const add = (prev,value)=>ready?value:prev+value;
      const minutes = add(p.minutes,s.minutes);
      if (!minutes) continue;
      const stats = p.stats.slice();
      liveActions[p.pos].forEach((key,i)=>{
        if (!key || s[key]==null || !Number.isFinite(Number(s[key])) || Number(s[key])<0) return;
        const total = add((p.stats[i] || 0)*p.minutes/90,Number(s[key]));
        stats[i] = Math.round(total*90000/minutes)/1000;
      });
      const totals = p.totals && Object.fromEntries(totalKeys.map(key=>{
        const before = p.totals[key] || 0, value = s[key]==null?NaN:Number(s[key]);
        return [key,value>=0?Math.round(add(before,value)*100)/100:before];
      }));
      const advanced = advancedRates(p,stats,minutes,games.slice(0,missing));
      const weightedMinutes = minutes+p.previousMinutes/2;
      const confidence = !p.percentiles?'Unrated':weightedMinutes<600?'Low sample':weightedMinutes<1200?'Moderate sample':'Larger sample';
      updates.set(p.id,{minutes,weightedMinutes,confidence,advanced,starts:add(p.starts,s.starts),
        goals:add(p.goals,s.goals_scored),assists:add(p.assists,s.assists),...(totals && {totals}),stats,liveDate:last.kickoff_time.slice(0,10)});
    }
  }
  return updates;
}
