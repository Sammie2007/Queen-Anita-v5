import { mkdir,chmod,open,unlink,writeFile,rename } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { readConfig } from './config.js';
import { openStore } from './store.js';
import { createBot } from './bot.js';
import { createPairing } from './transport/pairing.js';
import { startPairWeb } from './transport/pair-web.js';
import { wireSocket,createRecentMessages } from './transport/whatsapp.js';

process.umask(0o077);
const config=readConfig();
const args=process.argv.slice(2);
if(args.some(x=>!['--pair','--pair-web','--pair-once'].includes(x))||args.length>1){console.error('Use npm start, npm run pair, npm run pair:web or npm run pair:once.');process.exit(1);}
const pairOnce=args.includes('--pair-once'),pairWeb=args.includes('--pair-web'),pairCli=args.includes('--pair')||pairOnce;
let lock;
let server,sock,authStore,cleanupPromise;
let permanentSessionFailure=false;
const lockPath=path.join(config.dataDir,'bot.lock'),readyPath=path.join(config.dataDir,'auth.ready');
function clean(){
  if(cleanupPromise)return cleanupPromise;
  cleanupPromise=(async()=>{
    try{await sock?.destroy?.();}catch{}
    try{await server?.close();}catch{}
    try{await authStore?.close?.();}catch{}
    try{await lock?.close();if(lock)await unlink(lockPath);}catch{}
  })();
  return cleanupPromise;
}
async function clearReady(){await unlink(readyPath).catch(e=>{if(e.code!=='ENOENT')throw e;});}
async function markReady(){
  const temp=readyPath+'.'+process.pid+'.tmp';
  await writeFile(temp,'linked\n',{mode:0o600});
  await rename(temp,readyPath);
}
async function main(){
  await mkdir(config.dataDir,{recursive:true,mode:0o700});await chmod(config.dataDir,0o700);
  try{lock=await open(lockPath,'wx',0o600);await lock.writeFile(String(process.pid)+'\n');}
  catch(e){throw Error('Another process may be using this data directory. Stop it before retrying; see README to resolve a stale lock.');}
  const lib=await import('@whiskeysockets/baileys').catch(()=>{throw Error('WhatsApp library is unavailable. Install dependencies with npm install first.');});
  const auth=typeof lib.useSqliteAuthState==='function'
    ?await lib.useSqliteAuthState({dbPath:path.join(config.dataDir,'auth.db'),driver:'node:sqlite'})
    :null;
  if(!auth)throw Error('The installed library does not support the configured SQLite session store.');
  authStore=auth;
  const {state,saveCreds}=auth,linked=Boolean(state.creds.account||state.creds.registered);
  if(!linked&&!pairWeb&&!pairCli){await clearReady();console.log('No linked WhatsApp session. Use npm run pair or npm run pair:web.');return false;}
  const store=await openStore(config.dataDir);
  const recent=createRecentMessages();
  const silent={level:'silent',trace(){},debug(){},info(){},warn(){},error(){},fatal(){},child(){return this;}};
  sock=lib.default({auth:state,autoConnect:false,logger:silent,markOnlineOnConnect:false,syncFullHistory:false,
    shouldSyncHistoryMessage:()=>false,getMessage:async key=>recent.get(key),generateHighQualityLinkPreview:false,
    ...(lib.Browsers?.ubuntu?{browser:lib.Browsers.ubuntu(config.name)}:{})});
  const bot=createBot({config,store,onError:tag=>console.error('Bot event failed: '+tag)});
  const pairing=createPairing({sock,linked,onCode:code=>{if(pairCli)console.log('Your private pairing code: '+code+'\nOpen WhatsApp → Linked Devices → Link a Device → Link with phone number instead.');}});
  wireSocket({sock,bot,pairing,config,saveCreds,recent,onLog:msg=>console.log(msg)});
  sock.ev.on('connection.update',update=>{
    const code=update.lastDisconnect?.error?.output?.statusCode;
    const kind=update.loginFailure?.kind;
    if((update.connection==='close'&&[401,403,411,440].includes(code))||['logged-out','temporarily-banned','locked','banned','bad-client'].includes(kind)){
      permanentSessionFailure=true;
      // Never keep retrying a rejected, banned, unlinked, or competing session.
      void clearReady().then(clean).catch(()=>{process.exitCode=1;});
    }
  });
  if(pairWeb){server=await startPairWeb({controller:pairing,port:config.pairPort,brandName:config.name,onReady:url=>console.log('Open privately on this device:\n'+url+'\nKeep this URL and any pairing code private.')});}
  if(pairCli&&!linked){
    if(!process.stdin.isTTY)throw Error('Pairing must be run in an interactive terminal or use the local pairing page.');
    const rl=createInterface({input:process.stdin,output:process.stdout});
    let phone;
    try{phone=await rl.question('Your own WhatsApp number, country code + digits (no +): ');}finally{rl.close();}
    await pairing.request(phone);
  }
  console.log(config.name+' · '+bot.commandCount+' commands · connecting...');
  await sock.connect();
  if(permanentSessionFailure)return false;
  await saveCreds();
  await markReady();
  if(pairOnce){
    // The credential database is closed and the lock released before the cloud supervisor starts it.
    await clean();
    console.log('Pairing completed. Your private session is saved; the cloud worker can now start.');
    return false;
  }
  return true;
}
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{void clean().finally(()=>process.exit(0));});
try{if(!await main())await clean();}catch(err){console.error(err.message==='The installed library does not support the configured SQLite session store.'||err.message.includes('npm install')||err.message.includes('data directory')||err.message.includes('interactive terminal')?err.message:'Startup could not complete. Check settings, connectivity, and WhatsApp account state without sharing secrets.');await clean();process.exitCode=1;}
