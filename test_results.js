// Run with node --test test_results.js. Uses the same result logic as both clients.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(fs.readFileSync(__dirname+'/dist/clubs.js','utf8'),context);
const feed = {fplTeams:{1:54,2:94},clubs:[{code:54},{code:94}]};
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
