'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 const month=$('dashMonth');month.value=new Date().toISOString().slice(0,7);
 const rate=(p,a)=>p+a?((100*p/(p+a)).toFixed(1)+'%'):'—';
 function table(root,headers,rows){root.replaceChildren();const t=document.createElement('table');for(const [i,row] of [headers,...rows].entries()){const tr=document.createElement('tr');for(const v of row){const c=document.createElement(i?'td':'th');c.textContent=v;tr.append(c)}t.append(tr)}root.append(t)}
 async function refresh(){const nation=$('historyNation').value.trim(),alliance=$('historyAlliance').value.trim().toUpperCase();const events=(await AAMDB.all('events')).filter(e=>e.nation===nation&&e.alliance.toUpperCase()===alliance&&e.date.slice(0,7)===month.value);const confirmed=events.filter(e=>!e.draft),names=await AAMMembers.names(),byEvent=new Map(),byPlayer=new Map();let p=0,a=0,u=0;
 for(const e of confirmed){const x=byEvent.get(e.event)||{n:0,p:0,a:0,u:0};x.n++;for(const r of e.players){const k=r.participation==='Participated'?'p':r.participation==='Absent'?'a':'u';x[k]++;if(k==='p')p++;else if(k==='a')a++;else u++;if(r.playerId){const y=byPlayer.get(r.playerId)||{name:names.get(r.playerId)||r.name,p:0,a:0,u:0};y[k]++;byPlayer.set(r.playerId,y)}}byEvent.set(e.event,x)}
 $('dashSummary').textContent='確定 '+confirmed.length+'件 / 要確認 '+(events.length-confirmed.length)+'件 / 参加率 '+rate(p,a)+' / 参加 '+p+' / 不参加 '+a+' / 不明 '+u;
 table($('dashEvents'),['イベント','回数','参加','不参加','不明','参加率'],[...byEvent].map(([name,x])=>[name,x.n,x.p,x.a,x.u,rate(x.p,x.a)]));
 table($('dashPlayers'),['メンバー','参加','不参加','不明','参加率'],[...byPlayer.values()].sort((x,y)=>y.p-x.p||x.name.localeCompare(y.name)).map(x=>[x.name,x.p,x.a,x.u,rate(x.p,x.a)]));$('dashStatus').textContent='確定イベントのみ集計。未確認・未記録は不参加として扱いません。'}
 const run=()=>refresh().catch(e=>$('dashStatus').textContent=e.message);$('dashRefresh').onclick=run;month.onchange=run;window.addEventListener('aam-history-changed',run);window.addEventListener('aam-member-changed',run);run();
})();
