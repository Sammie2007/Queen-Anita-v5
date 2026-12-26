export class WindowCounter {
  constructor({windowMs, maxKeys=2000}){this.windowMs=windowMs;this.maxKeys=maxKeys;this.map=new Map();}
  hit(key, now) {
    const floor=now-this.windowMs;
    let values=(this.map.get(key)||[]).filter(n=>n>floor);
    values.push(now);if(values.length>100)values=values.slice(-100);
    this.map.delete(key);this.map.set(key,values);
    while(this.map.size>this.maxKeys)this.map.delete(this.map.keys().next().value);
    return values.length;
  }
}
export function boundedTask(max){
  let active=0;
  return async fn=>{if(active>=max)throw Error('Busy right now; please try again shortly.');active++;try{return await fn();}finally{active--;}};
}
export function boundedCache(max=1000,life=300000) {
  const items=new Map();
  return { get(key,now=Date.now()){const x=items.get(key);if(!x||x.expires<now){items.delete(key);return undefined;}return x.value;},
    set(key,value,now=Date.now()){items.delete(key);items.set(key,{value,expires:now+life});while(items.size>max)items.delete(items.keys().next().value);},
    delete:key=>items.delete(key)};
}
