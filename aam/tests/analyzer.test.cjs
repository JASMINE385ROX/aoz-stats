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
