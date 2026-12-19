'use strict';
(()=>{
const $=id=>document.getElementById(id);
function show(report){
 if(report.schema!==1||!Array.isArray(report.events)||typeof report.scope!=='string')throw Error('Invalid report');
 const root=$('portalStats'),list=$('portalEvents');root.replaceChildren();list.replaceChildren();
 let p=0,a=0;for(const e of report.events){if(typeof e.event!=='string'||typeof e.date!=='string'||![e.participated,e.absent,e.unknown].every(x=>Number.isSafeInteger(x)&&x>=0))throw Error('Invalid event');p+=e.participated;a+=e.absent}
 function add(root,label,value){const d=document.createElement('div'),l=document.createElement('small'),v=document.createElement('strong');d.className='stat';l.textContent=label;v.textContent=value;d.append(l,v);root.append(d)}
 add(root,'イベント',report.events.length);add(root,'参加率',p+a?(100*p/(p+a)).toFixed(1)+'%':'—');add(root,'延べ参加',p);
 for(const e of [...report.events].sort((a,b)=>b.date.localeCompare(a.date))){const d=document.createElement('p');d.textContent=e.date+' / '+e.event+' / '+(e.participated+e.absent?(100*e.participated/(e.participated+e.absent)).toFixed(1)+'%':'—');list.append(d)}
 const challenge=$('portalChallenge'),profiles=$('portalProfiles');challenge.replaceChildren();profiles.replaceChildren();
 const c=report.challenge;if(c&&Number.isFinite(c.target)&&c.target>0&&c.target<=100&&Number.isFinite(c.rate)&&c.rate>=0&&c.rate<=100){add(challenge,'参加率',c.rate.toFixed(1)+'%');add(challenge,'目標',c.target+'%');const bar=document.createElement('progress');bar.max=c.target;bar.value=Math.min(c.rate,c.target);challenge.append(bar);const msg=document.createElement('p');msg.textContent=c.rate>=c.target?'GOAL ACHIEVED!':'Together, we rise.';challenge.append(msg)}
 for(const p of Array.isArray(report.profiles)?report.profiles:[]){if(typeof p.name!=='string'||!Number.isSafeInteger(p.xp)||p.xp<0||!Array.isArray(p.awards))continue;const d=document.createElement('details'),s=document.createElement('summary');s.textContent=p.name+' · Lv.'+(1+Math.floor(p.xp/1000))+' · '+p.xp+' XP';d.append(s);const bar=document.createElement('progress');bar.max=1000;bar.value=p.xp%1000;d.append(bar);const a=document.createElement('p');a.textContent=p.awards.filter(x=>typeof x==='string').join(' · ');d.append(a);profiles.append(d)}
 $('portalStatus').textContent=report.scope+' · '+report.generatedAt;
}
$('portalFile').onchange=async()=>{try{show(JSON.parse(await $('portalFile').files[0].text()))}catch(e){$('portalStatus').textContent=e.message}};
function refreshCloud(){return fetch('public-report.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(show).catch(()=>{$('portalStatus').textContent='No published report. Open a shared JSON report.'});}
refreshCloud();
document.getElementById('portalRefresh').onclick=refreshCloud;
})();
