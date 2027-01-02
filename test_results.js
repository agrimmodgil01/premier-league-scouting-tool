// Run with node --test test_results.js. Uses the same result logic as both clients.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
// Every dashboard script expects the season settings, which load first in index.html.
// Sample matches are from 2026 or from today, so their season stays fixed when the real one changes.
const season={...JSON.parse(fs.readFileSync(__dirname+'/dist/season.js','utf8').trim().slice('const seasonConfig = '.length,-1)),
  id:'2026',firstMonth:'2026-08',endMonth:'2099-01',matchPrefix:'26-27-prem-'};
// The Premier League is the league on screen unless a test opens another one.
const leagueHelpers={league:season.leagues[0],homeLeague:season.leagues[0],atHome:()=>true,leagueOf:()=>season.leagues[0],pagedMatches:new Map(),pollScores(){},
  pulseLife:()=>30000,pageQuiet:()=>false,rememberMatches(){},noteNextKickoff(){},setLeague(){},
  onAllLeagues:()=>false,pollAllLeagues(){},onClubHome:()=>false,drawClubSwitch(){},drawClubHome(){}};
const seasonSource='const seasonConfig='+JSON.stringify(season)+';';
// Display helpers from scripts a test may not load. A script that is loaded replaces its own.
const pageHelpers={teamThemes:JSON.parse(fs.readFileSync(__dirname+'/dist/themes.js','utf8').trim().slice('const teamThemes = '.length,-1)),
  lineupPhoto:()=>'',crestImage:()=>'',largeClubLabel:name=>name,groundImage:()=>'',sideSwitch:()=>'',bindSideSwitch(){},stageDialog(){},
  // Movement is drawn after the page is in place, so most tests only need its plain result.
  skeleton:(shape,label='')=>label,turnPage:change=>change(),changeGround:(image,change)=>change(),drawScores:(host,draw)=>draw(),
  drawTable:(host,html)=>{host.innerHTML=html;},drawChart(){},drawBars(){},openWithPhoto(){},closeWithPhoto:()=>false,canMove:()=>false,
  slideIn(){},landPhoto:null,lastChart:'',...leagueHelpers};
pageHelpers.clubLook=code=>pageHelpers.teamThemes.find(t=>t.code===code);
function createContext(values) {
  for (const key of Object.keys(pageHelpers)) values[key]??=pageHelpers[key];
  const scope=vm.createContext(values);
  vm.runInContext(seasonSource,scope);
  return scope;
}
const context = createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/dist/fulltime.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/fixtures.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/h2h.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/preview.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/match-centre.js','utf8'),context);
vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8'),context);
const feed = {fplTeams:{1:54,2:94},clubs:[{code:54},{code:94}]};

test('theme search covers every league and supports common club abbreviations',()=>{
  const scope = createContext({});
  const clubs = vm.runInContext(fs.readFileSync(__dirname+'/dist/themes.js','utf8')+'\nteamThemes',scope);
  const source = fs.readFileSync(__dirname+'/dist/app.js','utf8');
  vm.runInContext(source.match(/^const normalized = .*$/m)[0],scope);
  vm.runInContext(source.slice(source.indexOf('function clubThemeMatches'),source.indexOf('function setupThemePicker')),scope);
  const results = query => Array.from(clubs).filter(club=>scope.clubThemeMatches(club,query)).map(club=>club.name);
  assert.equal(results('  ').length,96);
  assert.deepEqual(results(' Man  UTD '),['Manchester United']);
  assert.deepEqual(results('man city'),['Manchester City']);
  assert.deepEqual(results('Brighton and Hove'),['Brighton & Hove Albion']);
  assert.deepEqual(results('bayern munich'),['Bayern München']);
  assert.deepEqual(results('koln'),['1. FC Köln']);
  assert.deepEqual(results('inter milan'),['Inter']);
  assert.deepEqual(results('psg'),['Paris Saint-Germain']);
  assert.deepEqual(results('no matching club'),[]);
  for (const club of clubs) {
    assert.ok(results(club.name).includes(club.name),club.name);
    const crest = fs.readFileSync(__dirname+'/static/'+club.crest);
    const size=club.league==='premier-league'?320:250; // FotMob's largest crest is smaller for a few clubs.
    assert.ok(crest.readUInt32BE(16)>=size && crest.readUInt32BE(20)>=size,club.name+' crest is too small');
    const list = fs.readFileSync(__dirname+'/static/'+club.crest.replace('team-assets/','team-assets/small/'));
    assert.equal(list.readUInt32BE(16),128,club.name+' needs its list crest from shrink_crests.py');
  }
});

test('all 20 home venues resolve, including league aliases and venue changes',()=>{
  const app=createContext({});
  for (const name of ['themes','preview'])
    vm.runInContext(fs.readFileSync(__dirname+'/dist/'+name+'.js','utf8'),app);
  const clubs=vm.runInContext("teamThemes.filter(t=>t.league==='premier-league')",app);
  assert.equal(clubs.length,20);
  for (const {ground,code} of clubs) {
    const venue=app.stadiumFor(code,ground+', City');
    assert.equal(venue,app.stadiumFor(code,''));
    const [seats,lat,lon]=venue;
    assert.ok(seats>10000 && seats<80000 && lat>50 && lat<56 && lon>-4 && lon<2);
  }
  assert.equal(app.stadiumFor(4,"St. James' Park, Newcastle")[0],52729);
  assert.equal(app.stadiumFor(17,'The City Ground, Nottingham')[0],31212);
  assert.equal(app.stadiumFor(88,'MKM Stadium, Hull')[0],24983);
  assert.equal(app.stadiumFor(88,'Emirates Stadium, London')[0],60704);
  assert.equal(app.stadiumFor(88,'Unlisted neutral ground'),undefined);
});

test('weather is for the kickoff quarter-hour, including nighttime, zero degrees and missing data',()=>{
  const time=Date.parse('2026-12-14T20:15:00Z');
  const data={minutely_15:{time:[time/1000-900,time/1000],temperature_2m:[7,0],weather_code:[61,0],is_day:[1,0]}};
  const value=context.kickoffConditions(data,time);
  assert.equal(value.temp,0);
  assert.equal(value.icon,'moon');
  assert.equal(context.kickoffConditions(data,time-900000).label,'Light rain');
  assert.equal(context.kickoffConditions(data,time+86400000),null);
  data.minutely_15.temperature_2m[1]=null;
  assert.equal(context.kickoffConditions(data,time),null);
  assert.equal(context.forecastWindow(time+15*86400000,time),'');
  assert.ok(context.forecastWindow(time+16*86400000,time));
  assert.ok(context.forecastWindow(NaN,time));
});

test('forecast requests use venue and UTC match day, deduplicate, and ignore superseded responses',async()=>{
  const now=Date.parse('2026-12-14T12:00:00Z'),kickoff=now+8*3600000;
  const calls=[];
  const app=createContext({document:{hidden:false},navigator:{onLine:true},AbortController,
    setTimeout,clearTimeout,fetch:(url,opts)=>new Promise(resolve=>calls.push({url,opts,resolve}))});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/preview.js','utf8'),app);
  app.now=now;
  const preview=vm.runInContext('Date.now=()=>now;openPreview={game:{time:now+8*3600000},tab:0}',app);
  app.paintPreview=()=>{};
  const check=()=>app.forecastFor(preview,app.stadiumFor(88,''));
  check();
  check();
  assert.equal(calls.length,1);
  assert.match(calls[0].url,/latitude=53.746&longitude=-0.368/);
  assert.match(calls[0].url,/start_date=2026-12-14&end_date=2026-12-14/);
  preview.game.time+=86400000;
  check();
  assert.equal(calls[0].opts.signal.aborted,true);
  const respond=async(index,temp)=>{
    calls[index].resolve({ok:true,json:async()=>({minutely_15:{time:[kickoff/1000+index*86400],
      temperature_2m:[temp],weather_code:[3]}})});
    await new Promise(resolve=>setImmediate(resolve));
  };
  await respond(1,5.8);
  await respond(0,18);
  assert.equal(check().temp,6);
  assert.equal(calls.length,2);
  app.now+=16*60000;
  check();
  assert.equal(calls.length,3);
  calls[2].resolve({ok:false});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(check().message,/unavailable/i);
  preview.game.time=NaN;
  assert.match(check().message,/TBC/);
  assert.equal(calls.length,3);
});

test('H2H combines the PL archive and only completed league results, reversing wins for the away side',()=>{
  const fixtures=[
    {code:20,team_h:2,team_a:1,finished:true,team_h_score:0,team_a_score:1,kickoff_time:'2026-09-19T13:00:00Z'},
    {code:21,team_h:1,team_a:2,started:true,team_h_score:0,team_a_score:3,kickoff_time:'2026-12-15T13:00:00Z'},
    {code:22,team_h:1,team_a:3,finished:true,team_h_score:0,team_a_score:1,kickoff_time:'2026-10-01T13:00:00Z'}
  ];
  const games=context.splitFixtures(fixtures,{1:3,2:1,3:8},Date.now());
  const first=context.headToHead(3,1,games.finished),second=context.headToHead(1,3,games.finished);
  assert.equal(first.meetings.length,69);
  assert.equal(first.meetings[0].date,'2026-09-19');
  assert.deepEqual([...first.counts],[23,19,27]);
  assert.deepEqual([...second.counts],[27,19,23]);
  assert.equal(context.headToHead(88,9,[]).meetings.length,0);
});

test('countdown uses absolute kickoff time, including days, reschedules and TBC',()=>{
  const now=Date.parse('2026-12-31T23:59:59.500Z');
  assert.equal(context.kickoffCountdown(now+90061000,now),'1d 01:01:01');
  assert.equal(context.kickoffCountdown(now+500,now),'00:00:01');
  assert.equal(context.kickoffCountdown(now,now),'Kickoff due');
  assert.equal(context.kickoffCountdown(now-1,now),'Kickoff due');
  assert.equal(context.kickoffCountdown(NaN,now),'');
  const clock={},p={game:{time:now+5000}};
  const app=createContext({document:{hidden:false},$:()=>clock,now,p,checkResults(){},clearTimeout(){},
    setTimeout(fn){app.next=fn;return 1;}});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/preview.js','utf8'),app);
  vm.runInContext('openPreview=p;Date.now=()=>now;tickKickoff(p)',app);
  assert.equal(clock.textContent,'00:00:05');
  app.now+=3200;
  app.next();
  assert.equal(clock.textContent,'00:00:02');
  p.game.time+=3600000;
  app.next();
  assert.equal(clock.textContent,'01:00:02');
});

test('predictions use active squads, a single keeper, recent starters and fitness for all 20 clubs',()=>{
  const data=JSON.parse(fs.readFileSync(__dirname+'/dist/clubs-v1.json','utf8'));
  for(const club of data.clubs){
    const sheet=context.predictedSheet(club), xi=sheet.rows.flat();
    assert.equal(new Set(xi.map(p=>p.id)).size,11,club.name);
    assert.equal(sheet.rows.slice(1).map(row=>row.length).join('-'),sheet.formation);
    assert.equal(xi.filter(p=>p.position==='Goalkeeper').length,1);
    assert.equal(xi[0].position,'Goalkeeper');
    assert.ok(xi.every(p=>club.squad.players.some(x=>x.id===p.id)));
    const starter=xi[0];
    club.medical.players=[{id:starter.id,name:'Alternate spelling',status:'Out'}];
    assert.ok(!context.predictedSheet(club).rows.flat().some(p=>p.id===starter.id));
    club.medical.players=[{name:starter.name.split(' ').reverse().join(' '),status:'Out'}];
    assert.ok(!context.predictedSheet(club).rows.flat().some(p=>p.id===starter.id));
  }
});

test('verified XIs replace predictions independently and survive delayed or unrelated responses',()=>{
  const game={id:'1234567',time:Date.now()+1800000,home:3,away:1},p={game,tab:3,lineupRequest:4};
  const feed=JSON.parse(fs.readFileSync(__dirname+'/dist/clubs-v1.json','utf8'));
  p.names=new Map(feed.clubs.map(c=>[c.code,c.name]));
  let html='',delay;
  const app=createContext({p,clubFeed:feed,$:()=>({open:true}),escapeText:String,clearTimeout(){},
    setTimeout(fn,ms){delay=ms;return 1;},lineupPitch:s=>s.rows.flat().map(x=>x.name).join(','),benchList:()=>''});
  for(const file of ['live-alerts','match-centre','preview']) vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),app);
  vm.runInContext('openPreview=p',app);
  app.paintPreview=()=>{html=app.previewLineups(p);};
  app.paintPreview();
  assert.equal(html.match(/Predicted XI</g).length,2);
  const side=teamId=>({teamId,formation:{formation:'4-3-3',lineup:[[1],[2,3,4,5],[6,7,8],[9,10,11]]},
    players:Array.from({length:11},(_,i)=>({id:i+1,knownName:'Confirmed '+teamId+' '+i}))});
  const send=(request,lineups,id=game.id)=>app.receivePreviewLineups({request,id,lineups});
  send(4,{home_team:side(3)},'7654321');
  send(3,{home_team:side(3)});
  assert.ok(!p.official);
  const invalid=side(1);
  invalid.formation.lineup[0]=[2];
  send(4,{home_team:side(3),away_team:invalid});
  assert.equal(delay,10000);
  assert.match(html,/Official XI/);
  assert.match(html,/Predicted XI/);
  p.lineupRequest=5;
  send(5,{home_team:side(1),away_team:side(1)});
  assert.match(html,/Confirmed 3 0/);
  assert.match(html,/Confirmed 1 0/);
  assert.doesNotMatch(html,/Predicted/);
  p.lineupRequest=6;
  send(6,null);
  assert.equal(html.match(/Official XI/g).length,2);
  assert.equal(delay,60000);
});

test('official lineup alerts require both teams, honor mutes and send once per fixture',()=>{
  const fixture={code:2645340,team_h:1,team_a:2,kickoff_time:new Date(Date.now()+600000).toISOString()};
  const game={id:'2645340',time:Date.parse(fixture.kickoff_time),home:54,away:94};
  const messages=[],desktop=[],toasts=[];
  const app=createContext({game,fixture,clubFeed:{...feed,clubs:[{code:54,name:'Home'},{code:94,name:'Away'}]},
    embedded:true,document:{hidden:false},window:{parent:{postMessage:m=>messages.push(m)}}});
  for (const f of ['fulltime','live-alerts','match-centre','preview'])
    vm.runInContext(fs.readFileSync(__dirname+'/dist/'+f+'.js','utf8'),app);
  app.webMatchAlert=(event,...args)=>{assert.equal(event,'LINEUPS');desktop.push(args);};
  app.announce=(...args)=>toasts.push(args);
  const run=code=>vm.runInContext(code,app);
  run("followedClubs.add(54);followedClubs.add(94);subscriptions.set(game.id,makeWatch(fixture,false))");
  const at=Date.now();
  app.pollLineupAlerts([fixture],at);
  assert.deepEqual([...messages[0].ids],[game.id]);
  const sheet=teamId=>({teamId,formation:{formation:'4-3-3',lineup:[[1],[2,3,4,5],[6,7,8],[9,10,11]]},
    players:Array.from({length:11},(_,i)=>({id:i+1,knownName:'Player '+i}))});
  const data={home_team:sheet(54),away_team:sheet(94)};
  app.receiveWatchedSheets(game.id,at,{home_team:data.home_team});
  app.receiveWatchedSheets(game.id,at-1,data);
  assert.equal(desktop.length,0);
  run('mutedGames.add(game.id)');
  app.receiveWatchedSheets(game.id,at,data);
  assert.equal(desktop.length,0);
  run('mutedGames.clear()');
  app.receiveWatchedSheets(game.id,at,data);
  app.receiveWatchedSheets(game.id,at,data);
  app.pollLineupAlerts([fixture],at+15000);
  assert.equal(desktop.length,1);
  assert.equal(messages.length,1);
  assert.equal(desktop[0][3].id,game.id);
  assert.equal(desktop[0][3].lineup,true);
  assert.equal(toasts.length,1);
  assert.equal(run('subscriptions.get(game.id).seen[0]'),'lineups');
  assert.equal(run('publishedSheets.size'),1);
});

function notificationApp(values={}) {
  const app=createContext({window:{},currentView:()=>'',...values});
  for (const file of ['fulltime','live-alerts','fixtures','match-centre','preview','player'])
    vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),app);
  return app;
}

function tableSeason() {
  const clubs=['Alpha','Bravo','Charlie','Delta'].map((name,i)=>({name,code:11*(i+1)}));
  const rows=clubs.map(({code},i)=>({position:i+1,code,won:0,drawn:0,lost:0,played:0,
    goalsFor:0,goalsAgainst:0,points:i===3?-1:0}));
  const upcoming=[1,3].map(team_h=>({code:100+team_h,event:1,team_h,team_a:team_h+1,
    kickoff_time:new Date(Date.now()-60000).toISOString()}));
  return {clubs,standings:{rows,matchweek:1,verified:'2026-08-01'},upcoming,fplTeams:{1:11,2:22,3:33,4:44}};
}

test('simultaneous live results re-rank teams from scratch and settle once, including a points deduction',()=>{
  const data=tableSeason(),original=JSON.stringify(data);
  const [a,b]=data.upcoming.map(f=>({...f,started:true,team_h_score:0,team_a_score:0}));
  b.team_a_score=2;
  const live=context.projectedTable(data,[a,b,b,{...a,code:201,started:false},{...a,code:202,team_h_score:null}]);
  assert.equal(live.liveCount,2);
  assert.deepEqual(Array.from(live.rows,r=>[r.code,r.points,r.change]),[[44,2,3],[11,1,-1],[22,1,-1],[33,0,-1]]);
  assert.equal(live.rows[0].score.opponent,33);
  assert.equal(live.rows[0].goalsFor,2);
  const corrected={...b,team_h_score:3,team_a_score:1};
  const next=context.projectedTable(data,[a,corrected]);
  assert.equal(next.rows[0].code,33);
  assert.equal(next.rows[0].won,1);
  assert.equal(next.rows[3].lost,1);
  const ft={...corrected,finished:true};
  const part=context.projectedTable(data,[a,ft,b]);
  assert.equal(part.liveCount,1);
  assert.ok(part.rows.every(r=>r.played===1 && r.change===0));
  assert.equal(part.rows[0].score,undefined);
  const done=context.projectedTable(data,[ft,{...a,finished:true}]);
  assert.equal(done.liveCount,undefined);
  assert.ok(done.rows.every(r=>r.played===1 && !r.score));
  assert.equal(context.projectedTable({...data,standings:done},[a,b]),done);
  assert.equal(JSON.stringify(data),original);
});

test('the table polls unfollowed games and updates scores, preview highlights and stale indicators',()=>{
  const data=tableSeason(),content={querySelector:()=>null},polled=[];
  const app=notificationApp({data,content,currentView:()=>'#table',document:{hidden:false,querySelectorAll:()=>[]},
    navigator:{onLine:true},tableView:'clubs',$:id=>id==='tableBoard'?content:{},table:(_,rows)=>rows,escapeText:String,clubLabel:String,
    setTimeout(){},clearTimeout(){}});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8')+'\nclubFeed=data;',app);
  app.checkPulse=f=>polled.push(f.code);
  app.pollLive();
  assert.deepEqual(polled,[101,103]);
  const [a,b]=data.upcoming;
  const score=(f,h,v,period='FirstHalf')=>app.acceptPulse(f,{matchId:String(f.code),seasonId:'2026',
    competitionId:'8',homeTeam:{id:data.fplTeams[f.team_h],score:h},awayTeam:{id:data.fplTeams[f.team_a],score:v},period},[]);
  score(a,0,1);
  score(b,0,0,'HalfTime');
  assert.match(content.innerHTML,/2 matches in play/);
  assert.match(content.innerHTML,/W 1–0/);
  assert.match(content.innerHTML,/L 0–1/);
  assert.match(content.innerHTML,/D 0–0/);
  assert.match(content.innerHTML,/Up 1/);
  const preview=app.leagueTableMarkup([11,33],app.displayStandings());
  assert.equal(preview.match(/preview-team/g).length,2);
  assert.match(preview,/Live table/);
  score(a,1,1);
  assert.doesNotMatch(content.innerHTML,/live-result [WL]/);
  app.navigator.onLine=false;
  app.refreshVisibleTable();
  assert.doesNotMatch(content.innerHTML,/Live table/);
  app.navigator.onLine=true;
  vm.runInContext("scoreFeeds.get('103').checked-=31000",app);
  app.refreshVisibleTable();
  assert.match(content.innerHTML,/1 match in play/);
  score(b,0,0,'HalfTime');
  assert.match(content.innerHTML,/2 matches in play/);
  score(a,1,1,'FullTime');
  score(b,0,0,'FullTime');
  assert.doesNotMatch(content.innerHTML,/Live table|rank-move|live-result/);
  assert.match(content.innerHTML,/Provisional/);
});

