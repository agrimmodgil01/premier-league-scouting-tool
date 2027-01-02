import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorker,isTransfer} from './worker.mjs';
import {readFileSync,existsSync} from 'node:fs';

function client(t, upstream, env={}) {
  const worker=createWorker({'2645340':'5795560'},{id:'2026',firstMonth:'2026-08',leagues:[
    {fotmob:87,scores:{highlightly:119924},names:{'athletic':8315,'real madrid':8633,'real sociedad':8560,'barcelona':8634}},
    {fotmob:54,scores:{openligadb:'bl1'},names:{'schalke':10189,'borussia monchengladbach':9788,'borussia dortmund':9789,'mainz':9905}}]});
  const store=new Map(),urls=[];
  const previous=globalThis.caches;
  globalThis.caches={default:{
    match:key=>store.get(key.url)?.clone(),put:(key,result)=>store.set(key.url,result)
  }};
  t.after(()=>{globalThis.caches=previous;});
  t.mock.method(globalThis,'fetch',async (url,options)=>{urls.push(url);return upstream(url,options);});
  const get=(path,method='GET')=>worker.fetch(new Request('https://example.org'+path,{method}),
    {ASSETS:{fetch:()=>new Response('static')},...env},{waitUntil(){}});
  return {get,urls};
}

test('static files bypass the API and unknown IDs cannot reach providers',async t=>{
  const {get,urls}=client(t);
  assert.equal(await (await get('/')).text(),'static');
  for (const path of ['/live/week/0','/live/week/39','/live/match/123456',
      '/live/lineups/1234567','/live/fixtures?url=example','/live/other'])
    assert.equal((await get(path)).status,404);
  assert.equal((await get('/live/fixtures','POST')).status,405);
  assert.equal(urls.length,0);
});

test('schedule retains live actions only and caches successful results',async t=>{
  const data=Array.from({length:380},(_,code)=>({code,started:true,stats:[code],finished:code>0}));
  data[2].finished=false;
  Object.assign(data[2],{finished_provisional:true,minutes:90});
  const {get,urls}=client(t,()=>Response.json(data));
  const result=await (await get('/live/fixtures')).json();
  assert.deepEqual(result[0].stats,[0]);
  assert.equal(result[1].stats,undefined);
  assert.equal(result[2].stats,undefined);
  assert.match((await get('/live/fixtures')).headers.get('Cache-Control'),/max-age=25/);
  assert.equal(urls.length,1);
});

