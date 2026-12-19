'use strict';
const AAMTimezones=(()=>{
 function validate(value){
  if(typeof value!=='string')throw Error('タイムゾーン形式が不正です');
  const zone=value.trim();if(!zone)return '';
  if(/^UTC[+-](?:0[0-9]|1[0-4]):[0-5][0-9]$/.test(zone)){const h=Number(zone.slice(4,6)),m=Number(zone.slice(7));if(h===14&&m)throw Error('UTC範囲外');return zone}
  if(zone!=='UTC'&&!zone.includes('/'))throw Error('IANAタイムゾーンまたは UTC+09:00 を指定');
  new Intl.DateTimeFormat('en',{timeZone:zone});return zone;
 }
 function clock(zone,date=new Date()){
  zone=validate(zone);if(!zone)return null;
  if(/^UTC[+-]/.test(zone)){const minutes=(Number(zone.slice(4,6))*60+Number(zone.slice(7)))*(zone[3]==='-'?-1:1);date=new Date(date.getTime()+minutes*60000);zone='UTC'}
  return new Intl.DateTimeFormat('en-GB',{timeZone:zone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(date);
 }
 function plan(rows,players){
  if(!Array.isArray(rows)||rows.length>5000)throw Error('名簿形式が不正です');
  const updates=[],unmatched=[],seen=new Set();
  for(const row of rows){
   if(!row||typeof row.name!=='string'||!row.name.trim())throw Error('名前が必要です');
   const zone=validate(row.timezone??'');const matches=players.filter(p=>row.id?p.id===row.id:[p.canonicalName,...(p.names||[])].includes(row.name));
   if(matches.length!==1){unmatched.push(row.name);continue}
   const p=matches[0];if(seen.has(p.id))throw Error('同一IDの重複: '+row.name);seen.add(p.id);
   updates.push({id:p.id,timezone:zone,timezonePublic:false});
  }return {updates,unmatched};
 }
 return {validate,clock,plan};
})();
(()=>{
 const $=id=>document.getElementById(id),status=$('tzStatus');let pending=null;
 async function refresh(){const players=await AAMDB.all('players');const root=$('tzList');root.replaceChildren();for(const p of players){const line=document.createElement('div');line.className='toolbar';const name=document.createElement('strong');name.textContent=p.canonicalName||p.names?.at(-1)||p.id;const zone=document.createElement('input');zone.placeholder='Europe/Paris / UTC+09:00';zone.value=p.timezone||'';const pub=document.createElement('input');pub.type='checkbox';pub.checked=p.timezonePublic===true;const label=document.createElement('label');label.append(pub,'時差公開許可');const save=document.createElement('button');save.textContent='保存';save.onclick=async()=>{try{if(busy)throw Error('解析中は変更不可');await AAMDB.updateMember(p.id,{timezone:AAMTimezones.validate(zone.value),timezonePublic:pub.checked});status.textContent='保存しました'}catch(e){status.textContent=e.message}};line.append(name,zone,label,save);root.append(line)}}
 $('tzPreview').onclick=async()=>{pending=null;$('tzApply').disabled=true;try{const rows=JSON.parse($('tzImport').value);pending=AAMTimezones.plan(rows,await AAMDB.all('players'));status.textContent='一致 '+pending.updates.length+'件 / 未一致・曖昧 '+pending.unmatched.length+'件: '+pending.unmatched.join(' / ');$('tzApply').disabled=!pending.updates.length}catch(e){status.textContent=e.message}};
 $('tzApply').onclick=async()=>{try{if(busy||!pending)throw Error('プレビューが必要です');const next=AAMTimezones.plan(JSON.parse($('tzImport').value),await AAMDB.all('players'));if(JSON.stringify(next)!==JSON.stringify(pending))throw Error('名簿が変化しました。再プレビューしてください');if(!confirm('一致したIDの時差を更新します。公開許可はオフになります。'))return;await AAMDB.updateMembers(next.updates);pending=null;$('tzApply').disabled=true;status.textContent='一括保存しました';await refresh()}catch(e){status.textContent=e.message}};
 $('tzImport').oninput=()=>{pending=null;$('tzApply').disabled=true};$('tzRefresh').onclick=()=>refresh().catch(e=>status.textContent=e.message);window.addEventListener('aam-history-changed',$('tzRefresh').onclick);window.addEventListener('aam-member-changed',$('tzRefresh').onclick);$('tzRefresh').onclick();
})();