test('live match Table highlights its clubs and responds to other matches, including after its own final whistle',()=>{
  const data=tableSeason(),names=new Map(data.clubs.map(c=>[c.code,c.name]));
  for (const c of data.clubs) c.matches=[];
  const fixtures=data.upcoming.map(f=>({...f,started:true,team_h_score:0,team_a_score:0}));
  let buttons=[];
  const header={},listeners={},root={addEventListener:(name,fn)=>listeners[name]=fn};
  const elements={dialogTitle:{},matchCredit:{},liveCount:{},dialog:{open:true,style:{setProperty(){}},querySelector:()=>header,
    querySelectorAll:()=>buttons},matchView:{parentElement:root,childNodes:[],addEventListener(){},querySelectorAll:()=>[]}};
  const app=notificationApp({data,fixtures,$:id=>elements[id],navigator:{onLine:true},document:{hidden:false,
    createDocumentFragment:()=>({append(){}})},table:(_,rows)=>rows,clubLabel:String,escapeText:String,
    clearTimeout(){},setTimeout(){},stopCommentary(){},revealPanel(){},
    openDialog:(_,html)=>{
      buttons=Array.from(html.matchAll(/data-match-view="(\w+)"/g),m=>({dataset:{matchView:m[1]},
        setAttribute(k,v){this[k]=v;}}));
    }});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8')+
    '\nclubFeed=data;fixtureList=fixtures;fixtureChecked=Date.now();fixtureValidUntil=fixtureChecked+90000;',app);
  app.latestCommentary=app.pollMatch=()=>{};
  const game=app.splitFixtures(fixtures,data.fplTeams,Date.now()).live[0];
  app.showMatch(game,names);
  assert.deepEqual(buttons.map(b=>b.dataset.matchView),['lineups','events','stats','commentary','table']);
  buttons[4].onclick();
  const panel=elements.matchView;
  assert.equal(buttons[4]['aria-pressed'],'true');
  assert.match(panel.innerHTML,/2 matches in play/);
  assert.match(header.innerHTML,/#1 · 1 pts/);
  elements.dialog.scrollTop=136;
  function pulse(i,h,a,period='SecondHalf'){
    const f=fixtures[i];
    app.acceptPulse(f,{matchId:String(f.code),seasonId:'2026',competitionId:'8',period,
      homeTeam:{id:data.fplTeams[f.team_h],score:h},awayTeam:{id:data.fplTeams[f.team_a],score:a}},[]);
  }
  pulse(1,2,0);
  assert.match(header.innerHTML,/#2 · 1 pts/);
  assert.equal(elements.dialog.scrollTop,136);
  pulse(0,0,1);
  assert.match(header.innerHTML,/#2 · 3 pts/);
  const selected=Array.from(panel.innerHTML.matchAll(/<tr class="preview-team"><td>.*?<\/td><td>(\w+)/g),m=>m[1]);
  assert.deepEqual(selected,['Bravo','Alpha']);
  assert.equal(elements.matchCredit.innerHTML,'');
  pulse(0,0,1,'FullTime');
  assert.match(panel.innerHTML,/1 match in play/);
  pulse(1,2,2,'FullTime');
  assert.doesNotMatch(panel.innerHTML,/Live table/);
  assert.match(header.innerHTML,/#1 · 3 pts/);
  const kickoff=Date.parse(fixtures[0].kickoff_time);
  data.finalWhistles={101:new Date(kickoff+113*60000).toISOString(),103:new Date(kickoff+117*60000).toISOString()};
  app.showMatch({...game,live:false,scores:[0,1]},names);
  assert.equal(buttons.length,5);
  buttons[4].onclick();
  assert.match(panel.innerHTML,/After full time/);
  assert.match(panel.innerHTML,/1 match completed by this final whistle/);
  assert.equal(panel.innerHTML.match(/class="preview-team"/g).length,2);
  assert.doesNotMatch(panel.innerHTML,/Live table|live-result|Provisional|rank-move/);
  assert.match(header.innerHTML,/#1 · 3 pts/);
  assert.match(header.innerHTML,/#4 · 0 pts/);
});

test('historical standings use finish order across simultaneous games, postponed fixtures and score corrections',()=>{
  const data=tableSeason();
  const game={id:'101',home:11,away:22};
  const fixture=(code,event,team_h,team_a,kickoff_time,team_h_score,team_a_score)=>({
    code,event,team_h,team_a,kickoff_time,team_h_score,team_a_score,finished:true});
  const kickoff='2026-12-12T15:00:00Z';
  const a=fixture(101,8,1,2,kickoff,0,0),b=fixture(103,8,3,4,kickoff,2,0);
  const earlier=fixture(105,10,4,1,'2026-12-11T20:00:00Z',2,1);
  const later=fixture(107,6,2,3,'2026-12-13T16:00:00Z',7,0);
  data.completed=[a,b,earlier,later];
  const times={101:Date.parse('2026-12-12T16:54:05.000Z'),103:Date.parse('2026-12-12T16:54:05.300Z')};
  const replay=()=>context.historicalTable(data,[later,b,{...a,team_h_score:3},{...a,code:111,finished:false,started:true}],
    game,f=>times[f.code]);
  const table=replay();
  assert.equal(table.matchweek,8);
  assert.equal(table.history.count,2);
  assert.equal(table.history.approximate,false);
  assert.equal(table.rows.find(r=>r.code===11).goalsFor,4);
  assert.equal(table.rows.find(r=>r.code===44).points,3);
  assert.equal(table.rows.find(r=>r.code===33).played,0);
  assert.equal(table.rows.find(r=>r.code===22).goalsFor,0);
  times[103]=times[101]-1;
  assert.equal(replay().history.count,3);
  delete times[103];
  assert.equal(replay().history.approximate,true);
  assert.equal(context.historicalTable(data,[],{...game,home:44},()=>0),null);
});

test('alert settings cover every incident and silence grouped events without replay',()=>{
  const watch={since:0,seen:[],title:'Home vs Away'},alerts=[];
  const app=notificationApp({players:[],clubFeed:{clubs:[]},watch});
  vm.runInContext("subscriptions.set('2645340',watch)",app);
  assert.equal(vm.runInContext('Object.keys(alertNames).every(type=>alertOptions.some(row=>row.includes(type)))',app),true);
  app.announce=title=>alerts.push(title);
  app.webMatchAlert=()=>{};
  app.readAlertSettings(JSON.stringify({disabled:['GOAL','RED_CARD','PENALTY_AWARDED']}));
  const timeline=['GOAL','OWN_GOAL','PENALTY_SCORED','SECOND_YELLOW_CARD','FIRST_HALF_END'].map(eventType=>
    ({eventType,isoTimestampUtc:new Date().toISOString()}));
  const data={timeline,penalties:{54:{'Penalty awarded':1}}};
  watch.penalties={54:{'Penalty awarded':0}};
  app.handleIncidents('2645340',data);
  app.readAlertSettings('{}');
  app.handleIncidents('2645340',data);
  assert.deepEqual(alerts,['Half time']);
});

test('penalty conceded alerts the other club once across languages, won and VAR records',()=>{
  const id='2645340',at=Date.parse('2026-12-14T20:19:32Z'),alerts=[];
  const watch={6:'Spurs',88:'Hull City',title:'Hull City vs Spurs',since:at-1800000,kickoff:at-1200000,seen:[]};
  const app=notificationApp({watch});
  vm.runInContext("subscriptions.set('2645340',watch)",app);
  app.announce=title=>alerts.push(title);
  app.webMatchAlert=()=>{};
  const lost={type:'penalty lost',team1:'6',timestamp:'2026-12-14 20:19:32'};
  app.checkDecisions(id,watch,[],[lost,lost,lost],at+2000);
  assert.deepEqual(alerts,['Penalty awarded · Hull City']);
  app.checkDecisions(id,watch,[{eventType:'VAR_PENALTY_AWARDED',teamId:88,isoTimestampUtc:new Date(at+8000).toISOString()}],
    [{...lost,type:'penalty won',team1:'88'}],at+10000);
  assert.equal(alerts.length,1);
  app.checkDecisions(id,watch,[],[{type:'penalty won',team1:'6',timestamp:'2026-12-14 20:40:32'}],at+1261000);
  assert.equal(alerts[1],'Penalty awarded · Spurs');
});

test('no late awards from totals, settled decisions, stale commentary or disabled follows',()=>{
  const id='2645340',at=Date.now()-10000,alerts=[];
  const watch={6:'Spurs',88:'Hull City',title:'Hull City vs Spurs',since:at-200000,kickoff:at-200000,seen:[]};
  const app=notificationApp({watch,players:[],clubFeed:{clubs:[]}});
  vm.runInContext("subscriptions.set('2645340',watch)",app);
  app.announce=title=>alerts.push(title);
  app.webMatchAlert=()=>{};
  const award={eventType:'PENALTY_AWARDED',teamId:'88',isoTimestampUtc:new Date(at).toISOString()};
  const lost={type:'penalty lost',team1:'6',timestamp:new Date(at).toISOString().slice(0,19).replace('T',' ')};
  app.handleIncidents(id,{timeline:[],penalties:{88:{'Penalty awarded':1}}});
  app.checkDecisions(id,watch,[],[lost],at+46000);
  app.checkDecisions(id,watch,[],[{...lost,team1:'111'}]);
  app.checkDecisions(id,watch,[],[{...lost,type:'penalty goal'},lost]);
  app.handleIncidents(id,{timeline:[award,{...award,eventType:'PENALTY_SCORED',isoTimestampUtc:new Date(at+3000).toISOString()}]});
  app.checkDecisions(id,watch,[],[lost]);
  app.readAlertSettings('{"disabled":["PENALTY_AWARDED"]}');
  app.checkDecisions(id,watch,[],[{...lost,timestamp:new Date().toISOString().slice(0,19).replace('T',' ')}]);
  assert.ok(alerts.every(t=>!t.includes('Penalty awarded')));
  assert.equal(alerts.length,1);
});

test('commentary poll runs independently, with one request per five seconds',async()=>{
  const id='2645340',now=Date.now(),calls=[],notifications=[];
  const watch={6:'Spurs',88:'Hull City',title:'Hull City vs Spurs',since:now-200000,kickoff:now-200000,seen:[]};
  const app=notificationApp({watch,AbortController,setTimeout,clearTimeout,players:[],clubFeed:{clubs:[]},
    fetch:async url=>{calls.push(url);return {ok:true,json:async()=>({data:[{type:'penalty won',team1:'88',
      timestamp:new Date(now-2000).toISOString().slice(0,19).replace('T',' ')}]})};}});
  vm.runInContext("subscriptions.set('2645340',watch)",app);
  app.announce=title=>notifications.push(title);
  app.webMatchAlert=()=>{};
  for (const offset of [0,1000,4999,5000]) await app.pollPenalties(id,watch,now+offset);
  assert.equal(calls.length,2);
  assert.match(calls[0],/commentary.*timestamp:desc/);
  assert.deepEqual(notifications,['Penalty awarded · Hull City']);
});

const scouting=createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/dist/scouting.js','utf8'),scouting);
const roster=JSON.parse(fs.readFileSync(__dirname+'/dist/season-v1.json','utf8')).players;
const rice=roster.find(p=>p.name==='Declan Rice');

const styleFeed=JSON.parse(fs.readFileSync(__dirname+'/static/leagues/similarity-v1.json','utf8'));
const riceStyle=styleFeed.players.find(p=>p.league==='premier-league' && p.id===rice.id);
const stylePool=styleFeed.pools[riceStyle.pool];

test('similar players are ranked by style within the position, across leagues and for every filter',()=>{
  const ids=rows=>Array.from(rows,r=>r.p.league+r.p.id);
  const find=(filters,reference=riceStyle)=>scouting.findReplacements(styleFeed.players,reference,styleFeed.pools[reference.pool],filters);
  const all=find({onlyCheaper:false});
  assert.ok(all.length>100);
  assert.ok(new Set(Array.from(all,r=>r.p.league)).size===5);
  assert.ok(all.every((r,i)=>!i || all[i-1].score>=r.score));
  assert.ok(all.every(({p,score})=>p.pool===riceStyle.pool && p.fotmob!==riceStyle.fotmob && p.status!=='u' &&
    p.weightedMinutes>=900 && score>=0 && score<=1));
  const brief=find({budget:30,ageLimit:'25',leagueId:'premier-league'});
  assert.ok(brief.every(({p})=>p.age<25 && p.value<30 && p.league==='premier-league'));
  assert.ok(ids(brief).every(id=>ids(all).includes(id)));
  assert.equal(scouting.findReplacements(styleFeed.players,undefined,undefined).length,0);
});

test('a style score is 100% for the same profile, equal both ways and falls with distance',()=>{
  const pool={metrics:[{group:'Passing'},{group:'Defending'}],matrix:[[2,.5],[.5,1]],size:2,power:2};
  const at=(x,y)=>({z:[x,y]}), score=(a,b,focus)=>scouting.styleScores(pool,a,[b],focus)[0];
  assert.equal(score(at(40,10),at(40,10)),1);
  assert.equal(score(at(0,0),at(100,50)),score(at(100,50),at(0,0)));
  assert.ok(score(at(0,0),at(100,0))>score(at(0,0),at(200,0)));
  // One extreme number cannot decide a match on its own.
  assert.equal(score(at(0,0),at(300,0)),score(at(0,0),at(900,0)));
  // Choosing an area makes differences there count more, and others less.
  assert.ok(score(at(0,0),at(100,0),'Passing')<score(at(0,0),at(100,0)));
  assert.ok(score(at(0,0),at(0,100),'Passing')>score(at(0,0),at(0,100)));
});

test('filters are exact at their limits and never pass an unknown age, value, contract or level',()=>{
  const reference={...riceStyle,level:80,style:'A'};
  const base={...reference,fotmob:'candidate',age:24.99,weightedMinutes:1800,value:30,contract:'2027-06-30'};
  const limits={ageLimit:'25',minuteFloor:1800,budget:30,strictBudget:false,contractLimit:'2027-06-30',sameStyle:true,level:'similar',
    leagueId:'premier-league'};
  const found=(changes={},filters=limits)=>scouting.findReplacements([{...base,...changes}],reference,stylePool,filters).length;
  assert.equal(found(),1);
  assert.equal(found({},{...limits,strictBudget:true}),0);
  for (const change of [{age:25},{age:null},{weightedMinutes:1799},{contract:null},{contract:'2027-07-01'},{level:69},{level:null},
      {style:'different'},{pool:'GK'},{fotmob:riceStyle.fotmob},{value:30.1},{value:null},{status:'u'},{league:'laliga'}])
    assert.equal(found(change),0,JSON.stringify(change));
  assert.equal(found({level:70}),1);
  assert.equal(found({level:80},{onlyCheaper:false,level:'better'}),0);
  assert.equal(found({level:81},{onlyCheaper:false,level:'better'}),1);
  const cheaper={onlyCheaper:true};
  assert.equal(found({value:reference.value-1},cheaper),1);
  assert.equal(found({value:reference.value},cheaper),0);
  assert.equal(found({value:null},cheaper),0);
  assert.equal(found({value:null,age:null,contract:null,level:null},{onlyCheaper:false}),1);
});

test('a match is explained by unusual shared actions and the largest differences',()=>{
  const metric=(label,group,extra={})=>({label,group,mean:1,sd:.5,factor:2,root:true,...extra});
  const pool={metrics:[metric('Shots','Finishing'),metric('Goals','Finishing'),metric('Box','Finishing'),metric('Tackles','Defending'),
    metric('Passes','Passing',{hidden:true}),metric('Lost','Carrying',{neutral:true})],areas:['Finishing','Defending']};
  const a={z:[200,150,140,-100,300,200],weightedMinutes:1500}, b={z:[190,140,150,100,300,200],weightedMinutes:700};
  const {alike,different}=scouting.explainMatch(pool,a,b);
  assert.deepEqual(Array.from(alike,r=>r.metric.label),['Shots','Goals']);
  assert.deepEqual(Array.from(different,r=>r.metric.label),['Tackles']);
  assert.equal(scouting.actionRate(pool.metrics[0],100),4.5);
  assert.equal(scouting.matchConfidence(a,b),'Medium');
  assert.equal(scouting.matchConfidence(a,{weightedMinutes:900}),'High');
  assert.equal(scouting.matchConfidence(a,{weightedMinutes:599}),'Low');
  assert.deepEqual(Array.from(scouting.areaPercentiles(pool,[a,b],b)),[.25,.75]);
});

test('valuation flags start at exactly 20% and need both values',()=>{
  for (const [estimate,flag] of [[80,'Overvalued'],[81,'Within range'],[100,'Within range'],[119,'Within range'],[120,'Undervalued']])
    assert.equal(scouting.valuation({value:100,estimate}).flag,flag);
  for (const player of [{value:null,estimate:null},{value:10,estimate:null},{value:null,estimate:10}])
    assert.deepEqual({...scouting.valuation(player)},{gap:null,flag:'Unrated'});
});

test('ideal fit loses one point per percentile point of average difference',()=>{
  assert.equal(scouting.idealFit([.5,.5],[50,50]),100);
  assert.equal(scouting.idealFit([.4,.7],[50,50]),85);
});

const leaders=createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/dist/leaders.js','utf8'),leaders);

test('player leaders share ranks on equal totals and rank within the chosen club and position',()=>{
  const player=(name,club,pos,minutes,goals,saves)=>({name,club,pos,minutes,goals,assists:0,totals:saves?{saves}:{}});
  const list=[player('Busy','A','FW',900,5),player('Quick','B','FW',300,5),player('Top','A','MF',800,9),
    player('None','A','FW',900,0),player('Keeper','B','GK',900,1,40)];
  const view=(...args)=>Array.from(leaders.rankLeaders(list,...args),r=>r.rank+' '+r.p.name);
  assert.deepEqual(view('goals'),['1 Top','2 Quick','2 Busy','4 Keeper']);
  assert.deepEqual(view('goals','A'),['1 Top','2 Busy']);
  assert.deepEqual(view('goals',null,'FW'),['1 Quick','1 Busy']);
  assert.deepEqual(view('saves'),['1 Keeper']);
  // Feeds published before these totals existed still rank goals.
  const old=list.map(({totals,...p})=>p);
  assert.equal(leaders.rankLeaders(old,'goals').length,4);
  assert.equal(leaders.rankLeaders(old,'saves').length,0);
});

test('every leader statistic is published',()=>{
  const keys=vm.runInContext('leaderStats.map(s=>s[0])',leaders);
  for (const key of keys) assert.ok(leaders.rankLeaders(roster,key).length,key);
  assert.ok(roster.every(p=>p.totals && Object.values(p.totals).every(n=>Number.isFinite(n) && n>0)));
});

test('live table updates never replace the player leaders',()=>{
  const board={innerHTML:'leaders',querySelector:()=>null};
  const app=createContext({tableView:'players',$:()=>board,Intl});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8'),app);
  app.renderLeagueTable();
  assert.equal(board.innerHTML,'leaders');
});

const screen=createContext({});
for (const file of ['fulltime','match-centre','preview','leaders','player'])
  vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),screen);

test('player screen stats use league definitions, saved totals first, and survive missing data',()=>{
  const stats={totalShots:45,blockedShots:19,successfulShortPasses:186,successfulLongPasses:5,unsuccessfulLongPasses:1,
    totalPasses:269,goals:11,savesMade:36,goalsConceded:16,aerialDuels:77,aerialDuelsWon:44};
  const value=(pos,tab,label,p,s)=>screen.statGroups(pos)[tab].find(r=>r[0]===label)[1](p,s);
  const p={id:'1',goals:10,totals:{}};
  assert.equal(value('FW','Attack','Shots',p,stats),64);
  assert.equal(value('FW','Attack','Goals',p,stats),10);
  assert.equal(value('FW','Attack','Goals',{id:null},stats),11);
  assert.equal(value('FW','Attack','Aerial duels won',p,stats),'44 / 77');
  assert.equal(value('MF','Passing','Pass accuracy',p,stats),'71%');
  assert.equal(value('GK','Goalkeeping','Shots saved',p,stats),'69%');
  assert.equal(value('GK','Goalkeeping','Shots saved',p,{}),'–');
  assert.equal(value('FW','Attack','Shots',p,undefined),null);
  assert.equal(value('FW','Attack','Goals',p,undefined),10);
  // Every comparison bar must name a real scouting metric for that position.
  const source=fs.readFileSync(__dirname+'/dist/app.js','utf8');
  const metrics=vm.runInNewContext('('+source.match(/const metrics = (\{[\s\S]*?\n\});?/)[1]+')');
  const known=new Set(Object.values(metrics).flat());
  for (const pos of ['GK','DF','MF','FW']) for (const rows of Object.values(screen.statGroups(pos)))
    for (const [label,,metric] of rows) assert.ok(!metric || known.has(metric),label);
});

test('player appearances count starters and substitutes who came on, with goals and results from their side',()=>{
  const sheet=(rows,bench)=>({formation:'1',rows:[rows],bench});
  const me={name:'Ann',opta:'7',fotmob:'70',rating:8}, other={name:'Bob',opta:'8',fotmob:'80',rating:6};
  const report=(home,away,events=[])=>({home,away,events});
  const game=(code,day,h,a)=>({code,kickoff_time:'2026-09-0'+day+'T15:00:00Z',team_h:1,team_a:2,team_h_score:h,team_a_score:a});
  const feed={fplTeams:{1:11,2:22},completed:[game(1,1,2,0),game(2,2,1,3),game(3,3,0,0),game(4,4,1,1)],matchReports:{
    1:report(sheet([me],[]),sheet([other],[]),[{kind:'Goal',home:true,detail:'Ann',time:'5'},{kind:'Goal',home:true,detail:'Ann · Header',time:'9'}]),
    2:report(sheet([other],[]),sheet([other],[{...me,rating:7}]),[{kind:'Substitution',home:false,detail:'Ann on · Cat off',time:'60'}]),
    3:report(sheet([other],[me]),sheet([other],[]))}};
  feed.matchReports[2].away.rows[0].push({name:'Cat',opta:'9'});
  const games=screen.playerAppearances(feed,'7');
  assert.deepEqual(Array.from(games,g=>[g.opponent,g.scores.join('-'),g.starter,g.player.goals]),[[11,'3-1',false,0],[22,'2-0',true,2]]);
  assert.equal(screen.averageRating(games),7.5);
  assert.equal(screen.averageRating([]),null);
  assert.equal(feed.matchReports[1].home.rows[0][0].goals,undefined);
  assert.equal(screen.playerAppearances(null,'7').length,0);
});

test('the match summary describes starters, substitutes and dismissals',()=>{
  const text=screen.matchSummary;
  assert.equal(text({goals:2},true,false),'Full match · 2 goals');
  assert.equal(text({subOff:'83',assists:1},true,false),'Off 83′ · 1 assist');
  assert.equal(text({subOn:'60'},false,true),'On 60′');
  assert.equal(text({},false,false),'Unused substitute');
  assert.equal(text({},true,true),'On the pitch');
  assert.equal(text({card:'Red card'},true,false),'Sent off');
  assert.deepEqual([1,2,3,4,11,12,13,21].map(vm.runInContext('ordinal',screen)),['1st','2nd','3rd','4th','11th','12th','13th','21st']);
});

test('player picker pages through the full squad and searches beyond the visible slice',()=>{
  const source=fs.readFileSync(__dirname+'/dist/app.js','utf8');
  const players=Array.from({length:71},(_,i)=>({id:String(i),name:i===70?'Zúñiga':'Player '+i,club:'Home',pos:'MF'}));
  const ids=[],events={},list={
    set innerHTML(value){ ids.length=0; },
    addEventListener(name,fn){events[name]=fn;},
    insertAdjacentHTML(where,html){ids.push(...Array.from(html.matchAll(/data-pick="([0-9]+)"/g),m=>m[1]));},
    clientHeight:420,scrollHeight:900,scrollTop:0
  };
  const input={value:'',focus(){}};
  const app=createContext({players,role:{MF:'Midfielder'},openDialog(){},$:id=>id==='pickList'?list:input,
    money:()=>'',clubLabel:String,sampleSummary:()=>'',escapeText:String});
  vm.runInContext(source.slice(source.indexOf('const normalized ='),source.indexOf('const contains ='))+
    source.slice(source.indexOf('let pickerSource,'),source.indexOf('function renderValueTable')),app);
  app.pickPlayer();
  assert.equal(ids.length,24);
  input.value='zuniga';input.oninput();
  assert.deepEqual(ids,['70']);
  input.value='';input.oninput();
  events.scroll();events.scroll();events.scroll();
  assert.equal(ids.length,71);
  assert.equal(new Set(ids).size,71);
  app.players=[{...players[0],name:'Zúñiga',id:'101'}];
  input.value='zuniga';input.oninput();
  assert.deepEqual(ids,['101']);
});

test('reusing match tabs never masks new or corrected lineups',()=>{
  const view={panels:new Map()};
  const app=notificationApp({document:{createDocumentFragment:()=>({append(...nodes){this.nodes=nodes;}})}});
  const panel={childNodes:[],set innerHTML(html){this.childNodes=[{html}];},replaceChildren(f){this.childNodes=f.nodes;}};
  function show(tab,html) {
    view.tab=tab;
    app.swapMatchPanel(panel,view,html);
    view.html=html;
    return panel.childNodes[0];
  }
  const predicted=show('xi','predicted');
  show('table','standings');
  assert.equal(show('xi','predicted'),predicted);
  show('table','standings');
  assert.equal(show('xi','official').html,'official');
  assert.equal(show('xi','correction').html,'correction');
  assert.equal(view.panels.size,1);
});

function commentaryTestApp(opts={}) {
  const app=notificationApp({players:[],escapeText:s=>String(s).replaceAll('<','&lt;'),...opts});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/commentary.js','utf8'),app);
  return app;
}

test('commentary selects English by content, formats added time and applies corrections',()=>{
  const app=commentaryTestApp(),state={rows:new Map()};
  const goal={timestamp:'2026-12-14 20:21:04',time:"45'+3'",team1:'88',type:'penalty goal',comment:'Goal! player A scores!'};
  app.mergeCommentary(state,{data:[{...goal,comment:'¡Gol! Jugador.'},goal,null,{...goal,comment:'هدف!'},goal]});
  assert.equal(state.rows.size,1);
  const item=[...state.rows.values()][0];
  assert.equal(item.minute,'45+3′');
  assert.equal(item.body,'Player A scores!');
  assert.match(app.commentaryMarkup(item),/GOAL!/);
  app.mergeCommentary(state,{data:[{...goal,comment:'Goal! Player B scores <script>'}]});
  assert.equal(state.rows.size,1);
  const html=app.commentaryMarkup([...state.rows.values()][0]);
  assert.match(html,/Player B/);
  assert.ok(!html.includes('<script>'));
  assert.equal(app.commentaryItem({...goal,timestamp:'invalid'}),null);
  assert.equal(app.commentaryItem({...goal,language:'es'}),null);
});

test('a quick goal becomes one full entry, with cards and a single final whistle',()=>{
  const app=commentaryTestApp(),state={rows:new Map()},match={names:new Map([[88,'Hull City']])};
  const at=Date.parse('2026-12-14T20:21:04Z');
  const events=[{eventType:'PENALTY_SCORED',teamId:'88',isoTimestampUtc:new Date(at).toISOString(),minutes:20,seconds:4,periodId:1}];
  assert.equal(app.commentaryRows(match,state,events,at)[0].body,'Hull City');
  const goal={timestamp:'2026-12-14 20:21:04',time:"21'",team1:'88',type:'penalty goal',comment:'Goal! Hull City score.'};
  app.mergeCommentary(state,{data:[goal,{...goal,type:'yellow card',comment:'Player gets a yellow card.'},
    {...goal,type:'end 2',comment:'Second Half ends.',timestamp:'2026-12-14 21:57:06'},
    {...goal,type:'end 14',comment:'Match ends.',timestamp:'2026-12-14 21:57:08'}]});
  const rows=app.commentaryRows(match,state,events,at+5000);
  assert.equal(rows.length,3);
  assert.equal(rows[0].type,'end 14');
  assert.equal(rows.find(r=>r.type==='penalty goal').body,'Hull City score.');
});

test('live flashes and archived commentary use matching event icons without changing the text',()=>{
  const app=commentaryTestApp();
  for (const [type,icon] of [['goal','ball'],['own goal','ball'],['penalty goal','ball'],['yellow card','card'],
    ['second yellow card','second'],['red card','card'],['substitution','swap'],['attempt saved','save'],
    ['var','var'],['corner','flag'],['offside','offside'],['end 14','whistle'],['penalty awarded','penalty']]) {
    const html=app.commentaryMarkup({type,minute:'72′',body:'An event.'});
    assert.ok(html.includes('class="play-icon '+icon+'"'),type);
    assert.match(html,/72′.*aria-hidden="true".*An event\./);
    assert.equal(html.match(/<svg/g).length,1);
  }
  assert.equal(app.matchEventIcon('unknown'), '');
});

test('Timeline uses the same icons and card colours as Commentary for reports and fixture actions',()=>{
  const app=commentaryTestApp({clubLabel:team=>team});
  for (const [kind,type] of [['Goal','goal'],['Own goal','own goal'],['Yellow card','yellow card'],
    ['Second yellow card','second yellow card'],['Red card','red card'],['Substitution','substitution'],
    ['VAR','var'],['Missed penalty','penalty miss'],['Penalty save','penalty saved']]) {
    const entry=app.timelineEntry({kind,time:'90+10',detail:'Player <test>',home:false},'Home','Away');
    const symbol=app.matchEventIcon(type);
    assert.ok(symbol && entry.includes(symbol),kind);
    assert.equal(entry.match(/<svg/g).length,1);
    assert.match(entry,/90\+10′.*Player &lt;test>.*Away/);
    if (kind==='Red card' || kind==='Yellow card')
      assert.ok(entry.startsWith('<li class="'+kind.split(' ')[0].toLowerCase()+'">'));
  }
});

test('Timeline targets the correct player when substitutions share a team and minute',()=>{
  const app=commentaryTestApp();
  const match={game:{home:88,away:6},report:{home:{bench:[{name:'Jens Hjertø-Dahl',opta:'552946'}]}}};
  const event={time:'78',kind:'Substitution',home:true,detail:'Jens Hjertø-Dahl on · Matt Crooks off'};
  assert.match(app.timelineEntry(event,'','',14),/button.*data-incident="14"/);
  const target=app.commentaryTarget(match,event);
  const first={type:'substitution',team:'88',minute:'78′',player:'597462',body:'Lucas Herrington replaces Lewie Coyle.'};
  const second={...first,player:'552946',body:'Jens Hjertø-Dahl replaces Matt Crooks.'};
  assert.equal(app.findCommentary(target,[first],false),null);
  assert.equal(app.findCommentary(target,[first,second],true),second);
  assert.equal(app.findCommentary(target,[second,first],true),second);
  assert.equal(app.findCommentary(target,[{...second,minute:'76′'}],true),null);
});

test('Timeline handles own goals, added time, half-time substitutions and provider aliases',()=>{
  const app=commentaryTestApp(),match={game:{home:88,away:6}};
  for (const [kind,time,detail,type,minute,team,comment] of [
    ['Own goal','10','Antonín Kinský · Own goal','own goal','10',6,'Own Goal by Antonín Kinsky.'],
    ['Substitution','46','Senesi on · Adarabioyo off','substitution','45',88,'Substitution, Senesi replaces Adarabioyo.'],
    ['VAR','54','Saka','contentious referee decisions','55',88,'VAR Decision: No Penalty.'],
    ['Missed penalty','55','Thiago','post','55',88,'Penalty missed! Thiago hits the post.'],
    ['Second yellow card','90+6','Reinildo','secondyellow card',"90\'+6\'",88,'Second yellow card to Reinildo.'],
    ['Goal','21','Oli McBurnie · Penalty','penalty goal','21',88,'Goal! Oliver McBurnie scores.']
  ]) {
    const target=app.commentaryTarget(match,{time,kind,detail,home:true});
    const row=app.commentaryItem({timestamp:'2026-12-14 20:21:04',type,team1:team,time:minute,comment});
    assert.ok(row);
    assert.equal(app.findCommentary(target,[row],true),row,kind);
  }
});

test('unpublished events wait for older pages and show a labelled Timeline entry until commentary arrives',()=>{
  const notice={},app=commentaryTestApp({$:()=>notice});
  const match={game:{home:88,away:6},commentary:{checked:1,cursor:'older'}};
  match.seek=app.commentaryTarget(match,{kind:'Yellow card',time:'39',detail:'Manager',home:true});
  const rows=[{type:'goal',minute:'46′'},{type:'goal',minute:'31′'}];
  assert.equal(app.selectedCommentary(match,rows),null);
  assert.equal(rows.length,2);
  match.commentary.cursor=null;
  const card=app.selectedCommentary(match,rows);
  assert.equal(rows[1],card);
  assert.match(app.commentaryMarkup(card),/From Timeline/);
  const actual={type:'yellow card',minute:'39′',body:'Manager receives a yellow card.',team:'88',key:'card'};
  assert.equal(app.selectedCommentary(match,[actual]),actual);
});

test('manual refresh waits for the current poll then revalidates score, stats and timeline',async()=>{
  let release;
  const gate=new Promise(resolve=>{release=resolve;}),calls=[];
  const f={code:2645340,team_h:1,team_a:2,started:true};
  const game={id:String(f.code),live:true,scores:[0,0]};
  const app=notificationApp({clubFeed:{upcoming:[f],fplTeams:{1:54,2:94}},game,
    $:()=>({open:true}),navigator:{onLine:true},AbortController,setTimeout,clearTimeout,
    fetch:async(url,{cache})=>{
      calls.push([url,cache]);
      if (cache==='default') await gate;
      return {ok:true,json:async()=>url.endsWith(game.id)?
        {matchId:game.id,seasonId:'2026',competitionId:'8',period:'FirstHalf',clock:10,
          homeTeam:{id:54,score:cache==='default'?1:2},awayTeam:{id:94,score:0}}:[]};
    }});
  vm.runInContext('openGame={game}',app);
  app.onFixturePage=()=>false;
  app.paintMatch=()=>{};
  const button={isConnected:true,dataset:{},querySelector:()=>({}),style:{removeProperty(){}}};
  const first=app.checkPulse(f,true),manual=app.refreshMatchScore(button);
  await app.refreshMatchScore(button);
  assert.equal(button.disabled,true);
  assert.equal(calls.length,3);
  release();
  await Promise.all([first,manual]);
  assert.equal(calls.length,6);
  assert.ok(calls.slice(3).every(([,cache])=>cache==='no-cache'));
  assert.equal(game.scores.join(), '2,0');
  assert.equal(button.dataset.phase,'done');
  clearTimeout(button.resetTimer);
  app.navigator.onLine=false;
  await app.refreshMatchScore(button);
  assert.equal(button.dataset.phase,'error');
  clearTimeout(button.resetTimer);
  assert.equal(game.scores.join(), '2,0');
  assert.equal(calls.length,6);
});

test('live commentary shares the penalty poll and keeps earlier pages separate',async()=>{
  const calls=[],app=commentaryTestApp({AbortController,setTimeout,clearTimeout,
    fetch:async url=>{calls.push(url);return {ok:true,json:async()=>({data:[]})};}});
  const id='2645340',now=Date.now();
  await Promise.all([app.latestCommentary(id,now),app.pollPenalties(id,{},now),app.latestCommentary(id,now+4000)]);
  assert.equal(calls.length,1);
  await app.fetchCommentary(id,'abc&invalid=param');
  assert.match(calls[1],/_next=abc%26invalid%3Dparam/);
  await app.latestCommentary(id,now+5000);
  assert.equal(calls.length,3);
  assert.equal(await app.fetchCommentary('invalid'),null);
});

test('automatic commentary stops on tab change and ignores a late response',async()=>{
  const callbacks=[],bar={open:true,addEventListener(){},removeEventListener(){}};
  let ready;
  const app=commentaryTestApp({document:{hidden:false},navigator:{onLine:true},$:()=>bar,
    setTimeout:fn=>callbacks.push(fn),clearTimeout(){}});
  const match={game:{id:'2645340',live:true},tab:'commentary'};
  app.match=match;
  vm.runInContext('openGame=match',app);
  app.showCommentary=()=>{};
  app.latestCommentary=()=>new Promise(resolve=>{ready=resolve;});
  const entry={timestamp:'2026-12-14 20:21:04',type:'goal',comment:'Goal! Hull City score.'};
  app.startCommentary(match);
  ready({data:[entry]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(match.commentary.rows.size,1);
  const next=callbacks.shift()();
  app.stopCommentary(match);
  match.tab='stats';
  ready({data:[{...entry,comment:'Goal! Another.',timestamp:'2026-12-14 20:26:02'}]});
  await next;
  assert.equal(match.commentary.rows.size,1);
  assert.equal(callbacks.length,0);
});

function historyApp(fetchCommentary) {
  const dialog={open:true},match={game:{id:'2645195'},tab:'commentary'};
  const app=commentaryTestApp({document:{hidden:false},navigator:{onLine:true},$:()=>dialog,clearTimeout(){}});
  app.match=match;
  vm.runInContext('openGame=match',app);
  app.showCommentary=()=>{};
  app.fetchCommentary=fetchCommentary;
  return {app,match};
}

test('Results reads all commentary pages once, from full time through kickoff, without live polling',async()=>{
  const calls=[],end={timestamp:'2026-08-21 21:52:09',type:'end 14',comment:'Match ends.'};
  const {app,match}=historyApp(async(id,cursor)=>{
    calls.push([id,cursor]);
    if (!cursor) return {data:[end],pagination:{_next:'second'}};
    if (cursor==='second') return {data:[end,{timestamp:'2026-08-21 20:48:00',time:'45+3',
      type:'goal',comment:'Goal! Arsenal score.'}],pagination:{_next:'first'}};
    return {data:[{timestamp:'2026-08-21 20:00:00',type:'start',comment:'First Half begins.'}]};
  });
  await app.startCommentary(match);
  assert.equal(match.commentary.history.done,true);
  const rows=app.commentaryRows(match,match.commentary,[]);
  assert.deepEqual(Array.from(rows,r=>r.minute),['FT','45+3′','1′']);
  app.stopCommentary(match);
  await app.startCommentary(match);
  assert.deepEqual(calls,[['2645195',''],['2645195','second'],['2645195','first']]);
});

test('Results keeps partial history and resumes at the failed page, ignoring late responses',async()=>{
  let resolve,calls=[];
  const {app,match}=historyApp(async(id,cursor)=>{
    calls.push(cursor);
    if (!cursor) return {data:[{timestamp:'2026-08-21 21:52:09',type:'end 14',comment:'Match ends.'}],pagination:{_next:'older'}};
    if (calls.length<=3) return null;
    if (calls.length===4) return new Promise(r=>{resolve=r;});
    return {data:[]};
  });
  await app.startCommentary(match);
  assert.equal(match.commentary.history.failed,true);
  assert.equal(match.commentary.rows.size,1);
  const pending=app.startCommentary(match);
  app.stopCommentary(match);
  resolve({data:[{timestamp:'2026-08-21 20:00:00',type:'start',comment:'First Half begins.'}]});
  await pending;
  assert.equal(match.commentary.rows.size,1);
  await app.startCommentary(match);
  assert.equal(match.commentary.history.done,true);
  assert.deepEqual(calls,['','older','older','older','older']);
});

test('custom reminder respects switch, bounds, exact due time and kickoff cutoff',()=>{
  const alerts=[],app=notificationApp(),now=Date.now(),id='2645340';
  const watch={title:'Home vs Away',since:now-3600000,seen:[]};
  app.announce=title=>alerts.push(title);
  app.webMatchAlert=()=>{};
  app.readAlertSettings('{"disabled":["REMINDER"],"minutes":27}');
  app.kickoffReminder(id,watch,now+27*60000,now);
  assert.equal(alerts.length,0);
  app.readAlertSettings('{"minutes":27}');
  app.kickoffReminder(id,watch,now+27*60000,now-1);
  assert.equal(alerts.length,0);
  app.kickoffReminder(id,watch,now+27*60000,now);
  app.readAlertSettings('{"minutes":1}');
  app.kickoffReminder(id,watch,now,now);
  app.kickoffReminder(id,watch,now+60000,now);
  assert.deepEqual(alerts,['Kickoff in 27 minutes','Kickoff in 1 minute']);
  for (const minutes of [0,1.5,121,'30']) {
    app.readAlertSettings(JSON.stringify({minutes}));
    assert.equal(vm.runInContext('reminderMinutes',app),15);
  }
});

test('a first league pulse paints live fixtures before the full schedule arrives',()=>{
  const kickoff_time=new Date(Date.now()-400000).toISOString();
  const f={code:2645340,team_h:1,team_a:2,kickoff_time};
  const clubFeed={upcoming:[f],fplTeams:{1:54,2:94}},badge={};
  const app=notificationApp({clubFeed,$:()=>badge});
  let board;
  app.onFixturePage=()=>true;
  app.drawSchedule=()=>{board=app.splitFixtures(app.scoredSchedule(),clubFeed.fplTeams,Date.now());};
  app.acceptPulse(f,{matchId:'2645340',seasonId:'2026',competitionId:'8',period:'FirstHalf',
    homeTeam:{id:54,score:1},awayTeam:{id:94,score:0}},[{eventType:'FIRST_HALF_START',isoTimestampUtc:kickoff_time}]);
  assert.equal(board.upcoming.length,0);
  assert.equal(board.live[0].scores.join(), '1,0');
  assert.match(app.liveLabel(board.live[0],Date.parse(kickoff_time)+400000),/6:40/);
  assert.equal(badge.textContent,'1 live');
  assert.equal(f.started,undefined);
});

test('Android restores verified background lineups across restarts and rejects stale fixtures and broken sheets',()=>{
  const storage=new Map(),options={android:true,localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)}};
  const app=notificationApp(options), game={id:'2645340',time:Date.now()+900000,home:54,away:94};
  const side=teamId=>({teamId,formation:{formation:'4-3-3',lineup:[[1],[2,3,4,5],[6,7,8],[9,10,11]]},
    players:Array.from({length:12},(_,i)=>({id:i+1,knownName:'Player '+i}))});
  app.acceptTrackerSheet(JSON.stringify({id:game.id,kickoff:game.time,home_team:side(54),away_team:side(94),saved:Date.now()}));
  const cold=notificationApp(options);
  const saved=cold.readOfficialSheets(game);
  assert.equal(saved.home.rows.flat().length,11);
  assert.equal(saved.away.bench.length,1);
  assert.equal(cold.readOfficialSheets({...game,time:game.time+1}),undefined);
  cold.saveOfficialSheets(game,{home:{...saved.home,rows:[[]]}});
  assert.equal(cold.readOfficialSheets(game).home.rows.flat().length,11);
  assert.ok(!cold.validOfficial({...saved.home,bench:[saved.home.rows[0][0]]}));
});

test('live rating fallback and substitution markers use player IDs and leave cached shirts intact',()=>{
  const app=notificationApp();
  const p={opta:'12',name:'Starter'},q={opta:'35',name:'Sub'};
  const official={rows:[[p]],bench:[q]};
  const rating=app.playerRating({}, {stats:[{stats:{rating:{key:'rating_title',stat:{value:7.6}}}}]});
  const sheet=app.ratedLineup(official,null,new Map([['35',{rating,fotmob:'19'}],['12',{fotmob:'21'}]]));
  const view=app.matchSheet(sheet,true,[{kind:'Substitution',on:19,off:21,time:'76',detail:'Sub on · Starter off'}],
    [{eventType:'YELLOW_CARD',playerId:35}]);
  assert.equal(view.bench[0].rating,7.6);
  assert.equal(view.bench[0].subOn,'76');
  assert.equal(view.bench[0].card,'Yellow card');
  assert.equal(view.rows[0][0].subOff,'76');
  assert.equal(view.rows[0][0].rating,null);
  assert.equal(p.subOff,undefined);
  assert.equal(q.rating,undefined);
});

test('15-minute reminders respect kickoff changes, mutes, late follows and duplicate checks',()=>{
  const id='2645340',now=Date.parse('2026-12-24T23:50:00Z'),kickoff=now+900000;
  const watch={title:'Home vs Away',since:now-10000,seen:['lineups']};
  const alerts=[],cards=[],taps=[],app=createContext({window:{}});
  for (const file of ['live-alerts','fixtures']) vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),app);
  app.webMatchAlert=(event,...args)=>{assert.equal(event,'REMINDER');alerts.push(args);};
  app.announce=(...args)=>cards.push(args);
  app.openAlertFixture=target=>taps.push(target);
  app.kickoffReminder(id,watch,kickoff,now-1);
  app.kickoffReminder(id,watch,NaN,now);
  app.kickoffReminder(id,{...watch,since:now+1},kickoff,now+5);
  app.kickoffReminder(id,watch,kickoff,kickoff);
  vm.runInContext("mutedGames.add('2645340')",app);
  app.kickoffReminder(id,watch,kickoff,now);
  assert.equal(alerts.length,0);
  vm.runInContext('mutedGames.clear()',app);
  app.kickoffReminder(id,watch,kickoff,now);
  app.kickoffReminder(id,watch,kickoff,now+2000);
  assert.equal(alerts.length,1);
  assert.equal(alerts[0][0],'Kickoff in 15 minutes');
  assert.match(alerts[0][1],/Home vs Away/);
  assert.equal(alerts[0][3].preview,true);
  cards[0][2]();
  assert.equal(taps[0].id,id);
  assert.equal(taps[0].preview,true);
  app.kickoffReminder(id,watch,kickoff+3600000,now+3600000);
  assert.equal(alerts.length,2);
  // Opening the site late still gives a reminder, with the minutes that are left.
  app.kickoffReminder(id,{...watch,seen:[]},kickoff,now+11*60000);
  assert.equal(alerts[2][0],'Kickoff in 4 minutes');
});

test('lineup and reminder taps open distinct tabs and route to the match after kickoff',()=>{
  const fixture={code:2645340,team_h:1,team_a:2,kickoff_time:new Date(Date.now()+600000).toISOString()};
  const opened=[];
  const app=createContext({embedded:true,clubFeed:{...feed,upcoming:[fixture]},fixture,
    document:{querySelector:()=>null},window:{scrollTo(){}},checkResults(){}});
  for (const file of ['fulltime','live-alerts','fixtures','preview'])
    vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),app);
  app.onFixturePage=()=>true;
  app.showMatch=g=>opened.push('live'+g.id);
  app.showFixturePreview=(g,names,tab)=>opened.push(g.id+'-'+tab);
  app.pollLive=()=>app.showPendingFixture(Date.now());
  app.openAlertFixture({id:'2645340',lineup:true});
  app.pollLive();
  assert.deepEqual(opened,['2645340-3']);
  app.openAlertFixture({id:'2645340',preview:true});
  assert.deepEqual(opened,['2645340-3','2645340-0']);
  fixture.started=true;
  vm.runInContext('fixtureList=[fixture]',app);
  app.openAlertFixture({id:'2645340',lineup:true});
  app.openAlertFixture({id:'2645340',preview:true});
  assert.deepEqual(opened,['2645340-3','2645340-0','live2645340','live2645340']);
});