test('match API delivers the compact report, ratings and team sheets to the web client',async t=>{
  const content={playerStats:{10:{optaId:20,stats:[{stats:{rating:{key:'rating_title',stat:{value:8.6}}}}]}},
    lineup:{lineupType:'standard'},matchFacts:{events:{events:[{type:'Goal'}]}}};
  const props={pageProps:{general:{matchId:5795560,leagueId:47},header:{status:{started:true}},content}};
  const {get}=client(t,url=>url.endsWith('/lineups')?Response.json({home_team:{teamId:88}}):
    new Response('<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props})+'</script>'));
  const report=await (await get('/live/match/5795560')).json();
  assert.equal(report.content.playerStats[10].rating,8.6);
  assert.equal(report.content.matchFacts.events.events[0].type,'Goal');
  assert.equal(report.content.lineup.lineupType,'standard');
  const sheets=await get('/live/lineups/2645340');
  assert.match(sheets.headers.get('Cache-Control'),/max-age=8/);
  assert.equal((await sheets.json()).home_team.teamId,88);
});

test('other leagues serve only their own fixtures, table and matches',async t=>{
  const saved=JSON.parse(readFileSync(new URL('../android/app/src/test/resources/league-page.json',import.meta.url)));
  const html=pageProps=>new Response('<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps}})+'</script>');
  const match={id:'5868133',round:'14',home:{id:'8634',name:'Barcelona'},away:{id:'10205'},status:{finished:true},pageUrl:'/x'};
  const {get,urls}=client(t,url=>url.includes('/leagues/')?
    html({details:{id:87,name:'LaLiga'},fixtures:{allMatches:[match]},table:[{data:{table:{all:[{id:8634}]}}}],news:[1]}):
    html(url.endsWith('5868133')?saved:{...saved,general:{...saved.general,matchId:'5868134',leagueId:42}}));
  const league=await (await get('/live/league/87')).json();
  assert.deepEqual(league.fixtures.allMatches,[{id:'5868133',round:'14',home:{id:'8634'},away:{id:'10205'},status:{finished:true}}]);
  assert.deepEqual(league.table,[{data:{table:{all:[{id:8634}]}}}]);
  const page=await (await get('/live/match/5868133')).json();
  assert.equal(page.content.matchFacts.infoBox.Stadium.capacity,99787);
  assert.equal(page.content.shotmap.shots.length,saved.content.shotmap.shots.length);
  assert.equal((await get('/live/match/5868134')).status,502,'another competition');
  const count=urls.length;
  for (const path of ['/live/league/47','/live/league/42','/live/match/58681'])
    assert.equal((await get(path)).status,404);
  assert.equal(urls.length,count);
});

test("other leagues' pages are kept until FotMob renews them",async t=>{
  const saved=JSON.parse(readFileSync(new URL('../android/app/src/test/resources/league-page.json',import.meta.url)));
  let age=200;
  const {get}=client(t,()=>new Response('<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:saved}})+'</script>',
    {headers:{'Cache-Control':'public, max-age=600, s-maxage=600','Age':String(age)}}));
  const first=await get('/live/match/5868133');
  assert.equal(first.headers.get('Cache-Control'),'public, max-age=400');
  assert.ok(Math.abs(Number(first.headers.get('X-Fresh-Until'))-Date.now()-400000)<5000);
  age=700;
  const other=client(t,()=>new Response('<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:saved}})+'</script>',
    {headers:{'Cache-Control':'public, max-age=600','Age':String(age)}}));
  const stale=await other.get('/live/match/5868133');
  assert.equal(stale.headers.get('Cache-Control'),'public, max-age=15');
  assert.equal(stale.headers.get('X-Fresh-Until'),null);
});

test('quick scores are checked every 95 seconds and matched to our clubs',async t=>{
  const now=Date.parse('2027-01-02T20:30:00Z');
  t.mock.timers.enable({apis:['Date'],now});
  const game=(home,away,description,current,date='2027-01-02T20:00:00.000Z')=>({date,homeTeam:{name:home},awayTeam:{name:away},
    state:{description,clock:30,score:{current}}});
  let left='61', asked;
  const {get,urls}=client(t,(url,options)=>{
    asked=options.headers['x-rapidapi-key'];
    return Response.json({data:[game('Athletic Bilbao','Real Madrid','First half','1 - 0'),game('Real Sociedad','Barcelona','Not started',null,'2027-01-02T22:00:00.000Z'),
      game('Real','Barcelona','First half','0 - 0')]},{headers:{'x-ratelimit-requests-remaining':left}});
  },{HIGHLIGHTLY_KEY:'secret'});
  const response=await get('/live/scores/87'), data=await response.json();
  assert.equal(asked,'secret');
  assert.equal(urls[0],'https://soccer.highlightly.net/matches?leagueId=119924&date=2027-01-02&limit=100');
  assert.deepEqual(data,{at:now,until:now+95000,matches:[{home:8315,away:8633,period:'FirstHalf',minute:30,scores:[1,0]}]},
    'an unclear club name is left out');
  assert.equal(response.headers.get('Cache-Control'),'public, max-age=95');
  await get('/live/scores/87');
  assert.equal(urls.length,1,'everyone shares the saved reading');
  left='0';
  const fresh=client(t,()=>new Response('{}',{status:429,headers:{'x-ratelimit-requests-remaining':left}}),{HIGHLIGHTLY_KEY:'secret'});
  assert.equal((await (await fresh.get('/live/scores/87')).json()).until,Date.parse('2027-01-03T00:00:00Z'),'no more requests until the next day');
  const keyless=client(t);
  assert.deepEqual((await (await keyless.get('/live/scores/87')).json()).matches,[]);
  assert.equal(keyless.urls.length,0);
  for (const path of ['/live/scores/47','/live/scores/99','/live/scores/x']) assert.equal((await keyless.get(path)).status,404);
});

test('quick scores wait for the next kickoff when nothing is being played',async t=>{
  const now=Date.parse('2027-01-02T18:00:00Z');
  t.mock.timers.enable({apis:['Date'],now});
  const row=(description,date)=>({date,homeTeam:{name:'Real Madrid'},awayTeam:{name:'Barcelona'},state:{description,score:{current:'2 - 0'}}});
  const reading=rows=>client(t,()=>Response.json({data:rows}),{HIGHLIGHTLY_KEY:'x'}).get('/live/scores/87').then(r=>r.json());
  const soon=await reading([row('Finished','2027-01-02T15:00:00Z'),row('Not started','2027-01-02T18:20:00Z')]);
  assert.deepEqual([soon.until-now,soon.matches[0].period],[20*60000,'FullTime']);
  assert.equal((await reading([row('Finished','2027-01-02T15:00:00Z')])).until-now,3600000);
  assert.equal((await reading([row('Not started','2027-01-02T17:59:00Z')])).until-now,95000,'a late kickoff');
});

test('the Bundesliga reads OpenLigaDB and keeps the time of its last edit',async t=>{
  const now=Date.parse('2027-01-09T14:50:00Z');
  t.mock.timers.enable({apis:['Date'],now});
  const match=(home,away,more)=>({leagueSeason:2026,matchDateTime:'2027-01-09T15:30:00',matchDateTimeUTC:'2027-01-09T14:30:00Z',
    team1:{teamName:home},team2:{teamName:away},lastUpdateDateTime:'2027-01-09T15:48:10.5',matchIsFinished:false,matchResults:[],goals:[],...more});
  const {get,urls}=client(t,()=>Response.json([
    match('FC Schalke 04','Borussia Mönchengladbach',{goals:[{goalID:9,scoreTeam1:1,scoreTeam2:0},{goalID:4,scoreTeam1:1,scoreTeam2:1}]}),
    match('Borussia Dortmund','1. FSV Mainz 05',{}),
    match('1. FSV Mainz 05','FC Schalke 04',{matchIsFinished:true,goals:[{scoreTeam1:1,scoreTeam2:0}],
      matchResults:[{resultTypeID:1,pointsTeam1:0,pointsTeam2:0},{resultTypeID:2,pointsTeam1:1,pointsTeam2:0}]}),
    match('1. FSV Mainz 05','Borussia Dortmund',{leagueSeason:2025,matchIsFinished:true,matchResults:[{resultTypeID:2,pointsTeam1:4,pointsTeam2:0}]})]));
  const data=await (await get('/live/scores/54')).json();
  assert.equal(urls[0],'https://api.openligadb.de/getmatchdata/bl1');
  assert.equal(data.until,now+30000);
  const changed=Date.parse('2027-01-09T14:48:10.5Z');
  assert.deepEqual(data.matches,[{home:10189,away:9788,period:null,minute:0,scores:[1,1],changed},
    {home:9905,away:10189,period:'FullTime',minute:0,scores:[1,0],changed}]);
});

test('transfer deals are slimmed and checked against the league',async t=>{
  const page=id=>'<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{details:{id},transfers:{data:[
    {name:'Ann Other',playerId:5,transferDate:'2027-01-01T12:00:00Z',fromClub:'Arsenal',fromClubId:9825,toClub:'Brest',toClubId:8521,
      fee:{feeText:'on loan'},onLoan:true,toDate:'2027-06-30T00:00:00Z',marketValue:1},
    {name:'Sam Sold',playerId:6,transferDate:'2026-12-30T12:00:00Z',fromClub:'Arsenal',fromClubId:9825,toClub:'Lens',toClubId:8588,
      fee:{feeText:'fee',value:12e6},onLoan:false},
    {name:'New Deal',playerId:7,transferDate:'2026-12-30T12:00:00Z',contractExtension:true}]}}}})+'</script>';
  const {get,urls}=client(t,url=>new Response(page(47)));
  const {deals}=await (await get('/live/transfers/47')).json();
  assert.deepEqual(deals.map(d=>[d.name,d.loan,d.fee,d.value,d.to.name]),[['Ann Other',true,null,1,'Brest'],['Sam Sold',false,12e6,null,'Lens']]);
  assert.equal((await get('/live/transfers/87')).status,502);
  for (const path of ['/live/transfers/88','/live/rumours/other','/live/rumours/toString','/live/rumours/constructor'])
    assert.equal((await get(path)).status,404,path);
  assert.equal(urls.length,2);
});

