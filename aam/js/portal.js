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
 $('portalStatus').textContent=report.scope+' · '+report.generatedAt;
}
$('portalFile').onchange=async()=>{try{show(JSON.parse(await $('portalFile').files[0].text()))}catch(e){$('portalStatus').textContent=e.message}};
fetch('public-report.json',{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json()}).then(show).catch(()=>{$('portalStatus').textContent='No published report. Open a shared JSON report.'});
})();