test('Android calendar shortcut follows the current kickoff, clubs and confirmed venue',()=>{
  const app=createContext({URLSearchParams,icon:key=>'['+key+']',escapeText:s=>s.replaceAll('&','&amp;')});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/preview.js','utf8'),app);
  const game={home:36,away:1,time:Date.parse('2035-03-25T23:30:00Z')};
  const p={game,names:new Map([[36,'Brighton & Hove Albion'],[1,'Manchester United']])};
  const params=()=>new URL(app.kickoffCalendar(p).match(/href="([^"]+)"/)[1].replaceAll('&amp;','&')).searchParams;
  assert.match(app.kickoffCalendar(p),/\[calendar\].*Add kickoff to calendar/);
  assert.equal(params().get('home'),'Brighton & Hove Albion');
  assert.equal(params().get('away'),'Manchester United');
  assert.equal(params().get('venue'),null);
  assert.equal(Number(params().get('start')),game.time);
  p.ground="St James' Park";
  game.time+=7200000;
  game.provisional=true;
  assert.equal(params().get('venue'),p.ground);
  assert.equal(params().get('provisional'),'1');
  assert.equal(Number(params().get('start')),Date.parse('2035-03-26T01:30:00Z'));
  game.live=true;
  assert.equal(app.kickoffCalendar(p),'');
  game.live=false;
  for (const time of [NaN,null,Date.now()-1000]) {
    game.time=time;
    assert.equal(app.kickoffCalendar(p),'');
  }
});

