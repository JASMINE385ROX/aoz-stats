const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('aam/js/i18n.js','utf8');
const dictionary=vm.runInNewContext(source.slice(source.indexOf('const dictionary='),source.indexOf('const picker='))+'\ndictionary');
const languages=['en','fr','es','de','pt','ru','tr','ko','zh','it','pl','da','ar','he'];
const params=s=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join(',');
test('localization entries are complete and preserve placeholders',()=>{for(const [key,entry] of Object.entries(dictionary))for(const lang of languages){assert.equal(typeof entry[lang],'string',key+' '+lang);assert.ok(entry[lang].trim(),key+' '+lang);assert.equal(params(entry[lang]),params(key),key+' '+lang)}});
test('explicit UI translation calls reference registered keys',()=>{for(const file of fs.readdirSync('aam/js').filter(f=>f.endsWith('.js')&&f!=='i18n.js')){const s=fs.readFileSync('aam/js/'+file,'utf8');for(const m of s.matchAll(/AAMI18n\.(?:t|format)\(\s*(['"])(.*?)\1/g))assert.ok(Object.hasOwn(dictionary,m[2]),file+': '+m[2])}});
