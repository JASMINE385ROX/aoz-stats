const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync('aam/js/analyzer.js','utf8');
const original=fs.readFileSync('image-analyzer.html','utf8');
const baseline=original.match(/<script>([\s\S]*?)<\/script>/)[1];
function section(s,a,b){const start=s.indexOf('function '+a+'('),end=s.indexOf('function '+b+'(',start+1);assert.ok(start>=0&&end>start);return s.slice(start,end)}
test('aggregation guard unchanged',()=>assert.equal(section(source,'captureAggregate','verifyPlayerIds'),section(baseline,'captureAggregate','verifyPlayerIds')));
test('13-column CSV guard preserved',()=>assert.ok(source.includes('r.length!==13')));
test('name selection requires distinct pages for new ordinary-name rule',()=>{const code=section(source,'chooseNameV26','refreshLow');const context={rankNameCandidates:x=>x,strongNameConflict:()=>false,simpleName:()=>false,complexName:()=>true,nameQuality:()=>0,nameKey:x=>x};vm.createContext(context);vm.runInContext(code,context);const group={text:'LAST_SAMURAI',confidence:90,secondConfidence:85,quality:90,strongSources:new Set(['a','b']),strongPages:new Set([1,2]),families:new Set(['a'])};assert.equal(context.chooseNameV26([group],'old').review,false);group.strongPages=new Set([1]);assert.equal(context.chooseNameV26([group],'old').review,true)});
test('V2.6 dictionary migration retained',()=>assert.ok(source.includes("'aoz_player_dictionary_v26',")));

test('all eight event layouts preserve 13 columns and zero-point participation',()=>{
 const definitions=source.slice(source.indexOf('const events=['),source.indexOf('const DICT_KEY='));
 const code=section(source,'matrix','exportOK');
 const ctx=vm.createContext({fields:{event:1,date:1,participants:1,members:1,rank:1,alliancePoints:1},$:k=>({value:k}),needs:r=>!!r.conflict,unique:a=>[...new Set(a)],data:[0,12,'--',null,5].map((points,i)=>({name:'P'+i,power:100,points,conflict:i===4,obs:[{page:0}]}))});
 vm.runInContext(definitions+code+';this.mapping=events.map(e=>[e[0],e[1]]);',ctx);
 assert.equal(JSON.stringify(ctx.mapping),JSON.stringify([['Polar','A'],['Frenzy','B'],['頂上戦争','A'],['鉄血のバトルフィールド','C'],['Wasteland','D'],['DOD','A'],['Void','B'],['グローバル覇権の争い','A']]));
 for(const [event,layout] of ctx.mapping){ctx.layout=layout;const rows=ctx.matrix();assert.ok(rows.every(r=>r.length===13),event);assert.equal(JSON.stringify(rows.slice(1).map(r=>r[9])),JSON.stringify(['Participated','Participated','Absent','Unknown','Unknown']));const expected={A:['participants','','rank','alliancePoints'],B:['','members','','alliancePoints'],C:['participants','','',''],D:['participants','','','alliancePoints']}[layout];assert.equal(JSON.stringify(rows[1].slice(2,6)),JSON.stringify(expected),event);}
});
test('synthetic aggregate benchmarks preserve counts and total',()=>{
 const ctx=vm.createContext({merged:0,data:[]});vm.runInContext(section(source,'captureAggregate','verifyAggregate'),ctx);
 for(const [count,p,zero,total] of [[83,23,0,541141],[83,45,0,1451235241],[87,30,1,29]]){ctx.data=Array.from({length:count},(_,i)=>({id:i,points:i>=p?'--':i<zero?0:i===zero?total-(p-zero-1):1,scores:[],scoreCandidates:[]}));const r=ctx.captureAggregate();assert.equal(r.count,count);assert.equal(r.participants,p);assert.equal(r.zero,zero);assert.equal(r.absent,count-p);assert.equal(r.unknown,0);assert.equal(r.total,total);}
});