test('fixture preview follows rescheduling and TBC without resetting the tab, then opens live coverage',()=>{
  const elements={dialog:{open:true},previewPanel:{},previewHeader:{},dialogTitle:{}};
  const app=createContext({$:id=>elements[id],clubFeed:feed,fixtureTime:new Intl.DateTimeFormat('en-GB'),
    document:{hidden:true},clubLabel:String,escapeText:String,clearInterval});
  for (const name of ['fulltime','fixtures','match-centre','preview'])
    vm.runInContext(fs.readFileSync(__dirname+'/dist/'+name+'.js','utf8'),app);
  app.previewHistory=()=>'<p>Archive</p>';
  app.showMatch=game=>{app.stopPreview(); app.liveGame=game;};
  vm.runInContext("openPreview={game:{id:'83',home:54,away:94},names:new Map(),tab:1}",app);
  const next={code:83,team_h:1,team_a:2,event:26,kickoff_time:'2027-02-13T12:00:00Z'};
  app.syncPreview([next]);
  assert.match(elements.dialogTitle.textContent,/Matchweek 26/);
  assert.match(elements.previewHeader.innerHTML,/Feb 2027/);
  app.syncPreview([{...next,kickoff_time:null,event:null}]);
  assert.match(elements.previewHeader.innerHTML,/TBC/);
  assert.equal(elements.previewPanel.innerHTML,'<p>Archive</p>');
  app.syncPreview([{...next,started:true}]);
  assert.equal(app.liveGame.live,true);
  assert.equal(vm.runInContext('openPreview',app),null);
});

test('Android pull-to-close requires a fresh downward gesture at the top of every scroll area',()=>{
  const source=fs.readFileSync(__dirname+'/dist/app.js','utf8');
  const listeners={}, motion=[], list={scrollTop:0}, reduced={matches:false};
  const dialog={
    scrollTop:0,open:true,style:{},classList:{add(){},remove(){},contains(){return false;}},
    getBoundingClientRect:()=>({left:10,top:40,right:380,bottom:740,height:700}),
    querySelectorAll:()=>[list],
    addEventListener:(name,handler)=>listeners[name]=handler,
    animate(frames,options){
      const animation={frames,options,cancel(){}};
      motion.push(animation);
      return animation;
    },
    close(){this.open=false;listeners.close();}
  };
  const app=createContext({window:{matchMedia:()=>reduced}});
  vm.runInContext(source.slice(source.indexOf('function enablePullToClose'),source.indexOf('if (android) document.querySelectorAll')),app);
  app.enablePullToClose(dialog);
  function touch(name,x=150,y=190,count=1) {
    const event={touches:Array(count).fill({clientX:x,clientY:y}),cancelable:true,target:{closest:()=>null},
      preventDefault(){this.prevented=true;},stopPropagation(){this.stopped=true;}};
    listeners[name](event);
    return event;
  }
  for (const area of [dialog,list]) {
    area.scrollTop=20;
    touch('touchstart');
    area.scrollTop=0;
    assert.ok(!touch('touchmove',150,350).prevented);
    touch('touchend');
  }
  for (const [x,y] of [[290,210],[150,90]]) {
    touch('touchstart');
    assert.ok(!touch('touchmove',x,y).prevented);
    assert.ok(!touch('touchend').stopped);
  }
  assert.equal(motion.length,0);
  for (const cancel of ['short','reverse','multitouch','cancel']) {
    touch('touchstart');
    assert.ok(touch('touchmove',150,cancel==='short'?230:350).prevented);
    if (cancel==='reverse') touch('touchmove',150,200);
    if (cancel==='multitouch') touch('touchstart',150,350,2);
    touch(cancel==='cancel'?'touchcancel':'touchend');
    const bounce=motion.pop();
    assert.equal(bounce.frames[1].transform,'translateY(0)');
    bounce.onfinish();
    assert.ok(dialog.open);
  }
  touch('touchstart');
  touch('touchmove',150,350);
  assert.ok(touch('touchend').stopped);
  assert.ok(dialog.open);
  motion.pop().onfinish();
  assert.equal(dialog.open,false);
  assert.equal(dialog.style.transform,'');
  reduced.matches=true;
  dialog.open=true;
  touch('touchstart');
  touch('touchmove',150,350);
  touch('touchend');
  assert.equal(motion.length,0);
  assert.equal(dialog.open,false);
});

test('pulling the live body refreshes only at the top and keeps Android header dismissal',()=>{
  const source=fs.readFileSync(__dirname+'/dist/app.js','utf8');
  for (const android of [true,false]) {
    const listeners={},button={dataset:{}},calls=[];
    const dialog={open:true,scrollTop:0,style:{},classList:{contains:()=>false,remove(){}},
      getBoundingClientRect:()=>({left:0,right:380,top:0,bottom:740,height:740}),
      querySelectorAll:()=>[],querySelector:()=>button,addEventListener:(name,fn)=>listeners[name]=fn,
      close(){this.open=false;}};
    const app=createContext({window:{matchMedia:()=>({matches:true})},
      scoreRefreshState:(b,phase)=>b.dataset.phase=phase,refreshMatchScore:b=>calls.push(b)});
    vm.runInContext(source.slice(source.indexOf('function enablePullToClose'),source.indexOf('if (android) document.querySelectorAll')),app);
    app.enablePullToClose(dialog,android);
    function gesture(y,body=true) {
      const touch=(name,clientY)=>listeners[name]({touches:[{clientX:170,clientY}],cancelable:true,
        target:{closest:selector=>body && selector==='.match-detail'},preventDefault(){},stopPropagation(){}});
      touch('touchstart',100);
      touch('touchmove',y);
      touch('touchend',y);
    }
    dialog.scrollTop=90;
    gesture(230);
    dialog.scrollTop=0;
    gesture(125);
    assert.equal(calls.length,0);
    gesture(230);
    assert.deepEqual(calls,[button]);
    assert.equal(dialog.open,true);
    gesture(230,false);
    assert.equal(dialog.open,!android);
    assert.equal(calls.length,1);
  }
});

test('panel motion respects user preferences and cancels the previous transition on fast switches',()=>{
  const script=fs.readFileSync(__dirname+'/dist/app.js','utf8');
  const frames=[],cancelled=[];
  const panel={animate(sequence,timing){
    frames.push({sequence,timing});
    return {cancel(){cancelled.push(true);}};
  }};
  let enabled=false;
  const app=createContext({window:{matchMedia:query=>({matches:enabled && query==='(prefers-reduced-motion: no-preference)'})}});
  vm.runInContext(script.slice(script.indexOf('const panelAnimations'),script.indexOf('const formatMinutes')),app);
  app.revealPanel(panel);
  assert.equal(frames.length,0);
  enabled=true;
  app.revealPanel(panel,1);
  app.revealPanel(panel,-1);
  assert.equal(cancelled.length,1);
  assert.match(frames[0].sequence[0].transform,/translateX\(\d/);
  assert.match(frames[1].sequence[0].transform,/translateX\(-/);
  assert.ok(frames.every(f=>f.timing.duration<=200));
  assert.doesNotThrow(()=>app.revealPanel({}));
});

test('horizontal touch changes the selected tab, vertical scrolling and short taps stay put',()=>{
  const listeners={},buttons=[{},{},{},{}].map(b=>({...b,setAttribute(key,val){this[key]=val;}}));
  const root={querySelectorAll:()=>buttons,addEventListener:(name,fn)=>listeners[name]=fn};
  const elements={dialog:{},preview:root,previewPanel:{setAttribute(){}}};
  const directions=[];
  const app=createContext({$:id=>elements[id],revealPanel:(_,d)=>directions.push(d),openDialog(){},setInterval(){},fixtureChecked:Date.now(),
    document:{hidden:true},scheduleResults(){}});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/preview.js','utf8'),app);
  app.paintPreview=()=>{};
  app.showFixturePreview({},new Map());
  function swipe(dx,dy) {
    listeners.touchstart({touches:[{clientX:100,clientY:150}]});
    listeners.touchend({changedTouches:[{clientX:100+dx,clientY:150+dy}]});
    return buttons.findIndex(b=>b.tabIndex===0);
  }
  assert.equal(swipe(-12,0),0);
  assert.equal(swipe(-80,-165),0);
  assert.equal(swipe(-85,10),1);
  assert.equal(swipe(-90,-4),2);
  assert.equal(swipe(-80,0),3);
  assert.equal(swipe(-80,0),3);
  assert.equal(swipe(120,0),2);
  assert.deepEqual(directions,[1,1,1,-1]);
});

test('the preview table highlights exactly the fixture clubs and leaves the main table alone',()=>{
  const clubFeed=JSON.parse(fs.readFileSync(__dirname+'/dist/clubs-v1.json','utf8'));
  const app=createContext({table:(_,rows)=>rows,clubLabel:String,escapeText:String});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8'),app);
  app.feed=clubFeed;
  vm.runInContext('clubFeed=feed',app);
  const html=app.leagueTableMarkup([3,1]);
  assert.equal((html.match(/<tr/g)||[]).length,20);
  assert.equal((html.match(/class="preview-team"/g)||[]).length,2);
  for (const club of ['Arsenal','Manchester United']) assert.ok(html.split('<tr class="preview-team">').slice(1).some(row=>row.split('</tr>')[0].includes(club)));
  assert.ok(!app.leagueTableMarkup().includes('preview-team'));
  // Each row of the main table opens its club's squad. The table inside a match does not lead away from it.
  const codes=Array.from(app.leagueTableMarkup().matchAll(/<tr data-squad="(\d+)"/g),m=>Number(m[1]));
  assert.deepEqual(codes.slice().sort((a,b)=>a-b),clubFeed.clubs.map(c=>c.code).sort((a,b)=>a-b));
  assert.ok(!html.includes('data-squad'));
});

test('Fixtures is home on web and Android and explicit navigation still works',()=>{
  const html=fs.readFileSync(__dirname+'/dist/index.html','utf8');
  const nav=html.match(/<nav[^>]*>([\s\S]*?)<\/nav>/)[1];
  assert.deepEqual(Array.from(nav.matchAll(/href="#(\w+)"/g),m=>m[1]),
    ['fixtures','clubs','table','transfers','similarity','ideal','valuation','register']);
  const script=fs.readFileSync(__dirname+'/dist/app.js','utf8');
  const routing=script.slice(script.indexOf('let embeddedView ='),script.indexOf('const isValue ='));
  for(const href of ['about:srcdoc','https://appassets.androidplatform.net/assets/index.html']) {
    const page=createContext({location:{href,hash:''}});
    vm.runInContext(routing,page);
    assert.equal(vm.runInContext('currentView()',page),'#fixtures');
    assert.equal(vm.runInContext("embeddedView=location.hash='#similarity';currentView()",page),'#similarity');
  }
});
test('a bell persists per fixture, forwards one notification and stops on disable',()=>{
  const saved=new Map(),out=[];
  const fixture={code:2645337,team_h:1,team_a:2,kickoff_time:new Date().toISOString()};
  const app=createContext({
    clubFeed:{...feed,clubs:[{code:54,name:'Fulham'},{code:94,name:'Brentford'}]},
    fixtureList:[fixture],openGame:null,players:[],onFixturePage:()=>false,onTablePage:()=>false,isFinal:context.isFinal,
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
test('team alerts cover home and away, persist mutes and preserve shared and independent bells',()=>{
  const saved=new Map(),out=[];
  const fixtures=[[1,2],[3,1],[3,2],[1,3]].map(([team_h,team_a],i)=>({
    code:2645337+i,team_h,team_a,finished:i===3,kickoff_time:'2026-12-16T15:00:00Z'}));
  function start() {
    const app=createContext({
      clubFeed:{fplTeams:{1:54,2:94,3:8},clubs:[{code:54,name:'Fulham'},{code:94,name:'Brentford'},{code:8,name:'Chelsea'}]},
      fixtureList:fixtures,openGame:null,onFixturePage:()=>false,onTablePage:()=>false,isFinal:context.isFinal,
      window:{TouchlineAlerts:{postMessage:s=>out.push(JSON.parse(s))}},
      navigator:{onLine:false},document:{querySelectorAll:()=>[]},
      localStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k)}
    });
    vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),app);
    app.announce=()=>{};
    app.restoreWatches();
    return app;
  }
  let app=start();
  const ids=()=>Array.from(vm.runInContext('subscriptions.keys()',app)).sort();
  app.toggleBell('2645339');
  app.toggleTeam(54);
  assert.deepEqual(out.at(-1).add.map(f=>f.id),['2645337','2645338']);
  assert.equal(out.at(-1).type,'batch');
  app.toggleTeam(94);
  assert.equal(out.length,2);
  app.toggleBell('2645338');
  app=start();
  fixtures.push({...fixtures[1],code:2645341});
  app.syncTeamWatches();
  assert.deepEqual(ids(),['2645337','2645339','2645341']);
  app.toggleTeam(54);
  assert.deepEqual(ids(),['2645337','2645339']);
  app.toggleTeam(94);
  assert.deepEqual(ids(),['2645339']);
});

function desktopHarness() {
  const notices=[],requests=[],messages=[],saved=new Map(),panel={};
  let focused=true;
  class Notification {
    static permission='default';
    static async requestPermission(){requests.push('prompt');return Notification.permission='granted';}
    constructor(title,options){this.title=title;this.options=options;notices.push(this);}
    close(){this.closed=true;}
  }
  const top={Notification,isSecureContext:true,document:{hasFocus:()=>focused},focus(){focused=true;}};
  const app=createContext({
    window:{top,dispatchEvent:e=>messages.push(e.detail)},
    document:{hidden:false},CustomEvent:class {constructor(type,init){this.detail=init.detail;}},
    localStorage:{setItem:(key,value)=>saved.set(key,value)},
    $:id=>id==='desktopControl'?panel:id==='appIcon'?{href:'touchline.png'}:null
  });
  vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),app);
  return {app,top,notices,requests,messages,panel,blur:()=>{focused=false;}};
}

test('match bell confirms only the fixture and keeps background guidance in desktop settings',()=>{
  for (const permission of ['granted','default','denied']) {
    const {app,top}=desktopHarness();
    const confirmations=[];
    top.Notification.permission=permission;
    app.clubFeed={fplTeams:{1:88,2:6},clubs:[{code:88,name:'Hull City'},{code:6,name:'Tottenham Hotspur'}]};
    app.fixtureList=[{code:2645340,team_h:1,team_a:2}];
    app.document.querySelectorAll=()=>[];
    app.onFixturePage=()=>false;
    app.openGame=null;
    app.isFinal=()=>false;
    app.pollLive=()=>{};
    app.announce=(...args)=>confirmations.push(args);
    app.toggleBell('2645340');
    app.toggleBell('2645340');
    assert.deepEqual(confirmations,[['Match alerts on','Hull City vs Tottenham Hotspur'],
      ['Match alerts off','Hull City vs Tottenham Hotspur']]);
    if (permission==='granted') assert.match(app.desktopControls(),/even when minimized/);
  }
});

