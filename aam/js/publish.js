'use strict';
(()=>{
const $=id=>document.getElementById(id);
async function source(){const scope=$('historyNation').value.trim()+' '+$('historyAlliance').value.trim().toUpperCase();const events=(await AAMDB.all('events')).filter(e=>!e.draft&&(e.nation+' '+e.alliance).toUpperCase()===scope.toUpperCase());const month=$('motMonth').value,target=Number($('motTarget').value);if(!month||!(target>0&&target<=100))throw Error('Invalid month or target');return {scope,events,month,target,names:await AAMMembers.names(),excluded:await AAMMembers.allowed(),rewards:AAMRewards.calculate(events,month)}}
let selection=null;
$('selectPublicProfiles').onclick=async()=>{try{const s=await source(),root=$('publicProfiles');root.replaceChildren();selection={scope:s.scope,month:s.month};for(const p of s.rewards.ranking.filter(p=>!s.excluded.has(p.id))){const l=document.createElement('label'),c=document.createElement('input');c.type='checkbox';c.value=p.id;l.append(c,document.createTextNode(s.names.get(p.id)||p.name));root.append(l,document.createElement('br'))}}catch(e){alert(e.message)}};
async function publish(toCloud){try{
 const s=await source();const chosen=new Set(selection&&selection.scope===s.scope&&selection.month===s.month?[...$('publicProfiles').querySelectorAll('input:checked')].map(c=>c.value):[]);
 const profiles=s.rewards.ranking.filter(p=>chosen.has(p.id)&&!s.excluded.has(p.id)).map(p=>({name:s.names.get(p.id)||p.name,xp:p.xp,level:p.level,awards:p.awards,participations:p.p,best:p.best,totalParticipations:p.totalParticipations,rate:p.rate,streak:p.streak,monthly:[...p.months].filter(([m])=>m<=s.month).sort(([a],[b])=>b.localeCompare(a)).slice(0,6).map(([month,c])=>({month,participated:c.p,absent:c.a}))}));
 if(profiles.length&&!confirm('Selected names and achievements will be visible to anyone receiving this report. Continue?'))return;
 const events=s.events.map(e=>({event:e.event,date:e.date,participated:e.players.filter(p=>p.participation==='Participated').length,absent:e.players.filter(p=>p.participation==='Absent').length,unknown:e.players.filter(p=>p.participation==='Unknown').length}));
 const tz=new Map((await AAMDB.all('players')).filter(p=>p.timezonePublic===true&&p.publicAllowed!==false&&p.timezone).map(p=>[p.id,p.timezone]));for(const p of profiles){/* timezone added by ID below */}const eligible=s.rewards.ranking.filter(p=>chosen.has(p.id)&&!s.excluded.has(p.id));for(let i=0;i<profiles.length;i++){const zone=tz.get(eligible[i].id);if(zone){try{profiles[i].timezone=AAMTimezones.validate(zone)}catch(e){}}}const report={schema:1,scope:s.scope,generatedAt:new Date().toISOString(),events,challenge:{month:s.month,target:s.target,rate:s.rewards.rate},profiles};
 if(toCloud){if(!confirm('This repository is public. Publish this report for anyone to view?'))return;const token=$('cloudToken').value;$('cloudToken').value='';$('cloudStatus').textContent='Publishing…';const sha=await AAMCloud.publish(report,token);$('cloudStatus').textContent='Published to main: '+sha.slice(0,8)}else downloadFile(JSON.stringify(report,null,2),'application/json','public-report.json');
}catch(e){$('cloudStatus').textContent=e.message;alert(e.message)}}
$('publishReport').onclick=()=>publish(false);
$('cloudPublish').onclick=async()=>{const b=$('cloudPublish');b.disabled=true;try{await publish(true)}finally{b.disabled=false}};
})();
