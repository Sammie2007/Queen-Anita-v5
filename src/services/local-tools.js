import { spawn } from 'node:child_process';
export function runLocal(command,args,input,limit=128000){
 return new Promise((resolve,reject)=>{
  const child=spawn(command,args,{shell:false,windowsHide:true,stdio:['pipe','pipe','pipe']});
  const chunks=[];let n=0,done=false;
  const fail=err=>{if(done)return;done=true;clearTimeout(timer);child.kill('SIGKILL');reject(err);};
  const timer=setTimeout(()=>fail(Error('Local tool timed out.')),15000);timer.unref?.();
  child.on('error',()=>fail(Error('Optional local tool unavailable.')));
  child.stdout.on('data',buf=>{n+=buf.length;if(n>limit)fail(Error('Local tool output too large.'));else chunks.push(buf);});
  child.stderr.resume();child.stdin.on('error',()=>{});child.stdin.end(input);
  child.on('close',code=>{if(done)return;if(code!==0)return fail(Error('Local tool failed.'));done=true;clearTimeout(timer);resolve(Buffer.concat(chunks,n));});
 });
}