test('desktop permission uses the hosting tab and only background events or explicit tests post banners',async()=>{
  const {app,top,notices,requests,messages,panel,blur}=desktopHarness();
  await app.requestWebAlerts(true);
  assert.equal(requests.length,1);
  assert.match(panel.innerHTML,/Send test/);
  await app.webMatchAlert('GOAL','Goal','Home 1–0 Away','first','2645337');
  assert.equal(notices.length,0);
  app.desktopAlert('Test','Message','test',null,false,true);
  assert.equal(notices.length,1);
  blur();
  await app.webMatchAlert('RED_CARD','Red card','Home 1–0 Away','card','2645337');
  assert.equal(notices.length,2);
  assert.equal(notices[1].options.icon,'touchline.png');
  assert.equal(notices[1].options.tag,'touchline-card');
  notices[1].onclick();
  assert.equal(notices[1].closed,true);
  assert.equal(top.document.hasFocus(),true);
  assert.deepEqual(messages,['2645337']);
  app.document.hidden=true;
  app.$=id=>id==='sound-goal_cheer'?{play:()=>new Promise(()=>{})}:null;
  app.webMatchAlert('GOAL','Goal','Home 2–0 Away','second','2645337');
  assert.equal(notices.length,3,'minimized alert must not wait for audio playback');
  app.saveDesktopChoice(true);
  await app.requestWebAlerts();
  await app.webMatchAlert('RED_CARD','Red card','Home 2–0 Away','next','2645337');
  assert.equal(notices.length,3);
  assert.equal(requests.length,1);
});

test('desktop controls handle blocked, unsupported and foreign frames without requesting permission',async()=>{
  const {app,top,requests,panel}=desktopHarness();
  top.Notification.permission='denied';
  await app.requestWebAlerts(true);
  assert.match(panel.innerHTML,/blocked/);
  assert.equal(requests.length,0);
  top.isSecureContext=false;
  assert.match(app.desktopControls(),/desktop browser/);
  Object.defineProperty(top,'Notification',{get(){throw Error('SecurityError');}});
  assert.equal(app.notificationHost(),null);
  assert.equal(app.desktopAlert('Goal','Home 1–0 Away','test'),false);
});

test('a minimized dashboard still polls followed matches and skips other live fixtures',()=>{
  const {app}=desktopHarness();
  const checked=[];
  app.document.hidden=true;
  app.navigator={onLine:true};
  app.clubFeed=feed;
  app.fixtureList=[2645337,2645338].map(code=>({code,started:true}));
  app.isFinal=()=>false;
  app.openGame=null;
  app.checkPulse=f=>checked.push(f.code);
  vm.runInContext("subscriptions.set('2645337',{seen:[]})",app);
  app.pollLive();
  assert.deepEqual(checked,[2645337]);
});

function soundPreviewHarness(native) {
  const messages=[],tracks=[],events={},status={};
  const bridge={postMessage:data=>messages.push(JSON.parse(data))};
  const app=createContext({
    window:{TouchlineAlerts:native?bridge:null,addEventListener(){}},
    document:{addEventListener(name,fn){(events[name]??=[]).push(fn);}},
    setTimeout:()=>1,clearTimeout(){},setInterval(){},
    $:id=>id==='soundTestStatus'?status:{cloneNode(){
      const audio={id,paused:true,pause(){this.paused=true;},async play(){this.paused=false;}};
      tracks.push(audio);
      return audio;
    }}
  });
  vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),app);
  app.bindLiveAlerts();
  const button=event=>({dataset:{testSound:event},textContent:event,setAttribute(name,value){this[name]=value;}});
  return {app,button,tracks,status,events,bridge,messages};
}

test('web previews play every alert sound and stop on repeat, switch, collapse and completion',async()=>{
  const {app,button,tracks,events}=soundPreviewHarness(false);
  assert.equal((app.soundTestPanel().match(/data-test-sound=/g)||[]).length,11);
  const a=button('FIRST_HALF_START'),b=button('FIRST_HALF_END');
  await app.testAlertSound(a);
  assert.equal(a['aria-pressed'],'true');
  await app.testAlertSound(b);
  assert.equal(tracks[0].paused,true);
  tracks[0].onended();
  assert.equal(b['aria-pressed'],'true');
  await app.testAlertSound(b);
  assert.equal(tracks[1].paused,true);
  const c=button('SECOND_HALF_END');
  await app.testAlertSound(c);
  events.toggle[0]({target:{open:false,contains:el=>el===c}});
  assert.equal(tracks[2].paused,true);
  const d=button('GOAL');
  await app.testAlertSound(d);
  tracks[3].onended();
  assert.equal(d['aria-pressed'],'false');
  assert.deepEqual(tracks.map(t=>t.id),['sound-alert_kickoff','sound-whistle_halftime','sound-alert_full_time','sound-goal_cheer']);
});

test('Android tests send only preview commands, handle muted settings and ignore late replies',async()=>{
  const {app,button,tracks,status,bridge,messages}=soundPreviewHarness(true);
  assert.equal((app.soundTestPanel().match(/data-test-sound=/g)||[]).length,12);
  const a=button('GOAL'),b=button('DEFAULT');
  await app.testAlertSound(a);
  await app.testAlertSound(b);
  assert.deepEqual(messages.map(m=>m.type),['tracker-status','preview-sound','stop-sound','preview-sound']);
  assert.equal(messages[1].event,'GOAL');
  assert.equal(messages[3].event,'DEFAULT');
  bridge.onmessage({data:'preview:1:done'});
  assert.equal(b['aria-pressed'],'true');
  bridge.onmessage({data:'preview:2:muted'});
  assert.match(status.textContent,/notification volume/);
  assert.equal(b['aria-pressed'],'false');
  await app.testAlertSound(a);
  bridge.onmessage({data:'preview:3:silent'});
  assert.match(status.textContent,/Android notification settings/);
  assert.equal(tracks.length,0);
  assert.equal(vm.runInContext('subscriptions.size+followedClubs.size',app),0);
});

test('goal alerts and match whistles play once without a second notification sound',async()=>{
  const played=[],notices=[],native=[],tracks=new Map();
  class Notification {
    static permission='granted';
    constructor(title,options){notices.push(options);}
  }
  const app=createContext({
    window:{Notification,document:{hasFocus:()=>false}},document:{hidden:false},players:[],clubFeed:feed,
    $:id=>{
      if (!tracks.has(id)) tracks.set(id,{
        paused:true, pause(){this.paused=true;},
        async play(){this.paused=false;played.push(id);}
      });
      return tracks.get(id);
    }
  });
  vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),app);
  app.announce=()=>{};
  const watches=vm.runInContext('subscriptions',app);
  const watch=id=>watches.set(id,{title:'Fulham vs Brentford',since:0,seen:[]});
  const eventTypes=['FIRST_HALF_START','FIRST_HALF_END','SECOND_HALF_START','GOAL','SECOND_HALF_END'];
  const timeline=eventTypes.map((eventType,i)=>({eventType,minutes:i,isoTimestampUtc:new Date().toISOString()}));
  watch('2645337');
  app.handleIncidents('2645337',{timeline});
  app.handleIncidents('2645337',{timeline});
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(played,['sound-alert_kickoff','sound-whistle_halftime','sound-alert_second_half','sound-goal_cheer','sound-alert_full_time']);
  assert.equal(notices.length,5);
  assert.equal(notices.filter(n=>n.silent).length,5);
  await app.webMatchAlert('SECOND_HALF_END','Full time','Another fixture','other');
  assert.equal(played.length,5);
  tracks.get('sound-alert_kickoff').play=async()=>{throw Error('Autoplay blocked');};
  await app.webMatchAlert('FIRST_HALF_START','Kickoff','Another fixture','later');
  assert.equal(notices.at(-1).silent,undefined);
  app.window.TouchlineAlerts={postMessage:s=>native.push(JSON.parse(s))};
  watch('2645338');
  app.handleIncidents('2645338',{timeline});
  assert.deepEqual(native.map(n=>n.incident.eventType),eventTypes);
  assert.equal(played.length,5);
  assert.equal(notices.length,7);
});

test('each kind of event plays its own sound and only goals use the cheer',async()=>{
  const played=[];
  const app=createContext({window:{},document:{hidden:false},$:id=>({pause(){},async play(){played.push(id);}})});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),app);
  for (const type of ['OWN_GOAL','PENALTY_SCORED','PENALTY_MISSED','PENALTY_SAVED','PENALTY_AWARDED',
                       'VAR_GOAL_AWARDED','VAR_GOAL_DISALLOWED','GOAL_DISALLOWED','RED_CARD','MATCH_SUSPENDED'])
    await app.webMatchAlert(type,type,'Test fixture',type);
  assert.deepEqual(played,['goal_cheer','goal_cheer','alert_penalty_missed','alert_penalty_missed','alert_penalty',
    'alert_var','alert_var','alert_var','alert_red_card'].map(name=>'sound-'+name));
});

test('the phone, the website and the backup site use the same alert sounds',()=>{
  const read=file=>fs.readFileSync(__dirname+'/'+file,'utf8');
  const app=createContext({window:{},document:{}});
  vm.runInContext(read('dist/live-alerts.js'),app);
  const web=JSON.parse(vm.runInContext('JSON.stringify(alertSounds)',app)),phone={};
  const java=read('android/app/src/main/java/com/agrimmodgil/touchline/MatchAlerts.java').match(/enum MatchSound \{([\s\S]*?);/)[1];
  for (const [,name,events] of java.matchAll(/R\.raw\.(\w+), (?:null|"\w+"), ([^)]+)\)/g))
    for (const [,event] of events.matchAll(/"(\w+)"/g)) phone[event]=name;
  assert.deepEqual(phone,web);
  const files=fs.readdirSync(__dirname+'/android/app/src/main/res/raw').map(f=>f.replace('.mp3','')).sort();
  assert.deepEqual([...new Set(Object.values(web))].sort(),files);
  for (const host of ['cloudflare/build.mjs','streamlit_app.py'])
    for (const name of files) assert.match(read(host),new RegExp('[\'"]'+name+'[\'"]'),host);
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

test('without a match report the timeline takes its minutes from the league',()=>{
  const source=fs.readFileSync(__dirname+'/dist/match-centre.js','utf8');
  const scope=createContext({players:[{id:'1',kit:'11',name:'Ann'},{id:'2',kit:'22',name:'Bo'},{id:'3',kit:'33',name:'Cy'}]});
  vm.runInContext(source.slice(source.indexOf('function fixtureActions('),source.indexOf('function timelineEntry(')),scope);
  vm.runInContext(source.slice(source.indexOf('function leagueMinute('),source.indexOf('// Annotate a copy')),scope);
  const actions=[{identifier:'goals_scored',h:[{element:1,value:2}],a:[{element:2,value:1}]},
    {identifier:'yellow_cards',h:[],a:[{element:3,value:1}]},{identifier:'assists',h:[{element:3,value:1}],a:[]}];
  const event=(eventType,playerId,minutes)=>({eventType,playerId,minutes,seconds:10,periodId:'1'});
  const timeline=[event('GOAL','11',8),event('GOAL','22',23),event('PENALTY_SCORED','11',46)];
  const shown=list=>list.map(e=>[e.kind,e.detail,e.time,e.home].join()).join('|');
  assert.equal(shown(scope.fixtureActions({actions},timeline)),'Goal,Ann,9,true|Goal,Ann,45+2,true|Goal,Bo,24,false|Yellow card,Cy,,false');
  // A goal that one feed has not caught up with keeps its count instead of a wrong minute.
  assert.equal(shown(scope.fixtureActions({actions},timeline.slice(0,1))),'Goal,Ann × 2,,true|Goal,Bo,,false|Yellow card,Cy,,false');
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
  const rows=[{teamId:'7',stats:{totalScoringAtt:9,fouls:0,fkFoulLost:3}},{teamId:'9',stats:{totalScoringAtt:4,fouls:0,fkFoulLost:1}}];
  assert.equal(context.statsForGame(rows,9,7).Shots.join(),'4,9');
  assert.equal(context.statsForGame(rows,9,7)['Fouls committed'].join(),'1,3');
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

test('starters stay on the pitch and changes, cards and ratings follow substitutes on the bench',()=>{
  const app=createContext({escapeText:String});
  for(const file of ['clubs','match-centre']) vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),app);
  const base={rows:[[{name:'A',opta:'10',rating:6.7}]],bench:[{name:'B',opta:'11',rating:7.2},{name:'C',opta:'12'}]};
  const events=[{home:true,time:'60',kind:'Yellow card',detail:'A'},
    {home:true,time:'66',kind:'Substitution',detail:'B on · A off'}];
  const timeline=[{eventType:'PLAYER_SUBSTITUTE_ON',playerId:'12',minutes:92,periodId:'2'},
    {eventType:'PLAYER_SUBSTITUTE_OFF',playerId:'11',minutes:92,periodId:'2'},
    {eventType:'RED_CARD',playerId:'12',minutes:94,periodId:'2'}];
  const sheet=app.matchSheet(base,true,events,timeline);
  const html=app.lineupPitch(sheet,true);
  const bench=app.benchList(sheet,true);
  for (const marker of ['↓66′','Yellow card','6.7','>A<']) assert.ok(html.includes(marker),marker);
  for (const marker of ['→ 66′','→ 90+3′','← 90+3′','Red card','7.2','>B<','>C<']) {
    assert.ok(bench.includes(marker),marker);
    assert.ok(!html.includes(marker),marker);
  }
  assert.doesNotMatch(app.lineupPitch(sheet)+app.benchList(sheet),/sub-marker|Subbed off|player-card|match-rating/);
  assert.equal(base.rows[0][0].subOff,undefined);
});

test('a pitch token keeps its number behind a headshot and survives a missing one',()=>{
  const app=createContext({escapeText:String,lineupPhoto:p=>p.opta==='10'?'face.png':''});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8'),app);
  const html=app.lineupPitch({rows:[[{name:'A',opta:'10',number:7},{name:'B',number:9}]],bench:[]});
  assert.match(html,/>7<img[^>]+src="face\.png"[^>]+onerror="this\.hidden=true"/);
  assert.match(html,/>9<\/span>/);
  assert.equal(html.match(/<img/g).length,1);
});

test('the stage shows the next kickoff, then the live score, and only its own button opens the match',()=>{
  const host={},root={style:{setProperty(){}},toggleAttribute(name,on){this[name]=on;}},opened=[];
  const app=notificationApp({$:id=>id==='nextMatch'?host:null,document:{documentElement:root},escapeText:String});
  app.showMatch=g=>opened.push(['live',g.id]);
  app.showFixturePreview=g=>opened.push(['preview',g.id]);
  const names=new Map([[3,'Arsenal'],[7,'Aston Villa']]),soon=new Date();
  soon.setHours(20,0,0,0);
  const game={id:'1',home:3,away:7,time:soon.getTime()};
  const click=target=>host.onclick({target:{closest:selector=>selector===target?{}:null}});
  app.drawStage(game,names,true);
  assert.match(host.innerHTML,/Next up at Emirates Stadium/);
  assert.match(host.innerHTML,/<small>Tonight<\/small>/);
  click('[data-watch]');
  assert.deepEqual(opened,[]);
  click('[data-open-stage]');
  app.drawStage({...game,live:true,scores:[2,1],minute:67},names,true);
  assert.match(host.innerHTML,/Live at Emirates Stadium/);
  assert.match(host.innerHTML,/2 – 1/);
  assert.match(host.innerHTML,/data-clock="1">Live · 67′/);
  click('[data-open-stage]');
  assert.deepEqual(opened,[['preview','1'],['live','1']]);
  app.drawStage(undefined,names,true);
  assert.equal(host.innerHTML,'');
  assert.equal(root['data-stage'],false);
});

test('a stacked table labels every cell with its column',()=>{
  const source=fs.readFileSync(__dirname+'/dist/app.js','utf8');
  const app=createContext({});
  const start=source.indexOf('function table(headers'),end=source.indexOf('\n}',start)+2;
  vm.runInContext(source.slice(start,end),app);
  const html=app.table(['Player','Age'],'<tr class="x"><td>A</td><td class="num">20</td></tr><tr><td>B</td><td>21</td></tr>',true);
  assert.match(html,/class="stacked"/);
  assert.equal(html.match(/<td data-label="Player"/g).length,2);
  assert.match(html,/<td data-label="Age" class="num">20/);
  assert.doesNotMatch(app.table(['Player'],'<tr><td>A</td></tr>'),/data-label|stacked/);
});

test('one ball or boot for each confirmed contribution, including substitutes and late corrections',()=>{
  const app=createContext({escapeText:String,players:[]});
  for(const file of ['clubs','match-centre']) vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),app);
  const sheet={rows:[[{name:'A',opta:'10',fotmob:'1'}]],bench:[{name:'B',opta:'11',fotmob:'2',subOn:'5'}]};
  const roster=[...sheet.rows[0],...sheet.bench];
  const game={home:3,away:7,scores:[4,0]};
  const report={events:[
    {home:true,kind:'Goal',time:'10',detail:'B · assist by A'},
    {home:true,kind:'Goal',time:'15',detail:'B',player:2,assist:1},
    {home:true,kind:'Goal',time:'20',detail:'A · Penalty'},
    {home:true,kind:'Own goal',time:'25',detail:'A'}]};
  const refresh=()=>app.scoringSummary(game,report,[],roster,[sheet]);
  refresh();refresh();
  const pitch=app.lineupPitch(sheet,true),bench=app.benchList(sheet,true);
  assert.equal(pitch.match(/goal-ball/g).length,1);
  assert.equal(pitch.match(/assist-boot/g).length,1);
  assert.match(pitch,/aria-label="2 assists">.*<b>2<\/b>/);
  assert.equal(bench.match(/goal-ball/g).length,2);
  assert.doesNotMatch(bench,/assist-boot/);
  game.scores=[0,0];refresh();
  assert.doesNotMatch(app.lineupPitch(sheet,true)+app.benchList(sheet,true),/goal-ball|assist-boot/);
  game.scores=[1,0];
  app.scoringSummary(game,null,[{teamId:'3',eventType:'GOAL',minutes:9,playerId:'11'}],roster,[sheet]);
  assert.equal(sheet.bench[0].goals,1);
});

test('scoreboard sorts scorers, credits own goals to the opponent and hides stale goals',()=>{
  const app=createContext({escapeText:String,players:[]});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/match-centre.js','utf8'),app);
  const game={home:3,away:7,scores:[2,1]};
  const report={events:[{time:'90+4',home:true,kind:'Goal',detail:'A · Penalty'},
    {time:'45+2',home:true,kind:'Goal',detail:'B · assist by C'}]};
  const timeline=[{playerId:'12',teamId:'3',periodId:'1',minutes:41,eventType:'OWN_GOAL'}];
  const summary=()=>app.scoringSummary(game,report,timeline,[{name:'D',opta:'12'}]);
  assert.match(summary()[0],/B .*45\+2′.*A \(pen\).*90\+4′/);
  assert.match(summary()[1],/D \(OG\).*42′/);
  assert.equal(app.leagueMinute({minutes:74,seconds:0,periodId:'2',eventType:'GOAL'}),'74');
  game.scores=[2,0];
  assert.equal(summary()[1],'');
});

