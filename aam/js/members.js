'use strict';
const AAMMembers=(()=>{
 const el=id=>document.getElementById(id);
 async function names(){return new Map((await AAMDB.all('players')).map(p=>[p.id,p.displayName||p.canonicalName||'']))}
 async function refresh(){
  const records=await AAMDB.all('players'),map=new Map(records.map(p=>[p.id,p]));
  for(const p of dictionary){if(!map.has(p.id))map.set(p.id,{id:p.id,names:[p.name||p.canonicalName||''],displayName:''})}
  const root=el('memberMasterList');root.replaceChildren();const filter=el('memberMasterFilter').value.toLowerCase();
  for(const p of [...map.values()].sort((a,b)=>(a.names.at(-1)||'').localeCompare(b.names.at(-1)||''))){
   const registered=p.names.filter(Boolean).join(' / ')||p.id;if(![registered,p.displayName||''].join(' ').toLowerCase().includes(filter))continue;
   const line=document.createElement('div');line.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0';
   const label=document.createElement('span');label.textContent=registered;label.setAttribute('data-no-translate','');const canonical=document.createElement('input');canonical.value=p.canonicalName||p.names.at(-1)||'';canonical.placeholder='管理上の現在名';canonical.setAttribute('aria-label',registered+' 現在名');
   const input=document.createElement('input');input.value=p.displayName||'';input.placeholder='未設定：ゲーム内名称';input.maxLength=80;input.setAttribute('aria-label',registered+' 公開表示名');
   const b=document.createElement('button');b.textContent='保存';b.onclick=async()=>{try{await AAMDB.setDisplayName(p.id,input.value.trim());el('memberMasterStatus').textContent='✓ 公開表示名を保存しました';window.dispatchEvent(new Event('aam-member-changed'))}catch(e){el('memberMasterStatus').textContent=e.message}};
   const state=document.createElement('select');state.setAttribute('aria-label',registered+' 在籍状態');for(const [v,t] of [['active','在籍'],['inactive','休止'],['left','脱退'],['transferred','移籍']]){const o=document.createElement('option');o.value=v;o.textContent=t;state.append(o)}state.value=p.status||'active';
   const privacy=document.createElement('input');privacy.type='checkbox';privacy.checked=p.publicAllowed!==false;const pl=document.createElement('label');pl.append(privacy,'公開候補に含める');
   const country=document.createElement('input');country.placeholder='国コード (JP, FR)';country.maxLength=2;country.value=p.country||'';country.setAttribute('aria-label',registered+' 国コード');
   const zone=document.createElement('input');zone.placeholder='Asia/Tokyo / UTC+09:00';zone.value=p.timezone||'';zone.setAttribute('aria-label',registered+' タイムゾーン');
   const tzPublic=document.createElement('input');tzPublic.type='checkbox';tzPublic.checked=p.timezonePublic===true;const tl=document.createElement('label');tl.append(tzPublic,'国・時差公開許可');
   const primary=document.createElement('select');primary.setAttribute('aria-label',registered+' 主メンバー');primary.append(new Option('本人（主メンバー）',''));for(const q of records.filter(q=>q.id!==p.id&&!q.primaryMemberId))primary.append(new Option(q.canonicalName||q.names?.at(-1)||q.id,q.id));primary.value=p.primaryMemberId||'';
   const tzFields=()=>{const code=country.value.trim().toUpperCase();if(code&&!/^[A-Z]{2}$/.test(code))throw Error('国コードは英字2文字');if(primary.value&&records.some(q=>q.primaryMemberId===p.id))throw Error('第二都市を持つメンバーは主メンバーのままにしてください');return {country:code,timezone:AAMTimezones.validate(zone.value),timezonePublic:tzPublic.checked,primaryMemberId:primary.value||null}};
   b.onclick=async()=>{try{await AAMDB.updateMember(p.id,{displayName:input.value.trim(),canonicalName:canonical.value.trim(),status:state.value,publicAllowed:privacy.checked,...tzFields()});el('memberMasterStatus').textContent='✓ 公開表示名を保存しました（メンバー設定含む）';window.dispatchEvent(new Event('aam-member-changed'))}catch(e){el('memberMasterStatus').textContent=e.message}};
   const rename=document.createElement('button');rename.textContent='ゲーム内改名を辞書に反映';rename.onclick=async()=>{try{if(busy)throw Error('解析中は変更できません');const name=canonical.value.trim(),entry=dictionary.find(x=>x.id===p.id);if(!name||!entry)throw Error('辞書登録と新しい名前が必要です');if(dictionary.some(x=>x.id!==p.id&&(x.name===name||x.aliases.includes(name))))throw Error('別IDに同名が登録されています');if(!confirm('同一人物の改名ですか？都市の所有者変更には使用しないでください。'))return;const next=validateDictionary(dictionary.map(x=>x.id===p.id?{...x,name,aliases:[...x.aliases,x.name]}:x));localStorage.setItem(DICT_KEY,JSON.stringify(next));dictionary=next;renderDictionary();await AAMDB.updateMember(p.id,{canonicalName:name,names:[...new Set([...p.names,name])]});run()}catch(e){el('memberMasterStatus').textContent=e.message}};
   line.append(label,canonical,input,state,pl,country,zone,tl,primary,b,rename);line.memberFields=()=>({id:p.id,canonicalName:canonical.value.trim(),displayName:input.value.trim(),status:state.value,publicAllowed:privacy.checked,...tzFields()});root.append(line);
  }
  if(!root.children.length)root.textContent='登録済みプレイヤーがありません。名前辞書に登録するかイベントを保存してください。';
 }
 async function exportRoster(){
  const records=await AAMDB.all('players'),map=new Map(records.map(p=>[p.id,p]));
  for(const p of dictionary)if(!map.has(p.id))map.set(p.id,{id:p.id,names:[p.name||p.canonicalName||'']});
  const cell=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s)||/^[\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
  const rows=[['ID','Name','DisplayName','Aliases','Status','Country','Timezone','PrimaryMemberID','FirstSeen','LastSeen']];
  for(const p of [...map.values()].sort((a,b)=>(a.canonicalName||a.names?.at(-1)||'').localeCompare(b.canonicalName||b.names?.at(-1)||'')))rows.push([p.id,p.canonicalName||p.names?.at(-1)||'',p.displayName,(p.names||[]).join(' / '),p.status||'active',p.country,p.timezone,p.primaryMemberId,p.firstSeen,p.lastSeen]);
  const url=URL.createObjectURL(new Blob(['\uFEFF'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='AAM-members.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 const exportButton=document.createElement('button');exportButton.id='memberRosterExport';exportButton.textContent='全メンバーCSV';exportButton.onclick=()=>exportRoster().catch(e=>el('memberMasterStatus').textContent=e.message);el('memberMasterRefresh').after(exportButton);
 const run=()=>refresh().catch(e=>el('memberMasterStatus').textContent=e.message);
 el('memberMasterAdd').onclick=async()=>{try{const name=el('memberNewName').value.trim();if(!name)return;if(busy)throw Error('解析中は登録できません');if(dictionary.some(p=>p.name===name||p.aliases.includes(name)))throw Error('辞書に同名の登録があります');const id=newPlayerId();const next=validateDictionary([...dictionary,{id,name}]);localStorage.setItem(DICT_KEY,JSON.stringify(next));dictionary=next;renderDictionary();await AAMDB.updateMember(id,{names:[name],canonicalName:name,status:'active',publicAllowed:true});el('memberNewName').value='';run();window.dispatchEvent(new Event('aam-member-changed'))}catch(e){el('memberMasterStatus').textContent=e.message}};
 el('memberMasterBulk').onclick=async()=>{try{await AAMDB.updateMembers([...el('memberMasterList').children].filter(x=>x.memberFields).map(x=>x.memberFields()));el('memberMasterStatus').textContent='✓ 一括保存しました';window.dispatchEvent(new Event('aam-member-changed'))}catch(e){el('memberMasterStatus').textContent=e.message}};
 el('memberMasterRefresh').onclick=run;el('memberMasterFilter').oninput=run;window.addEventListener('aam-history-changed',run);run();
 return {names,allowed:async()=>new Set((await AAMDB.all('players')).filter(p=>p.publicAllowed===false).map(p=>p.id))};
})();
