'use strict';
const token=location.hash.slice(1);history.replaceState(null,'',location.pathname);
const form=document.querySelector('#pair'),phone=document.querySelector('#phone'),button=document.querySelector('#generate'),status=document.querySelector('#status'),panel=document.querySelector('#code-panel'),code=document.querySelector('#code'),error=document.querySelector('#error');
const labels={waiting:'Waiting to link',requesting:'Requesting code…',code:'Code ready — confirm on your phone',linked:'WhatsApp connected',restoring:'Restoring your saved session',error:'Linking needs attention'};
let busy=false;
async function call(route,options={}){
  const r=await fetch(route,{...options,cache:'no-store',headers:{authorization:'Bearer '+token,...options.headers}});
  const json=await r.json();
  if(!r.ok)throw Error(json.error||'Request failed.');return json;
}
function render(s){
  status.textContent=labels[s.phase]||'Waiting for WhatsApp';
  const linked=s.phase==='linked'||s.phase==='restoring';
  const active=s.phase==='code'||s.phase==='requesting';
  form.hidden=linked||active;
  panel.hidden=!s.code;code.textContent=s.code||'';
  if(s.error)error.textContent=s.error;
  else if(s.phase==='linked'||s.phase==='code')error.textContent='';
  button.disabled=busy||active||linked;
  if(s.phase==='linked')phone.value='';
}
form.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;busy=true;button.disabled=true;error.textContent='';try{const value=phone.value.trim();phone.value='';render(await call('/api/pair',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({phone:value})}));}catch(err){error.textContent=err.message;}finally{busy=false;button.disabled=false;}});
async function tick(){try{render(await call('/api/status'));}catch(err){status.textContent='Private URL required';error.textContent=err.message;button.disabled=true;return;}setTimeout(tick,1500);}
tick();
