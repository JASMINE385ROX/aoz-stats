'use strict';
document.getElementById('publishReport').onclick=async()=>{
 try{
 const scope=document.getElementById('historyNation').value.trim()+' '+document.getElementById('historyAlliance').value.trim().toUpperCase();
 const events=(await AAMDB.all('events')).filter(e=>!e.draft&&(e.nation+' '+e.alliance).toUpperCase()===scope.toUpperCase()).map(e=>({event:e.event,date:e.date,participated:e.players.filter(p=>p.participation==='Participated').length,absent:e.players.filter(p=>p.participation==='Absent').length,unknown:e.players.filter(p=>p.participation==='Unknown').length}));
 downloadFile(JSON.stringify({schema:1,scope,generatedAt:new Date().toISOString(),events},null,2),'application/json','public-report.json');
 }catch(e){alert(e.message)}
};
