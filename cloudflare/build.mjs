// Build only the public dashboard. Keep the Streamlit and Android inputs intact.
import {cpSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {clubKey} from './worker.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const output=join(root,'cloudflare','site');
const read=file=>readFileSync(join(root,file),'utf8');
const write=(file,content)=>writeFileSync(join(output,file),content);
const copy=(src,dest)=>cpSync(join(root,src),join(output,dest),{recursive:true});
mkdirSync(output,{recursive:true});
copy('dist','.');
copy('static/team-assets','static/team-assets');
copy('static/leagues','static/leagues');
const sounds=['alert_lineups','alert_reminder','alert_kickoff','whistle_halftime','alert_second_half','alert_full_time',
  'goal_cheer','alert_penalty','alert_penalty_missed','alert_red_card','alert_var'];
const audio=sounds.map(name=>{
  copy('android/app/src/main/res/raw/'+name+'.mp3','audio/'+name+'.mp3');
  return '<audio id="sound-'+name+'" preload="none" src="/audio/'+name+'.mp3"></audio>';
}).join('\n');
const page=read('dist/index.html').replace('<html lang="en">','<html lang="en" data-pages>')
  .replace('</body>',audio+'\n</body>');
if (!page.includes('data-pages') || !page.includes('sound-goal_cheer')) throw Error('Unexpected dashboard template');
write('index.html',page);
const config=JSON.parse(read('dist/season.js').trim().slice('const seasonConfig = '.length,-1));
const {matchSources,season}=JSON.parse(read('dist/clubs-v1.json'));
if (season!==config.label || !Object.keys(matchSources).length ||
    Object.entries(matchSources).some(([code,source])=>!/^\d{7}$/.test(code) || !/^\d+$/.test(source)))
  throw Error('Invalid fixture index');
// Every name this season's clubs are known by, for matching the scores of other sources.
const leagues=config.leagues.slice(1).map(({id,fotmob,scores})=>{
  const names={}, {clubs}=JSON.parse(read('static/leagues/'+id+'/clubs-v1.json'));
  const known=[...clubs.map(c=>[c.name,c.code]),...Object.entries(JSON.parse(read('leagues/'+id+'/names.json')))];
  for (const [name,code] of known) if (code) {
    const key=clubKey(name);
    if (!key || (names[key] ?? code)!==code) throw Error('Two clubs in '+id+' share the name '+name);
    names[key]=code;
  }
  return {fotmob,scores,names};
});
// Only the routes below invoke the Worker. All other assets are served by Pages.
write('_routes.json',JSON.stringify({version:1,include:['/live/*'],exclude:[]}));
write('_worker.js',read('cloudflare/worker.mjs')+'\nexport default createWorker('+JSON.stringify(matchSources)+','+
  JSON.stringify({id:config.id,firstMonth:config.firstMonth,leagues})+');\n');
console.log('Built Farpost with '+Object.keys(matchSources).length+' fixture mappings.');
