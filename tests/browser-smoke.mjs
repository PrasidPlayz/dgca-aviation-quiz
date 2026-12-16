import { chromium } from 'playwright';
const baseURL=process.env.BASE_URL||'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const failures=[],pageErrors=[],failedRequests=[];
const check=async(name,fn)=>{try{await fn();console.log('PASS',name);}catch(e){failures.push({name,message:e.message});console.error('FAIL',name,e.message);}};
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(15000);
page.on('pageerror',e=>pageErrors.push(e.message));
page.on('requestfailed',r=>failedRequests.push(r.url()+' '+(r.failure()?.errorText||'')));
try{
 await page.goto(baseURL,{waitUntil:'domcontentloaded'});await page.waitForTimeout(400);
 await check('Welcome and Terms gate',async()=>{
  if(!await page.locator('#welcomeGate').isVisible())throw Error('Welcome gate not visible');
  if(!await page.locator('#welcomeEnter').isDisabled())throw Error('Enter should be disabled before acceptance');
  await page.locator('#openWelcomeTerms').click();
  if(!await page.locator('#welcomeTermsDialog').isVisible())throw Error('Terms modal did not open');
  await page.locator('#closeWelcomeTerms').click();
  await page.locator('.welcome-checkmark').click();
  if(!await page.locator('#welcomeTermsAccepted').isChecked())throw Error('Visible terms checkbox did not toggle');
  if(await page.locator('#welcomeEnter').isDisabled())throw Error('Enter did not unlock');
 });
 await check('Terms acceptance opens launch hub',async()=>{
  await page.locator('#welcomeEnter').click();
  await page.locator('#launchHub').waitFor({state:'visible',timeout:7000});
  if(await page.locator('#home').isVisible())throw Error('Question banks should remain hidden behind hub');
 });
 await check('CPL practice, feedback, finish and review',async()=>{
  await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('[data-subject="navigation"]').click();
  await page.locator('[data-mode="practice"]').click();
  await page.locator('#start').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(await page.locator('#opts .option').count()!==4)throw Error('Expected four options');
  await page.locator('#opts .option').first().click();
  if(!await page.locator('#feedback').isVisible())throw Error('Practice feedback missing');
  if(!(await page.locator('#feedback').innerText()).trim())throw Error('Feedback empty');
  await page.locator('#next').click();
  if(!(await page.locator('#count').innerText()).includes('Question 2'))throw Error('Next question failed');
  page.once('dialog',d=>d.accept());await page.locator('#finish').click();
  await page.locator('#results').waitFor({state:'visible',timeout:12000});
  await page.locator('#reviewBtn').click();
  if(!await page.locator('#review').isVisible())throw Error('Review did not open');
  await page.locator('#resultsHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('[data-subject="meteorology"]').click();
  await page.locator('#start').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(!(await page.locator('#count').innerText()).includes('200'))throw Error('CPL Meteorology bank did not load');
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  for(const daily of ['dailyStartNav','dailyStartMet']){
   await page.locator('#'+daily).click();
   await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
   if(!(await page.locator('#count').innerText()).includes('of 1'))throw Error(daily+' did not launch a one-question daily attempt');
   await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  }
  await page.locator('#showSupportQr').click();
  if(!await page.locator('#supportQr').isVisible())throw Error('UPI QR did not open');
  await page.locator('#showSupportQr').click();
  if(await page.locator('#supportQr').isVisible())throw Error('UPI QR did not close');
 });
 await check('Launch hub and CPL resources',async()=>{
  await page.locator('#returnLaunchHub').click();await page.locator('#launchHub').waitFor({state:'visible'});
  await page.locator('#openResources').click();await page.locator('#cplResourcesView').waitFor({state:'visible'});
  if(await page.locator('.subject-resource-grid .resource-card').count()!==6)throw Error('Expected six resource folders');
  if(!await page.locator('.drive-open').isVisible())throw Error('Master folder link missing');
 });
 await check('ATPL Air Navigation and A320 bank launch',async()=>{
  await page.locator('#returnLaunchHub').click();await page.locator('#openQuestionBanks').click();
  await page.locator('[data-level-choice="atpl"]').click();await page.locator('#atplConfirmYes').click();
  await page.waitForFunction(()=>document.documentElement.dataset.level==='atpl');
  await page.locator('[data-atpl-subject="Air Navigation"]').click();
  await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(!(await page.locator('#count').innerText()).includes('200'))throw Error('ATPL 200-question bank not loaded');
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  for(const subject of ['Aviation Meteorology','Air Regulations','Radio Aids & Instruments','Aircraft & Engines','Technical Performance','RTR (A)']){
   await page.locator('[data-atpl-subject="'+subject+'"]').click();
   await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
   if(!(await page.locator('#count').innerText()).includes('200'))throw Error(subject+' 200-question bank did not load');
   await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  }
  await page.locator('[data-atpl-subject="Technical Specific"]').click();
  for(const aircraft of ['a320','b737','atr72']){
   await page.locator('[data-aircraft="'+aircraft+'"]').click();
   await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
   if(!(await page.locator('#count').innerText()).includes('50'))throw Error(aircraft+' 50-question bank did not load');
   await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  }
  await page.locator('[data-level-choice="cpl"]').click();await page.waitForFunction(()=>document.documentElement.dataset.level==='cpl');
  if(await page.locator('#subject').inputValue()!=='navigation')throw Error('CPL did not reset ATPL selection');
 });
 await check('Patch notes and update checker',async()=>{
  await page.locator('#slReleaseTab').click();await page.locator('#slOpenPatchNotes').click();
  await page.locator('#slPatchOverlay').waitFor({state:'visible'});
  if(await page.locator('.sl-patch-entry').count()!==7)throw Error('Expected seven major release notes');
  await page.locator('#slPatchClose').click();await page.locator('#slReleaseTab').click();await page.locator('#slCheckUpdates').click();
  await page.locator('#slReleaseStatus').filter({hasText:'release manifest'}).waitFor({state:'visible',timeout:12000});
 });
 await check('Mobile viewport has no horizontal overflow',async()=>{
  await page.setViewportSize({width:390,height:844});await page.goto(baseURL,{waitUntil:'domcontentloaded'});await page.waitForTimeout(300);
  const d=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  if(d.scroll>d.width+1)throw Error('Horizontal overflow '+d.scroll+'px > '+d.width+'px');
 });
 await check('No uncaught JS errors or failed local requests',async()=>{
  if(pageErrors.length)throw Error(pageErrors.join(' | '));
  const local=failedRequests.filter(x=>x.includes('127.0.0.1'));if(local.length)throw Error(local.join(' | '));
 });
}finally{await browser.close();}
if(failures.length){console.error('\n'+failures.length+' BROWSER CHECK(S) FAILED');process.exitCode=1;}
else console.log('\nALL BROWSER SMOKE TESTS PASSED');