test('a player page keeps this season only and the competition with the most games',async t=>{
  const stat=(localizedTitleId,statValue,statFormat='number',percentileRankPer90)=>({localizedTitleId,statValue,statFormat,percentileRankPer90});
  const game=(date,playedInMatch=true)=>({matchDate:{utcTime:date},playedInMatch,isHomeTeam:false,homeScore:3,awayScore:1,opponentTeamId:9,opponentTeamName:'Lens',goals:1,assists:0,ratingProps:{rating:'7.5'}});
  const data=(id,season,matches)=>({id,name:'New Man',primaryTeam:{teamId:8},positionDescription:{primaryPosition:{label:'Defensive Midfielder'}},
    playerInformation:[{translationKey:'age_sentencecase',value:{numberValue:22,fallback:'22'}},{translationKey:'country_sentencecase',value:{fallback:'Italy'}}],
    statSeasons:[{seasonName:season,tournaments:[{name:'Cup'}]}],firstSeasonStats:{topStatCard:{items:[stat('matches_uppercase','2')]},
      statsSection:{items:[{items:[stat('successful_passes_accuracy','73.3','percent',51.2),stat('expected_goals','1.5','fraction')]}]}},
    mainLeague:{leagueName:'League',season:'2026/2027',stats:[{localizedTitleId:'matches_uppercase',value:matches}]},
    recentMatches:[game('2026-12-01T15:00:00Z'),game('2026-11-01T15:00:00Z',false),game('2026-05-01T15:00:00Z')]});
  const pages={1:data(1,'2026/2027',1),2:data(2,'2026/2027',9),3:{...data(3,'2025/2026',0)},4:data(5,'2026/2027',1)};
  const {get,urls}=client(t,url=>new Response('<script id="__NEXT_DATA__" type="application/json">'+JSON.stringify({props:{pageProps:{data:pages[url.match(/players\/(\d)/)[1]]}}})+'</script>'));
  const read=async id=>(await get('/live/player/'+id)).json();
  const first=await read(1);
  assert.deepEqual([first.position,first.age,first.country,first.club],['MF',22,'Italy',8]);
  assert.deepEqual(first.season,{name:'Cup',season:'2026/2027',stats:{successful_passes_accuracy:['73%',51],expected_goals:['1.50'],matches_uppercase:[2]}});
  assert.deepEqual(first.matches,[{date:'2026-12-01T15:00:00Z',opponent:{id:9,name:'Lens'},scores:[1,3],goals:1,assists:0,rating:7.5}]);
  assert.equal((await read(2)).season.name,'League');
  assert.equal((await read(3)).season,null);
  assert.equal((await get('/live/player/4')).status,502);
  for (const path of ['/live/player/0','/live/player/123456789','/live/player/x','/live/player/1/2']) assert.equal((await get(path)).status,404,path);
  assert.equal(urls.length,4);
});

