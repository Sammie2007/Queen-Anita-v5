import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import * as lib from '@whiskeysockets/baileys';
test('pinned Baileys SDK exposes required operations and creates an idle SQLite-auth socket without network',async()=>{
  const dir=await mkdtemp(path.join(os.tmpdir(),'sammie-sdk-'));let auth,sock;
  try{
    const logger={level:'silent',trace(){},debug(){},info(){},warn(){},error(){},fatal(){},child(){return this;}};
    auth=await lib.useSqliteAuthState({dbPath:path.join(dir,'auth.db'),driver:'node:sqlite'});
    sock=lib.default({auth:auth.state,autoConnect:false,logger,markOnlineOnConnect:false,syncFullHistory:false,shouldSyncHistoryMessage:()=>false,getMessage:async()=>undefined,generateHighQualityLinkPreview:false,browser:lib.Browsers.ubuntu('Sammie-MD')});
    assert.equal(sock.status,'idle');assert.ok(auth.state.creds);assert.equal(Boolean(auth.state.creds.account),false);
    for(const method of ['connect','disconnect','destroy','sendMessage','requestPairingCode','groupMetadata','groupParticipantsUpdate','groupSettingUpdate','groupUpdateSubject','groupUpdateDescription','groupInviteCode','groupRevokeInvite','groupAcceptInvite','groupLeave','groupRequestParticipantsList','downloadContentFromMessage','rejectCall','readMessages','sendPresenceUpdate'])assert.equal(typeof sock[method],'function',method);
  }finally{await sock?.destroy?.();await auth?.close?.();await rm(dir,{recursive:true,force:true});}
});
