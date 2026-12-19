'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const calculate=AAMRewards.calculate;
 function node(tag,t){const n=document.createElement(tag);n.textContent=t;return n}
 function stat(root,label,value){const n=document.createElement('div');n.className='stat';n.append(node('small',label),node('strong',value));root.append(n)}
 let generation=0,last=null;
 async function refresh(){
  const token=++generation;const all=await AAMDB.all('events');if(token!==generation)return;
  const scope=$('motScope').value.trim().toUpperCase(),m=$('motMonth').value,target=Number($('motTarget').value);
  if(!m||!scope||!(target>0&&target<=100))throw Error('同盟・月・目標を指定してください');
  const preview=$('motDraft').checked;
  const events=all.filter(e=>(preview||!e.draft)&&(e.nation+' '+e.alliance).toUpperCase()===scope);
  const a=calculate(events,m);last={...a,scope,m,target,preview};
  const root=$('motResults');root.replaceChildren();$('motShare').disabled=preview;if(preview)root.append(node('p','プレビュー：要確認イベントを含む暫定値・公開不可'));const stats=node('div','');stats.className='stats';
  stat(stats,'参加率',a.rate===null?'—':a.rate.toFixed(1)+'%');stat(stats,'目標',target+'%');stat(stats,'延べ参加',a.p);root.append(stats);
  const bar=node('progress','');bar.max=target;bar.value=Math.min(target,a.rate??0);root.append(bar);
  root.append(node('p',a.rate===null?(preview?'対象イベントがありません':'保存済み確定イベントがありません'):a.rate>=target?'目標達成！ Together, we rise.':'目標まで '+(target-a.rate).toFixed(1)+'pt。Every player makes a difference.'));
  root.append(node('h3','Hall of Fame'));
  const awards=[['Monthly MVP',x=>x.p],['Rising Star',x=>x.pp+x.pa>=3&&x.p+x.a>=3&&x.improvement>0?x.improvement:null],['Iron Will',x=>x.best>=3?x.best:null],['Perfect Attendance',x=>x.p>=3&&x.a===0?x.p:null],['Comeback Hero',x=>x.awards.includes('Comeback Hero')?1:null]];
  for(const [label,score] of awards){const eligible=a.people.filter(x=>score(x)!==null&&score(x)>0);if(!eligible.length)continue;const best=Math.max(...eligible.map(score));root.append(node('p',label+' — '+eligible.filter(x=>score(x)===best).map(x=>x.name).join(' / ')))}
  root.append(node('h3','Member achievements'));
  for(const x of a.ranking){const d=node('details','');d.append(node('summary','#'+x.rank+' '+x.name+' · Lv.'+x.level+' · '+x.xp+' XP'));d.append(node('p','月間参加率 '+(x.rate===null?'—':x.rate.toFixed(1)+'%')+' / 累計参加 '+x.totalParticipations+' / 連続参加 '+x.streak+' / 次のレベルまで '+x.nextLevelXP+' XP / '+x.awards.join(' · ')));const b=node('progress','');b.max=1000;b.value=x.xp%1000;d.append(b);root.append(d)}
 }
 const run=()=>refresh().catch(e=>{$('motResults').textContent=e.message});
 $('motMonth').value=new Date().toISOString().slice(0,7);
 for(const id of ['motScope','motMonth','motTarget','motDraft'])$(id).onchange=run;
 $('motRefresh').onclick=run;window.addEventListener('aam-history-changed',run);
 $('motShare').onclick=()=>{
  if(!last||last.preview||$('motDraft').checked||last.rate===null)return;
  const c=document.createElement('canvas');c.width=1080;c.height=720;const g=c.getContext('2d');
  g.fillStyle='#101827';g.fillRect(0,0,c.width,c.height);g.textAlign='center';
  function line(t,y,size,color){g.fillStyle=color;g.font='bold '+size+'px system-ui';g.fillText(t,540,y,1000)}
  line(last.scope+' • '+last.m,95,36,'#facc15');line('MONTHLY CHALLENGE',190,54,'#ffffff');line(last.rate.toFixed(1)+'%',340,110,'#4ade80');line('Target '+last.target+'%  |  '+last.p+' participations',420,36,'#ffffff');line(last.rate>=last.target?'GOAL ACHIEVED!':'Every player makes a difference.',535,38,'#facc15');line('Together, we rise.',635,36,'#ffffff');
  c.toBlob(b=>{if(!b)return;const url=URL.createObjectURL(b),a=document.createElement('a');a.href=url;a.download='aam-challenge-'+last.m+'.png';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)},'image/png');
 };
 run();
})();