test('rumours keep each headline, its link and its author, and drop what is not about transfers',async t=>{
  const now=Date.now(), at=hours=>new Date(now-hours*3600000).toISOString();
  const post=(title,uri,hours=1,extra={})=>({post:{author:{},record:{createdAt:at(hours)},embed:{external:{title,uri,description:'x'.repeat(400)}}},...extra});
  const {get}=client(t,url=>url.includes('espn.com')?
    new Response('<rss><item><title><![CDATA[Arsenal & Spurs eye £30m move for Smith]]></title><description><![CDATA[One &amp; two]]></description>'+
      '<link>https://www.espn.com/a?b=1&amp;c=2</link><dc:creator>Jo Writer</dc:creator><pubDate>'+new Date(now-7200000).toUTCString()+'</pubDate></item>'+
      '<item><title>Arsenal beat Spurs</title><link>https://www.espn.com/b</link><pubDate>'+new Date(now).toUTCString()+'</pubDate></item></rss>'):
    Response.json({feed:[post('Milan agree deal for Jones','https://example.com/1',3),post('Milan agree deal for Jones','https://example.com/2',2),
      post('Lazio sign Brown','javascript:alert(1)'),post('Roma sign Brown','https://example.com/3',600),post('Roma sign Green','https://example.com/4',1,{reason:{}})]}));
  const espn=(await (await get('/live/rumours/espn')).json()).items;
  assert.deepEqual(espn.map(i=>[i.title,i.text,i.url,i.by]),[['Arsenal & Spurs eye £30m move for Smith','One & two','https://www.espn.com/a?b=1&c=2','Jo Writer']]);
  const posts=(await (await get('/live/rumours/ornstein')).json()).items;
  assert.deepEqual(posts.map(i=>[i.url,i.by,i.text.length]),[['https://example.com/2','David Ornstein',300]]);
});

