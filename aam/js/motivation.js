'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const month=d=>d.slice(0,7);
 const rate=(p,a)=>p+a?100*p/(p+a):null;
 function calculate(events,m){
  const sorted=[...events].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const prev=new Date(m+'-01T00:00:00Z');prev.setUTCMonth(prev.getUTCMonth()-1);const pm=prev.toISOString().slice(0,7);
  const people=new Map();let p=0,a=0;
  for(const e of sorted){if(month(e.date)>m)continue;
   for(const r of e.players){
    const yes=r.participation==='Participated',no=r.participation==='Absent';
    if(month(e.date)===m){if(yes)p++;if(no)a++}
    if(!r.playerId)continue;
    let x=people.get(r.playerId);if(!x){x={id:r.playerId,name:r.name,xp:0,streak:0,best:0,p:0,a:0,pp:0,pa:0,miss:0,awards:[]};people.set(r.playerId,x)}
    x.name=r.name;
    if(yes){x.xp+=100;x.streak++;x.best=Math.max(x.best,x.streak);if(x.streak===3)x.xp+=50;if(x.streak===5)x.xp+=100;if(x.streak===10)x.xp+=300;if(x.miss>=3){x.xp+=150;if(!x.awards.includes('Comeback Hero'))x.awards.push('Comeback Hero')}x.miss=0}
    if(no){x.streak=0;x.miss++}
    if(month(e.date)===m){if(yes)x.p++;if(no)x.a++}
    if(month(e.date)===pm){if(yes)x.pp++;if(no)x.pa++}
   }
  }
  for(const x of people.values()){
   x.rate=rate(x.p,x.a);x.previous=rate(x.pp,x.pa);x.improvement=x.rate!==null&&x.previous!==null?x.rate-x.previous:null;
   if(x.p+x.a>=3&&x.rate>=80){x.xp+=200;x.awards.push('Vanguard')}
   if(x.p>=3&&x.a===0){x.xp+=500;x.awards.push('Perfect Attendance')}
   if(x.p+x.a>=3&&x.pp+x.pa>=3&&x.improvement>=20){x.xp+=200;x.awards.push('Rising Star')}
   if(x.best>=7)x.awards.push('Iron Will');
   x.level=1+Math.floor(x.xp/1000);
  }
  return {p,a,rate:rate(p,a),people:[...people.values()].filter(x=>x.p+x.a>0)};
 }
 function node(tag,t){const n=document.createElement(tag);n.textContent=t;return n}
 function stat(root,label,value){const n=document.createElement('div');n.className='stat';n.append(node('small',label),node('strong',value));root.append(n)}
 let generation=0,last=null;
 async function refresh(){
  const token=++generation;const all=await AAMDB.all('events');if(token!==generation)return;
  const scope=$('motScope').value.trim().toUpperCase(),m=$('motMonth').value,target=Number($('motTarget').value);
  if(!m||!scope||!(target>0&&target<=100))throw Error('同盟・月・目標を指定してください');
  const events=all.filter(e=>!e.draft&&(e.nation+' '+e.alliance).toUpperCase()===scope);
  const a=calculate(events,m);last={...a,scope,m,target};
  const root=$('motResults');root.replaceChildren();const stats=node('div','');stats.className='stats';
  stat(stats,'参加率',a.rate===null?'—':a.rate.toFixed(1)+'%');stat(stats,'目標',target+'%');stat(stats,'延べ参加',a.p);root.append(stats);
  const bar=node('progress','');bar.max=target;bar.value=Math.min(target,a.rate??0);root.append(bar);
  root.append(node('p',a.rate===null?'保存済み確定イベントがありません':a.rate>=target?'目標達成！ Together, we rise.':'目標まで '+(target-a.rate).toFixed(1)+'pt。Every player makes a difference.'));
  root.append(node('h3','Hall of Fame'));
  const awards=[['Monthly MVP',x=>x.p],['Rising Star',x=>x.pp+x.pa>=3&&x.p+x.a>=3&&x.improvement>0?x.improvement:null],['Iron Will',x=>x.best>=3?x.best:null],['Perfect Attendance',x=>x.p>=3&&x.a===0?x.p:null],['Comeback Hero',x=>x.awards.includes('Comeback Hero')?1:null]];
  for(const [label,score] of awards){const eligible=a.people.filter(x=>score(x)!==null&&score(x)>0);if(!eligible.length)continue;const best=Math.max(...eligible.map(score));root.append(node('p',label+' — '+eligible.filter(x=>score(x)===best).map(x=>x.name).join(' / ')))}
  root.append(node('h3','Member achievements'));
  for(const x of a.people.sort((a,b)=>b.xp-a.xp)){const d=node('details','');d.append(node('summary',x.name+' · Lv.'+x.level+' · '+x.xp+' XP'));d.append(node('p','参加率 '+x.rate.toFixed(1)+'% / 連続参加 '+x.streak+' / '+x.awards.join(' · ')));const b=node('progress','');b.max=1000;b.value=x.xp%1000;d.append(b);root.append(d)}
 }
 const run=()=>refresh().catch(e=>{$('motResults').textContent=e.message});
 $('motMonth').value=new Date().toISOString().slice(0,7);
 for(const id of ['motScope','motMonth','motTarget'])$(id).onchange=run;
 $('motRefresh').onclick=run;window.addEventListener('aam-history-changed',run);
 $('motShare').onclick=()=>{
  if(!last||last.rate===null)return;
  const c=document.createElement('canvas');c.width=1080;c.height=720;const g=c.getContext('2d');
  g.fillStyle='#101827';g.fillRect(0,0,c.width,c.height);g.textAlign='center';
  function line(t,y,size,color){g.fillStyle=color;g.font='bold '+size+'px system-ui';g.fillText(t,540,y,1000)}
  line(last.scope+' • '+last.m,95,36,'#facc15');line('MONTHLY CHALLENGE',190,54,'#ffffff');line(last.rate.toFixed(1)+'%',340,110,'#4ade80');line('Target '+last.target+'%  |  '+last.p+' participations',420,36,'#ffffff');line(last.rate>=last.target?'GOAL ACHIEVED!':'Every player makes a difference.',535,38,'#facc15');line('Together, we rise.',635,36,'#ffffff');
  c.toBlob(b=>{if(!b)return;const url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='aam-challenge-'+last.m+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)},'image/png');
 };
 run();
})();
