'use strict';
(()=>{
 const input=document.getElementById('historyRestore'),status=document.getElementById('historyNotice');
 input.onchange=async()=>{try{
 if(busy)throw Error('解析中は復元できません');const file=input.files[0];if(!file)return;if(file.size>50*1024*1024)throw Error('バックアップが大きすぎます');
 const p=JSON.parse(await file.text());if(p.schema!==1)throw Error('未対応のバックアップ形式');
 for(const key of ['events','players','cities']){if(!Array.isArray(p[key])||p[key].some(r=>!r||typeof r.id!=='string'||!r.id)||new Set(p[key].map(r=>r.id)).size!==p[key].length)throw Error('不正なデータ: '+key)}
 for(const e of p.events){if(!['nation','alliance','event','date'].every(k=>typeof e[k]==='string')||typeof e.draft!=='boolean'||!Array.isArray(e.players)||!Array.isArray(e.rows)||e.rows.length!==e.players.length+1||e.rows.some(r=>!Array.isArray(r)||r.length!==13)||e.players.some(x=>!x||typeof x.name!=='string'||!['Participated','Absent','Unknown'].includes(x.participation)))throw Error('イベント形式が不正です')}
 for(const e of p.events){const ids=e.players.map(x=>x.playerId).filter(Boolean);if(new Set(ids).size!==ids.length)throw Error('イベント内のID重複');if(e.players.some(x=>x.playerId!=null&&typeof x.playerId!=='string'))throw Error('不正なプレイヤーID');}
 if(p.players.some(x=>!Array.isArray(x.names)||x.names.some(n=>typeof n!=='string')))throw Error('メンバー形式が不正です');
 if(p.schedules!==undefined){if(!Array.isArray(p.schedules)||new Set(p.schedules.map(r=>r?.id)).size!==p.schedules.length)throw Error('Invalid schedules');p.schedules.forEach(AAMSchedule.validate)}const restoredDictionary=p.dictionary===undefined?null:validateDictionary(p.dictionary);if(restoredDictionary&&restoredDictionary.length!==p.dictionary.length)throw Error('辞書形式が不正です');if(!confirm('現在の履歴・メンバー・都市データを置き換えます。先にバックアップを保存してください。復元するイベント '+p.events.length+'件、メンバー '+p.players.length+'人。続行しますか？'))return;
 const oldDictionary=localStorage.getItem(DICT_KEY);if(restoredDictionary)localStorage.setItem(DICT_KEY,JSON.stringify(restoredDictionary));try{await AAMDB.restore(p)}catch(e){if(restoredDictionary){if(oldDictionary===null)localStorage.removeItem(DICT_KEY);else localStorage.setItem(DICT_KEY,oldDictionary)}throw e}if(restoredDictionary){dictionary=restoredDictionary;renderDictionary();}window.dispatchEvent(new CustomEvent('aam-backup-restored',{detail:p}));status.textContent='✓ バックアップ復元完了';window.dispatchEvent(new Event('aam-history-changed'));
 }catch(e){status.textContent='復元失敗：'+e.message}finally{input.value=''}};
})();
