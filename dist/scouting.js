// Pure scouting rules, shared by the finder, the valuation table and the tests. No page state here.
function valuation(player) {
  if (player.value == null || player.estimate == null) return {gap:null,flag:'Unrated'};
  const gap = player.estimate - player.value, share = gap/player.value;
  return {gap,flag:share >= .2 ? 'Undervalued' : share <= -.2 ? 'Overvalued' : 'Within range'};
}

function similarity(a,b) {
  const dot = a.reduce((acc,x,i) => acc+x*b[i],0);
  return Math.min(1,dot/(Math.hypot(...a)*Math.hypot(...b)));
}

// An unknown age, value or contract never passes a filter that depends on it.
function findReplacements(players, reference, filters={}) {
  if (!reference.percentiles) return [];
  const {budget=Infinity,strictBudget=true,onlyCheaper=true,ageLimit='',minuteFloor=900,contractLimit='',sameStyle=false} = filters;
  return players.filter(p => p.id !== reference.id && p.percentiles && p.pos === reference.pos && p.status !== 'u'
    && (!Number.isFinite(budget) || (p.value != null && (strictBudget?p.value<budget:p.value<=budget)))
    && (!onlyCheaper || (p.value != null && reference.value != null && p.value < reference.value))
    && (!ageLimit || (p.age != null && p.age < Number(ageLimit)))
    && p.weightedMinutes >= minuteFloor && (!contractLimit || (p.contract && p.contract <= contractLimit))
    && (!sameStyle || p.style===reference.style))
    .map(p => ({p,score:similarity(p.percentiles,reference.percentiles)}))
    .sort((a,b) => b.score-a.score || (a.p.value ?? Infinity)-(b.p.value ?? Infinity) || a.p.name.localeCompare(b.p.name));
}

function idealFit(percentiles, targets) {
  const totalGap = targets.reduce((sum, target, i) => sum + Math.abs(target - 100 * percentiles[i]), 0);
  return 100 - totalGap / targets.length;
}
