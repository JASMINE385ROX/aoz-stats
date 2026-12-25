'use strict';
const AAMDB=(()=>{
 let connection;
 function open(){
  if(!connection)connection=new Promise((resolve,reject)=>{
   const q=indexedDB.open('aoz-alliance-manager',2);
   q.onupgradeneeded=e=>{const db=q.result;if(e.oldVersion<1){db.createObjectStore('events',{keyPath:'id'});db.createObjectStore('players',{keyPath:'id'});db.createObjectStore('cities',{keyPath:'id'});}if(e.oldVersion<2)db.createObjectStore('schedules',{keyPath:'id'});};
   q.onsuccess=()=>{q.result.onversionchange=()=>{q.result.close();connection=null};resolve(q.result)};
   q.onerror=()=>{connection=null;reject(q.error)};
   q.onblocked=()=>{connection=null;reject(new Error('別のタブを閉じてください'))};
  });return connection;
 }
 async function transaction(stores,mode,work){
  const db=await open();return new Promise((resolve,reject)=>{
   const tx=db.transaction(stores,mode);let result;
   tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(tx.error||new Error('保存中断'));tx.onerror=()=>reject(tx.error);
   try{work(tx,v=>{result=v})}catch(e){tx.abort();reject(e)}
  });
 }
 const all=store=>transaction([store],'readonly',(tx,done)=>{const q=tx.objectStore(store).getAll();q.onsuccess=()=>done(q.result)});
 const get=(store,id)=>transaction([store],'readonly',(tx,done)=>{const q=tx.objectStore(store).get(id);q.onsuccess=()=>done(q.result)});
 const remove=(store,id)=>transaction([store],'readwrite',tx=>tx.objectStore(store).delete(id));
 const saveEvent=(event,replace=false)=>transaction(['events','players'],'readwrite',tx=>{
  const es=tx.objectStore('events');if(replace)es.put(event);else es.add(event);
  const ps=tx.objectStore('players');
  for(const p of event.players.filter(p=>p.playerId)){
   const q=ps.get(p.playerId);q.onsuccess=()=>{const old=q.result||{id:p.playerId,names:[],firstSeen:event.date};const names=[...new Set([...(old.names||[]),p.name])];ps.put({...old,names,lastSeen:old.lastSeen&&old.lastSeen>event.date?old.lastSeen:event.date,firstSeen:old.firstSeen<event.date?old.firstSeen:event.date})};
  }
 });
 const setDisplayName=(id,displayName)=>transaction(['players'],'readwrite',tx=>{const store=tx.objectStore('players'),q=store.get(id);q.onsuccess=()=>{const old=q.result||{id,names:[],firstSeen:'',lastSeen:''};store.put({...old,displayName})}});
 const updateMember=(id,fields)=>transaction(['players'],'readwrite',tx=>{const store=tx.objectStore('players'),q=store.get(id);q.onsuccess=()=>{const old=q.result||{id,names:[],firstSeen:'',lastSeen:''};store.put({...old,...fields,id})}});
 const restore=payload=>transaction(['events','players','cities','schedules'],'readwrite',tx=>{for(const key of ['events','players','cities','schedules']){if(key==='schedules'&&payload[key]===undefined)continue;const store=tx.objectStore(key);store.clear();for(const record of payload[key]||[])store.add(record)}});
 const updateMembers=records=>transaction(['players'],'readwrite',tx=>{const store=tx.objectStore('players');for(const {id,...fields} of records){const q=store.get(id);q.onsuccess=()=>store.put({names:[],...q.result,...fields,id})}});
 const registerBatch=(before,after,records)=>transaction(['events','players'],'readwrite',tx=>{const es=tx.objectStore('events'),ps=tx.objectStore('players');for(const e of before){const q=es.get(e.id);q.onsuccess=()=>{if(JSON.stringify(q.result)!==JSON.stringify(e))tx.abort()}}for(const e of after)es.put(e);for(const p of records){const q=ps.get(p.id);q.onsuccess=()=>{const old=q.result||{};ps.put({...p,...old,id:p.id,names:[...new Set([...(old.names||[]),...p.names])],canonicalName:old.canonicalName||p.canonicalName})}}});
 const mergeMembers=(from,to)=>transaction(['events','players','cities'],'readwrite',tx=>{
 if(!from||!to||from===to)throw Error('Invalid merge');
 const ps=tx.objectStore('players'),es=tx.objectStore('events'),cs=tx.objectStore('cities');
 const a=ps.getAll(),b=es.getAll(),c=cs.getAll();
 c.onsuccess=()=>{const source=a.result.find(p=>p.id===from),target=a.result.find(p=>p.id===to);if(!source||!target||source.primaryMemberId||target.primaryMemberId||a.result.some(p=>p.primaryMemberId===from)||c.result.some(x=>JSON.stringify(x).includes(from))||b.result.some(e=>e.players.some(p=>p.playerId===from)&&e.players.some(p=>p.playerId===to))){tx.abort();return}
 const before=b.result.filter(e=>e.players.some(p=>p.playerId===from));const after=before.map(e=>({...e,players:e.players.map(p=>p.playerId===from?{...p,playerId:to}:p)}));for(const e of after)es.put(e);
 const merged={...target,names:[...new Set([...(target.names||[]),...(source.names||[]),source.canonicalName].filter(Boolean))],publicAllowed:target.publicAllowed!==false&&source.publicAllowed!==false,timezonePublic:target.timezonePublic===true&&source.timezonePublic===true,firstSeen:[source.firstSeen,target.firstSeen].filter(Boolean).sort()[0]||'',lastSeen:[source.lastSeen,target.lastSeen].filter(Boolean).sort().at(-1)||'',mergeHistory:[...(target.mergeHistory||[]),{at:new Date().toISOString(),source,target,before,after}]};ps.put(merged);ps.delete(from);
 };
 });
 const undoMerge=id=>transaction(['players','events','cities'],'readwrite',tx=>{
 const ps=tx.objectStore('players'),es=tx.objectStore('events'),cs=tx.objectStore('cities'),p=ps.getAll(),e=es.getAll(),c=cs.getAll();
 c.onsuccess=()=>{const current=p.result.find(x=>x.id===id),h=current?.mergeHistory?.at(-1);
 if(!h?.target||!Array.isArray(h.before)||!Array.isArray(h.after)||p.result.some(x=>x.id===h.source.id||x.primaryMemberId===h.source.id)||c.result.some(x=>JSON.stringify(x).includes(h.source.id))){tx.abort();return}
 const expected={...h.target,names:[...new Set([...(h.target.names||[]),...(h.source.names||[]),h.source.canonicalName].filter(Boolean))],publicAllowed:h.target.publicAllowed!==false&&h.source.publicAllowed!==false,timezonePublic:h.target.timezonePublic===true&&h.source.timezonePublic===true,firstSeen:[h.source.firstSeen,h.target.firstSeen].filter(Boolean).sort()[0]||'',lastSeen:[h.source.lastSeen,h.target.lastSeen].filter(Boolean).sort().at(-1)||'',mergeHistory:[...(h.target.mergeHistory||[]),h]};
 if(JSON.stringify(current)!==JSON.stringify(expected)||h.after.some(x=>JSON.stringify(e.result.find(y=>y.id===x.id))!==JSON.stringify(x))||e.result.some(x=>x.players.some(y=>y.playerId===h.source.id))){tx.abort();return}
 for(const x of h.before)es.put(x);ps.put(h.target);ps.add(h.source);
 };
 });
 const saveCity=city=>transaction(['cities'],'readwrite',tx=>tx.objectStore('cities').put(city));
 const saveSchedule=r=>transaction(['schedules'],'readwrite',tx=>tx.objectStore('schedules').put(r));return {undoMerge,mergeMembers,registerBatch,saveSchedule,all,get,remove,saveEvent,setDisplayName,updateMember,updateMembers,saveCity,restore};
})();
