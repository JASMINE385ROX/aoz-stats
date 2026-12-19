'use strict';
const AAMRewards=(()=>{
 const month=d=>d.slice(0,7);
 const rate=(p,a)=>p+a?100*p/(p+a):null;
 function calculate(events,m){
  const sorted=[...events].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  const prev=new Date(m+'-01T00:00:00Z');prev.setUTCMonth(prev.getUTCMonth()-1);const pm=prev.toISOString().slice(0,7);
  const people=new Map();let p=0,a=0;
  for(const e of sorted){if(month(e.date)>m)continue;
   for(const r of e.players){
    const yes=r.participation==='Participated',no=r.participation==='Absent';
    if(month(e.date)===m){if(yes)p++;if(no)a++}
    if(!r.playerId)continue;
    let x=people.get(r.playerId);if(!x){x={id:r.playerId,name:r.name,xp:0,streak:0,best:0,p:0,a:0,pp:0,pa:0,miss:0,awards:[]};people.set(r.playerId,x)}
    x.name=r.name;
    if(yes){x.xp+=100;x.streak++;x.best=Math.max(x.best,x.streak);if(x.streak===3)x.xp+=50;if(x.streak===5)x.xp+=100;if(x.streak===10)x.xp+=300;if(x.miss>=3){x.xp+=150;if(!x.awards.includes('Comeback Hero'))x.awards.push('Comeback Hero')}x.miss=0}
    if(no){x.streak=0;x.miss++}
    if(month(e.date)===m){if(yes)x.p++;if(no)x.a++}
    if(month(e.date)===pm){if(yes)x.pp++;if(no)x.pa++}
   }
  }
  for(const x of people.values()){
   x.rate=rate(x.p,x.a);x.previous=rate(x.pp,x.pa);x.improvement=x.rate!==null&&x.previous!==null?x.rate-x.previous:null;
   if(x.p+x.a>=3&&x.rate>=80){x.xp+=200;x.awards.push('Vanguard')}
   if(x.p>=3&&x.a===0){x.xp+=500;x.awards.push('Perfect Attendance')}
   if(x.p+x.a>=3&&x.pp+x.pa>=3&&x.improvement>=20){x.xp+=200;x.awards.push('Rising Star')}
   if(x.best>=7)x.awards.push('Iron Will');
   x.level=1+Math.floor(x.xp/1000);
  }
  return {p,a,rate:rate(p,a),people:[...people.values()].filter(x=>x.p+x.a>0)};
 }

return {calculate};
})();