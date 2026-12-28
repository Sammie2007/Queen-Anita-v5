import test from 'node:test';
import assert from 'node:assert/strict';
import { createRegistry } from '../src/commands/index.js';
import { createBot } from '../src/bot.js';
import { readConfig } from '../src/config.js';
import { allowed } from '../src/commands/core.js';
import { extractCodes,discover } from '../src/services/sporty.js';

const start=Date.parse('2026-12-28T12:00:00Z');
const game=(id,odds='2.20')=>({eventId:'sr:match:'+id,homeTeamName:'Team '+id,awayTeamName:'Visitors',
 estimateStartTime:start+3600000,matchStatus:'Not start',markets:[
 {id:'1',status:0,desc:'1X2',outcomes:[{id:'1',isActive:1,desc:'Home',odds}]},
 {id:'18',status:0,desc:'Total goals',specifier:'total=2.5',outcomes:[{id:'12',isActive:1,desc:'Over 2.5',odds:'1.5'}]}]});
const single=(event,index)=>({...event,markets:[event.markets[index]]});
const response=data=>Response.json({bizCode:10000,data});
const slip=()=>({shareCode:'T3STAB',deadline:start+3600000,outcomes:[single(game(101),0),single(game(202),1)],unavailableOutcomes:[]});
function setup(){
  const {registry}=createRegistry();
  const state={now:start,events:[game(101),game(202)],source:slip(),shared:slip(),calls:[],posts:[]};
  const fetcher=async(url,opts)=>{
    state.calls.push({url,opts});
    assert.equal(opts.redirect,'error');assert.equal(opts.credentials,'omit');
    assert.equal(opts.headers.authorization,undefined);
    assert.equal(opts.headers.cookie,undefined);
    if(opts.method==='POST'){
      state.posts.push(JSON.parse(opts.body));
      assert.equal(url,'https://www.sportybet.com/api/ng/orders/share');
      return response(state.shared);
    }
    if(url.includes('/orders/share/'))return response(state.source);
    if(url.includes('pcUpcomingEvents'))return response({tournaments:[{name:'League',events:state.events}],totalNum:2});
    throw Error('Unexpected network access');
  };
  state.run=(cmd,args='',extra={})=>registry.get(cmd).handler({
    config:{prefix:'.'},chat:'me',owner:true,selfChat:true,group:false,withAI:fn=>fn(),reply:s=>s,
    args,now:state.now,fetcher,...extra});
  return state;
}
const confirm=preview=>preview.match(/\.sbbook (confirm [a-f0-9]{8})/)[1];
async function draft(s){await s.run('sbmatches');return confirm(await s.run('sbbook','101:1 202:O2.5'));}
test('SportyBet commands require an owner in their self-chat',async()=>{
  const s=setup();
  for(const cmd of ['sporty','codes','checkcode','sbbook','sbrebook','sbmatches']){
    for(const attrs of [{owner:false},{selfChat:false},{group:true}]){
      assert.equal(allowed(createRegistry().registry.get(cmd),{owner:true,selfChat:true,group:false,...attrs}),false);
      assert.equal(await s.run(cmd,'',attrs),undefined);
    }
  }
  assert.equal(s.calls.length,0);
});
test('extract links and labels locally and never follow pasted URLs',async()=>{
  const s=setup();
  assert.deepEqual(extractCodes('https://www.sportybet.com/ng/?shareCode=ac23fg Booking code: AC23FG\nSportyBet: ABCDEF'),['AC23FG','ABCDEF']);
  assert.match(await s.run('codes','https://example.org/?shareCode=TP4RD5'),/TP4RD5/);
  assert.match(await s.run('codes','',{quotedText:'NG code: B4AB12'}),/B4AB12/);
  assert.match(await s.run('checkcode','../abc'),/six-character/);
  assert.equal(s.calls.length,0);
});
test('WhatsApp reply flow reads ordinary quoted text in self-chat without any web call',async()=>{
  const me='10000000000@s.whatsapp.net',out=[];
  const bot=createBot({config:readConfig({}),fetcher:async()=>{throw Error('No network')}});
  const sock={user:{id:me},sendMessage:async(_,c)=>{if(c.text)out.push(c.text);}};
  await bot.enqueue(sock,{key:{remoteJid:me,fromMe:true,id:'test'},message:{extendedTextMessage:{
    text:'#CODES',contextInfo:{quotedMessage:{conversation:'Booking code: TS92EF'},stanzaId:'q1',participant:me}}}});
  assert.match(out[0],/TS92EF/);
});
test('public search deduplicates codes and handles a partial outage',async()=>{
  const result=await discover(async url=>{
    if(url.includes('surecodes'))throw Error('offline');
    if(url.includes('sharppunter'))return new Response('<li>ABB123 on SportyBet</li><script>AA2020 on SportyBet</script>');
    return new Response('SportyBet Code ABB123 Copy Bet9ja Code J99999 SportyBet : J123YY');
  });
  assert.equal(result.reachable,2);assert.deepEqual(result.items.map(x=>x.code),['ABB123','J123YY']);
});
test('preview is read only, confirmation sends only the exact selections and is single-use',async()=>{
  const s=setup(),token=await draft(s);
  assert.equal(s.posts.length,0);
  assert.match(await s.run('sbbook',token),/T3STAB/);
  assert.deepEqual(s.posts,[{selections:[
    {eventId:'sr:match:101',marketId:'1',specifier:null,outcomeId:'1'},
    {eventId:'sr:match:202',marketId:'18',specifier:'total=2.5',outcomeId:'12'}
  ]}]);
  assert.match(await s.run('sbbook',token),/expired/);
  assert.equal(s.posts.length,1);
});
test('wrong chat, cancel, stale ID, duplicate game and stale confirmation cannot book',async()=>{
  const s=setup(),token=await draft(s);
  assert.match(await s.run('sbbook',token,{chat:'other'}),/expired/);
  await s.run('sbbook','cancel');assert.match(await s.run('sbbook',token),/expired/);
  assert.match(await s.run('sbbook','101:1 101:o2.5'),/one selection/);
  assert.match(await s.run('sbbook','101:O3.5'),/unavailable/);
  const next=await draft(s);s.now+=121000;
  assert.match(await s.run('sbbook',next),/expired/);
  s.now+=600000;assert.match(await s.run('sbbook','101:1'),/Refresh/);
  assert.equal(s.posts.length,0);
});
test('refresh rejects odds, kickoff, suspended markets, missing outcomes and closed games',async()=>{
  for(const change of [e=>e.markets[0].outcomes[0].odds='2.50',e=>e.estimateStartTime+=30000,
    e=>e.markets[0].status=1,e=>e.markets[0].outcomes=[],e=>e.matchStatus='Live']){
    const s=setup(),token=await draft(s);
    change(s.events[0]);await s.run('sbbook',token);assert.equal(s.posts.length,0);
  }
});
test('rebooking only uses selected rows and blocks incomplete or expired source slips',async()=>{
  const s=setup();assert.match(await s.run('checkcode','t3stab'),/Open at last check/);
  const token=confirm(await s.run('sbrebook','T3STAB 2'));
  s.shared.outcomes.shift();
  assert.match(await s.run('sbbook',token),/Confirmed 1/);
  assert.equal(s.posts[0].selections[0].eventId,'sr:match:202');
  s.source.unavailableOutcomes.push({});assert.match(await s.run('sbrebook','T3STAB'),/missing/);
  s.source.unavailableOutcomes=[];s.source.deadline=start-1;
  assert.match(await s.run('sbrebook','T3STAB 1'),/expired/);
  assert.equal(s.posts.length,1);
});
test('missing, altered or incomplete responses never display a code as confirmed',async()=>{
  for(const change of [r=>r.outcomes.pop(),r=>r.outcomes[1].markets[0].specifier='total=1.5',
    r=>r.shareCode='invalid!',r=>r.unavailableOutcomes.push({})]){
    const s=setup(),token=await draft(s);
    change(s.shared);const reply=await s.run('sbbook',token);
    assert.match(reply,/No verified/);assert.doesNotMatch(reply,/shareCode|T3STAB/);assert.equal(s.posts.length,1);
  }
});
