'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 function analyze(events){
  const players=new Map();
  const totals={events:events.length,participated:0,absent:0,unknown:0,unlinked:0};
  for(const e of events)for(const p of e.players){
   const state=p.participation==='Participated'?'participated':p.participation==='Absent'?'absent':'unknown';
   totals[state]++;
   if(!p.playerId){totals.unlinked++;continue}
   let a=players.get(p.playerId);
   if(!a){a={id:p.playerId,name:p.name,date:e.date,participated:0,absent:0,unknown:0,points:0,power:null,powerDate:'',history:[]};players.set(p.playerId,a)}
   a[state]++;
   if(state==='participated'&&typeof p.points==='number')a.points+=p.points;
   if(e.date>=a.date){a.name=p.name;a.date=e.date}
   if(typeof p.power==='number'&&e.date>=a.powerDate){a.power=p.power;a.powerDate=e.date}
   a.history.push({date:e.date,event:e.event,power:p.power,participation:p.participation});
  }
  const rate=a=>a.participated+a.absent?100*a.participated/(a.participated+a.absent):null;
  return {totals,players:[...players.values()].map(a=>({...a,rate:rate(a)})),rate:rate(totals)};
 }
 function text(tag,value){const n=document.createElement(tag);n.textContent=value;return n}
 function rate(v){return v===null?'—':v.toFixed(1)+'%'}
 let generation=0;
 async function refresh(){
  const token=++generation;const all=await AAMDB.all('events');if(token!==generation)return;
  const scope=$('dashScope').value.trim().toUpperCase(),type=$('dashType').value,from=$('dashFrom').value,to=$('dashTo').value;
  const events=all.filter(e=>(!scope||(e.nation+' '+e.alliance).toUpperCase()===scope)&&(!type||e.event===type)&&(!from||e.date.slice(0,10)>=from)&&(!to||e.date.slice(0,10)<=to)&&($('dashDraft').checked||!e.draft));
  const a=analyze(events),root=$('dashResults');root.replaceChildren();
  const stats=document.createElement('div');stats.className='stats';
  for(const [label,value] of [['イベント',a.totals.events],['参加率',rate(a.rate)],['参加',a.totals.participated],['不参加',a.totals.absent],['不明',a.totals.unknown],['ID未確定記録',a.totals.unlinked]]){const box=document.createElement('div');box.className='stat';box.append(text('small',label),text('strong',value));stats.append(box)}root.append(stats);
  const byType=new Map();for(const e of events){if(!byType.has(e.event))byType.set(e.event,[]);byType.get(e.event).push(e)}
  root.append(text('h3','イベント別参加率'));
  for(const [name,group] of byType){const b=analyze(group),line=document.createElement('div');line.append(text('span',name+' '+rate(b.rate)+' ('+b.totals.participated+'/'+(b.totals.participated+b.totals.absent)+')'));const bar=document.createElement('progress');bar.max=100;bar.value=b.rate??0;line.append(bar);root.append(line)}
  root.append(text('h3','プレイヤー別参加率'));
  const sort=$('dashSort').value;
  const rows=a.players.sort((x,y)=>sort==='power'?(y.power??-1)-(x.power??-1):sort==='count'?y.participated-x.participated:(y.rate??-1)-(x.rate??-1));
  for(const p of rows){const d=document.createElement('details');const summary=text('summary','');const name=text('span',p.name);name.setAttribute('data-no-translate','');summary.append(name,' / '+rate(p.rate));for(const [label,value] of [['参加',p.participated],['不参加',p.absent],['不明',p.unknown],['戦力',p.power??'—']])summary.append(' / ',text('span',label),' '+value);d.append(summary);d.append(text('p','ID: '+p.id));d.append(text('pre',p.history.sort((a,b)=>a.date.localeCompare(b.date)).map(h=>h.date+' | '+h.event+' | '+(h.power??'—')+' | '+h.participation).join('\n')));root.append(d)}
  if(!events.length)root.append(text('p','対象の保存イベントがありません'));
 }
 const run=()=>refresh().catch(e=>{$('dashResults').textContent='集計失敗：'+e.message});
 for(const id of ['dashScope','dashType','dashFrom','dashTo','dashDraft','dashSort'])$(id).addEventListener('change',run);
 $('dashRefresh').onclick=run;
 window.addEventListener('aam-history-changed',run);
 run();
})();
