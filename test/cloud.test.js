import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,writeFile,rm,access,unlink } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import os from 'node:os';
import path from 'node:path';
import { waitForSession,runCloud } from '../src/cloud.js';

test('cloud waiting mode does not create auth or lock files',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'sammie-cloud-')),controller=new AbortController();
  try{
    const pending=waitForSession({dir,signal:controller.signal,delay:10});
    await sleep(30);
    await assert.rejects(access(path.join(dir,'bot.lock')));
    await assert.rejects(access(path.join(dir,'auth.db')));
    controller.abort();assert.equal(await pending,false);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('cloud waits until successful pairing marker exists AND exclusive lock is released',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'sammie-cloud-')),controller=new AbortController();
  try{
    let ready=false;
    const pending=waitForSession({dir,signal:controller.signal,delay:10}).then(v=>{ready=v;return v;});
    await writeFile(path.join(dir,'bot.lock'),'test');
    await writeFile(path.join(dir,'auth.ready'),'linked');
    await sleep(40);assert.equal(ready,false);
    await unlink(path.join(dir,'bot.lock'));assert.equal(await pending,true);
  }finally{controller.abort();await rm(dir,{recursive:true,force:true});}
});
test('cloud supervisor launches authenticated worker only after session ready',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'sammie-cloud-')),controller=new AbortController();let runs=0;
  try{
    const pending=runCloud({config:{name:'Test',dataDir:dir},signal:controller.signal,log:()=>{},spawnWorker:async()=>{runs++;controller.abort();return 0;}});
    await sleep(40);assert.equal(runs,0);
    await writeFile(path.join(dir,'auth.ready'),'linked');
    await pending;assert.equal(runs,1);
  }finally{controller.abort();await rm(dir,{recursive:true,force:true});}
});
