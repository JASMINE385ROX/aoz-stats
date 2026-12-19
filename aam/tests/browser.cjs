const {chromium}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({headless:true});try{
const page=await browser.newPage({viewport:{width:768,height:1024}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('https://cdn.jsdelivr.net/**',r=>r.fulfill({body:'',contentType:'application/javascript'}));
await page.goto('http://127.0.0.1:8765/aam/index.html');await page.locator('#historyStatus').waitFor();await page.waitForFunction(()=>document.querySelector('#historyStatus').textContent.includes('保存イベント'));
await page.selectOption('#uiLanguage','ar');assert.equal(await page.locator('[data-localize]').first().getAttribute('dir'),'rtl');
await page.selectOption('#uiLanguage','en');assert.equal(await page.locator('[data-localize]').first().getAttribute('dir'),'ltr');
await page.route('**/public-report.json',r=>r.fulfill({json:{schema:1,scope:'TEST',generatedAt:'2026-12-19',events:[{event:'Polar',date:'2026-12-19',participated:3,absent:2,unknown:1}],challenge:{month:'2026-12',target:60,rate:60},profiles:[{name:'Demo Player',xp:1050,awards:['Vanguard']}]}}));
await page.goto('http://127.0.0.1:8765/aam/member.html');await page.getByText('GOAL ACHIEVED!').waitFor();assert.match(await page.locator('#portalStats').innerText(),/60.0%/);assert.match(await page.locator('#portalProfiles').innerText(),/Demo Player/);await page.selectOption('#uiLanguage','he');assert.equal(await page.locator('[data-localize]').first().getAttribute('dir'),'rtl');assert.deepEqual(errors,[]);
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
