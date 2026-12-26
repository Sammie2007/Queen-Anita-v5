// Single-account, private cloud worker. It waits without opening a listener or holding the bot lock.
import { mkdir, chmod, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { readConfig } from './config.js';
import { setTimeout as sleep } from 'node:timers/promises';

export async function waitForSession({dir,signal,delay=2000,onWaiting=()=>{}}){
  const exists=async file=>{try{await access(path.join(dir,file));return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
  let notified=false;
  while(!signal.aborted){
    if(await exists('auth.ready')&&!await exists('bot.lock'))return true;
    if(!notified){notified=true;onWaiting();}
    try{await sleep(delay,undefined,{signal});}catch(e){if(e.name!=='AbortError')throw e;}
  }
  return false;
}

export async function runCloud({config=readConfig(),signal,log=console.log,spawnWorker}){
  const dir=config.dataDir;
  await mkdir(dir,{recursive:true,mode:0o700});await chmod(dir,0o700);
  let retries=0;
  while(!signal.aborted){
    if(!await waitForSession({dir,signal,onWaiting:()=>log(config.name+': waiting for private pairing. Open an authenticated host terminal and run npm run pair:once.')}))break;
    if(signal.aborted)break;
    const since=Date.now();
    const result=await spawnWorker(signal);
    if(signal.aborted)break;
    retries=Date.now()-since>60000?0:Math.min(retries+1,6);
    log(config.name+': worker stopped. Checking saved-session readiness before restart.');
    try{await sleep(Math.min(60000,5000*2**retries),undefined,{signal});}catch(e){if(e.name!=='AbortError')throw e;}
  }
}
function startWorker(signal){
  return new Promise((resolve,reject)=>{
    const child=spawn(process.execPath,['--env-file-if-exists=.env',fileURLToPath(new URL('./main.js',import.meta.url))],{stdio:'inherit',shell:false});
    const stop=()=>child.kill('SIGTERM');signal.addEventListener('abort',stop,{once:true});
    if(signal.aborted)stop();
    child.once('error',e=>{signal.removeEventListener('abort',stop);reject(e);});
    child.once('exit',(code)=>{signal.removeEventListener('abort',stop);resolve(code);});
  });
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  process.umask(0o077);
  const controller=new AbortController();
  for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>controller.abort());
  try{await runCloud({signal:controller.signal,spawnWorker:startWorker});}
  catch{console.error('Cloud supervisor stopped. Check the persistent volume and service configuration.');process.exitCode=1;}
}
