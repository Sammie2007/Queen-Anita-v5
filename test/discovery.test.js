import test from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/commands/index.js';
import { menu } from '../src/commands/core.js';
import { readConfig } from '../src/config.js';
import { memoryStore } from '../src/store.js';
import { publicJson } from '../src/services/public-data.js';
const {canonical,registry}=createRegistry();
const now=Date.parse('2026-12-26T23:45:00Z');
const ctx={canonical,config:readConfig({}),store:memoryStore(),owner:true,group:false,now,
  withAI:fn=>fn(),reply:t=>t};
const run=(name,args='',response={},fetcher=async()=>Response.json(response))=>registry.get(name).handler({...ctx,args,fetcher});
function game(state,score='1',team='Chelsea'){
  const competitors=[{homeAway:'away',team:{displayName:team},score},{homeAway:'home',team:{displayName:'Test FC'},score:'0'}];
  return {date:'2026-12-27T14:00Z',status:{type:{state,shortDetail:state==='in'?"33'":'FT'}},competitions:[{competitors}]};
}
test('home menu is short and respects credentials, role, prefix and category numbers',()=>{
  const home=menu(ctx);
  assert.ok(home.length<550);
  assert.match(home,/01  Sports/);
  assert.equal(menu(ctx,'1'),menu(ctx,'SPORTS'));
  assert.match(menu(ctx,'01'),/\.livesports/);
  assert.doesNotMatch(menu({...ctx,owner:false}),/Owner/);
  assert.doesNotMatch(menu({...ctx,owner:false},'setprefix'),/Set the/);
  assert.doesNotMatch(menu(ctx,'ai'),/\.strict/);
  assert.match(menu({...ctx,config:readConfig({BOT_PREFIX:'!'})},'owner 2'),/!menu owner 3/);
});
test('category pages and aliases lead to a command and never mix private controls into search',()=>{
  assert.match(menu(ctx,'find scores'),/\.livesports/);
  assert.match(menu(ctx,'scores'),/Live scores/);
  assert.match(menu(ctx,'owner 999'),/Choose page/);
  assert.match(menu(ctx,'all 2'),/Back/);
  assert.doesNotMatch(menu({...ctx,owner:false},'find autostatusreact'),/\.autostatusreact/);
  assert.match(menu({...ctx,config:readConfig({MEDIA_HF_TOKEN:'test'})},'ai images'),/\.text2img/);
});
test('empty .livesports uses the local calendar and sorts live first with correct home order',async()=>{
  let requests=0;
  const fetcher=async(url,opts)=>{
    assert.equal(url,'https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=20261227');
    assert.equal(opts.redirect,'error');
    assert.equal(opts.headers.authorization,undefined);
    requests++;
    return Response.json({events:[game('pre','0','Later FC'),game('in'),game('post','2','Early FC')]});
  };
  const output=await run('livesports','',{},fetcher);
  assert.match(output,/1 live/);
  assert.match(output,/LIVE 33'  ·  Test FC 0–1 Chelsea/);
  assert.match(output,/15:00  ·  Test FC vs Later FC/);
  assert.ok(output.indexOf('LIVE')<output.indexOf('15:00'));
  assert.match(await run('scores','Chelsea',{},fetcher),/Chelsea/);
  assert.equal(requests,1);
});
test('sports handles date filters, paging, malformed responses, idle leagues and timeouts',async()=>{
  const events=Array.from({length:15},(_,i)=>game('pre','0','Game '+(i+1)));
  assert.match(await run('livesports','epl',{events}),/Next  .livesports epl 2026-12-27 page 2/);
  assert.match(await run('livesports','epl 2026-12-27 page 2',{events}),/Game 15/);
  assert.match(await run('fixtures','epl tomorrow',{events:[]}),/2026-12-28/);
  assert.match(await run('results','epl',{events:[game('post')]}),/2026-12-26/);
  assert.match(await run('livesports','2025-02-29'),/real date/);
  assert.match(await run('livesports','epl',{events:[]}),/No games/);
  assert.match(await run('livesports','','',async()=>{throw Error('private error')}),/^Scores unavailable/);
});
test('lookups safely encode search text and reject unapproved hosts',async()=>{
  const result=await run('book','A & B',{},async url=>{
    assert.equal(new URL(url).searchParams.get('q'),'A & B');
    return Response.json({docs:[{key:'/works/OL1W',title:'A & B',author_name:['Writer'],first_publish_year:2000}]});
  });
  assert.match(result,/Writer/);
  await assert.rejects(publicJson('https://site.api.espn.com.example.org/'));
  await assert.rejects(publicJson('http://api.tvmaze.com/'));
  assert.match(await run('fx','2 USD NGN',{rate:100,base:'USD',quote:'NGN',date:'2026-12-25'}),/200 NGN/);
  assert.match(await run('fx','bad input'),/Try .fx/);
  assert.match(await run('movie','Inception',{search:[{label:'Inception',id:'Q1',description:'2010 film'}]}),/wiki\/Q1/);
});
