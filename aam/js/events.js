'use strict';
(()=>{
 const el=id=>document.getElementById(id);
 const status=t=>el('historyStatus').textContent=t;
 const notice=t=>{const n=el('historyNotice');if(n)n.textContent=t;};
 const scope=()=>({nation:el('historyNation').value.trim(),alliance:el('historyAlliance').value.trim().toUpperCase()});
 const eventId=(s,event,date)=>JSON.stringify([s.nation,s.alliance,event,date]);
 function snapshot(){
  const s=scope(),event=el('event').value.trim(),date=el('date').value.trim();
  if(!s.nation||!s.alliance||!event||!date)throw Error('Nation・同盟・イベント・開催日時を入力してください');
  const rows=matrix();
  if(rows.some(r=>r.length!==13))throw Error('CSV列数エラー');
  const players=data.map((r,i)=>({playerId:r.playerId&&!r.identityConflict?r.playerId:null,name:r.name,power:r.power,points:r.points,participation:rows[i+1][9],review:needs(r),auto:r.auto,sourceImages:rows[i+1][12]}));
  const reasons=[];if(players.some(p=>p.review))reasons.push('要確認行 '+players.filter(p=>p.review).length+'件');if(players.some(p=>p.participation==='Unknown'))reasons.push('参加不明');if(officialMembers()!==null&&officialMembers()!==data.length)reasons.push('公式メンバー数不一致');if(officialParticipants()!==null&&officialParticipants()!==data.filter(r=>typeof r.points==='number').length)reasons.push('公式参加者数不一致');if(layout==='B'&&num(el('alliancePoints').value)!==null&&num(el('alliancePoints').value)!==data.reduce((sum,r)=>sum+(typeof r.points==='number'?r.points:0),0))reasons.push('公式ポイント不一致');if(issues.length)reasons.push('診断警告 '+issues.length+'件');if(!regressionProtected)reasons.push('集計保護未確認');
  const ids=players.map(p=>p.playerId).filter(Boolean);if(new Set(ids).size!==ids.length)throw Error('プレイヤーIDが重複しています');
  return {id:eventId(s,event,date),...s,event,date,savedAt:new Date().toISOString(),version:VERSION,players,rows,reasons,issues:[...issues],draft:(officialMembers()!==null&&officialMembers()!==data.length)||(officialParticipants()!==null&&officialParticipants()!==data.filter(r=>typeof r.points==='number').length)||(layout==='B'&&num(el('alliancePoints').value)!==null&&num(el('alliancePoints').value)!==data.reduce((sum,r)=>sum+(typeof r.points==='number'?r.points:0),0))||players.some(p=>p.review||p.participation==='Unknown')||issues.length>0||!regressionProtected};
 }
 function button(label,fn){const b=document.createElement('button');b.textContent=label;b.onclick=async()=>{try{await fn()}catch(e){status(e.message)}};return b}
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
   d.append(s);if(e.draft){const warning=document.createElement('p');warning.textContent='要確認理由：'+(e.reasons?.join(' / ')||'旧版保存データ：解析結果を再確認してください');d.append(warning)}
   const p=document.createElement('pre');p.textContent=e.players.map(p=>[p.name,p.power??'?',p.points??'?',p.participation,p.review?'要確認':''].join(' | ')).join('\n');d.append(p);
   d.append(button('CSV出力',()=>exportEvent(e)),button('削除',async()=>{if(confirm('このイベント履歴を削除しますか？')){await AAMDB.remove('events',e.id);await refresh();window.dispatchEvent(new Event('aam-history-changed'))}}));root.append(d);
  }
  status('保存イベント：'+list.length+'件（このブラウザ内）');
 }
 el('saveEvent').onclick=async()=>{try{
  notice('');if(!exportOK())return;const e=snapshot();const old=await AAMDB.get('events',e.id);
  if(old&&!confirm('同じ開催日時のイベントを上書きしますか？'))return;
  if(!old){const nearby=(await AAMDB.all('events')).filter(x=>x.nation===e.nation&&x.alliance===e.alliance&&x.event===e.event&&x.date.slice(0,10)===e.date.slice(0,10));if(nearby.length&&!confirm('同日に同じ種類のイベントが保存されています：'+nearby.map(x=>x.date).join(', ')+'。別イベントとして保存しますか？'))return;}
  await AAMDB.saveEvent(e,!!old);await refresh();notice('✓ 保存完了'+(e.draft?'（要確認）':''));window.dispatchEvent(new Event('aam-history-changed'));
 }catch(e){notice('');status('保存失敗：'+e.message)}};
 el('historyFilter').oninput=()=>refresh().catch(e=>status(e.message));
 el('historyBackup').onclick=async()=>{try{const payload={schema:1,events:await AAMDB.all('events'),players:await AAMDB.all('players'),cities:await AAMDB.all('cities')};downloadFile(JSON.stringify(payload,null,2),'application/json','aam-history.json')}catch(e){status(e.message)}};
 refresh().catch(e=>status('履歴読み込み失敗：'+e.message));
})();
