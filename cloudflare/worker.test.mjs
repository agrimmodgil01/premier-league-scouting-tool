import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWorker} from './worker.mjs';
import {readFileSync,existsSync} from 'node:fs';

function client(t, upstream) {
  const worker=createWorker({'2645340':'5795560'},{id:'2026',firstMonth:'2026-08',leagues:[87]});
  const store=new Map(),urls=[];
  const previous=globalThis.caches;
  globalThis.caches={default:{
    match:key=>store.get(key.url)?.clone(),put:(key,result)=>store.set(key.url,result)
  }};
  t.after(()=>{globalThis.caches=previous;});
  t.mock.method(globalThis,'fetch',async url=>{urls.push(url);return upstream(url);});
  const get=(path,method='GET')=>worker.fetch(new Request('https://example.org'+path,{method}),
    {ASSETS:{fetch:()=>new Response('static')}},{waitUntil(){}});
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

test('Pages build preserves dashboard scripts, themes and all four sounds',()=>{
  const file=name=>new URL('./site/'+name,import.meta.url);
  const page=readFileSync(file('index.html'),'utf8');
  assert.match(page,/data-pages/);
  for (const [,path] of page.matchAll(/(?:src|href)="\/?([^"#]+\.(?:js|css|mp3|png|svg))"/g))
    assert.ok(existsSync(file(path)),path);
  assert.equal(page.match(/<audio id="sound-/g).length,4);
  const themes=JSON.parse(readFileSync(file('themes.js'),'utf8').trim().slice('const teamThemes = '.length,-1));
  assert.equal(themes.length,20);
  for (const club of themes) assert.ok(existsSync(file('static/'+club.crest)),club.crest);
  for (const club of themes.filter(t=>t.code!==1)) {
    for (const path of [club.photo,club.splash,'team-assets/'+club.code+'.svg'].filter(Boolean))
      assert.ok(existsSync(file('static/'+path)),path);
  }
  assert.deepEqual(JSON.parse(readFileSync(file('_routes.json'),'utf8')).include,['/live/*']);
});
