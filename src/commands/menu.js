const order=['Sports','AI','AI Images','Media','Search','Explore','Tools','Essentials','Games','RPG','Fun','Group','Owner'];
const key=s=>s.toLowerCase().trim().replace(/\s+/g,' ');
const num=n=>String(n).padStart(2,'0');
const heading=s=>s==='AI Images'?'AI IMAGE GEN':s.toUpperCase();
const frame=(title,rows)=>[
  '┌ ❏「*'+title+'*」✵',
  ...rows.map(row=>'├✵ '+row),
  '└ ❏',
].join('\n');

export function renderMenu(ctx,visible,input=''){
  const p=ctx.config.prefix;
  const personal=ctx.owner&&ctx.selfChat&&!ctx.group;
  const symbol=personal&&p==='.'?'#':p;
  const commands=personal?ctx.canonical:visible;
  const available=new Set(visible);
  const sections=[...new Set(commands.map(c=>c.category))].sort((a,b)=>{
    const priority=s=>order.includes(s)?order.indexOf(s):100;
    return priority(a)-priority(b)||a.localeCompare(b);
  });
  const mark=c=>available.has(c)?'':c.role==='admin'?' △':c.role==='group'?' ○':' ◇';
  const row=c=>symbol+c.name.toUpperCase()+mark(c);
  const legend=rows=>[
    ...(rows.some(c=>mark(c)===' ◇')?['◇ Needs setup']:[]),
    ...(rows.some(c=>mark(c)===' ○')?['○ Group only']:[]),
    ...(rows.some(c=>mark(c)===' △')?['△ Group admin']:[]),
  ].join('   ');
  const inSection=s=>commands.filter(c=>c.category===s);
  const section=s=>frame(heading(s),inSection(s).map(row));
  const q=key(input);
  const home='↩ '+p+'menu';
  const mode=ctx.store.read(s=>s.mode)||ctx.config.mode;
  const banner=[
    '*'+ctx.config.name+'*  ✵  '+mode,
    personal?visible.length+' available here · '+commands.length+' total':visible.length+' commands',
    ...(symbol!==p?['Use # or '+p+' in this chat']:[]),
  ].join('\n');
  if(!q||q==='all'){
    return [banner,legend(commands),...sections.map(section),
      p+'menu index  ·  '+p+'find sticker  ·  '+p+'help ping'].filter(Boolean).join('\n\n');
  }
  if(q==='index'||q==='short'){
    return [banner,'',...sections.map((s,i)=>num(i+1)+'  '+s+'  ·  '+inSection(s).length),'',
      '*Open*  '+p+'menu 1  or  '+p+'menu ai','*Find*  '+p+'find sticker','*Help*  '+p+'help ping'].join('\n');
  }
  const match=q.startsWith('find ')?q.match(/^(find .+?) page (\d+)$/):q.match(/^(.+?)\s+(\d+)$/);
  const term=match?match[1]:q;
  const page=match?Number(match[2]):1;
  const category=/^\d+$/.test(term)?sections[Number(term)-1]:sections.find(s=>key(s)===term||key(heading(s))===term);
  const all=term==='all',search=term.startsWith('find ');
  const query=term.slice(5).trim();
  const target=term.startsWith(p)?term.slice(p.length):term.startsWith(symbol)?term.slice(symbol.length):term;
  const exact=commands.find(c=>c.name===target||c.aliases.includes(target));
  if(!all&&!search&&(!category||(ctx.cmd==='help'&&exact))){
    if(!exact)return ['No matching command or section.',home].join('\n');
    return ['*'+p+exact.name+'*  ·  '+exact.category,exact.description,
      ...(mark(exact)?[legend([exact])]:[]),
      ...(exact.aliases.length?['Also '+exact.aliases.map(n=>p+n).join(', ')]:[]),'',home+' '+key(exact.category)].join('\n');
  }
  if(category&&!match){
    const rows=inSection(category);
    return [section(category),legend(rows),'Details  '+p+'menu '+key(category)+' 1',home].filter(Boolean).join('\n\n');
  }
  const results=commands.filter(c=>all||c.category===category||(search&&[c.name,...c.aliases,c.description,c.category].some(x=>key(x).includes(query))));
  if(!results.length)return 'No matching commands.\n'+home;
  const size=all?20:search?12:7;
  const pages=Math.ceil(results.length/size);
  const prefix=p+(search?'find '+query+' page':'menu '+(category?key(category):'all'));
  if(!Number.isSafeInteger(page)||page<1||page>pages)return 'Choose page 1–'+pages+'.\n'+prefix+' 1';
  const title=category||(search?'Search results':'All commands');
  const rows=results.slice((page-1)*size,page*size);
  return [
    frame(heading(title)+' '+page+'/'+pages,rows.map(c=>row(c)+(all||search?'':'\n│  '+c.description))),
    ...(legend(rows)?[legend(rows)]:[]),'',
    ...(page<pages?['Next  '+prefix+' '+(page+1)]:[]),
    ...(page>1?['Back  '+prefix+' '+(page-1)]:[]),
    home,
  ].join('\n');
}
