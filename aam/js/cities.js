'use strict';
(()=>{
 const $=id=>document.getElementById(id);
 async function refresh(){const players=await AAMDB.all('players'),cities=await AAMDB.all('cities');const select=$('cityOwner'),old=select.value;select.replaceChildren();for(const p of players){const o=document.createElement('option');o.value=p.id;o.textContent=p.canonicalName||p.names.at(-1)||p.id;select.append(o)}if([...select.options].some(o=>o.value===old))select.value=old;const root=$('cityList');root.replaceChildren();for(const c of cities){const d=document.createElement('details'),s=document.createElement('summary');s.textContent=c.name;d.append(s);for(const h of c.history||[]){const p=document.createElement('p');p.textContent=h.at+' / '+(players.find(x=>x.id===h.owner)?.canonicalName||players.find(x=>x.id===h.owner)?.names.at(-1)||h.owner);d.append(p)}root.append(d)}}
 const run=()=>refresh().catch(e=>$('cityStatus').textContent=e.message);
 $('citySave').onclick=async()=>{try{const name=$('cityName').value.trim(),owner=$('cityOwner').value;if(!name||!owner)throw Error('都市名と所有者を指定してください');const id='city:'+name;const old=await AAMDB.get('cities',id);if(old?.owner===owner)return;if(old&&!confirm('所有者の変更を記録しますか？過去の実績は移転しません。'))return;await AAMDB.saveCity({id,name,owner,history:[...(old?.history||[]),{owner,at:new Date().toISOString()}]});$('cityStatus').textContent='✓ 所有者を記録しました';run()}catch(e){$('cityStatus').textContent=e.message}};
 window.addEventListener('aam-member-changed',run);window.addEventListener('aam-history-changed',run);run();
})();
