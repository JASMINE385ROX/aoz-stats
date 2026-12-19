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
    if(!r.playerId||r.review)continue;
    let x=people.get(r.playerId);if(!x){x={id:r.playerId,name:r.name,xp:0,streak:0,best:0,p:0,a:0,pp:0,pa:0,miss:0,awards:[],months:new Map(),monthlyXP:0,totalParticipations:0};people.set(r.playerId,x)}
    x.name=r.name;const key=month(e.date),bucket=x.months.get(key)||{p:0,a:0};if(yes){bucket.p++;x.totalParticipations++}if(no)bucket.a++;x.months.set(key,bucket);
    if(yes){x.xp+=100;x.streak++;x.best=Math.max(x.best,x.streak);if(x.streak===3)x.xp+=50;if(x.streak===5)x.xp+=100;if(x.streak===10)x.xp+=300;if(x.miss>=3){x.xp+=150;if(!x.awards.includes('Comeback Hero'))x.awards.push('Comeback Hero')}x.miss=0}
    if(no){x.streak=0;x.miss++}
    if(month(e.date)===m){if(yes)x.p++;if(no)x.a++}
    if(month(e.date)===pm){if(yes)x.pp++;if(no)x.pa++}
   }
  }
  for(const x of people.values()){
   x.rate=rate(x.p,x.a);x.previous=rate(x.pp,x.pa);x.improvement=x.rate!==null&&x.previous!==null?x.rate-x.previous:null;
   for(const [key,b] of x.months){const d=new Date(key+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()-1);const prev=x.months.get(d.toISOString().slice(0,7));const awards=[];let bonus=0;if(b.p+b.a>=3&&rate(b.p,b.a)>=80){bonus+=200;awards.push('Vanguard')}if(b.p>=3&&b.a===0){bonus+=500;awards.push('Perfect Attendance')}if(b.p+b.a>=3&&prev&&prev.p+prev.a>=3&&rate(b.p,b.a)-rate(prev.p,prev.a)>=20){bonus+=200;awards.push('Rising Star')}x.xp+=bonus;if(key===m){x.monthlyXP=bonus;x.awards.push(...awards)}}
   if(x.best>=7)x.awards.push('Iron Will');
   x.level=1+Math.floor(x.xp/1000);x.nextLevelXP=1000-x.xp%1000;
  }
  const active=[...people.values()].filter(x=>x.p+x.a>0);const ranking=[...people.values()].filter(x=>x.totalParticipations>0).sort((a,b)=>b.xp-a.xp||a.id.localeCompare(b.id));ranking.forEach((x,i)=>x.rank=i&&x.xp===ranking[i-1].xp?ranking[i-1].rank:i+1);return {p,a,rate:rate(p,a),people:active,ranking};
 }

return {calculate};
})();