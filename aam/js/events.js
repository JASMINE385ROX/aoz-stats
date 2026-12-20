'use strict';
(()=>{
 const el=id=>document.getElementById(id);
 const status=t=>el('historyStatus').textContent=t;
 const notice=t=>{const n=el('historyNotice');if(n)n.textContent=t;};
 const scope=()=>({nation:el('historyNation').value.trim(),alliance:el('historyAlliance').value.trim().toUpperCase()});
 const eventId=(s,event,date)=>JSON.stringify([s.nation,s.alliance,event,date]);
 const savedLayout=e=>e.layout||events.find(x=>x[0]===e.event)?.[1]||null;
 function snapshot(){
  const s=scope(),event=el('event').value.trim(),date=el('date').value.trim();
  if(!s.nation||!s.alliance||!event||!date)throw Error('Nation・同盟・イベント・開催日時を入力してください');
  const rows=matrix();
  if(rows.some(r=>r.length!==13))throw Error('CSV列数エラー');
  const players=data.map((r,i)=>({playerId:r.playerId&&!r.identityConflict?r.playerId:null,name:r.name,power:r.power,points:r.points,participation:rows[i+1][9],review:needs(r),auto:r.auto,sourceImages:rows[i+1][12]}));
  const reasons=[];if(players.some(p=>p.review))reasons.push('要確認行 '+players.filter(p=>p.review).length+'件');if(players.some(p=>p.participation==='Unknown'))reasons.push('参加不明');if(officialMembers()!==null&&officialMembers()!==data.length)reasons.push('公式メンバー数不一致');if(officialParticipants()!==null&&officialParticipants()!==data.filter(r=>typeof r.points==='number').length)reasons.push('公式参加者数不一致');if(layout==='B'&&num(el('alliancePoints').value)!==null&&num(el('alliancePoints').value)!==data.reduce((sum,r)=>sum+(typeof r.points==='number'?r.points:0),0))reasons.push('公式ポイント不一致');if(issues.length)reasons.push('診断警告 '+issues.length+'件');if(!regressionProtected)reasons.push('集計保護未確認');
  const ids=players.map(p=>p.playerId).filter(Boolean);if(new Set(ids).size!==ids.length)throw Error('プレイヤーIDが重複しています');
  return {id:eventId(s,event,date),...s,event,date,savedAt:new Date().toISOString(),version:VERSION,layout,players,rows,reasons,issues:[...issues],draft:(officialMembers()!==null&&officialMembers()!==data.length)||(officialParticipants()!==null&&officialParticipants()!==data.filter(r=>typeof r.points==='number').length)||(layout==='B'&&num(el('alliancePoints').value)!==null&&num(el('alliancePoints').value)!==data.reduce((sum,r)=>sum+(typeof r.points==='number'?r.points:0),0))||players.some(p=>p.review||p.participation==='Unknown')||issues.length>0||!regressionProtected};
 }
 function button(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{try{await fn()}catch(e){status(e.message)}};return b}
 function editSaved(e,root){
  const panel=document.createElement('div');root.append(panel);
  const rows=e.players.map(p=>({...p}));const original=e.rows.map(r=>[...r]);
  const note=document.createElement('p');note.textContent='名前・戦力・得点を確認してください。正式IDは名前変更時に解除します。';panel.append(note);
  const controls=[];
  panel.append(button('表示全行を確認済みにする',()=>{if(confirm('全行の名前・戦力・得点を実際に確認しましたか？ 未認識値や公式値の不一致は解除されません。'))for(const c of controls)c.checked.checked=true;}));
  for(const [i,p] of rows.entries()){
   const line=document.createElement('div');line.style.cssText='display:flex;flex-wrap:wrap;gap:6px;margin:8px 0';
   const name=document.createElement('input');name.value=p.name;name.setAttribute('aria-label','名前 '+(i+1));
   const power=document.createElement('input');power.value=p.power??'';power.setAttribute('aria-label','戦力 '+(i+1));
   const points=document.createElement('input');points.value=p.points??'';points.setAttribute('aria-label','得点 '+(i+1));
   const checked=document.createElement('input');checked.type='checkbox';checked.checked=!p.review&&p.participation!=='Unknown';
   const label=document.createElement('label');label.append(checked,'確認済み');line.append(name,power,points,label);panel.append(line);controls.push({name,power,points,checked});
   for(const input of [name,power,points])input.oninput=()=>{checked.checked=false};
  }
  panel.append(button('修正を保存・確定判定',async()=>{
   const parse=v=>/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))?Number(v):null;
   for(const [i,c] of controls.entries()){
    const p=rows[i],name=c.name.value.trim(),power=parse(c.power.value.trim()),raw=c.points.value.trim(),points=raw==='--'?'--':parse(raw);
    if(name!==p.name)p.playerId=null;
    Object.assign(p,{name,power,points,participation:points===null?'Unknown':points==='--'?'Absent':'Participated',review:!c.checked.checked||!name||power===null||points===null});
    if(points!==e.players[i].points)p.auto=false;
    const r=original[i+1];r[6]=name;r[7]=power??'';r[8]=points??'';r[9]=p.participation;r[10]=p.review?'YES':'';r[11]=p.auto?'YES':'';
   }
   const reasons=[];const header=original[1]||[];const expected=i=>String(header[i]??'').trim()===''?null:parse(String(header[i]).replaceAll(',',''));
   const count=rows.filter(p=>p.participation==='Participated').length;
   if(expected(2)!==null&&expected(2)!==count)reasons.push('公式参加者数不一致');
   if(expected(3)!==null&&expected(3)!==rows.length)reasons.push('公式メンバー数不一致');
   const sum=rows.reduce((n,p)=>n+(typeof p.points==='number'?p.points:0),0);if((savedLayout(e)==='B'||savedLayout(e)===null)&&expected(5)!==null&&expected(5)!==sum)reasons.push('公式ポイント不一致（公式 '+expected(5)+' / 集計 '+sum+' / 差 '+(sum-expected(5))+'）');
   if(rows.some(p=>p.review))reasons.push('要確認行 '+rows.filter(p=>p.review).length+'件');
   const ids=rows.map(p=>p.playerId).filter(Boolean);if(new Set(ids).size!==ids.length)reasons.push('ID重複');
   if(!reasons.length&&!confirm('全行と公式数値を確認し、過去の診断警告も確認済みとしてイベントを確定しますか？'))return;
   await AAMDB.saveEvent({...e,players:rows,rows:original,reasons,draft:reasons.length>0,verifiedAt:reasons.length?null:new Date().toISOString()},true);
   await refresh();notice(reasons.length?'✓ 修正保存（要確認）':'✓ イベント確定');window.dispatchEvent(new Event('aam-history-changed'));
  }),button('閉じる',()=>panel.remove()));
 }
 async function linkMembers(e,root){
  const records=await AAMDB.all('players'),map=new Map(records.map(p=>[p.id,p]));for(const p of dictionary)if(!map.has(p.id))map.set(p.id,{id:p.id,names:[p.name,...p.aliases],canonicalName:p.name});
  const panel=document.createElement('div');root.append(panel);const note=document.createElement('p');note.textContent='同一人物であることを確認してIDを選択してください。名前だけで自動確定しません。新規登録は確認済み行のみ。';panel.append(note);const controls=[];
  for(const [i,p] of e.players.entries()){if(p.playerId)continue;const line=document.createElement('label'),s=document.createElement('select');s.setAttribute('aria-label','ID '+(i+1));const option=(v,label)=>{const o=document.createElement('option');o.value=v;o.textContent=label;s.append(o)};option('','未登録のまま');if(!p.review&&p.name)option('__new__','新規ID登録');for(const m of map.values())option(m.id,m.canonicalName||m.names?.at(-1)||m.id);const matches=[...map.values()].filter(m=>[m.canonicalName,...(m.names||[]),...(dictionary.find(d=>d.id===m.id)?.aliases||[]),dictionary.find(d=>d.id===m.id)?.name].includes(p.name));line.append(document.createTextNode(p.name+' '+(p.review?'（要確認）':'')+' '),s);panel.append(line,document.createElement('br'));controls.push({i,s,matches});}
  panel.append(button('確認済み行の新規登録候補を選択',()=>{const counts=new Map();for(const p of e.players)counts.set(p.name,(counts.get(p.name)||0)+1);for(const c of controls){const p=e.players[c.i];if(!p.review&&p.name&&counts.get(p.name)===1&&c.matches.length===0)c.s.value='__new__';}}),button('ID紐付けを保存',async()=>{if(busy)throw Error('解析中は変更できません');const current=await AAMDB.get('events',e.id);if(JSON.stringify(current)!==JSON.stringify(e))throw Error('履歴が変更されました。開き直してください');const players=e.players.map(p=>({...p}));const used=new Set(players.map(p=>p.playerId).filter(Boolean)),newNames=new Set();for(const c of controls){const v=c.s.value;if(!v)continue;const p=players[c.i];if(v==='__new__'){if(p.review||!p.name||c.matches.length||newNames.has(p.name)||players.some((q,j)=>j!==c.i&&q.name===p.name))throw Error('新規登録候補が重複または未確認です');newNames.add(p.name);p.playerId=newPlayerId();}else p.playerId=v;if(used.has(p.playerId))throw Error('同一イベント内でIDが重複しています');used.add(p.playerId);}if(!confirm('選択したIDが同一人物であることを確認して保存しますか？'))return;await AAMDB.saveEvent({...e,players},true);await refresh();notice('✓ ID紐付け保存完了');window.dispatchEvent(new Event('aam-history-changed'));}),button('閉じる',()=>panel.remove()));
 }
 function exportEvent(e){const csv=e.rows.map(r=>r.map(x=>'"'+safeCell(x).replaceAll('"','""')+'"').join(',')).join('\r\n');downloadFile('\ufeff'+csv,'text/csv;charset=utf-8','aoz-history.csv')}
 async function refresh(){
  const list=await AAMDB.all('events');const root=el('historyList');root.replaceChildren();
  const filter=el('historyFilter').value.trim().toLowerCase();
  for(const e of list.sort((a,b)=>b.date.localeCompare(a.date))){
   if(filter&&![e.event,e.date,e.nation,e.alliance].join(' ').toLowerCase().includes(filter))continue;
   const d=document.createElement('details'),s=document.createElement('summary');
   const count=e.players.filter(p=>p.participation==='Participated').length;
   const unknown=e.players.filter(p=>p.participation==='Unknown').length;
   s.textContent=e.date+' / '+e.event+' / '+e.nation+' '+e.alliance+' / '+count+'/'+e.players.length+'人 / 不明 '+unknown+' / '+(e.draft?'要確認':'保存済み');
   d.append(s);if(e.draft){const warning=document.createElement('p');const reasons=(e.reasons||[]).filter(r=>!(savedLayout(e)&&savedLayout(e)!=='B'&&r.startsWith('公式ポイント不一致')));warning.textContent='要確認理由：'+(reasons.join(' / ')||'旧版保存データ：解析結果を再確認してください');d.append(warning);const raw=String(e.rows?.[1]?.[5]??'').replaceAll(',','').trim();if(/^\d+$/.test(raw)){const sum=e.players.reduce((n,p)=>n+(typeof p.points==='number'?p.points:0),0);const info=document.createElement('p');info.textContent='同盟ポイント '+Number(raw).toLocaleString()+' / 個人合計 '+sum.toLocaleString()+(savedLayout(e)==='B'||savedLayout(e)===null?' / 差 '+(sum-Number(raw)).toLocaleString():'（このイベントは一致判定の対象外）');d.append(info)}}
   const p=document.createElement('pre');p.textContent=e.players.map(p=>[p.name,p.power??'?',p.points??'?',p.participation,p.review?'要確認':''].join(' | ')).join('\n');d.append(p);
   d.append(button('編集・確定',()=>{if(!d.querySelector('[aria-label="名前 1"]'))editSaved(e,d)}),button('メンバーID登録・紐付け',()=>{if(!d.querySelector('[aria-label^="ID "]'))return linkMembers(e,d)}),button('CSV出力',()=>exportEvent(e)),button('削除',async()=>{if(confirm('このイベント履歴を削除しますか？')){await AAMDB.remove('events',e.id);await refresh();window.dispatchEvent(new Event('aam-history-changed'))}}));root.append(d);
  }
  status('保存イベント：'+list.length+'件（このブラウザ内）');
 }
 el('saveEvent').onclick=async()=>{try{
  notice('');if(!exportOK())return;const e=snapshot();e.players=await AAMMembers.matchRows(e.players);const old=await AAMDB.get('events',e.id);
  if(old&&!confirm('同じ開催日時のイベントを上書きしますか？'))return;
  if(!old){const nearby=(await AAMDB.all('events')).filter(x=>x.nation===e.nation&&x.alliance===e.alliance&&x.event===e.event&&x.date.slice(0,10)===e.date.slice(0,10));if(nearby.length&&!confirm('同日に同じ種類のイベントが保存されています：'+nearby.map(x=>x.date).join(', ')+'。別イベントとして保存しますか？'))return;}
  await AAMDB.saveEvent(e,!!old);await refresh();notice('✓ 保存完了'+(e.draft?'（要確認）':''));window.dispatchEvent(new Event('aam-history-changed'));
 }catch(e){notice('');status('保存失敗：'+e.message)}};
 el('historyFilter').oninput=()=>refresh().catch(e=>status(e.message));
 el('historyBackup').onclick=async()=>{try{const payload={schema:1,dictionary:validateDictionary(dictionary),events:await AAMDB.all('events'),players:await AAMDB.all('players'),cities:await AAMDB.all('cities'),schedules:await AAMDB.all('schedules')};downloadFile(JSON.stringify(payload,null,2),'application/json','aam-history.json')}catch(e){status(e.message)}};
 window.addEventListener('aam-history-changed',()=>refresh().catch(e=>status(e.message)));
 refresh().catch(e=>status('履歴読み込み失敗：'+e.message));
})();