test('reporters add stories from their own outlet and one failing loses nothing else',async t=>{
  const post=(title,uri)=>({post:{author:{},record:{createdAt:new Date(Date.now()-3600000).toISOString()},embed:{external:{title,uri,description:''}}}});
  const nyt='https://www.nytimes.com/athletic/';
  const {get}=client(t,url=>{
    if (url.includes('chrisdhwaugh')) return new Response('',{status:500});
    if (url.includes('paddyboyland')) return Response.json({feed:[post('Everton eye Smith in January (Gift Article)',nyt+'1'),post('Podcast: who will Everton sign?','https://pod.fo/e/2')]});
    if (url.includes('migueldelaney')) return new Response('',{status:500});
    if (url.includes('richjolly')) return Response.json({feed:[post('Inside the January transfer window','https://www.independent.co.uk/a')]});
    return Response.json({feed:url.includes('theathleticfc')?[post('Arsenal sign Jones',nyt+'3')]:url.includes('transfermarkt')?[post('Premier League transfer LATEST:','https://www.transfermarkt.co.uk/a')]:[]});
  });
  const items=async id=>(await (await get('/live/rumours/'+id)).json()).items.map(i=>[i.title,i.by]);
  assert.deepEqual((await items('athletic')).sort(),[['Arsenal sign Jones',undefined],['Everton eye Smith in January','Patrick Boyland']]);
  assert.deepEqual(await items('independent'),[['Inside the January transfer window','Richard Jolly']]);
  assert.deepEqual(await items('tmarkt'),[]);
});

test('an outlet with no reachable reporter counts as unavailable',async t=>{
  const {get}=client(t,()=>new Response('',{status:500}));
  assert.equal((await get('/live/rumours/independent')).status,502);
});

