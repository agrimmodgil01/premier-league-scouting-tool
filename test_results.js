// Run with node --test test_results.js. Uses the same result logic as both clients.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/dist/fulltime.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/fixtures.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/match-centre.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8'),context);
const feed = {fplTeams:{1:54,2:94},clubs:[{code:54},{code:94}]};
test('a bell persists per fixture, forwards one notification and stops on disable',()=>{
  const saved=new Map(),out=[];
  const fixture={code:2645337,team_h:1,team_a:2,kickoff_time:new Date().toISOString()};
  const app=vm.createContext({
    clubFeed:{...feed,clubs:[{code:54,name:'Fulham'},{code:94,name:'Brentford'}]},
    fixtureList:[fixture],openGame:null,players:[],onFixturePage:()=>false,isFinal:context.isFinal,
    window:{TouchlineAlerts:{postMessage:s=>out.push(JSON.parse(s))}},
    navigator:{onLine:false},document:{querySelectorAll:()=>[],addEventListener:()=>{}},
    localStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)}
  });
  vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),app);
  app.announce=()=>{};
  app.toggleBell('2645337');
  const timeline=[{eventType:'GOAL',teamId:'94',minutes:7,isoTimestampUtc:new Date().toISOString()}];
  for(const id of ['2645338','2645337','2645337']) app.handleIncidents(id,{timeline,scores:[0,1]});
  assert.equal(JSON.parse([...saved.values()][0]).length,1);
  app.toggleBell('2645337');
  app.handleIncidents('2645337',{timeline:[{...timeline[0],eventType:'RED_CARD'}]});
  assert.deepEqual(out.map(e=>e.type),['watch','event','off']);
  assert.equal(out[1].body,'Fulham 0–1 Brentford');
  assert.equal(JSON.parse([...saved.values()][0]).length,0);
});
test('match alerts only fire once and skip events from before opting in',()=>{
  const now=Date.now();
  const events=['FIRST_HALF_START','GOAL','RED_CARD','FIRST_HALF_END','SECOND_HALF_START',
    'PENALTY_AWARDED','PENALTY_SCORED','PENALTY_SAVED','PENALTY_MISSED','SECOND_HALF_END'].map(
    (eventType,i)=>({eventType,minutes:i,isoTimestampUtc:new Date(now-10000+i*1000).toISOString()}));
  const watch={since:now-11000,seen:[]};
  assert.equal(context.newIncidents(watch,events,now).length,events.length);
  assert.equal(context.newIncidents(watch,events,now).length,0);
  assert.equal(context.newIncidents({since:now-1500,seen:[]},events,now)[0].label,'Full time');
  assert.equal(context.newIncidents({since:now,seen:[]},events,now).length,0);
  const varEvent={eventType:'VAR_GOAL_DISALLOWED',teamId:'9',minutes:30,playerId:'8',isoTimestampUtc:new Date(now-3000).toISOString()};
  assert.equal(context.newIncidents(watch,[varEvent,{...varEvent,minutes:31,eventType:'GOAL_DISALLOWED',
    isoTimestampUtc:new Date(now-2000).toISOString()}],now).length,1);
});

test('clock follows half start timestamps, pauses at half time and does not invent scores',()=>{
  const now=Date.now();
  const source={period:'SecondHalf',checked:now,scores:[0,3],minute:55,
    timeline:[{eventType:'SECOND_HALF_START',isoTimestampUtc:new Date(now-600000).toISOString()}]};
  vm.runInContext('scoreFeeds',context).set('2645337',source);
  assert.equal(context.liveLabel({id:'2645337'},now),'Live · 55:00');
  assert.equal(context.liveLabel({id:'2645337'},now+1000),'Live · 55:01');
  source.period='HalfTime';
  assert.equal(context.liveLabel({id:'2645337'},now+1000),'Half time');
  assert.equal(context.applyLatestScores([{code:2645337}])[0].team_a_score,3);
  const final={code:2645337,finished:true,team_a_score:4};
  assert.equal(context.applyLatestScores([final])[0].team_a_score,4);
  const rows=[{teamId:'7',stats:{totalScoringAtt:9}},{teamId:'9',stats:{totalScoringAtt:4}}];
  assert.equal(context.statsForGame(rows,9,7).Shots.join(),'4,9');
  assert.equal(context.statsForGame(rows,8,7),null);
});
test('the season archive covers every round and retains old scores in date order',()=>{
  const data = require('./dist/clubs-v1.json');
  const all=[...data.completed,...data.upcoming];
  const results=context.splitFixtures(all, data.fplTeams, Date.now()).finished;
  assert.equal(all.length,380);
  assert.equal(results.length,data.completed.length);
  assert.ok(results.every((g,i)=>!i || g.time<=results[i-1].time));
  assert.equal(new Set(all.map(f=>data.matchSources[f.code])).size,380);
  for (const f of all) assert.match(data.matchSources[f.code],/^\d{7}$/);
  for (const game of results) {
    const report=data.matchReports[game.id];
    if (!report) continue; // Newly finished games can precede their detailed report.
    assert.equal(report.source,data.matchSources[game.id]);
    assert.equal(report.scores.join(),game.scores.join());
    for(const sheet of [report.home,report.away]) assert.equal(sheet.rows.flat().length,11);
  }
});

