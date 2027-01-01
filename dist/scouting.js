// Pure scouting rules, shared by the finder, the valuation table and the tests. No page state here.
function valuation(player) {
  if (player.value == null || player.estimate == null) return {gap:null,flag:'Unrated'};
  const gap = player.estimate - player.value, share = gap/player.value;
  return {gap,flag:share >= .2 ? 'Undervalued' : share <= -.2 ? 'Overvalued' : 'Within range'};
}

// Profiles hold each action as a distance from the average, in hundredths of a standard deviation.
// The pool's matrix was learned from players seen twice, so it knows which actions describe a player best.
function styleScores(pool,reference,candidates,focus='') {
  const size=pool.metrics.length, cut=v=>Math.max(-3,Math.min(3,v/100));
  // Extra weight for one area, scaled so that the percentages keep their meaning.
  const weight=pool.metrics.map(m=>!focus || m.group==='Position'?1:m.group===focus?2.5:.7);
  let before=0, after=0;
  for (let i=0;i<size;i++) { before+=pool.matrix[i][i]; after+=pool.matrix[i][i]*weight[i]**2; }
  const own=reference.z.map(cut), gap=Array(size);
  return candidates.map(p=>{
    for (let i=0;i<size;i++) gap[i]=(cut(p.z[i])-own[i])*weight[i];
    let sum=0;
    for (let i=0;i<size;i++) {
      const row=pool.matrix[i];
      for (let j=0;j<size;j++) sum+=gap[i]*row[j]*gap[j];
    }
    return Math.exp(-((Math.sqrt(Math.max(0,sum*before/after))/pool.size)**pool.power));
  });
}

// An unknown age, value, contract or level never passes a filter that depends on it.
function findReplacements(players, reference, pool, filters={}) {
  if (!reference?.z || !pool) return [];
  const {budget=Infinity,strictBudget=true,onlyCheaper=true,ageLimit='',minuteFloor=900,contractLimit='',sameStyle=false,
    level='',focus='',leagueId=''} = filters;
  const passed=players.filter(p => p.fotmob !== reference.fotmob && p.pool === reference.pool && p.status !== 'u'
    && (!leagueId || p.league === leagueId)
    && (!Number.isFinite(budget) || (p.value != null && (strictBudget?p.value<budget:p.value<=budget)))
    && (!onlyCheaper || (p.value != null && reference.value != null && p.value < reference.value))
    && (!ageLimit || (p.age != null && p.age < Number(ageLimit)))
    && (!level || (p.level != null && reference.level != null && p.level >= reference.level+(level==='better'?1:-10)))
    && p.weightedMinutes >= minuteFloor && (!contractLimit || (p.contract && p.contract <= contractLimit))
    && (!sameStyle || p.style===reference.style));
  const scores=styleScores(pool,reference,passed,focus);
  return passed.map((p,i) => ({p,score:scores[i]}))
    .sort((a,b) => b.score-a.score || (a.p.value ?? Infinity)-(b.p.value ?? Infinity) || a.p.name.localeCompare(b.p.name));
}

// A profile's action per 90 minutes, or as a share.
function actionRate(metric,z) {
  const value=metric.mean+z/100*metric.sd;
  return (metric.root?Math.max(0,value)**2:value)*metric.factor;
}
// What two players share that is unusual for the position, and where they differ most. At most two lines per area.
function explainMatch(pool,a,b) {
  const lines=pool.metrics.map((metric,i)=>({metric,i,a:a.z[i],b:b.z[i],gap:Math.abs(a.z[i]-b.z[i])})).filter(r=>!r.metric.hidden);
  const pick=rows=>{
    const used={};
    return rows.filter(r=>(used[r.metric.group]=(used[r.metric.group] || 0)+1)<=2).slice(0,3);
  };
  const shared=r=>Math.min(Math.abs(r.a),Math.abs(r.b));
  return {alike:pick(lines.filter(r=>!r.metric.neutral && r.a*r.b>0 && shared(r)>=50 && r.gap<=60).sort((x,y)=>shared(y)-shared(x))),
    different:pick(lines.filter(r=>r.gap>=70).sort((x,y)=>y.gap-x.gap))};
}
// How sure a comparison is, from the less seen of the two players. The steps were measured on players seen twice.
function matchConfidence(a,b) {
  const minutes=Math.min(a.weightedMinutes,b.weightedMinutes);
  return minutes<600?'Low':minutes<900?'Medium':'High';
}
// Each area's strength as a share of the position's players who do less of it.
function areaPercentiles(pool,cohort,player) {
  const rank=(values,v)=>(values.filter(x=>x<v).length+values.filter(x=>x===v).length/2)/values.length;
  return pool.areas.map(area=>{
    const own=pool.metrics.flatMap((m,i)=>m.group===area && !m.hidden && !m.neutral?[i]:[]);
    const sum=p=>own.reduce((n,i)=>n+p.z[i],0);
    return rank(cohort.map(sum),sum(player));
  });
}
function actionPercentile(cohort,player,i) {
  return cohort.filter(p=>p.z[i]<player.z[i]).length/Math.max(1,cohort.length-1);
}

function idealFit(percentiles, targets) {
  const totalGap = targets.reduce((sum, target, i) => sum + Math.abs(target - 100 * percentiles[i]), 0);
  return 100 - totalGap / targets.length;
}
