const order=['Sports','AI','AI Images','Media','Search','Explore','Tools','Essentials','Games','RPG','Fun','Group','Owner'];
const key=s=>s.toLowerCase().trim().replace(/\s+/g,' ');
const num=n=>String(n).padStart(2,'0');

export function renderMenu(ctx,visible,input=''){
  const p=ctx.config.prefix;
  const sections=[...new Set(visible.map(c=>c.category))].sort((a,b)=>{
    const priority=s=>order.includes(s)?order.indexOf(s):100;
    return priority(a)-priority(b)||a.localeCompare(b);
  });
  const q=key(input);
  const home='↩ '+p+'menu';
  if(!q){
    const mode=ctx.store.read(s=>s.mode)||ctx.config.mode;
    const shortcuts=['livesports','ai','weather'].filter(n=>visible.some(c=>c.name===n));
    return [
      '*'+ctx.config.name+'*',
      mode+'  ·  '+visible.length+' commands',
      '',
      ...sections.map((s,i)=>num(i+1)+'  '+s+'  ·  '+visible.filter(c=>c.category===s).length),
      '',
      '*Open*  '+p+'menu 1  or  '+p+'menu ai',
      '*Find*  '+p+'find sticker',
      '*Help*  '+p+'help ping',
      ...(shortcuts.length?['',shortcuts.map(n=>p+n).join('   ')]:[])
    ].join('\n');
  }
  const match=q.startsWith('find ')?q.match(/^(find .+?) page (\d+)$/):q.match(/^(.+?)\s+(\d+)$/);
  const term=match?match[1]:q;
  const page=match?Number(match[2]):1;
  const category=/^\d+$/.test(term)?sections[Number(term)-1]:sections.find(s=>key(s)===term);
  const all=term==='all',search=term.startsWith('find ');
  const query=term.slice(5).trim();
  const target=term.startsWith(p)?term.slice(p.length):term;
  const exact=visible.find(c=>c.name===target||c.aliases.includes(target));
  if(!category&&!all&&!search){
    if(!exact)return ['No matching command or section.',home].join('\n');
    return ['*'+p+exact.name+'*  ·  '+exact.category,exact.description,
      ...(exact.aliases.length?['Also '+exact.aliases.map(n=>p+n).join(', ')]:[]),'',home+' '+key(exact.category)].join('\n');
  }
  const results=visible.filter(c=>all||c.category===category||(search&&[c.name,...c.aliases,c.description,c.category].some(x=>key(x).includes(query))));
  if(!results.length)return 'No matching commands.\n'+home;
  const size=all?20:search?12:7;
  const pages=Math.ceil(results.length/size);
  const prefix=p+(search?'find '+query+' page':'menu '+(category?key(category):'all'));
  if(!Number.isSafeInteger(page)||page<1||page>pages)return 'Choose page 1–'+pages+'.\n'+prefix+' 1';
  const title=category||(search?'Search results':'All commands');
  const rows=results.slice((page-1)*size,page*size);
  const short=all||search;
  return [
    '*'+title+'*  ·  '+page+'/'+pages,'',
    rows.map(c=>short?p+c.name:'*'+p+c.name+'*\n'+c.description).join(short?'\n':'\n\n'),
    '',
    ...(page<pages?['Next  '+prefix+' '+(page+1)]:[]),
    ...(page>1?['Back  '+prefix+' '+(page-1)]:[]),
    home,
  ].join('\n');
}