test('live reports show actual ratings, stoppage time, substitutions, cards and stats',()=>{
  const starters=Array.from({length:11},(_,id)=>({id,name:'Player '+id,performance:{rating:7.3}}));
  const sub={id:11,name:'Sub',performance:{rating:6.5}};
  const header={status:{started:true,utcTime:'2026-12-13T14:00:00Z'},teams:[{score:1},{score:0}]};
  const lineup={lineupType:'standard',homeTeam:{starters,subs:[sub],formation:'4-3-3'}};
  const events=[{type:'Substitution',time:53,swap:[sub,starters[1]]},{type:'Card',card:'Yellow',time:68},
    {type:'Goal',nameStr:'Sub',time:90,overloadTime:3,assistStr:'assist by Player 3'}];
  const stats={Periods:{All:{stats:[{stats:[{key:'total_shots',stats:[7,4]}]}]}}};
  const page={general:{matchId:1234567,leagueId:47},header,content:{lineup,stats,matchFacts:{events:{events}}}};
  const parse=()=>context.reportFromPage(page,'1234567',{date:'2026-12-13',live:true});
  const r=parse();
  assert.equal(r.home.rows.flat().find(p=>p.name==='Player 1').subOff,'53');
  assert.equal(r.home.bench[0].subOn,'53');
  assert.equal(r.home.bench[0].rating,6.5);
  assert.equal(r.home.rows[0][0].rating,7.3);
  assert.equal(r.events[1].kind,'Yellow card');
  assert.equal(r.events[2].time,'90+3');
  assert.match(r.events[2].detail,/assist by Player 3/);
  assert.equal(r.stats.Shots.join(),'7,4');
  lineup.lineupType='predicted';
  assert.equal(parse().home,null);
  header.status.started=false;
  assert.equal(parse(),null);
  header.status.started=true;
  page.general.matchId=7654321;
  assert.equal(parse(),null);
});

test('official backup requires the right team and all eleven starters',()=>{
  const team={teamId:'54',players:Array.from({length:20},(_,id)=>({id,knownName:String(id)})),
    formation:{formation:'4-4-2',lineup:[[0],[1,2,3,4],[5,6,7,8],[9,10]]}};
  assert.equal(context.leagueSheet(team,94),null);
  assert.equal(context.leagueSheet(team,54).bench.length,9);
  team.formation.lineup[0]=[1];
  assert.equal(context.leagueSheet(team,54),null);
});
test('scheduled, in-play, stale clocks and full time use official status',()=>{
  const now=Date.parse('2026-12-13T14:20:00Z');
  const game={code:71,event:15,team_h:1,team_a:2,kickoff_time:'2026-12-13T14:00:00Z',started:false};
  const split=()=>context.splitFixtures([game],feed.fplTeams,now);
  assert.equal(split().upcoming.length,1);
  assert.equal(split().live.length,0);
  Object.assign(game,{started:true,minutes:20,team_h_score:0,team_a_score:0});
  assert.equal(split().upcoming.length,0);
  assert.equal(split().live[0].scores.join(), '0,0');
  Object.assign(game,{minutes:90,team_a_score:2});
  assert.equal(split().live[0].scores.join(), '0,2');
  game.finished_provisional=true;
  assert.equal(split().live.length,0);
  assert.equal(split().finished[0].scores.join(), '0,2');
});

