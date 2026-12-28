import { chromium } from 'playwright';
const baseURL=process.env.BASE_URL||'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const failures=[],pageErrors=[],failedRequests=[],bankRequests=[],expectedFailedRequests=new Set();
const check=async(name,fn)=>{try{await fn();console.log('PASS',name);}catch(e){failures.push({name,message:e.message});console.error('FAIL',name,e.message);}};
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(15000);
page.on('pageerror',e=>pageErrors.push(e.message));
page.on('request',request=>{try{const file=new URL(request.url()).pathname.split('/').pop();if((file.startsWith('cpl-')||file.startsWith('atpl-'))&&file.endsWith('.json'))bankRequests.push(file);}catch(e){}});
page.on('requestfailed',r=>failedRequests.push(r.url()+' '+(r.failure()?.errorText||'')));
try{
 await page.goto(baseURL,{waitUntil:'domcontentloaded'});await page.waitForTimeout(400);
 await check('Welcome and Terms gate',async()=>{
  if(!await page.locator('#welcomeGate').isVisible())throw Error('Welcome gate not visible');
  if(!await page.locator('#welcomeEnter').isDisabled())throw Error('Enter should be disabled before acceptance');
  await page.locator('#openWelcomeTerms').click();
  if(!await page.locator('#welcomeTermsDialog').isVisible())throw Error('Terms modal did not open');
  const focusTargets=await page.evaluate(()=>{
   const layer=document.querySelector('#welcomeTermsDialog'),selector='a[href],area[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
   return Array.from(layer.querySelectorAll(selector)).filter(element=>element.getClientRects().length>0&&element.getAttribute('aria-hidden')!=='true').map(element=>element.id);
  });
  if(focusTargets.length<2)throw Error('Terms modal does not expose enough keyboard controls to test focus trapping');
  await page.keyboard.press('Shift+Tab');
  if(await page.evaluate(()=>document.activeElement.id)!==focusTargets[focusTargets.length-1])throw Error('Shift+Tab escaped the modal from its initial dialog focus');
  await page.keyboard.press('Tab');
  if(await page.evaluate(()=>document.activeElement.id)!==focusTargets[0])throw Error('Tab did not wrap to the first modal control');
  await page.locator('#closeWelcomeTerms').click();
  await page.locator('.welcome-checkmark').click();
  if(!await page.locator('#welcomeTermsAccepted').isChecked())throw Error('Visible terms checkbox did not toggle');
  if(await page.locator('#welcomeEnter').isDisabled())throw Error('Enter did not unlock');
 });
 await check('Terms acceptance opens launch hub',async()=>{
  await page.locator('#welcomeEnter').click();
  if(await page.locator('#identityGate').isVisible()){
   await page.locator('#identityName').fill('SkyLead QA');
   await page.locator('#identityForm button[type="submit"]').click();
  }
  await page.locator('#launchHub').waitFor({state:'visible',timeout:7000});
  if(await page.locator('#home').isVisible())throw Error('Question banks should remain hidden behind hub');
  if(bankRequests.length)throw Error('Question banks loaded before the user opened the study area: '+bankRequests.join(', '));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#welcomeGate').waitFor({state:'visible'});
  if(!await page.locator('#welcomeTermsAccepted').isChecked())throw Error('Terms acceptance was not remembered after reload');
  if(await page.locator('#welcomeEnter').isDisabled())throw Error('Remembered acceptance did not unlock Continue');
  const visibleMenus=await page.locator('[data-open-utilities]:visible').count();
  if(visibleMenus)throw Error('App menu must be hidden on the welcome / Terms screen ('+visibleMenus+' visible)');
  if(await page.locator('#slReleaseTab:visible').count())throw Error('Release menu must be hidden on the welcome / Terms screen');
  await page.locator('#welcomeEnter').click();
  await page.locator('#launchHub').waitFor({state:'visible',timeout:7000});
  await page.evaluate(()=>localStorage.removeItem('skyleadTermsAcceptedVersion'));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#welcomeGate').waitFor({state:'visible'});
  if(await page.locator('#welcomeTermsAccepted').isChecked())throw Error('Terms acceptance should be requested again after stored consent is cleared');
  await page.locator('.welcome-checkmark').click();
  await page.locator('#welcomeEnter').click();
  await page.locator('#launchHub').waitFor({state:'visible',timeout:7000});
 });
 await check('CPL practice, feedback, finish and review',async()=>{
  let failedFirstBankRequest=false;
  const failFirstBankRequest=async route=>{if(!failedFirstBankRequest){failedFirstBankRequest=true;expectedFailedRequests.add(route.request().url());await route.abort();}else await route.continue();};
  await page.route('**/cpl-general-navigation-question-bank.json*',failFirstBankRequest);
  await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('#bankLoadError').waitFor({state:'visible',timeout:10000});
  if(!failedFirstBankRequest)throw Error('The controlled bank-load failure was not triggered');
  if(!await page.locator('#start').isDisabled())throw Error('Start must remain disabled while the bank is unavailable');
  await page.unroute('**/cpl-general-navigation-question-bank.json*',failFirstBankRequest);
  await page.locator('[data-subject="navigation"]').click();
  await page.waitForFunction(()=>{const button=document.querySelector('#start');return button&&!button.disabled;},undefined,{timeout:15000});
  if(!await page.locator('#bankLoadError').isHidden())throw Error('Bank-load error did not clear after a successful retry');
   if((await page.locator('#home .dashboard-stats .dash-stat').first().locator('strong').innerText()).trim()!=='600')throw Error('CPL dashboard must display 600 practice questions');
  await page.locator('[data-subject="navigation"]').click();
  await page.locator('[data-mode="practice"]').click();
  await page.locator('#start').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(await page.locator('#opts .option').count()!==4)throw Error('Expected four options');
  await page.locator('#opts .option').first().click();
  if(!await page.locator('#feedback').isVisible())throw Error('Practice feedback missing');
  if(!(await page.locator('#feedback').innerText()).trim())throw Error('Feedback empty');
  await page.locator('#next').click();
  if(!(await page.locator('#count').innerText()).includes('Question 2'))throw Error('Next question failed');
  await page.locator('#returnLaunchHub').click();
  await page.locator('#launchHub').waitFor({state:'visible'});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#welcomeGate').waitFor({state:'visible'});
  if(await page.locator('#welcomeEnter').isDisabled())throw Error('Remembered Terms acceptance did not unlock after reload');
  await page.locator('#welcomeEnter').click();
  await page.locator('#launchHub').waitFor({state:'visible'});
  await page.locator('#openQuestionBanks').click();
  await page.locator('#home').waitFor({state:'visible'});
  await page.locator('#resume').waitFor({state:'visible',timeout:15000});
  await page.locator('#resume').click();
  await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(!(await page.locator('#count').innerText()).includes('Question 2'))throw Error('Saved attempt did not restore its question index after reload');
  await page.locator('#prev').click();
  if(await page.locator('#opts .option.selected').count()!==1)throw Error('Saved answer was not restored after reload');
  await page.locator('#next').click();
  if(!(await page.locator('#count').innerText()).includes('Question 2'))throw Error('Restored attempt could not continue');
  page.once('dialog',d=>d.accept());await page.locator('#finish').click();
  await page.locator('#results').waitFor({state:'visible',timeout:12000});
  await page.locator('#reviewBtn').click();
  if(!await page.locator('#review').isVisible())throw Error('Review did not open');
  await page.locator('#resultsHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('[data-open-utilities]:visible').first().click();
  await page.locator('#slUtilitiesDrawer').waitFor({state:'visible'});
  await page.locator('#slUtilitiesDrawer [data-utility-action="history"]').click();
  await page.locator('#examHistoryPanel').waitFor({state:'visible'});
  if(await page.locator('.exam-history-card').count()!==1)throw Error('Completed attempt was not saved in exam history');
  await page.locator('[data-history-review]').first().click();
  await page.locator('#examHistoryReview').waitFor({state:'visible'});
  if(await page.locator('#examHistoryQuestions .exam-history-question').count()===0)throw Error('Saved mistakes were not available for review');
  await page.locator('#examHistoryReviewBack').click();
  const savedHistory=await page.evaluate(()=>JSON.parse(localStorage.getItem('skyleadExamHistoryV1')||'[]'));
  const backup={format:'skylead-exam-history',version:1,exportedAt:new Date().toISOString(),attempts:savedHistory};
  await page.locator('#examHistoryFile').setInputFiles({name:'history-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await page.waitForFunction(()=>document.querySelector('#examHistoryTransferStatus')?.textContent.includes('0 new attempt(s) imported'),undefined,{timeout:10000});
  if(await page.locator('.exam-history-card').count()!==1)throw Error('Importing a duplicate backup duplicated the history record');
  const malformed=structuredClone(backup);
  malformed.attempts[0].missedQuestions[0].options='not-an-option-array';
  await page.locator('#examHistoryFile').setInputFiles({name:'malformed-history-backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(malformed))});
  await page.waitForFunction(()=>document.querySelector('#examHistoryTransferStatus')?.textContent.includes('Some records are invalid'),undefined,{timeout:10000});
  if(await page.locator('.exam-history-card').count()!==1)throw Error('Malformed history import changed saved history');
  await page.locator('#examHistoryBack').click();
  await page.locator('#home').waitFor({state:'visible'});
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
  await page.locator('[data-subject="technical-general"]').click();
  await page.locator('#start').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(!(await page.locator('#count').innerText()).includes('200'))throw Error('CPL Technical General 200-question bank did not load');
  if(await page.locator('#opts .option').count()!==4)throw Error('Technical General options missing');
  const tg=await page.evaluate(async()=>await (await fetch('cpl-technical-general-question-bank.json')).json());
  if(tg.questions.length!==200)throw Error('Technical General question count mismatch');
  const keys=tg.questions.map(q=>q.answer),counts=Object.fromEntries(['A','B','C','D'].map(k=>[k,keys.filter(v=>v===k).length]));
  if(Object.values(counts).some(v=>v!==50))throw Error('Technical General answer positions are not balanced');
  if(keys.some((v,i)=>i>1&&v===keys[i-1]&&v===keys[i-2]))throw Error('Technical General answer sequence has a triple');
  if(new Set(tg.questions.map(q=>q.question.trim().toLowerCase().replace(/[^a-z0-9]+/g,' '))).size!==200)throw Error('Duplicate Technical General question stems');
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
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
  await page.locator('[data-open-utilities]:visible').first().click();
  await page.locator('#slUtilitiesDrawer').waitFor({state:'visible'});
  const utilityPanel=await page.locator('#slUtilitiesDrawer').boundingBox();
  const viewport=page.viewportSize();
  if(!utilityPanel||Math.abs((utilityPanel.x+utilityPanel.width/2)-viewport.width/2)>3)throw Error('Utility panel is not centred in the viewport');
  await page.locator('#slUtilitiesDrawer [data-utility-action="patches"]').click();
  await page.locator('#slPatchOverlay').waitFor({state:'visible'});
  await page.locator('.sl-patch-entry').nth(14).waitFor({state:'attached',timeout:15000});
  const renderedNotes=await page.locator('.sl-patch-entry').count();
  if(renderedNotes!==15)throw Error('Expected fifteen major release notes, found '+renderedNotes);
  if(!await page.locator('.sl-patch-entry h3').filter({hasText:'History backup and restore'}).count())throw Error('Latest history release note is missing');
  await page.locator('#slPatchClose').click();
  await page.locator('[data-open-utilities]:visible').first().click();
  await page.locator('#slUtilitiesDrawer [data-utility-action="updates"]').click();
  await page.locator('#slCheckUpdates').click();
  await page.waitForFunction(()=>{
   const button=document.querySelector('#slCheckUpdates');
   return button&&!button.disabled&&button.querySelector('span')?.textContent.trim()!=='Checking…';
  },undefined,{timeout:15000});
  const updateStatus=(await page.locator('#slReleaseStatus').innerText()).trim();
  if(!updateStatus||updateStatus.includes('Checking the release manifest'))throw Error('Update check did not reach a final status: '+updateStatus);
  if(!/up to date|update available|has not reached the site|failed:/i.test(updateStatus))throw Error('Update checker returned an unexpected status: '+updateStatus);
 });
 await check('Official SkyLead links and takeoff aircraft alignment',async()=>{
  await page.setViewportSize({width:390,height:844});await page.goto(baseURL,{waitUntil:'domcontentloaded'});await page.locator('.welcome-checkmark').click();await page.locator('#welcomeEnter').click();if(await page.locator('#identityGate').isVisible()){await page.locator('#identityName').fill('Layout QA');await page.locator('#identityForm button[type="submit"]').click();}await page.locator('#launchHub').waitFor({state:'visible'});await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
  const aboutLink=page.locator('#slUtilitiesDrawer a[href="https://www.skyleadglobal.com/"]');
  if(await aboutLink.count()!==1)throw Error('Official About link missing or incorrect');
  const mark=page.locator('.launch-mark svg');
  if(await mark.count()!==1)throw Error('Takeoff aircraft SVG missing');
  const box=await page.locator('.launch-mark').boundingBox(),plane=await mark.boundingBox();
  if(!box||!plane)throw Error('Takeoff aircraft has no layout box');
  const dx=Math.abs((plane.x+plane.width/2)-(box.x+box.width/2)),dy=Math.abs((plane.y+plane.height/2)-(box.y+box.height/2));
  if(dx>1||dy>1)throw Error('Takeoff aircraft is off-centre: '+dx+'px, '+dy+'px');
 });
 await check('Mobile launch hub transparency and credit layout',async()=>{
  for(const width of [320,360,390,430]){
   await page.setViewportSize({width,height:844});await page.goto(baseURL,{waitUntil:'domcontentloaded'});await page.waitForTimeout(180);
   await page.evaluate(()=>localStorage.removeItem('skyleadTermsAcceptedVersion'));
   await page.reload({waitUntil:'domcontentloaded'});
   await page.locator('.welcome-checkmark').click();await page.locator('#welcomeEnter').click();
   if(await page.locator('#identityGate').isVisible()){
    await page.locator('#identityName').fill('SkyLead QA');
    await page.locator('#identityForm button[type="submit"]').click();
   }
   await page.locator('#launchHub').waitFor({state:'visible'});
   const layout=await page.evaluate(()=>{
    const panel=document.querySelector('.launch-hub .attribution-panel'),footer=document.querySelector('.launch-hub .site-footer');
    const cards=[...document.querySelectorAll('.launch-hub .attribution-card')];
    const content=[...document.querySelectorAll('.launch-hub .attribution-heading,.launch-hub .attribution-card h3,.launch-hub .attribution-card p,.launch-hub .site-footer p,.launch-hub .site-footer li')].filter(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return r.width>0&&r.height>0&&s.display!=='none'&&s.visibility!=='hidden'});
    const bounds=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,width:r.width,scroll:el.scrollWidth,client:el.clientWidth}};
    return {viewport:document.documentElement.clientWidth,doc:document.documentElement.scrollWidth,panel:bounds(panel),footer:bounds(footer),cards:cards.map(bounds),content:content.map(bounds),cardCount:cards.length,visible:!!panel&&!!footer&&getComputedStyle(panel).display!=='none'};
   });
   if(layout.doc>layout.viewport+1)throw Error(width+'px viewport has horizontal page overflow');
   if(!layout.visible||layout.cardCount!==3)throw Error(width+'px viewport: transparency panel or credit cards missing');
   for(const [name,b] of [['panel',layout.panel],['footer',layout.footer],...layout.cards.map((b,i)=>['credit '+i,b]),...layout.content.map((b,i)=>['text '+i,b])]){
    if(b.left< -1||b.right>width+1||b.width<=0)throw Error(width+'px viewport: '+name+' is outside the viewport ('+JSON.stringify(b)+')');
   }
   for(const [name,b] of [...layout.cards.map((b,i)=>['credit '+i,b]),...layout.content.map((b,i)=>['text '+i,b])]){
    if(b.scroll>b.client+2)throw Error(width+'px viewport: '+name+' has text overflow ('+JSON.stringify(b)+')');
   }
  }
 });
 await check('Mobile viewport has no horizontal overflow',async()=>{
  const d=await page.evaluate(()=>({width:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
  if(d.scroll>d.width+1)throw Error('Horizontal overflow '+d.scroll+'px > '+d.width+'px');
 });
 await check('Performance Mode welcome and quiz flow',async()=>{
  const perfPage=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'no-preference'});
  const perfErrors=[];perfPage.on('pageerror',error=>perfErrors.push(error.message));
  try{
   await perfPage.addInitScript(()=>{try{localStorage.setItem('skyleadExperienceMode','performance')}catch(e){}});
   await perfPage.goto(baseURL,{waitUntil:'domcontentloaded'});
   if(await perfPage.evaluate(()=>document.documentElement.dataset.performanceMode)!=='performance')throw Error('Performance preference was not applied before rendering');
   await perfPage.locator('.welcome-checkmark').click();
   await perfPage.locator('#welcomeEnter').click();
   if(await perfPage.locator('#identityGate').isVisible()){
    await perfPage.locator('#identityName').fill('Performance QA');
    await perfPage.locator('#identityForm button[type="submit"]').click();
   }
   await perfPage.locator('#launchHub').waitFor({state:'visible',timeout:3000});
   await perfPage.locator('#openQuestionBanks').click();
   await perfPage.locator('#home').waitFor({state:'visible'});
   await perfPage.waitForFunction(()=>{const button=document.querySelector('#start');return button&&!button.disabled;},undefined,{timeout:15000});
   await perfPage.locator('#start').click();
   await perfPage.locator('#quiz').waitFor({state:'visible',timeout:5000});
   if(perfErrors.length)throw Error(perfErrors.join(' | '));
  }finally{await perfPage.close();}
 });
 await check('Blocked browser storage does not prevent study access',async()=>{
  const storagePage=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const storageErrors=[];storagePage.on('pageerror',error=>storageErrors.push(error.message));
  try{
   await storagePage.addInitScript(()=>{Object.defineProperty(window,'localStorage',{configurable:true,get(){throw new Error('Storage blocked by test')}});});
   await storagePage.goto(baseURL,{waitUntil:'domcontentloaded'});
   await storagePage.locator('.welcome-checkmark').click();
   await storagePage.locator('#welcomeEnter').click();
   if(await storagePage.locator('#identityGate').isVisible()){
    await storagePage.locator('#identityName').fill('Storage QA');
    await storagePage.locator('#identityForm button[type="submit"]').click();
   }
   await storagePage.locator('#launchHub').waitFor({state:'visible',timeout:5000});
   await storagePage.locator('#openQuestionBanks').click();
   await storagePage.waitForFunction(()=>{const button=document.querySelector('#start');return button&&!button.disabled;},undefined,{timeout:15000});
   if(storageErrors.length)throw Error(storageErrors.join(' | '));
  }finally{await storagePage.close();}
 });

 await check('Browser Back, Forward and direct Question Banks route',async()=>{
  const routePage=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
  const routeErrors=[];routePage.on('pageerror',error=>routeErrors.push(error.message));
  try{
   await routePage.goto(baseURL,{waitUntil:'domcontentloaded'});
   if(await routePage.locator('#welcomeGate').isVisible()){
    if(!await routePage.locator('#welcomeTermsAccepted').isChecked())await routePage.locator('.welcome-checkmark').click();
    await routePage.locator('#welcomeEnter').click();
   }
   if(await routePage.locator('#identityGate').isVisible()){
    await routePage.locator('#identityName').fill('Routing QA');
    await routePage.locator('#identityForm button[type="submit"]').click();
   }
   await routePage.locator('#launchHub').waitFor({state:'visible'});
   await routePage.locator('#openQuestionBanks').click();
   await routePage.waitForFunction(()=>location.pathname.endsWith('/question-banks/'));
   await routePage.locator('#home').waitFor({state:'visible'});
   await routePage.goBack();
   await routePage.waitForFunction(()=>!location.pathname.endsWith('/question-banks/'));
   await routePage.locator('#launchHub').waitFor({state:'visible'});
   await routePage.goForward();
   await routePage.waitForFunction(()=>location.pathname.endsWith('/question-banks/'));
   await routePage.locator('#home').waitFor({state:'visible'});
   await routePage.goto(new URL('question-banks/',baseURL).href,{waitUntil:'domcontentloaded'});
   await routePage.locator('#welcomeGate').waitFor({state:'visible'});
   await routePage.locator('#welcomeEnter').click();
   await routePage.locator('#home').waitFor({state:'visible',timeout:10000});
   if(!routePage.url().includes('/question-banks/'))throw Error('Direct route did not survive its first load');
   if(routeErrors.length)throw Error(routeErrors.join(' | '));
  }finally{await routePage.close();}
 });
 await check('No uncaught JS errors or failed local requests',async()=>{
  if(pageErrors.length)throw Error(pageErrors.join(' | '));
  const local=failedRequests.filter(x=>x.includes('127.0.0.1')&&![...expectedFailedRequests].some(url=>x.startsWith(url)));if(local.length)throw Error(local.join(' | '));
 });
}finally{await browser.close();}
if(failures.length){console.error('\n'+failures.length+' BROWSER CHECK(S) FAILED');process.exitCode=1;}
else console.log('\nALL BROWSER SMOKE TESTS PASSED');