test('a new goal joins the timeline before the match report has it, and only once',()=>{
  const app=createContext({escapeText:String,players:[{id:'1',kit:'10',name:'A'},{id:'2',kit:'11',name:'B'},{id:'3',kit:'20',name:'C'}]});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/match-centre.js','utf8'),app);
  const roster=[{name:'A',opta:'10',fotmob:'1'},{name:'B',opta:'11',fotmob:'2'},{name:'C',opta:'20',fotmob:'3'}];
  const event=(eventType,playerId,teamId,minutes)=>({eventType,playerId,teamId,minutes,seconds:5,periodId:'1'});
  const game={home:3,away:7,scores:[2,0],actions:[{identifier:'goals_scored',h:[{element:1,value:1}],a:[]}]};
  const report={events:[{time:'9',home:true,kind:'Goal',detail:'A · assist by B',player:1},{time:'30',home:false,kind:'Yellow card',detail:'C',player:3}]};
  const timeline=[event('GOAL','10','3',8),event('GOAL','11','3',23)];
  const shown=(r=report)=>app.timelineEvents(game,r,timeline,roster).map(e=>e.time+' '+e.kind+' '+e.detail+' '+(e.home?'h':'a')).join('|');
  assert.equal(shown(),'9 Goal A · assist by B h|24 Goal B h|30 Yellow card C a');
  // The report arrives with the same goal a minute later: still one goal, now with its assist.
  report.events.push({time:'25',home:true,kind:'Goal',detail:'B · assist by A',player:2});
  assert.equal(shown(),'9 Goal A · assist by B h|25 Goal B · assist by A h|30 Yellow card C a');
  // Two goals by one player in consecutive minutes stay two goals.
  timeline.push(event('GOAL','11','3',25));
  game.scores=[3,0];
  assert.equal(shown(),'9 Goal A · assist by B h|25 Goal B · assist by A h|26 Goal B h|30 Yellow card C a');
  // A goal taken off the score is not added back, and a score without its scorer adds nothing.
  game.scores=[2,0];
  assert.equal(shown(),'9 Goal A · assist by B h|25 Goal B · assist by A h|30 Yellow card C a');
  // An own goal counts for the other side, and its commentary still looks for the scorer's team.
  timeline.push(event('OWN_GOAL','20','7',39));
  game.scores=[4,0];
  assert.match(shown(),/40 Own goal C h$/);
  const own=app.timelineEvents(game,report,timeline,roster).at(-1);
  vm.runInContext(fs.readFileSync(__dirname+'/dist/commentary.js','utf8'),app);
  assert.equal(app.commentaryTarget({game,report},own).team,'7');
  // Without any report, the league's goals replace the untimed ones.
  assert.equal(shown(null),'9 Goal A h|24 Goal B h|26 Goal B h|40 Own goal C h');
  game.scores=[5,0];
  assert.equal(shown(null),'9 Goal A h');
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
    Array.from({length:22},(_,i)=>i+',26-27-prem-test,90,2,3,0').join('\n');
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
  // Leader totals start from the published figures, and a missing value keeps the old one.
  Object.assign(base[0],{totals:{expected_goals:1.2,tackles:3}});
  Object.assign(rows[0],{expected_goals:'0.45',saves:0,clean_sheets:1});
  for (let i=0;i<2;i++) assert.deepEqual({...context.playerUpdates(base,finals,feed.fplTeams,null,week).get('0').totals},
    {expected_goals:1.65,expected_assists:0,clean_sheets:1,saves:0,tackles:3,recoveries:0});
  Object.assign(rows[0],{expected_goals:'1.65',tackles:4});
  const settled=context.playerUpdates(base,finals,feed.fplTeams,{elements:rows},null).get('0').totals;
  assert.equal(settled.expected_goals,1.65);
  assert.equal(settled.tackles,4);
  assert.equal(context.playerUpdates(base,finals,feed.fplTeams,null,week).get('1').totals,undefined);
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

// A league outside England, read from the same saved page as the Android tests.
const leaguePage=JSON.parse(fs.readFileSync(__dirname+'/android/app/src/test/resources/league-page.json','utf8'));
function leagueScope(id='laliga') {
  const scope=createContext({Intl,Date,AbortSignal,setTimeout(){},isFinal:f=>f.finished===true,
    localStorage:{getItem:()=>id,setItem(){}},escapeText:String,lineup:null});
  // These come from leagues.js itself.
  for (const key of Object.keys(leagueHelpers)) delete scope[key];
  vm.runInContext(fs.readFileSync(__dirname+'/dist/leagues.js','utf8'),scope);
  return scope;
}

test('a league page match gives the same events as the Android app',()=>{
  const scope=leagueScope();
  const events=Array.from(scope.pageTimeline(leaguePage),e=>[e.eventType,e.teamId??'',e.playerId??'',e.playerName??'',
    e.minutes??'',e.periodId??'',e.isoTimestampUtc].join('|'));
  assert.deepEqual(events,leaguePage.expected);
  const {summary}=scope.pagePulse(leaguePage);
  assert.deepEqual([summary.period,summary.homeTeam.score,summary.awayTeam.score],['FullTime',3,2]);
});

test('a league page match clock covers each half and waits for kickoff',()=>{
  const scope=leagueScope(), live=structuredClone(leaguePage), {status}=live.header;
  Object.assign(status,{finished:false,liveTime:{short:'47’'}});
  assert.equal(scope.pagePulse(live).summary.period,'SecondHalf');
  assert.equal(scope.pagePulse(live).summary.clock,47);
  status.halfs.secondHalfStarted='';
  assert.equal(scope.pagePulse(live).summary.period,'HalfTime');
  status.halfs.firstHalfEnded='';
  assert.equal(scope.pagePulse(live).summary.period,'FirstHalf');
  status.started=false;
  assert.equal(scope.pagePulse(live),null);
  // Summer time in Norway is two hours ahead of UTC, and one in winter.
  assert.equal(scope.halfTime('15.08.2026 19:30:10'),Date.parse('2026-08-15T17:30:10Z'));
  assert.equal(scope.halfTime('22.11.2026 14:03:12'),Date.parse('2026-11-22T13:03:12Z'));
  assert.ok(Number.isNaN(scope.halfTime('')));
});

test('a league page lineup counts only when confirmed and complete',()=>{
  const scope=leagueScope(), page=structuredClone(leaguePage), sheets=scope.pageSheets(page);
  assert.equal(sheets.home_team.teamId,8634);
  assert.deepEqual(Array.from(sheets.home_team.formation.lineup,row=>row.length),[1,4,2,3,1]);
  page.content.lineup.awayTeam.starters.pop();
  assert.equal(scope.pageSheets(page).away_team,null);
  page.content.lineup.lineupType='predicted';
  assert.equal(scope.pageSheets(page),null);
});

test('league page commentary tells each event once, newest first',()=>{
  const rows=Array.from(leagueScope().pageCommentary(leaguePage).data);
  assert.equal(rows[0].comment,'Match ends, Barcelona 3, Villarreal 2.');
  assert.deepEqual(rows.map(r=>r.timestamp),rows.map(r=>r.timestamp).toSorted().reverse());
  const said=text=>rows.filter(r=>r.comment.includes(text)).length;
  assert.equal(said('Own goal by Pau Navarro. Barcelona 3–2 Villarreal.'),1);
  assert.equal(said('Penalty missed by Lamine Yamal (Barcelona).'),1);
  assert.equal(said('hits the woodwork'),0,'the missed penalty already has an entry');
  assert.equal(said('VAR decision: penalty awarded · Barcelona.'),1);
});

test('a league page table ignores a match moved forward from a later week',()=>{
  const scope=leagueScope(), match=(id,round,status)=>({id:String(id),round:String(round),home:{id:'1'},away:{id:'2'},
    status:{utcTime:'2026-12-20T20:00:00.000Z',...status}});
  const done={started:true,finished:true,scoreStr:'2 - 1'};
  const page={details:{id:87},fixtures:{allMatches:[...Array.from({length:10},(_,i)=>match(i+1,17,done)),match(20,23,done),
    match(21,18,{started:true,scoreStr:'0 - 1',liveTime:{short:'12’'},halfs:{firstHalfStarted:'20.12.2026 21:00:00'}}),
    match(22,19,{cancelled:true}),...Array.from({length:6},(_,i)=>match(30+i,30,{}))]},
    table:[{data:{table:{all:[{id:1,idx:1,played:1,wins:1,draws:0,losses:0,scoresStr:'2-1',pts:3}]}}}]};
  const fixtures=scope.pageFixtures(page), by=code=>fixtures.find(f=>f.code===code);
  assert.deepEqual([by(21).started,by(21).period,by(21).minutes,by(21).team_a_score],[true,'FirstHalf',12,1]);
  assert.equal(by(22).kickoff_time,null);
  assert.equal(by(30).provisional_start_time,true);
  assert.equal(scope.pageTable(page,fixtures).matchweek,17);
  assert.equal(scope.pageFixtures({...page,details:{id:54}}),null);
});

test('a saved league choice opens first and an unknown one falls back to the Premier League',()=>{
  const open=id=>vm.runInContext('league.id',leagueScope(id));
  assert.equal(open('laliga'),'laliga');
  assert.equal(open('closed-league'),'premier-league');
  assert.equal(open(null),'premier-league');
});

test('a bell for another league keeps working while the Premier League is open',()=>{
  const calls=[], now=Date.parse('2026-11-22T13:30:00Z');
  const scope=createContext({Date,navigator:{onLine:true}});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/live-alerts.js','utf8'),scope);
  Object.assign(scope,{checkPulse:f=>calls.push([f.code,...f.codes]),kickoffReminder:(...a)=>calls.push(['remind',a[0]]),saveWatches(){},nativeAlert:d=>calls.push([d.type,d.id])});
  const watch=(league,kickoff)=>({league,kickoff:Date.parse(kickoff),codes:[8634,10205],seen:[]});
  vm.runInContext('subscriptions',scope).set('5868133',watch('laliga','2026-11-22T13:00:00Z'));
  vm.runInContext('subscriptions',scope).set('2645380',watch('premier-league','2026-11-22T13:00:00Z'));
  vm.runInContext('subscriptions',scope).set('5868134',watch('laliga','2026-11-22T20:00:00Z'));
  assert.deepEqual(Array.from(scope.pollOtherLeagues(now,false),f=>f.code),[5868134]);
  assert.deepEqual(calls,[[5868133,8634,10205],['remind','5868134']]);
  calls.length=0;
  scope.pollOtherLeagues(Date.parse('2026-11-22T18:00:00Z'),false);
  assert.deepEqual(calls[0],['off','5868133'],'the bell ends with the match');
});

test('bells pick up new kickoff times for a league that is not on screen',async()=>{
  const scope=leagueScope('premier-league'), moved=[];
  const match={id:'5868187',round:'18',home:{id:'1'},away:{id:'2'},status:{utcTime:'2027-01-03T20:00:00.000Z'}};
  Object.assign(scope,{subscriptions:new Map([['5868187',{league:'laliga',kickoff:1}]]),$:()=>({open:false}),
    moveKickoff:(id,watch,time)=>moved.push([id,time]),livePage:async()=>({details:{id:87},fixtures:{allMatches:[match]}})});
  await scope.readKickoff(vm.runInContext('leagues[1]',scope));
  assert.deepEqual(moved,[['5868187',Date.parse('2027-01-03T20:00:00Z')]]);
});

test('a page from another league is read again only once FotMob has renewed it',async()=>{
  const scope=leagueScope(), asked=[];
  let until=Date.now()+300000;
  Object.assign(scope,{embedded:false,android:false,pagesHost:true,fetch:async url=>{
    asked.push(url);
    return {ok:true,headers:new Map([['X-Fresh-Until',String(until)]]),json:async()=>({copy:asked.length})};
  }});
  assert.equal((await scope.livePage('match/5868133')).copy,1);
  assert.equal((await scope.livePage('match/5868133')).copy,1,'still the newest copy');
  until=0;
  assert.equal((await scope.livePage('match/5868134')).copy,2);
  assert.equal((await scope.livePage('match/5868134')).copy,3,'a newer copy may be there');
  const kickoff=Date.parse('2027-01-03T20:00:00Z');
  assert.deepEqual([-601,-600,0,119,120].map(s=>scope.pageQuiet(kickoff,kickoff+s*1000)),[false,true,true,true,false]);
});

test('an older copy of a page never replaces a newer one, but a correction does',async()=>{
  const scope=leagueScope(), copy=(long,score,more={})=>{
    const page=structuredClone(leaguePage);
    Object.assign(page.header.status,{finished:false,liveTime:{short:parseInt(long,10)+'’',long}},more);
    page.header.teams[0].score=score;
    return page;
  };
  const read=page=>scope.newestPage('5868133',page).header.teams[0].score;
  assert.deepEqual([read(copy('60:10',1)),read(copy('70:20',2)),read(copy('60:10',1)),read(copy('72:00',1))],[1,2,2,1]);
  const done=structuredClone(leaguePage);
  assert.deepEqual([read(done),read(copy('90:40',2))],[3,3],'full time stays');
  const first=copy('45:00',0);
  first.header.status.halfs={firstHalfStarted:'22.11.2026 14:03:12'};
  first.header.status.liveTime.long='45+2:30';
  assert.equal(scope.pageTime(first),Date.parse('2026-11-22T13:50:42Z'));
  first.header.status.started=false;
  assert.equal(scope.pageTime(first),0);
});

test('a quicker score shows first, until the match page has something newer',()=>{
  const id='5868187', start=Date.now()-60*60000;
  const scope=createContext({});
  for (const file of ['fulltime','live-alerts','fixtures']) vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),scope);
  Object.assign(scope,{pagedMatches:new Map([[id,{}]]),pulseLife:()=>75000,pollFrame(){},clubFeed:{fplTeams:{1:1,2:2}},scoredSchedule:()=>[],syncOpenMatch(){},
    onFixturePage:()=>false,onTablePage:()=>false,openGame:null,fixtureList:null,fixtureValidUntil:Infinity,$:()=>({}),handleIncidents(){}});
  const f={code:Number(id),team_h:1,team_a:2}, feeds=vm.runInContext('scoreFeeds',scope);
  const shown=()=>{const {period,scores}=feeds.get(id);return period+' '+scores.join('–');};
  const page=(minute,scores,period='SecondHalf')=>{
    const feed=feeds.get(id) || {};
    feed.page={at:start+minute*60000,summary:{matchId:id,seasonId:season.id,competitionId:'8',period,clock:minute,
      homeTeam:{id:1,score:scores[0]},awayTeam:{id:2,score:scores[1]}},timeline:[]};
    scope.acceptPulse(f,scope.latestScore(feed.page,feed.fast),feed.page.timeline,null,feed);
    return shown();
  };
  const quick=(minute,scores,period='SecondHalf',more={})=>{
    scope.receiveScore(f,{period,minute,scores,...more},start+minute*60000);
    return shown();
  };
  assert.equal(quick(20,[1,0],'FirstHalf'),'FirstHalf 1–0','before the first page');
  assert.equal(page(12,[0,0],'FirstHalf'),'FirstHalf 1–0','the page is older');
  assert.equal(quick(50,[2,0]),'SecondHalf 2–0');
  assert.equal(quick(52,[1,0]),'SecondHalf 1–0','a goal taken away by VAR');
  assert.equal(page(55,[1,1]),'SecondHalf 1–1','the page is newer');
  // A source that stopped at minute 52 repeats itself. Its old score must not return.
  scope.receiveScore(f,{period:'SecondHalf',minute:52,scores:[1,0]},start+59*60000);
  assert.equal(shown(),'SecondHalf 1–1');
  // OpenLigaDB says when it was edited, and never names the half.
  assert.equal(quick(59,[2,1],null,{changed:start+58*60000}),'SecondHalf 2–1');
  assert.equal(quick(59,[0,0],null,{changed:start+10*60000}),'SecondHalf 1–1');
  assert.equal(page(30,[0,0],'HalfTime'),'HalfTime 0–0');
  assert.equal(quick(59,[1,0],null,{changed:start+50*60000}),'Live 1–0','play is on again');
  assert.equal(quick(60,[1,0],'FullTime'),'FullTime 1–0');
  assert.equal(page(59,[1,0],'FullTime'),'FullTime 1–0');
});

// The Android app's QuickScores.step is checked against the same readings.
test('a quicker source gives the same steps as the Android app',()=>{
  const cases=JSON.parse(fs.readFileSync(__dirname+'/android/app/src/test/resources/score-steps.json','utf8'));
  const app=notificationApp(), kickoff=1_798_000_000_000;
  for (const {name,followed,readings} of cases) {
    const state={};
    for (const {minute,scores,period,steps} of readings) {
      const at=kickoff+minute*60000, row={scores,period,read:at}, since=kickoff+followed*60000;
      assert.deepEqual([...app.scoreSteps(state,row,since,kickoff,at)],steps,name+' at '+minute);
      assert.deepEqual([...app.scoreSteps(state,row,since,kickoff,at+5000)],[],name+' again');
    }
  }
});

test('a goal from a quicker source is announced once, and the page only adds the scorer on Android',()=>{
  const id='5868187', now=Date.now(), kickoff=now-30*60000, told=[], sent=[];
  const app=notificationApp();
  Object.assign(app,{announce:(...a)=>told.push(a.slice(0,2)),nativeAlert:d=>sent.push(d),saveWatches(){}});
  const watch={title:'Barcelona vs Villarreal',league:'laliga',codes:[8634,10205],8634:'Barcelona',10205:'Villarreal',
    since:kickoff-3600000,kickoff,seen:[]};
  vm.runInContext('subscriptions',app).set(id,watch);
  const quick=(minute,scores,period='FirstHalf')=>app.quickAlerts(id,{scores,period,minute,read:kickoff+minute*60000},kickoff+minute*60000);
  const goal=(minute,scores,playerId)=>({eventType:'GOAL',teamId:'8634',playerId,playerName:'Lamine Yamal',minutes:minute-1,periodId:'1',scores,
    isoTimestampUtc:new Date(kickoff+minute*60000).toISOString()});
  quick(2,[0,0]);
  quick(12,[1,0]);
  assert.deepEqual(told,[['Kickoff','Barcelona 0–0 Villarreal'],['Goal · Barcelona','Barcelona 1–0 Villarreal']]);
  app.handleIncidents(id,{timeline:[goal(11,[1,0],'77')],page:{at:now}});
  assert.equal(told.length,2,'the page brings the same goal');
  assert.deepEqual(sent.map(d=>d.key),['Kickoff||||','score|1-0','Goal|1|10|8634|77']);
  // VAR takes it away. A page from before that still lists it, and must not bring it back.
  quick(14,[0,0]);
  assert.equal(told.length,2,'one lower reading may be a mistake');
  quick(16,[0,0]);
  assert.deepEqual(told.at(-1),['Score corrected','Barcelona 0–0 Villarreal']);
  watch.seen=watch.seen.filter(key=>!key.startsWith('Goal|'));
  app.handleIncidents(id,{timeline:[goal(11,[1,0],'77')],page:{at:kickoff+13*60000}});
  assert.equal(told.length,3);
  // The page can also be first. The quicker source then says nothing new.
  app.handleIncidents(id,{timeline:[goal(24,[1,0],'77')],page:{at:now}});
  quick(26,[1,0]);
  assert.deepEqual(told.slice(3),[['Goal · Lamine Yamal','Barcelona 1–0 Villarreal']]);
});

test('the alerts panel says what is missing and offers a test with the phone locked',()=>{
  const app=notificationApp(), panel=state=>{vm.runInContext('trackerState='+JSON.stringify(state),app);return app.trackerControl();};
  assert.match(panel('ready'),/phone locked or Farpost closed[\s\S]*>Turn off<[\s\S]*data-locked-test/);
  assert.match(panel('battery'),/battery limits[\s\S]*>Finish setup<[\s\S]*>Turn off<[\s\S]*data-locked-test/);
  assert.match(panel('off'),/>Turn on</);
  let shown='';
  Object.assign(app,{escapeText:t=>String(t).replaceAll('<','&lt;'),openDialog:(title,html)=>shown=html});
  app.showAlertLog({rows:[{at:0,text:'Tracking started'},{at:60000,text:'Goal · <Leeds>'}],phone:'Phone · Android 16',battery:'Unrestricted',saver:false});
  assert.match(shown,/Phone · Android 16<br>Battery use: Unrestricted<\/p>[\s\S]*Goal · &lt;Leeds>[\s\S]*Tracking started/);
  assert.doesNotMatch(panel('notifications'),/data-locked-test/);
});

test('quick scores are asked for only while a match of the league on screen is on',async()=>{
  const scope=leagueScope(), asked=[], got=[], now=Date.now();
  const match={code:5868187,team_h:1,team_a:2,kickoff_time:new Date(now-600000).toISOString()};
  Object.assign(scope,{livePage:async path=>{asked.push(path);return {at:now,until:now+95000,matches:[{home:1,away:2,scores:[1,0]},{home:3,away:4,scores:[0,0]}]};},
    receiveScore:(f,row)=>got.push([f.code,...row.scores])});
  scope.pollScores([{...match,kickoff_time:new Date(now+600000).toISOString()}],now);
  scope.pollScores([{...match,finished:true}],now);
  assert.deepEqual(asked,[],'nothing is being played');
  scope.pollScores([match],now);
  scope.pollScores([match],now+20000);
  await new Promise(setImmediate);
  assert.deepEqual([asked,got],[['scores/87'],[[5868187,1,0]]]);
  scope.pollScores([match],now+94000);
  assert.equal(asked.length,1);
  scope.pollScores([match],now+95000);
  assert.equal(asked.length,2);
  const home=leagueScope('premier-league');
  home.livePage=()=>assert.fail('England keeps its own feeds');
  home.pollScores([match],now);
});

// The page that lists every league, with a small made-up schedule around the time given.
function allLeaguesScope(now) {
  const saved={'touchline-all-leagues':'on'}, scope=leagueScope('premier-league');
  Object.assign(scope,{localStorage:{getItem:key=>saved[key] ?? null,setItem:(key,value)=>{saved[key]=value;}},
    document:{hidden:false,querySelectorAll:()=>[]},navigator:{onLine:true},currentView:()=>scope.view || '#fixtures',$:()=>null});
  for (const file of ['fulltime','live-alerts','fixtures','all-leagues']) vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),scope);
  Object.assign(scope,{clubFeed:null,saveWatches(){},nativeAlert:()=>true,announce(){},requestWebAlerts(){}});
  const clubs=ids=>ids.map(id=>[id,'Club '+id]);
  const at=hours=>new Date(now+hours*3600000).toISOString().replace('.000Z','Z');
  const feed={schema:1,season:season.label,published:at(-1),leagues:[
    {id:'premier-league',clubs:clubs([3,7]),matches:[[2645380,19,3,7,at(-1),0],[2645381,18,7,3,at(-72),0,2,1]]},
    {id:'laliga',clubs:clubs([8370,9906]),matches:[[5868187,18,8370,9906,at(-.5),0],[5868188,19,9906,8370,at(24),1]]},
    {id:'serie-a',clubs:clubs([8529,10233]),matches:[[5749802,17,8529,10233,at(-.5),0]]}]};
  return {scope,feed,run:code=>vm.runInContext(code,scope)};
}

