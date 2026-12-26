import { normalizePhone } from '../config.js';
export function createPairing({sock, linked=false, now=Date.now, onState=()=>{}, onCode=()=>{}}){
  let phase=linked?'restoring':'waiting', ready=false, phone='', busy=false, code='', expires=0, lastRequest=0, error='';
  const snapshot=()=>({phase, code:phase==='code'&&expires>now()?code:'', expires:phase==='code'?expires:0, error});
  const emit=()=>onState(snapshot());
  const clear=()=>{phone='';code='';expires=0;};
  async function maybeRequest(){
    if(!ready||!phone||busy||phase==='linked'||phase==='code')return;
    busy=true;phase='requesting';emit();
    try{
      const result=await sock.requestPairingCode(phone);
      if(phase!=='requesting'){clear();return;}
      if(typeof result!=='string'||!(/^[A-Z0-9-]{8,10}$/i.test(result)))throw Error('Unexpected code response.');
      code=result;phone='';phase='code';expires=now()+120000;emit();onCode(code);
    }catch{clear();if(phase!=='linked'){phase='error';error='WhatsApp did not issue a code. Wait at least one minute before trying again.';emit();}}
    finally{busy=false;}
  }
  return {
    status(){if(phase==='code'&&expires<=now()){clear();phase='waiting';}return snapshot();},
    async request(input){
      if(linked||phase==='linked'||phase==='restoring')throw Error('This device already has a saved session.');
      if(phase==='code'&&expires>now()||busy||phone)throw Error('A pairing request is already active.');
      if(lastRequest&&now()-lastRequest<60000)throw Error('Wait at least one minute between pairing requests.');
      phone=normalizePhone(input);lastRequest=now();error='';phase='waiting';emit();
      await maybeRequest();
      return snapshot();
    },
    async update(update){
      if(update.passkeyRequired){clear();phase='error';error='WhatsApp requires a passkey for this account; this linking method cannot complete.';emit();return;}
      if(update.connection==='open'){clear();phase='linked';linked=true;error='';emit();return;}
      if(update.connection==='close'&&update.lastDisconnect?.error?.output?.statusCode===401){clear();phase='error';error='This device was logged out. Stop the bot, reset its own auth state, and pair again.';emit();return;}
      if(update.qr&&!linked&&phase!=='linked'){ready=true;await maybeRequest();}
    }
  };
}