test('fixtures support club, week, missing kickoffs and unpublished scores',()=>{
  const now=Date.parse('2026-12-13T14:20:00Z');
  const tbc={code:72,event:16,team_h:1,team_a:2,kickoff_time:null,started:false};
  const early={...tbc,code:73,kickoff_time:'2026-12-20T14:00:00Z'};
  const games=[tbc,early,{...early,code:74,started:true,event:15,team_h_score:null,team_a_score:null}];
  const selection=context.splitFixtures(games,feed.fplTeams,now,94,16);
  assert.equal(selection.upcoming.map(m=>m.id).join(),'73,72');
  assert.equal(selection.live.length,0);
  assert.equal(context.splitFixtures(games,feed.fplTeams,now,54).live[0].scores,null);
  assert.equal(context.splitFixtures(games,feed.fplTeams,now,3).upcoming.length,0);
});
test('advanced actions use the matching full-time report and its own minutes',()=>{
  const game = {event:15,code:1234567,team_h:1,team_a:2,team_h_score:0,team_a_score:1,kickoff_time:'2026-12-12T15:00:00Z'};
  const fixtures = 'gameweek,kickoff_time,home_team,home_score,away_score,away_team,finished,match_id\n'+
    '15,2026-12-12,54,0,1,94,True,26-27-prem-test';
  const stats = 'player_id,match_id,minutes_played,shots_on_target,chances_created,successful_dribbles\n'+
    Array.from({length:22},(_,i)=>i+',26-27-prem-test,90,2,3,1').join('\n');
  const p = {id:'0',pos:'FW',reportMinutes:90,stats:[0,0,0,0,1,1]};
  const rates = p.stats.slice();
  context.indexReports([game],feed.fplTeams,fixtures,stats);
  assert.equal(context.advancedRates(p,rates,180,[game]),true);
  assert.deepEqual(rates,[0,0,0,1,2,1]);
  assert.equal(context.advancedRates(p,rates,180,[{...game,code:1234568}]),false);
});
test('provisional standings keep deductions, then adopt the official table',()=>{
  const initial = code=>({code,played:0,won:0,drawn:0,lost:0,goalsFor:0,goalsAgainst:0,points:code===94?-1:0});
  const clubs = {...feed,standings:{rows:[initial(54),initial(94)]}};
  const finals = [{team_h:1,team_a:2,team_h_score:1,team_a_score:3,event:1}];
  const table = context.finalTable(finals,clubs,null);
  assert.equal(table.provisional,true);
  assert.equal(table.rows[0].code,94);
  assert.equal(table.rows[0].points,2);
  const entries = table.rows.map(r=>({team:{id:r.code},overall:{...r,points:r.won*3}}));
  const official = {season:{id:'2026'},competition:{id:'8'},live:false,matchweek:1,tables:[{entries}]};
  assert.equal(context.finalTable(finals,clubs,official).rows[0].points,3);
  official.live=true;
  assert.equal(context.finalTable(finals,clubs,official).provisional,true);
});

test('only the completed teams update and repeated polling never adds the same minutes twice',()=>{
  const base = Array.from({length:22},(_,i)=>({id:String(i),kit:String(100+i),clubCode:i<11?54:94,
    starts:0,goals:0,assists:0,minutes:0,previousMinutes:0,clubMatches:0,pos:'FW',stats:[null,null,null,null,null,null]}));
  const rows = base.map((p,i)=>({id:i,code:Number(p.kit),team:i<11?1:2,minutes:90,starts:1,goals_scored:i===0?1:0,assists:0}));
  const finals = [{team_h:1,team_a:3,id:1,kickoff_time:'2026-12-12T15:00:00Z'}];
  const week = {elements:rows.map(s=>({id:s.id,stats:s,explain:[{fixture:s.team}]}))};
  for (const [totals,live] of [[{elements:rows},null],[null,week]]) {
    const run = ()=>context.playerUpdates(base,finals,feed.fplTeams,totals,live);
    assert.equal(run().size,11);
    assert.equal(run().get('0').goals,1);
    assert.equal(run().get('0').stats[0],1);
    assert.equal(run().get('0').minutes,90);
    assert.equal(run().has('11'),false);
  }
  week.elements[0].explain.push({fixture:3});
  assert.equal(context.playerUpdates(base,finals,feed.fplTeams,null,week).size,0);
});
const fixtures = Array.from({length:6},(_,i)=>({
  code:100+i, kickoff_time:'2026-12-0'+(i+1)+'T15:00:00Z', team_h:1, team_a:2,
  team_h_score:0, team_a_score:2, started:true, minutes:90, finished:i<5, finished_provisional:false
}));

test('both clubs roll forward only at full time, including corrections',()=>{
  const results = ()=>context.fixtureResults(fixtures,feed);
  assert.equal(results().get(54)[0].id,'104');
  fixtures[5].finished_provisional = true;
  const latest = results();
  for (const code of [54,94]) {
    const games = latest.get(code);
    assert.equal(games.length,5);
    assert.equal(games[0].id,'105');
    assert.equal(games[4].id,'101');
  }
  feed.clubs.forEach(c=>c.form=latest.get(c.code));
  fixtures[5].finished = true;
  fixtures[5].team_a_score = 1;
  assert.equal(results().get(94)[0].scores.join(), '0,1');
  assert.equal(context.fixtureResults(fixtures.slice(0,5),feed), null);
  fixtures[5].team_h_score = null;
  assert.equal(results(), null);
});