test('the list of all leagues groups matches by day and keeps a late match on today',()=>{
  const now=new Date(2027,0,3,0,20).getTime(), {scope,feed,run}=allLeaguesScope(now);
  assert.equal(scope.acceptSchedule({...feed,season:'1999/00'}),false);
  assert.equal(scope.acceptSchedule({...feed,leagues:[{...feed.leagues[0],matches:[['x']]}]}),false);
  assert.equal(scope.acceptSchedule(feed),true);
  assert.equal(scope.acceptSchedule(feed),false,'the same copy again');
  assert.equal(run('pagedMatches').has('5868187'),true);
  assert.equal(run('pagedMatches').has('2645380'),false,'England keeps its own feeds');
  run('scoreFeeds').set('2645380',{period:'SecondHalf',minute:60,scores:[1,0],checked:Date.now()});
  const strip=Array.from(scope.dayStrip(scope.matchesByDay(now),now),d=>[new Date(d.time).getDate(),d.count,d.live]);
  assert.deepEqual(strip,[[31,1,0],[2,2,0],[3,1,1],[4,1,0]]);
});

test('a full-time score stays in the list of all leagues until the schedule has it',()=>{
  const now=Date.now(), {scope,feed,run}=allLeaguesScope(now);
  scope.acceptSchedule(feed);
  const score=()=>{const f=scope.findMatch('2645380');return [f.started,f.finished,f.team_h_score,f.team_a_score];};
  assert.deepEqual(score(),[false,false,null,null]);
  run('scoreFeeds').set('2645380',{period:'FullTime',minute:90,scores:[2,2],checked:now});
  assert.deepEqual(score(),[true,true,2,2]);
  run('scoreFeeds').get('2645380').checked=now-3600000;
  assert.deepEqual(score(),[true,true,2,2]);
  const published=structuredClone(feed);
  published.published=new Date(now).toISOString();
  published.leagues[0].matches[0].push(2,1);
  assert.equal(scope.acceptSchedule(published),true);
  assert.deepEqual(score(),[true,true,2,1],'a correction in the schedule wins');
});

test('all leagues are followed live, and leagues with a shared allowance take turns',async()=>{
  const now=Date.now(), {scope,feed,run}=allLeaguesScope(now), pulses=[], asked=[];
  scope.acceptSchedule(feed);
  run('scheduleChecked='+(now+3600000));
  Object.assign(scope,{drawAllLeagues(){},checkPulse:f=>pulses.push([f.code,...f.codes]),
    livePage:async path=>{asked.push(path);return {at:now,until:now+95000,matches:[]};}});
  scope.pollAllLeagues(now);
  assert.deepEqual(pulses,[[2645380,3,7],[5868187,8370,9906],[5749802,8529,10233]]);
  assert.deepEqual(asked,['scores/87','scores/55']);
  await new Promise(setImmediate);
  scope.pollAllLeagues(now+100000);
  assert.equal(asked.length,2,'two leagues each wait twice as long');
  scope.pollAllLeagues(now+190000);
  assert.equal(asked.length,4);
  await new Promise(setImmediate);
  pulses.length=0;
  scope.view='#table';
  scope.pollAllLeagues(now+900000);
  assert.deepEqual([pulses.length,asked.length],[0,4],'nothing is read from another tab');
});

test('a bell in the list of all leagues belongs to the league of its match',()=>{
  const {scope,feed,run}=allLeaguesScope(Date.now());
  scope.acceptSchedule(feed);
  Object.assign(scope,{drawAllLeagues(){},pollLive(){},openGame:null,document:{querySelectorAll:()=>[],activeElement:null}});
  scope.toggleBell('5868188');
  const watch=run('subscriptions').get('5868188');
  assert.deepEqual([watch.league,watch.title,...watch.codes,watch[9906],watch.manual],['laliga','Club 9906 vs Club 8370',9906,8370,'Club 9906',true]);
  scope.toggleBell('5868188');
  assert.equal(run('subscriptions').size,0);
});

test('scores outside England come from match pages and wait for the whistle',()=>{
  const now=Date.now(), id='5868187', asked=[];
  const scope=createContext({});
  for (const file of ['fulltime','live-alerts','fixtures']) vm.runInContext(fs.readFileSync(__dirname+'/dist/'+file+'.js','utf8'),scope);
  const match={code:Number(id),started:false,kickoff_time:new Date(now-50*60000).toISOString(),team_h:1,team_a:2};
  Object.assign(scope,{pagedMatches:new Map([[id,{}]]),pulseLife:()=>75000,pageQuiet:kickoff=>now<kickoff+120000,
    document:{hidden:false,querySelectorAll:()=>[]},navigator:{onLine:true},currentView:()=>'#fixtures',openGame:null,openPreview:null,
    clubFeed:{upcoming:[match]},pollScores(){},checkPulse:f=>asked.push(f.code)});
  scope.pollLive();
  assert.deepEqual(asked,[Number(id)],'a match without a bell is read too');
  match.kickoff_time=new Date(now-60000).toISOString();
  scope.pollLive();
  assert.equal(asked.length,1,'the page is left alone until the match is under way');

  const feed={period:'FirstHalf',checked:now,scores:[1,0],minute:44,
    timeline:[{eventType:'FIRST_HALF_START',isoTimestampUtc:new Date(now-50*60000).toISOString()}]};
  vm.runInContext('scoreFeeds',scope).set(id,feed);
  assert.equal(scope.liveLabel({id},now),'Live · 45+');
  Object.assign(feed,{period:'SecondHalf',timeline:[{eventType:'SECOND_HALF_START',isoTimestampUtc:new Date(now-46*60000).toISOString()}]});
  assert.equal(scope.liveLabel({id},now),'Live · 90+');
  feed.checked=now-600000;
  assert.equal(scope.applyLatestScores([match])[0],match,'an old live score is dropped');
  feed.period='FullTime';
  assert.equal(scope.applyLatestScores([match])[0].finished,true,'a full-time score stays');
});

test('small headshots use the light photo and only tall league photos are enlarged',()=>{
  const source=fs.readFileSync(__dirname+'/dist/app.js','utf8'), css=fs.readFileSync(__dirname+'/dist/style.css','utf8');
  const scope=vm.createContext({escapeText:String,atHome:()=>scope.home,home:true,homeLeague:{id:'premier-league'}});
  vm.runInContext(source.slice(source.indexOf('const fromHome'),source.indexOf('let clubCodes'))+
    source.slice(source.indexOf('function avatarFallback'),source.indexOf('function ',source.indexOf('function playerAvatar')+10)),scope);
  // The finder lists players of other leagues, whose numbers can belong to someone else's photo here.
  const visitor={name:'Visitor',kit:'204480',fotmob:'204480',league:'laliga'};
  assert.doesNotMatch(scope.playerAvatar(visitor)+scope.kitUrl(visitor),/premierleague/);
  vm.runInContext(source.slice(source.indexOf('function kitUrl'),source.indexOf('let clubCodes'))+
    source.slice(source.indexOf('function avatarFallback'),source.indexOf('function ',source.indexOf('function playerAvatar')+10)),scope);
  const player={name:'Declan Rice',kit:'204480',fotmob:'606212'};
  assert.match(scope.playerAvatar(player),/class=""[^>]*src="[^"]*fotmob[^>]*data-kit="[^"]*premierleague/);
  assert.match(scope.playerAvatar({...player,fotmob:undefined}),/class="kit-avatar"[^>]*src="[^"]*premierleague/);
  const img={dataset:{kit:'league.png'}};
  scope.avatarFallback(img);
  assert.deepEqual([img.src,img.className,img.hidden],['league.png','kit-avatar',undefined]);
  scope.avatarFallback(img);
  assert.equal(img.hidden,true);
  scope.home=false;
  assert.match(scope.playerAvatar(player),/class=""[^>]*fotmob/);
  assert.doesNotMatch(scope.playerAvatar(player),/data-kit/);
  for (const [rule] of css.matchAll(/[^}]*series-avatar img[^}]*width:185%/g)) assert.match(rule,/img\.kit-avatar/);
});

test('drop-downs use the app\'s own menu and report choices like a select',()=>{
  const files=fs.readdirSync(__dirname+'/dist').filter(name=>name.endsWith('.js') || name==='index.html');
  for (const name of files.filter(name=>name!=='menus.js')) assert.doesNotMatch(fs.readFileSync(__dirname+'/dist/'+name,'utf8'),/<select/,name);
  const fired=[], button={id:'club',value:'7',setAttribute(key,value){this[key]=value;},dispatchEvent:event=>fired.push(event.type)};
  const dialog={dataset:{menu:'club'}};
  const scope=vm.createContext({escapeText:text=>String(text).replaceAll('&','&amp;'),Event,
    $:id=>id==='menuDialog'?dialog:button,dismissDialog:(box,after)=>after()});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/menus.js','utf8'),scope);
  const html=scope.picker('club','Club',[[0,'All & clubs'],[7,'Aston Villa']],7);
  assert.match(html,/value="7"[^>]*aria-label="Club: Aston Villa">Aston Villa</);
  assert.match(scope.picker('club','Club',[[0,'All & clubs'],[7,'Aston Villa']],99),/value="0"[^>]*>All &amp; clubs</);
  scope.chooseFromMenu({dataset:{choice:'1'}});
  assert.deepEqual(fired,[]); // Choosing the same value again changes nothing.
  scope.chooseFromMenu({dataset:{choice:'0'}});
  assert.deepEqual([button.value,button.textContent,button['aria-label'],fired.join()],['0','All & clubs','Club: All & clubs','change']);
});

test('a press dims its button until the finger lifts, and a scroll leaves it alone',()=>{
  const listeners={}, timers=[], dims=[];
  const host={closest:()=>host,matches:()=>false,animate(){const step={on:true,cancel(){this.on=false;}};dims.push(step);return step;}};
  const scope=vm.createContext({Math,document:{addEventListener:(type,run)=>{listeners[type]=run;}},
    setTimeout:run=>timers.push(run),clearTimeout:id=>{if (id) timers[id-1]=()=>{};}});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/touch.js','utf8'),scope);
  const at=(x,y)=>({target:{closest:selector=>selector.startsWith('input')?null:host},isPrimary:true,button:0,pointerType:'touch',clientX:x,clientY:y});
  const settle=()=>{while (timers.length) timers.shift()();};
  listeners.pointerdown(at(5,6)); listeners.pointerup();
  assert.deepEqual(dims.map(d=>d.on),[true]); // Quick tap
  settle();
  listeners.pointerdown(at(7,8)); timers.at(-1)();
  assert.deepEqual(dims.map(d=>d.on),[false,true]); // Held
  listeners.pointerup(); settle();
  assert.deepEqual(dims.map(d=>d.on),[false,false]); // Nothing stays dimmed.
  timers.length=0;
  listeners.pointerdown(at(5,5)); listeners.pointermove(at(5,30)); listeners.pointerup(); settle();
  listeners.pointerdown(at(5,5)); listeners.pointercancel(); settle();
  assert.equal(dims.length,2);
});

test('the opening screen leaves when the app is ready, or by itself if the app is held up',()=>{
  const page=fs.readFileSync(__dirname+'/dist/index.html','utf8');
  const script=page.slice(page.indexOf('<script>',page.indexOf('id="launch-screen"'))+8,page.indexOf('</script>',page.indexOf('const splash')));
  const open=()=>{
    const timers=[], fade={}, splash={isConnected:true,style:{},addEventListener(){},remove(){this.isConnected=false;},animate:()=>fade};
    const window={};
    vm.runInNewContext(script,{window,location:{hostname:'localhost'},document:{getElementById:()=>splash},
      requestAnimationFrame:run=>run(),setTimeout:run=>timers.push(run)});
    return {window,splash,fade,timers};
  };
  const ready=open();
  ready.window.closeLaunch();
  ready.fade.onfinish();
  assert.equal(ready.splash.isConnected,false);
  const stuck=open();
  assert.equal(stuck.splash.isConnected,true);
  stuck.timers[0]();
  assert.equal(stuck.splash.isConnected,false);
  stuck.window.closeLaunch(); // Arriving late does nothing.
  assert.equal(stuck.fade.onfinish,undefined);
});

// Movement with a tiny page: elements record what was animated.
function motionScope(extra={}) {
  const moves=[], scope=createContext({window:{matchMedia:()=>({matches:scope.moving}),scrollY:0},document:{hidden:false,body:{animate(){}},addEventListener(){},
    documentElement:{hasAttribute:()=>false}},getComputedStyle:()=>({fontSize:'12px'}),setTimeout(){},moves,clubLook:()=>({kit:'#aa0000'}),...extra});
  scope.moving=true;
  vm.runInContext(fs.readFileSync(__dirname+'/dist/motion.js','utf8'),scope);
  return scope;
}
test('a score rolls when it changes, and only a live goal calls it out',()=>{
  const scope=motionScope();
  const label={dataset:{clock:'7'},style:{setProperty(){}}};
  const text={dataset:{},textContent:'1 – 0',nextElementSibling:label,closest:()=>null};
  const host={querySelectorAll:()=>[text]}, rolled=[];
  const roll=vm.runInContext('rollScore',scope);
  vm.runInContext('rollScore=(...args)=>rolled.push(args.slice(1))',Object.assign(scope,{rolled}));
  const draw=score=>scope.drawScores(host,()=>{text.textContent=score;});
  draw('1 – 0');
  assert.equal(rolled.length,0);
  draw('2 – 0');
  assert.equal(JSON.stringify(rolled),'[[[1,0],[2,0]]]');
  scope.moving=false;
  draw('3 – 0');
  assert.equal(text.textContent,'3 – 0');
  assert.equal(rolled.length,1);

  const digit={firstChild:{animate:()=>({})},lastChild:{animate:()=>({})}};
  const match={querySelectorAll:()=>[]};
  const shown={dataset:{},nextElementSibling:label,querySelectorAll:()=>[digit],closest:q=>q.startsWith('.fixture-row')?match:null};
  const goal=(old,score,age)=>{
    delete label.dataset.goal;
    vm.runInContext('scoresSince=Date.now()-'+age,scope);
    roll(shown,old,score);
    return 'goal' in label.dataset;
  };
  assert.equal(goal([1,0],[2,0],60000),true);
  assert.equal(goal([1,0],[2,0],3000),false,'a saved score catching up');
  assert.equal(goal([2,0],[1,0],60000),false,'a goal taken away');
  assert.equal(goal([0,0],[2,1],60000),false,'several goals at once');
  assert.match(shown.innerHTML,/<span class="digit"><span aria-hidden="true">0<\/span><span>2<\/span><\/span> – /);
});

test('the league table redraws only when it changes and keeps its scroll position',()=>{
  const scope=motionScope();
  scope.moving=false;
  let writes=0;
  const list={scrollLeft:40,scrollTop:0}, panel={querySelector:()=>list};
  const host={querySelector:q=>q.endsWith('.scroll')?list:panel,set innerHTML(html){writes++;list.scrollLeft=0;}};
  scope.drawTable(host,'a');
  assert.equal(list.scrollLeft,40);
  scope.drawTable(host,'a');
  assert.equal(writes,1);
  scope.drawTable(host,'b');
  assert.equal(writes,2);
});

test('a page changes at once without movement, and an inner change joins the outer one',()=>{
  const scope=motionScope(), done=[];
  scope.moving=false;
  scope.turnPage(()=>done.push('still'),1);
  vm.runInContext('turning=true',scope);
  scope.moving=true;
  scope.turnPage(()=>done.push('inner'));
  assert.deepEqual(done,['still','inner']);
});

test('a tapped tab leaves what is below the first screen until the page has settled',()=>{
  const scope=motionScope(), marks=new Set(), waits=[];
  const classList={add:name=>marks.add(name),remove:name=>marks.delete(name)};
  scope.content={classList,parentElement:{animate:()=>({cancel(){}})},querySelector:()=>null};
  scope.document.querySelector=()=>null;
  scope.setTimeout=(done,ms)=>waits.push([done,ms]);
  scope.clearTimeout=()=>{};
  let during;
  scope.turnPage(()=>{during=marks.has('arriving');},1,true);
  assert.equal(during,true);
  assert.ok(waits[0][1]<250);
  waits[0][0]();
  assert.equal(marks.size,0);
  // The browser's back button returns to its own place on the page, so everything is drawn at once.
  scope.turnPage(()=>{during=marks.has('arriving');},-1);
  assert.equal(during,false);
});

test('switching a view draws its first screen first, but only from the top of the page',()=>{
  const scope=motionScope(), marks=new Set(), shown=[];
  scope.content={classList:{add:name=>marks.add(name),remove:name=>marks.delete(name),toggle(){}}};
  scope.$=id=>id;
  scope.setTimeout=scope.clearTimeout=()=>{};
  scope.revealPanel=(...args)=>shown.push(args);
  scope.tabsPlace=()=>null;
  const jumps=[];
  let during;
  const change=()=>{during=marks.has('arriving');assert.equal(shown.length%2,during?0:1);};
  scope.window={...scope.window,scrollY:0,scrollTo:(x,y)=>jumps.push(y)};
  scope.swapView('board',1,change);
  assert.equal(during,true);
  marks.clear();
  scope.window.scrollY=400;
  scope.swapView('board',-1,change);
  assert.equal(during,false);
  assert.deepEqual(shown,[['board',1],['board',-1]]);
  assert.deepEqual(jumps,[]);
  // Tabs that have stopped at the top show the new list from its start.
  scope.tabsPlace=()=>180;
  scope.revealPanel=()=>{};
  scope.swapView('board',1,()=>{during=marks.has('arriving');});
  assert.equal(during,true);
  assert.deepEqual(jumps,[180]);
});

test('the bars follow the direction of a scroll, not every small movement',()=>{
  const source=fs.readFileSync(__dirname+'/dist/scroll.js','utf8'), scope=createContext({});
  vm.runInContext(source.slice(source.indexOf('function scrollStep'),source.indexOf('function paintBars')),scope);
  const state={last:0,turn:0,down:false}, go=(...places)=>places.map(y=>scope.scrollStep(state,y)?state.down?'down':'up':'-').join(' ');
  assert.equal(go(6,12,13,300),'- - down -');
  assert.equal(go(290,300,285,281,279),'- - - - up');
  assert.equal(go(285,291,292),'- - down');
  // Pulling the page past its top counts as the top.
  assert.equal(go(10,-40,-10,0),'up - - -');
  assert.equal(go(0,0),'- -');
});

