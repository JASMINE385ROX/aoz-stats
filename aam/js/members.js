'use strict';
const AAMMembers=(()=>{
 const el=id=>document.getElementById(id);
 async function names(){return new Map((await AAMDB.all('players')).map(p=>[p.id,p.displayName||'']))}
 async function refresh(){
  const records=await AAMDB.all('players'),map=new Map(records.map(p=>[p.id,p]));
  for(const p of dictionary){if(!map.has(p.id))map.set(p.id,{id:p.id,names:[p.name||p.canonicalName||''],displayName:''})}
  const root=el('memberMasterList');root.replaceChildren();const filter=el('memberMasterFilter').value.toLowerCase();
  for(const p of [...map.values()].sort((a,b)=>(a.names.at(-1)||'').localeCompare(b.names.at(-1)||''))){
   const registered=p.names.filter(Boolean).join(' / ')||p.id;if(![registered,p.displayName||''].join(' ').toLowerCase().includes(filter))continue;
   const line=document.createElement('div');line.style.cssText='display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:8px 0';
   const label=document.createElement('span');label.textContent=registered;
   const input=document.createElement('input');input.value=p.displayName||'';input.placeholder='未設定：ゲーム内名称';input.maxLength=80;input.setAttribute('aria-label',registered+' 公開表示名');
   const b=document.createElement('button');b.textContent='保存';b.onclick=async()=>{try{await AAMDB.setDisplayName(p.id,input.value.trim());el('memberMasterStatus').textContent='✓ 公開表示名を保存しました';window.dispatchEvent(new Event('aam-member-changed'))}catch(e){el('memberMasterStatus').textContent=e.message}};
   line.append(label,input,b);root.append(line);
  }
  if(!root.children.length)root.textContent='登録済みプレイヤーがありません。名前辞書に登録するかイベントを保存してください。';
 }
 const run=()=>refresh().catch(e=>el('memberMasterStatus').textContent=e.message);
 el('memberMasterRefresh').onclick=run;el('memberMasterFilter').oninput=run;window.addEventListener('aam-history-changed',run);run();
 return {names};
})();