test('BBC stories listed among women’s football are left out',async t=>{
  const item=(title,text='')=>'<item><title><![CDATA['+title+']]></title><description><![CDATA['+text+']]></description><link>https://www.bbc.co.uk/sport/'+encodeURIComponent(title)+'</link><pubDate>'+new Date().toUTCString()+'</pubDate></item>';
  const {get}=client(t,()=>new Response('<rss>'+item("Arsenal to rival Chelsea for Scott - Friday's gossip")+item('Everton to open talks with Espanyol striker')+item('Deals',"Women's Super League signings")+item('Leeds sign Jones')+
    item('Cup draw')+item('Quiz')+item('Five WSL players to watch')+item('Davidson to join Tottenham')+item('Table','The Women’s Super League')+'</rss>'));
  assert.deepEqual((await (await get('/live/rumours/bbc')).json()).items.map(i=>i.title).sort(),["Arsenal to rival Chelsea for Scott - Friday's gossip",'Everton to open talks with Espanyol striker','Leeds sign Jones'].sort());
});

test('the filter knows transfer headlines in three languages',()=>{
  for (const [title,lang] of [['Palace working to hijack Sunderland’s Fofana deal'],['Chiesa could still leave Liverpool despite key goal'],
    ['Real Madrid and Man United agree deal for JJ Gabriel'],['Brighton set to intensify pursuit of Azeez'],['Real Madrid agree to sign Gabriel, 16, on three-year deal'],['Bolognas Vitik auf dem Sprung nach Gladbach','de'],
    ['Traum vom Ballon d\'Or: Hochbegabter Gabriel schließt sich Real Madrid an','de'],['Así convencieron a Mourinho del fichaje de JJ Gabriel','es']])
    assert.ok(isTransfer(title,'',lang),title);
  for (const [title,lang] of [['Mauricio Pochettino to sign new contract as head coach'],['Arsenal beat Chelsea to go top'],
    ['Cheltenham left to count cost after sell-out meeting abandoned'],['South Africa learn lessons and leave England looking for answers'],
    ['Fulham eye up Vítor Pereira as replacement for under-fire Arbeloa'],['Chelsea women sign striker on loan'],["Arsenal's Dowman signs first professional contract"],['Newcastle intend to leave St James’ Park and build new £1.3bn stadium'],['Bayern verlängert mit Trainer','de'],['Horario y dónde ver el Betis','es']])
    assert.ok(!isTransfer(title,'',lang),title);
});

test('upstream failure is not cached and full-time feeds preserve the season check',async t=>{
  let count=0;
  const {get}=client(t,url=>{
    if (url.includes('/standings')) return Response.json({tables:[{entries:[1]}]});
    if (url.includes('/event/')) return Response.json({elements:[{stats:{minutes:0}},{stats:{minutes:90}}]});
    const deadline_time=++count===1?'2025-08-01':'2026-08-01';
    return Response.json({events:[{deadline_time}],elements:[{id:1,minutes:90,extra:1}]});
  });
  assert.equal((await get('/live/players')).status,502);
  assert.deepEqual((await (await get('/live/players')).json()).elements,[{id:1,minutes:90}]);
  assert.equal((await (await get('/live/week/15')).json()).elements.length,1);
  assert.equal((await (await get('/live/table')).json()).tables.length,1);
});

test('Pages build preserves dashboard scripts, themes and every alert sound',()=>{
  const file=name=>new URL('./site/'+name,import.meta.url);
  const page=readFileSync(file('index.html'),'utf8');
  assert.match(page,/data-pages/);
  for (const [,path] of page.matchAll(/(?:src|href)="\/?([^"#]+\.(?:js|css|mp3|png|svg))"/g))
    assert.ok(existsSync(file(path)),path);
  assert.equal(page.match(/<audio id="sound-/g).length,11);
  const themes=JSON.parse(readFileSync(file('themes.js'),'utf8').trim().slice('const teamThemes = '.length,-1));
  assert.equal(themes.length,96);
  for (const club of themes) assert.ok(existsSync(file('static/'+club.crest)),club.crest);
  for (const club of themes.filter(t=>t.code!==1)) {
    for (const path of [club.photo,club.splash,'team-assets/'+club.code+'.svg'].filter(Boolean))
      assert.ok(existsSync(file('static/'+path)),path);
  }
  assert.deepEqual(JSON.parse(readFileSync(file('_routes.json'),'utf8')).include,['/live/*']);
});