test('the league table beside the fixtures stays clear of the bar',()=>{
  const css=fs.readFileSync(__dirname+'/dist/style.css','utf8'), layer=name=>+css.match(new RegExp('\\n *'+name+'\\{[^}]*z-index:(\\d+)'))[1];
  assert.ok(layer('#lowShade')<layer('#sideTable') && layer('#sideTable')<layer('header'));
  // Its place under the bar and a footer on two lines take 198 pixels of the window.
  assert.ok(+css.match(/#sideTable\{[^}]*max-height:calc\(100dvh - (\d+)px\)/)[1]>=198);
});

test('nothing blurs what is behind it, and the bars move without new layouts',()=>{
  const css=fs.readFileSync(__dirname+'/dist/style.css','utf8');
  assert.doesNotMatch(css,/backdrop-filter/);
  const start=css.indexOf('/* While a page scrolls'), part=css.slice(start,css.indexOf('/* Page heading',start));
  const moved=[...part.matchAll(/transition:([^;}]+)/g)].flatMap(m=>m[1].split(/,(?![^(]*\))/)).map(one=>one.trim().split(' ')[0]);
  assert.ok(moved.length>4);
  assert.deepEqual([...new Set(moved)].sort(),['opacity','transform']);
  // The listener on every scroll event must not measure the page.
  const source=fs.readFileSync(__dirname+'/dist/scroll.js','utf8');
  for (const name of ['scrollStep','paintBars','onScroll','readPage','namePage'])
    assert.doesNotMatch(source.match(new RegExp('^function '+name+'\\([^]*?^}','m'))[0],/getBoundingClientRect|offset(Top|Height|Width)|client(Height|Width)|getComputedStyle/);
});

test('showing more leaders keeps the rows that are already there',()=>{
  const source=fs.readFileSync(__dirname+'/dist/leaders.js','utf8'), added=[], foot={};
  let drawn=0;
  const body={insertAdjacentHTML:(where,html)=>added.push(html)};
  const host={contains:()=>false,querySelector:q=>q==='tbody'?(drawn?body:null):foot,set innerHTML(html){drawn++;}};
  const list=Array.from({length:5},(_,i)=>({id:String(i),name:'P'+i,pos:'FW',minutes:90,total:9-i}));
  const scope=createContext({$:()=>host,players:list,league:{name:'X'},role:{FW:'Forward'},leaderStats:[['goals','Goals',0,'']],leaderStat:'goals',
    leaderClub:'All clubs',leaderPosition:'',leaderLimit:2,snapshotDate:'2026-01-01',document:{},atHome:()=>true,clubDate:String,clubLabel:String,escapeText:String,
    formatMinutes:String,playerAvatar:()=>'',leaderTotal:()=>1,table:(heads,rows)=>rows,rankLeaders:all=>all.map((p,i)=>({p,total:p.total,rank:i+1}))});
  vm.runInContext(source.slice(source.indexOf('function drawLeaders()')),scope);
  scope.drawLeaders();
  scope.leaderLimit=4;
  scope.drawLeaders();
  assert.equal(drawn,1);
  assert.equal(added[0].match(/<tr/g).length,2);
  assert.match(added[0],/P2.*P3/);
  assert.match(foot.outerHTML,/Show more/);
  // A changed total moves players, so the list is drawn again.
  list[0].total=3;
  scope.leaderLimit=5;
  scope.drawLeaders();
  assert.equal(drawn,2);
});

test('warming up waits for a quiet moment, takes one step at a time and survives a failing step',()=>{
  const source=fs.readFileSync(__dirname+'/dist/warm.js','utf8');
  const idle=[], later=[], done=[], listeners={};
  let now=10000, open=null;
  const scope=createContext({performance:{now:()=>now},setTimeout:run=>later.push(run),loadTransfers(){},
    document:{hidden:false,addEventListener:(type,run)=>{listeners[type]=run;},querySelector:()=>open}});
  scope.window={requestIdleCallback:run=>idle.push(run)};
  vm.runInContext(source,scope);
  scope.warmUp([()=>done.push('a'),()=>{throw Error('broken');},()=>done.push('b')]);
  assert.deepEqual(done,[]);
  listeners.pointerdown();
  idle.shift()(); // Someone is touching the screen.
  assert.deepEqual(done,[]);
  now+=1000;
  open={};
  later.shift()();idle.shift()(); // A menu is open.
  assert.deepEqual(done,[]);
  open=null;
  later.shift()();idle.shift()();
  assert.deepEqual(done,['a']);
  assert.equal(idle.length,1);
  while (idle.length) idle.shift()();
  assert.deepEqual(done,['a','b']);
});

test('every loading shape is drawn and names what is loading',()=>{
  const scope=motionScope();
  for (const shape of vm.runInContext('Object.keys(boneShapes)',scope)) {
    const html=vm.runInContext('skeleton('+JSON.stringify(shape)+',"Loading it…")',scope);
    assert.match(html,/role="status">Loading it…</);
    assert.ok(html.includes('class="bone'),shape);
  }
  const files=fs.readdirSync(__dirname+'/dist').filter(f=>f.endsWith('.js') && f!=='players.js').map(f=>fs.readFileSync(__dirname+'/dist/'+f,'utf8')).join('\n');
  const used=new Set(Array.from(files.matchAll(/(?:skeleton|clubsWaiting)\('(\w+)'/g),m=>m[1]));
  for (const shape of used) assert.ok(vm.runInContext('Object.hasOwn(boneShapes,"'+shape+'")',scope),shape);
});

test('changing tab reads sizes only before the page changes',()=>{
  const order=[], tab=(id,left)=>({id,get offsetLeft(){order.push('read');return left;},offsetTop:6,offsetWidth:80,offsetHeight:56});
  const tabs=[tab('fixturesNav',6),tab('tableNav',200)];
  let open=tabs[0];
  const pill={style:{},remove(){},animate:()=>({})};
  const nav={classList:{contains:()=>false,add(){},remove(){}},querySelectorAll:()=>tabs,prepend(){},querySelector:q=>q==='[aria-current=page]'?open:null};
  const scope=motionScope();
  Object.assign(scope.document,{querySelector:()=>nav,createElement:()=>pill});
  scope.content={parentElement:{animate:()=>({cancel(){}})},querySelector:()=>null};
  scope.turnPage(()=>{order.push('change');open=tabs[1];},1);
  assert.equal(order.at(-1),'change');
  assert.equal(pill.style.left,'200px');
});

test('a lineup gives every mark its own place and shows the name on the shirt',()=>{
  const clubs=fs.readFileSync(__dirname+'/dist/clubs.js','utf8');
  const source=clubs.slice(clubs.indexOf('function contributionMarks'),clubs.indexOf('function benchList'))+clubs.slice(clubs.indexOf('// The name a shirt would carry'),clubs.indexOf('// Phones show one team at a time'));
  const scope=createContext({escapeText:String,lineupPhoto:()=>'',clubFeed:{clubs:[{matches:[{rows:[[{id:'9',label:'Alisson Becker'}]]}]}]}});
  vm.runInContext(source,scope);
  for (const [name,shirt] of [['Abderrahman Rebbach','Rebbach'],['Virgil van Dijk','van Dijk'],['Adrián De La Fuente','De La Fuente'],['Vinicius Junior','Vinicius Junior'],['Pedri','Pedri'],
    ['Trent Alexander-Arnold','Alexander-Arnold']]) assert.equal(scope.surname(name),shirt);
  const html=scope.lineupPitch({formation:'1',rows:[[{opta:'9',name:'Alisson Becker',number:1,rating:8.1}],
    [{name:'Nico Williams',number:10,captain:true,goals:2,assists:1,rating:9,subOff:'69',card:'Yellow card'},{name:'Iñaki Williams',number:9,rating:5.2}]]},true);
  assert.match(html,/<span class="pitch-name">Alisson Becker</);
  // Two players with one surname keep their full names.
  assert.match(html,/>Nico Williams</);
  assert.match(html,/>Iñaki Williams</);
  assert.match(html,/2 goals"><span class="mark-disc">.*?<b>2<\/b>/);
  assert.match(html,/class="pitch-note">10<b [^>]*aria-label="Captain">C<\/b><em [^>]*aria-label="Subbed off at 69 minutes">↓69′/);
  assert.equal(html.match(/match-rating/g).length,3);
  assert.doesNotMatch(html,/player-badges|sub-marker/);
});

function transferScope() {
  const scope=createContext({leagues:season.leagues,$:()=>null,content:{querySelectorAll:()=>[]},players:[],currentView:()=>'#fixtures',
    escapeText:text=>String(text).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])),clubLabel:name=>name,crestUrl:(code,size='')=>size+code,leagueLogo:l=>l.id,
    playerAvatar:p=>'[photo '+p.name+']',cardPhotoUrl:p=>'official/'+p.kit,largeHead:p=>'fotmob/'+p.fotmob+'_large',kitStyle:code=>'--kit:'+code,icon:()=>'',money:n=>'€'+n+'m',setInterval(){},document:{addEventListener(){}},livePage:async()=>null});
  vm.runInContext(fs.readFileSync(__dirname+'/dist/transfers.js','utf8'),scope);
  return scope;
}
test('headlines are matched to clubs by the names the press uses',()=>{
  const scope=transferScope(), clubs=text=>Array.from(scope.storyClubs(text),c=>c.name).sort();
  assert.deepEqual(clubs('Man Utd and Spurs want Atletico star'),['Atlético Madrid','Manchester United','Tottenham Hotspur']);
  assert.deepEqual(clubs('Real Sociedad, Real Madrid: BVB'),['Borussia Dortmund','Real Madrid','Real Sociedad']);
  assert.deepEqual(clubs('Messi stays at Inter Miami as Bayern II sell'),[]);
  assert.deepEqual(clubs('International Milanese bid for Comolli'),[]);
});
test('stories reach the right league and general ones come last',()=>{
  const scope=transferScope(), at=Date.now();
  scope.rows={espn:[{title:'January transfer window preview',text:'',url:'https://e/1',at},{title:'Lazio <want> Smith',text:'',url:'https://e/2',at:at-9e6},
    {title:'Arsenal sign Jones',text:'',url:'https://e/3',at}],kicker:[{title:'Lazio und der Transfer',text:'',url:'https://e/4',at}]};
  vm.runInContext("league=seasonConfig.leagues.find(l=>l.id==='serie-a');for(const id in rows)stories.set(id,rows[id])",scope);
  const list=Array.from(scope.leagueStories());
  // kicker is read for the Bundesliga only.
  assert.deepEqual(list.map(s=>[s.title,s.scope]),[['Lazio <want> Smith','league'],['January transfer window preview','europe']]);
  const html=scope.storyRow(list[0]);
  assert.match(html,/href="https:\/\/e\/2" target="_blank" rel="noopener noreferrer"/);
  assert.match(html,/<b>ESPN<\/b>/);
  assert.match(html,/Read on ESPN/);
  assert.match(html,/Lazio &lt;want&gt; Smith/);
});
test('a headline shows a photo only when one player fits',()=>{
  const scope=transferScope();
  scope.players=[{name:'Federico Chiesa',clubCode:14},{name:'Luis Henrique',clubCode:3},{name:'Carlos Henrique',clubCode:3},{name:'João Pedro',clubCode:8}];
  const who=title=>scope.storyPlayer(title,Array.from(scope.storyClubs(title)))?.name;
  assert.equal(who('Chiesa could still leave Liverpool'),'Federico Chiesa');
  assert.equal(who('Chiesa could still leave Arsenal'),undefined);
  assert.equal(who('Arsenal want to sell Henrique'),undefined);
  assert.equal(who('Bayern want Joao Pedro'),'João Pedro');
});
test('the window card follows the dates in the season settings',()=>{
  const scope=transferScope(), source={id:'x',windows:[{opens:'2027-01-01',closes:'2027-02-01T23:00Z'}]};
  const left=now=>scope.transferWindow(source,Date.parse(now)).left;
  assert.equal(left('2027-01-01T15:00Z'),31);
  assert.equal(left('2027-02-01T22:00Z'),0);
  vm.runInContext("league={id:'x',windows:[{opens:'2027-01-02',closes:'2027-02-01'}]}",scope);
  const card=now=>scope.windowCard(Date.parse(now));
  assert.match(card('2027-01-01T12:00Z'),/Opens on 2 Jan/);
  assert.match(card('2027-01-10T12:00Z'),/January window is open.*Closes 1 Feb.*<b>22<\/b>/);
  assert.match(card('2027-02-01T20:00Z'),/last day/);
  assert.match(card('2027-02-02T01:00Z'),/is closed.*Closed on 1 Feb/);
});
test('the club board counts deals from this window and stories that name the club',()=>{
  const scope=transferScope(), old='2026-09-01T12:00:00Z', date=new Date().toISOString();
  const deal=(name,from,to,when)=>({id:1,name,date:when,from:{id:from,name:'A'},to:{id:to,name:'B'},loan:false,free:false,fee:null});
  scope.now=[deal('In',1,9825,date),deal('Out',9825,2,date),deal('Old',9825,2,old)];
  scope.rows=[{title:'Arsenal sign Jones',text:'',url:'https://e/3',at:Date.now()}];
  vm.runInContext("deals.set('premier-league',now);stories.set('espn',rows)",scope);
  vm.runInContext("league={...league,windows:[{opens:new Date().toISOString().slice(0,10),closes:'2999-01-01'}]}",scope);
  const first=scope.clubBusiness()[0];
  assert.equal(first.club.name,'Arsenal');
  assert.deepEqual([first.joined.length,first.left.length,first.talk.length],[1,1,1]);
  assert.deepEqual(['loan','fee','free','none'].map(k=>vm.runInContext('dealFee',scope)({loan:k==='loan',fee:k==='fee'?12e6:null,free:k==='free'})),['Loan','€12m','Free','Undisclosed']);
});
test('deal cards use the official photo only for a sure match and the colours of the club in this league',()=>{
  const scope=transferScope(), date='2026-12-24T12:00:00Z';
  scope.players=[{name:'Richárlison',clubCode:6,kit:'212319',fotmob:null},{name:'Ann Other',clubCode:3,kit:'5',fotmob:77},{name:'Neto',clubCode:8,kit:'9',fotmob:null}];
  const deal=(id,name,from,to,more={})=>({id,name,date,from:{id:from,name:'From'},to:{id:to,name:'To'},loan:false,free:false,fee:10e6,value:14e6,until:null,...more});
  const sold=scope.dealCard(deal(1,'Richarlison',8586,9752));
  assert.match(sold,/--kit:6/);
  assert.match(sold,/src="official\/212319" data-head="fotmob\/1_large"/);
  for (const text of ['€10m','€14m','Permanent','From <span','to To']) assert.ok(sold.includes(text),text);
  assert.match(scope.dealCard(deal(77,'A. Other',9825,1)),/official\/5/);
  // The same name at another club, or a deal without a Premier League club, keeps FotMob's photo.
  assert.match(scope.dealCard(deal(3,'Neto',9825,9885)),/head-only" alt="" [^>]*src="fotmob\/3_large"/);
  assert.doesNotMatch(scope.dealCard(deal(77,'Ann Other',1,2)),/official/);
  assert.match(scope.dealCard(deal(4,'<b>',1,8586,{loan:true,until:'2027-06-30T00:00:00Z'})),/&lt;b&gt;/);
});
test('showing more deals adds cards and leaves the ones on screen alone',()=>{
  const scope=transferScope(), writes=[], added=[], removed=[];
  const list={insertAdjacentHTML:(where,html)=>added.push(html)}, panel={insertAdjacentHTML:(where,html)=>added.push('foot')};
  const host={set innerHTML(html){writes.push(html);},querySelector:q=>q==='.transfer-rows'?list:q==='.panel'?panel:{remove:()=>removed.push(1)}};
  scope.$=id=>id==='transferBoard'?host:{};
  scope.now=Array.from({length:30},(_,i)=>({id:i+1,name:'P'+i,date:'2027-01-01T12:00:00Z',from:{id:1,name:'A'},to:{id:8586,name:'B'}}));
  vm.runInContext("deals.set('premier-league',now);transferView='confirmed';transferLimit=transferPage();drawTransfers()",scope);
  assert.equal(writes.length,1);
  assert.equal(added[0].match(/class="deal-card"/g).length,10);
  vm.runInContext('drawTransfers()',scope);
  assert.equal(added.length,2);
  vm.runInContext('transferLimit+=transferPage();drawTransfers()',scope);
  assert.equal(writes.length,1);
  assert.equal(added[2].match(/class="deal-card"/g).length,10);
  assert.ok(added[2].includes('P10') && !added[2].includes('P9<'));
});
test('a deal for a player without an ID still shows in every view',()=>{
  const source=fs.readFileSync(__dirname+'/dist/app.js','utf8'), cut=(from,to)=>source.slice(source.indexOf(from),source.indexOf(to));
  for (const home of [true,false]) {
    const scope=transferScope();
    scope.atHome=()=>home;
    vm.runInContext(cut('const fromHome=','let clubCodes ')+cut('const largeHead=','function nextCardPhoto')+cut('function playerAvatar','function chartLegend'),scope);
    const deal={id:0,name:'Milud Nordin',date:'2026-12-01T12:00:00Z',from:{id:1,name:'A'},to:{id:8581,name:'B'},loan:true,until:null};
    vm.runInContext('row=dealRow;card=dealCard',scope);
    assert.match(scope.row(deal),/<span>MN<\/span><\/span>/);
    assert.match(scope.card(deal),/class="card-photo head-only" hidden/);
    assert.match(scope.row({...deal,id:5}),/playerimages\/5\.png/);
  }
});

test('a tapped deal opens its player, and players outside the season data go by their FotMob number',()=>{
  const scope=transferScope(), opened=[];
  scope.atHome=()=>true;
  scope.players=[{name:'Ann Other',kit:'5',fotmob:77,clubCode:pageHelpers.teamThemes.find(t=>t.fotmob===9825).code}];
  scope.visitorKit=deal=>'fotmob-'+deal.id;
  scope.showPlayer=(kit,options)=>opened.push([kit,options]);
  const arsenal={id:9825,name:'Arsenal'}, other={id:1,name:'A'};
  scope.now=[{id:5,name:'New Man',from:other,to:arsenal},{id:77,name:'Ann Other',from:arsenal,to:other},{id:5,name:'New Man',from:arsenal,to:other}];
  vm.runInContext('drawnTransfers={list:now};row=dealRow',scope);
  const rows=[0,1,2].map(i=>({querySelector:()=>'photo '+i}));
  for (const row of rows) row.parentElement={children:rows};
  for (const row of rows) scope.showDeal(row);
  // FotMob's 5 is not the player whose Opta code is 5.
  assert.deepEqual(opened.map(([kit])=>kit),['fotmob-5','5','fotmob-5']);
  assert.deepEqual(Array.from(opened[0][1].kits),['fotmob-5','5']);
  // Of two deals for one player, the tapped one is shown.
  assert.equal(opened[0][1].deals.get('fotmob-5').to.id,9825);
  assert.equal(opened[2][1].deals.get('fotmob-5').to.id,1);
  assert.equal(opened[2][1].avatar('fotmob-5'),'photo 2');
  for (const html of [scope.dealCard({...scope.now[0],date:'2027-01-01'}),scope.row({...scope.now[0],date:'2027-01-01'})])
    assert.match(html,/<li class="deal[^>]* data-deal.*<button type="button" class="deal-name">New Man</);
});

function clubScope(values={}) {
  const root={dataset:{theme:'default'}}, saved={};
  const scope=transferScope();
  Object.assign(scope,{root,saved,everyLeague:false,onFixturePage:()=>true,themesById:new Map(pageHelpers.teamThemes.map(t=>[t.id,t])),android:false,
    document:{addEventListener(){},documentElement:root},localStorage:{getItem:key=>saved[key] ?? null,setItem:(key,value)=>{saved[key]=value;}},
    formFor:club=>club.form || [],ordinal:n=>n+'th',bellButton:game=>'[bell '+game.id+']',shortDay:new Intl.DateTimeFormat('en-GB',{weekday:'short',timeZone:'UTC'}),
    fixtureTime:new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'UTC'}),nativeAlert(){},...values});
  delete scope.onClubHome;
  vm.runInContext(fs.readFileSync(__dirname+'/dist/my-club.js','utf8'),scope);
  return scope;
}
test('my club follows the theme until one is chosen, and shows only with its own league',()=>{
  const scope=clubScope(), shown=()=>vm.runInContext('onClubHome()',scope);
  assert.equal(scope.myClub(),null);
  assert.equal(shown(),false);
  scope.root.dataset.theme='arsenal';
  assert.equal(scope.myClub().code,3);
  assert.equal(shown(),true);
  vm.runInContext('savedClub=8634',scope);
  assert.equal(scope.myClub().name,'Barcelona');
  assert.equal(shown(),false);
  vm.runInContext("league=seasonConfig.leagues.find(l=>l.id==='laliga')",scope);
  assert.equal(shown(),true);
  scope.everyLeague=true;
  assert.equal(shown(),false);
  // Someone who prefers every match keeps that after a restart.
  const again=clubScope({localStorage:{getItem:key=>key==='touchline-fixtures-view'?'all':null}});
  again.root.dataset.theme='arsenal';
  assert.equal(vm.runInContext('onClubHome()',again),false);
});
const clubDay=Date.parse('2026-12-30T20:00Z');
const clubExample=()=>{
  const names=new Map([[3,'Arsenal'],[54,'Fulham'],[94,'Brentford']]);
  return {names,club:{code:3,name:'Arsenal',medical:{players:[{id:'1',name:'Fit <b>',status:'Doubtful',note:'Thigh injury - 50% chance of playing'},{id:'2',name:'Zed',status:'Out',note:'Ill'}]},
    form:[{home:54,away:3,scores:[1,2]},{home:3,away:94,scores:[1,1]},{home:3,away:54,scores:[0,4]}]},
  games:[{id:'1',home:54,away:3,time:clubDay,scores:[1,2]},{id:'2',home:3,away:94,time:clubDay+7*864e5,scores:null}]};
};
test('the club page gives scores from the side of the club and form with the latest on the right',()=>{
  const scope=clubScope(), {club,names,games}=clubExample();
  const away=scope.homeGame(games[0],club,names), home=scope.homeGame(games[1],club,names);
  assert.match(away,/<strong>Fulham<\/strong><small>Away · 30 Dec<\/small>.*<b>2 – 1<\/b><i class="form-dot W" aria-label="Won">/);
  assert.match(home,/Brentford<\/strong><small>Home · Wed 6 Jan, 20:00<\/small>/);
  assert.match(home,/\[bell 2\]/);
  assert.match(scope.formDots(club),/aria-label="Last 3: lost, drawn, won"/);
  const {rows,more}=scope.homeFitness(club,1);
  assert.match(rows,/Zed.*fit-tag out/);
  assert.equal(more,'All 2');
  assert.match(scope.homeFitness(club,2).rows,/Fit &lt;b&gt;<\/strong><small>Thigh injury · 50% chance of playing/);
});
test('the short table keeps five places with the club in view',()=>{
  const scope=clubScope(), rows=Array.from({length:20},(_,i)=>({code:i+1,position:i+1,points:60-i,goalsFor:20-i,goalsAgainst:10}));
  const names=new Map(rows.map(r=>[r.code,'Club '+r.code]));
  const shown=code=>Array.from(scope.homeTable({code},names,{rows}).matchAll(/data-open-squad="(\d+)"/g),m=>Number(m[1]));
  assert.deepEqual(shown(1),[1,2,3,4,5]);
  assert.deepEqual(shown(10),[8,9,10,11,12]);
  assert.deepEqual(shown(20),[16,17,18,19,20]);
});
test('club news names the outlet and keeps to stories about the club',()=>{
  const scope=clubScope(), {club}=clubExample(), at=Date.now()-2*3600000;
  scope.rows=[{title:'Arsenal <eye> Jones',text:'',url:'https://e/1',by:'A Writer',at},{title:'Chelsea sign Smith',text:'Arsenal wanted him',url:'https://e/2',at}];
  assert.match(scope.homeNews(club,3),/Loading transfer news/);
  vm.runInContext("stories.set('bbc',rows);for(const o of outlets)transferReads.set('rumours/'+o.id,{at:1})",scope);
  scope.newsArrived();
  const html=scope.homeNews(club,3);
  assert.match(html,/href="https:\/\/e\/1" target="_blank" rel="noopener noreferrer"/);
  assert.match(html,/Arsenal &lt;eye&gt; Jones<\/strong><small>BBC Sport · A Writer · 2h ago/);
  assert.doesNotMatch(html,/Chelsea/);
  assert.match(scope.homeNews({code:54,name:'Fulham'},3),/No Fulham stories/);
});
