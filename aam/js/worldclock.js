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
const AAMWorldClock=(()=>{
 function offset(zone,date){zone=AAMTimezones.validate(zone);if(!zone)return '';if(zone.startsWith('UTC+')||zone.startsWith('UTC-'))return zone;const parts=new Intl.DateTimeFormat('en',{timeZone:zone,timeZoneName:'longOffset'}).formatToParts(date);return (parts.find(p=>p.type==='timeZoneName')?.value||'GMT').replace('GMT','UTC')}
 function render(root,rows,date=new Date()){root.replaceChildren();for(const p of rows){if(!p||typeof p.name!=='string'||!p.timezone)continue;try{const time=AAMTimezones.clock(p.timezone,date),h=Number(time.slice(0,2));const line=document.createElement('div');line.className='world-clock-row';const name=document.createElement('strong');name.textContent=p.name;const utc=document.createElement('small');utc.textContent=offset(p.timezone,date);const value=document.createElement('strong');value.textContent=(h<6||h>=23?'🌙 ':h<9?'🌅 ':h<18?'☀️ ':'🌆 ')+time;line.append(name,utc,value);root.append(line)}catch(e){continue}}if(!root.children.length)root.textContent='No timezone data';}
 return {render,offset};
})();
