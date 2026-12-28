import test from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/commands/index.js';
import { allowed } from '../src/commands/core.js';

const now=Date.parse('2026-12-28T12:00:00Z');
const teams=['Arsenal','Brighton & Hove Albion','Manchester City','Leeds United'];
const stats=['gamesPlayed','points','pointsFor','pointsAgainst'];
const table={season:{startDate:'2026-06-01',endDate:'2027-06-01'},children:[{standings:{
  entries:teams.map((displayName,i)=>({team:{displayName},stats:stats.map((name,k)=>({name,value:[12,24-i,18,14][k]}))}))
}}]};
function event(n){
  return {eventId:'sr:match:'+n,estimateStartTime:now+3600000,matchStatus:'Not start',
    homeTeamName:n===1?'Arsenal':'Man City',awayTeamName:n===1?'Brighton':'Leeds United',
    markets:[{id:'1',status:0,desc:'1X2',outcomes:[{id:'1',isActive:1,desc:'Home',odds:'2.0'},{id:'3',isActive:1,desc:'Away',odds:'3.4'}]}]};
}
const success=data=>Response.json({bizCode:10000,data});
function setup(){
  const registry=createRegistry().registry;
  const state={reply:'1|1|PTS\n2|2|TOTAL',events:[event(1),event(2)],stats:structuredClone(table),hf:[],posts:[],refresh:0};
  const config={prefix:'.',aiProvider:'gradio',aiModel:'heretic',aiKey:'test-secret',aiEndpoint:'https://example.hf.space/gradio_api/call/chat'};
  const fetcher=async(url,options)=>{
    if(url.startsWith(config.aiEndpoint)){
      state.hf.push([url,options]);
      if(options.method==='POST')return Response.json({event_id:'abc123'});
      return new Response('event: complete\ndata: '+JSON.stringify([state.reply])+'\n\n');
    }
    if(options.headers.authorization)throw Error('Unexpected API credentials');
    if(url.includes('/eng.1/scoreboard?')&&state.board)return Response.json(state.board);
    if(url.endsWith('/eng.1/standings'))return Response.json(state.stats);
    if(url.includes('/pcUpcomingEvents')){
      state.refresh++;
      if(state.mutate&&state.refresh===2)state.mutate(state.events[0]);
      return success({totalNum:2,tournaments:[{categoryName:'England',name:'Premier League',events:state.events}]});
    }
    if(url==='https://www.sportybet.com/api/ng/orders/share'&&options.method==='POST'){
      state.posts.push(JSON.parse(options.body));
      const outcomes=structuredClone(state.events);
      outcomes.forEach((e,i)=>e.markets[0].outcomes=[e.markets[0].outcomes[i]]);
      return success({shareCode:'EX4MPL',outcomes,unavailableOutcomes:[]});
    }
    throw Error('Unknown endpoint');
  };
  const ctx={config,owner:true,selfChat:true,chat:'private-chat-id',group:false,fetcher,withAI:fn=>fn(),now,reply:s=>s,quotedText:'private quote'};
  state.ctx=ctx;
  state.run=(args='2 epl',name='aibook')=>registry.get(name).handler({...ctx,args});
  state.available=()=>allowed(registry.get('aibook'),ctx);
  return state;
}
test('HF-only two-stage booking validates live prices and sends no chat data',async()=>{
  const s=setup();
  const message=await s.run();
  assert.match(message,/Sammie-AI · 2 fixtures/);
  assert.match(message,/Points per game · home 2.00 vs away 1.92/);
  assert.match(message,/Scored \/ conceded/);
  assert.equal(s.refresh,2);assert.equal(s.posts.length,0);assert.equal(s.hf.length,2);
  const [system,prompt]=JSON.parse(s.hf[0][1].body).data;
  assert.ok(system.length<=1000&&prompt.length<=2000);
  assert.match(prompt,/Arsenal \[12,24,18,14\]/);
  assert.doesNotMatch(prompt,/private-chat-id|private quote|test-secret/);
  assert.ok(s.hf.every(([,opts])=>opts.headers.authorization==='Bearer test-secret'&&opts.redirect==='error'));
  const confirm=message.match(/\.sbbook (confirm [a-f0-9]{8})/)[1];
  const result=await s.run(confirm,'sbbook');
  assert.match(result,/EX4MPL/);assert.equal(s.refresh,3);
  assert.deepEqual(s.posts[0].selections.map(x=>x.outcomeId),['1','3']);
});
test('model cannot supply arbitrary selections, share codes, repeated matches or URLs',async()=>{
  for(const value of ['1|1|PTS\n1|2|ATT','2|O9.5|TOTAL','6|2|DEF','CODE99','https://example.net','PASS','1|1|PTS\n2|2|TOTAL\n3|1|DEF']){
    const s=setup();s.reply=value;
    assert.doesNotMatch(await s.run(),/confirm [0-9a-f]|CODE99|example.net/);
    assert.equal(s.posts.length,0);assert.equal(s.refresh,1);
  }
});
test('stale league table, missing teams or missing prices fail closed',async()=>{
  for(const change of [s=>s.stats.season.endDate='2026-01-01',s=>s.stats.children[0].standings.entries=[],s=>s.events.forEach(e=>e.banned=true)]){
    const s=setup();change(s);assert.doesNotMatch(await s.run(),/confirm /);assert.equal(s.hf.length,0);
  }
  const s=setup();s.mutate=e=>e.markets[0].outcomes[0].odds='1.30';
  assert.match(await s.run(),/changed/);assert.equal(s.posts.length,0);
});
test('only owner self-chat and Gradio can access AI booking',async()=>{
  const s=setup();
  assert.equal(s.available(),true);
  for(const field of ['group','selfChat','owner']){
    s.ctx[field]=!s.ctx[field];assert.equal(s.available(),false);await s.run();s.ctx[field]=!s.ctx[field];
  }
  assert.match(await s.run('2 epl raw prompt'),/Try/);
  s.ctx.config.aiProvider='openai';assert.equal(s.available(),false);await s.run();
  assert.equal(s.hf.length,0);assert.equal(s.refresh,0);
});
test('fallback uses matched fixture form only for an exact league, kickoff and both teams',async()=>{
  for(const offset of [0,3600000]){
    const s=setup();
    s.stats.children=[];
    s.board={events:[{status:{type:{state:'pre'}},date:new Date(now+3600000+offset).toISOString(),competitions:[{competitors:[
      {homeAway:'away',form:'LWWDL',team:{displayName:'Brighton & Hove Albion'}},
      {homeAway:'home',form:'WWDDW',team:{displayName:'Arsenal'}}
    ]}]}]};
    s.reply='1|1|FORM';
    const msg=await s.run();
    if(offset){assert.doesNotMatch(msg,/confirm/);assert.equal(s.hf.length,0);}
    else{assert.match(msg,/ESPN recent form/);assert.match(msg,/WWDDW vs away LWWDL/);assert.match(JSON.parse(s.hf[0][1].body).data[0],/Basis must be FORM/);}
  }
});
test('EPL totals count unique, finished, recent games only',async()=>{
  const {premierLeague}=await import('../src/services/sporty-ai.js');
  const games=[1,2,3,4,4,5].map(id=>({id,finished:id!==5,kickoff_time:new Date(now-id*86400000).toISOString(),team_h:1,team_a:2,team_h_score:1,team_a_score:0}));
  const fetcher=async url=>Response.json(url.endsWith('fixtures/')?games:{teams:[{id:1,name:'Spurs'},{id:2,name:'Leeds'}]});
  const table=await premierLeague({fetcher,now});
  assert.deepEqual(table.get('tottenham hotspur'),[4,12,4,0]);assert.deepEqual(table.get('leeds united'),[4,0,0,4]);
  assert.equal((await premierLeague({fetcher,now:now+22*86400000})).size,0);
});
test('no team data labels prices only and rejects made-up statistical grounds',async()=>{
  const s=setup();s.stats.children=[];
  s.events[0].markets[0].outcomes.push({id:'2',isActive:1,desc:'Draw',odds:'3.2'});
  s.reply='1|1|PRICE';const msg=await s.run();
  assert.match(msg,/Market prices only/);assert.match(msg,/No team stats/);
  s.reply='1|1|ATT';assert.doesNotMatch(await s.run(),/confirm/);
});
