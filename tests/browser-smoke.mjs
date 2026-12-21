import { chromium } from 'playwright';
const baseURL=process.env.BASE_URL||'http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true});
const failures=[],pageErrors=[],failedRequests=[],questionBankRequests=[];
const check=async(name,fn)=>{try{await fn();console.log('PASS',name);}catch(e){failures.push({name,message:e.message});console.error('FAIL',name,e.message);}};
const page=await browser.newPage({viewport:{width:1440,height:1000},reducedMotion:'reduce'});
page.setDefaultTimeout(10000);page.setDefaultNavigationTimeout(15000);
page.on('pageerror',e=>pageErrors.push(e.message));
page.on('request',request=>{if(/question-bank\.json$/.test(new URL(request.url()).pathname))questionBankRequests.push(request.url());});
page.on('requestfailed',r=>failedRequests.push(r.url()+' '+(r.failure()?.errorText||'')));
try{
 await page.goto(baseURL,{waitUntil:'domcontentloaded'});await page.waitForTimeout(400);
 await check('Welcome and Terms gate',async()=>{
  if(!await page.locator('#welcomeGate').isVisible())throw Error('Welcome gate not visible');
  if(questionBankRequests.length)throw Error('Question banks loaded before the student opened Question Banks: '+questionBankRequests.join(', '));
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
  if(await page.locator('#identityGate').isVisible()){
   await page.locator('#identityName').fill('SkyLead QA');
   await page.locator('#identityForm button[type="submit"]').click();
  }
  await page.locator('#launchHub').waitFor({state:'visible',timeout:7000});
  if(questionBankRequests.length)throw Error('Question banks loaded while the student was still on the launch hub');
  if(await page.locator('#home').isVisible())throw Error('Question banks should remain hidden behind hub');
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
  await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
   if((await page.locator('#home .dashboard-stats .dash-stat').first().locator('strong').innerText()).trim()!=='600')throw Error('CPL dashboard must display 600 practice questions');
  await page.locator('[data-subject="navigation"]').click();
  await page.locator('[data-mode="practice"]').click();
  await page.locator('#start').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(await page.locator('#opts .option').count()!==4)throw Error('Expected four options');
  const navigatorCount=await page.evaluate(()=>{window.__qaNavigatorNodes=[...document.querySelectorAll('#nav button')];return window.__qaNavigatorNodes.length;});
  if(navigatorCount!==200)throw Error('Expected 200 navigator buttons, found '+navigatorCount);
  await page.locator('#opts .option').first().click();
  const navigatorReused=await page.evaluate(()=>window.__qaNavigatorNodes.every((node,index)=>node===document.querySelectorAll('#nav button')[index]));
  if(!navigatorReused)throw Error('Question navigator rebuilt its buttons after an answer');
  if(await page.locator('#nav button[aria-current="step"]').count()!==1)throw Error('Navigator does not expose one active question to assistive technology');
  if(!await page.locator('#nav button').first().evaluate(button=>button.classList.contains('done')))throw Error('Answered question is not marked as complete in the navigator');
  if(!await page.locator('#feedback').isVisible())throw Error('Practice feedback missing');
  if(!(await page.locator('#feedback').innerText()).trim())throw Error('Feedback empty');
  await page.locator('#next').click();
  if(!(await page.locator('#count').innerText()).includes('Question 2'))throw Error('Next question failed');
  if(await page.locator('#nav button[aria-current="step"]').count()!==1||!await page.locator('#nav button').nth(1).evaluate(button=>button.getAttribute('aria-current')==='step'))throw Error('Navigator active position did not move to question 2');
  page.once('dialog',d=>d.accept());await page.locator('#finish').click();
  await page.locator('#results').waitFor({state:'visible',timeout:12000});
  await page.locator('#reviewBtn').click();
  if(!await page.locator('#review').isVisible())throw Error('Review did not open');
  await page.locator('#resultsHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('[data-mode="exam"]').click();
  await page.locator('#start').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  await page.locator('#opts .option').first().click();
  if(await page.locator('#feedback').isVisible())throw Error('Exam mode exposed correctness feedback before the end');
  if(await page.locator('#opts .correct-option,#opts .wrong-option').count())throw Error('Exam mode revealed a correct or incorrect option');
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.evaluate(()=>{
   const key='dgcaQuizAttemptV2_navigation',saved=JSON.parse(localStorage.getItem(key)||'null');
   if(!saved)throw new Error('Exam attempt was not saved before reload');
   saved.left=10800;saved.savedAt=Date.now()-30000;localStorage.setItem(key,JSON.stringify(saved));
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#welcomeGate').waitFor({state:'visible'});
  await page.locator('#welcomeEnter').click();await page.locator('#launchHub').waitFor({state:'visible'});
  await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('#resume').waitFor({state:'visible',timeout:12000});
  await page.locator('#resume').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(!await page.locator('#opts .option.selected').count())throw Error('Saved exam answer was not restored');
  const restoredTimer=await page.locator('#timer').innerText(),timerParts=restoredTimer.split(':').map(Number),secondsRemaining=timerParts[0]*3600+timerParts[1]*60+timerParts[2];
  if(secondsRemaining>10770||secondsRemaining<10745)throw Error('Exam timer did not account for elapsed time while away: '+restoredTimer);
  if(await page.locator('#feedback').isVisible())throw Error('Resumed exam displayed practice feedback');
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('[data-mode="practice"]').click();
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
 await check('Exam history backup validation and deletion',async()=>{
  await page.locator('[data-open-utilities]:visible').first().click();
  await page.locator('#slUtilitiesDrawer [data-utility-action="history"]').click();
  await page.locator('#examHistoryPanel').waitFor({state:'visible'});
  const baseRecord=await page.evaluate(()=>JSON.parse(localStorage.getItem('skyleadExamHistoryV1')||'[]')[0]||null);
  if(!baseRecord)throw Error('The completed practice attempt was not saved to history');
  const invalid=structuredClone(baseRecord);invalid.id='qa-invalid-import';invalid.missedQuestions[0].options=[];
  await page.locator('#examHistoryFile').setInputFiles({name:'invalid-history.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'skylead-exam-history',version:1,attempts:[invalid]}))});
  await page.waitForFunction(()=>document.querySelector('#examHistoryTransferStatus')?.textContent.includes('invalid or duplicated'));
  if(await page.locator('.exam-history-card').count()!==1)throw Error('Invalid backup changed existing history');
  const valid=structuredClone(baseRecord);valid.id='qa-valid-import';
  await page.locator('#examHistoryFile').setInputFiles({name:'valid-history.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'skylead-exam-history',version:1,attempts:[valid]}))});
  await page.waitForFunction(()=>document.querySelector('#examHistoryTransferStatus')?.textContent.includes('1 new attempt(s) imported'));
  if(await page.locator('.exam-history-card').count()!==2)throw Error('Valid history backup was not imported');
  page.once('dialog',dialog=>dialog.accept());await page.locator('[data-history-delete="qa-valid-import"]').click();
  if(await page.locator('.exam-history-card').count()!==1)throw Error('Imported history record was not deleted');
  await page.locator('#examHistoryBack').click();await page.locator('#cplDashboard').waitFor({state:'visible'});
 });
 await check('Browser storage unavailable does not crash study flow',async()=>{
  const isolated=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:'reduce'}),errors=[];
  isolated.on('pageerror',error=>errors.push(error.message));
  await isolated.addInitScript(()=>{for(const method of ['getItem','setItem','removeItem'])Object.defineProperty(Storage.prototype,method,{configurable:true,value(){throw new DOMException('Storage blocked','SecurityError')}})});
  await isolated.goto(baseURL,{waitUntil:'domcontentloaded'});
  await isolated.locator('.welcome-checkmark').click();await isolated.locator('#welcomeEnter').click();
  if(await isolated.locator('#identityGate').isVisible()){await isolated.locator('#identityName').fill('Storage QA');await isolated.locator('#identityForm button[type="submit"]').click()}
  await isolated.locator('#launchHub').waitFor({state:'visible'});await isolated.locator('#openQuestionBanks').click();await isolated.locator('#home').waitFor({state:'visible'});
  await isolated.locator('[data-mode="practice"]').click();await isolated.locator('#start').click();await isolated.locator('#quiz').waitFor({state:'visible',timeout:12000});
  await isolated.locator('#opts .option').first().click();
  if(!await isolated.locator('#feedback').isVisible())throw Error('Practice mode failed with storage blocked');
  if(errors.length)throw Error(errors.join(' | '));await isolated.close();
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
  await page.locator('#opts .option').first().click();
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  const attemptSnapshot=await page.evaluate(()=>({level:document.documentElement.dataset.level,subject:document.getElementById('subject').value,storedLevel:localStorage.getItem('dgcaTrainingLevel'),lastAtplSubject:localStorage.getItem('dgcaLastSubject_atpl'),savedAtplAttempt:localStorage.getItem('dgcaQuizAttemptV2_atpl-navigation')}));
  if(!attemptSnapshot.savedAtplAttempt)throw Error('ATPL attempt was not persisted before reload: '+JSON.stringify(attemptSnapshot));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#welcomeGate').waitFor({state:'visible'});
  await page.locator('#welcomeEnter').click();await page.locator('#launchHub').waitFor({state:'visible'});
  await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
  const atplResumeVisible=await page.locator('#resume').isVisible();
  if(!atplResumeVisible){const state=await page.evaluate(()=>({level:document.documentElement.dataset.level,subject:document.getElementById('subject').value,storedLevel:localStorage.getItem('dgcaTrainingLevel'),lastAtplSubject:localStorage.getItem('dgcaLastSubject_atpl'),savedAtplAttempt:localStorage.getItem('dgcaQuizAttemptV2_atpl-navigation')}));throw Error('ATPL resume button hidden after reload: '+JSON.stringify(state));}
  if(await page.locator('#subject').inputValue()!=='atpl-navigation')throw Error('ATPL resume loaded the wrong subject after reload');
  await page.locator('#resume').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(!await page.locator('#opts .option.selected').count())throw Error('ATPL saved answer was not restored');
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('[data-level-choice="cpl"]').click();
  await page.waitForFunction(()=>document.documentElement.dataset.level==='cpl');
  await page.waitForFunction(()=>document.querySelector('#subject')?.value==='navigation');
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#welcomeGate').waitFor({state:'visible'});
  await page.locator('#welcomeEnter').click();await page.locator('#launchHub').waitFor({state:'visible'});
  await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
  if(await page.locator('#subject').inputValue()!=='navigation')throw Error('CPL subject was overridden by a saved ATPL attempt');
  await page.locator('[data-mode="practice"]').click();
  await page.locator('#start').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  await page.locator('#opts .option').first().click();
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#welcomeGate').waitFor({state:'visible'});
  await page.locator('#welcomeEnter').click();await page.locator('#launchHub').waitFor({state:'visible'});
  await page.locator('#openQuestionBanks').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('#resume').waitFor({state:'visible',timeout:12000});
  if(await page.locator('#subject').inputValue()!=='navigation')throw Error('CPL resume was overridden by a saved ATPL attempt');
  await page.locator('#resume').click();await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
  if(!await page.locator('#opts .option.selected').count())throw Error('CPL saved answer was not restored after switching from ATPL');
  await page.locator('#headerQuizHome').click();await page.locator('#home').waitFor({state:'visible'});
  await page.locator('[data-level-choice="atpl"]').click();await page.locator('#atplConfirmYes').click();
  await page.waitForFunction(()=>document.documentElement.dataset.level==='atpl');
  await page.locator('[data-atpl-subject="Air Navigation"]').click();
  await page.locator('#quiz').waitFor({state:'visible',timeout:12000});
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
  const expectedNotes=await page.evaluate(async()=>{const response=await fetch('patch-notes.json');if(!response.ok)throw Error('Patch-notes manifest could not be read');return (await response.json()).notes.length;});
  if(!Number.isInteger(expectedNotes)||expectedNotes<1)throw Error('Patch-notes manifest has no entries');
  await page.locator('.sl-patch-entry').nth(expectedNotes-1).waitFor({state:'attached',timeout:15000});
  const renderedNotes=await page.locator('.sl-patch-entry').count();
  if(renderedNotes!==expectedNotes)throw Error('Expected '+expectedNotes+' major release notes, found '+renderedNotes);
  if(!await page.locator('.sl-patch-entry h3').filter({hasText:'History backup and restore'}).count())throw Error('Latest history release note is missing');
  await page.locator('#slPatchClose').click();
  await page.locator('[data-open-utilities]:visible').first().click();
  await page.locator('#slUtilitiesDrawer [data-utility-action="updates"]').click();
  await page.locator('#slCheckUpdates').click();
  await page.waitForFunction(()=>{
   const button=document.querySelector('#slCheckUpdates');
   return button&&!button.disabled&&button.querySelector('span')?.textContent.trim()!=='Checking…';
  },{timeout:15000});
  const updateStatus=(await page.locator('#slReleaseStatus').innerText()).trim();
  if(!updateStatus||updateStatus.includes('Checking the release manifest'))throw Error('Update check did not reach a final status: '+updateStatus);
  if(!/up to date|update available|has not reached the site|failed:/i.test(updateStatus))throw Error('Update checker returned an unexpected status: '+updateStatus);
 });
 await check('Official SkyLead links and takeoff aircraft alignment',async()=>{
  await page.setViewportSize({width:390,height:844});await page.goto(baseURL,{waitUntil:'domcontentloaded'});await page.waitForTimeout(180);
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
    const content=[...document.querySelectorAll('.launch-hub .attribution-heading,.launch-hub .attribution-card h3,.launch-hub .attribution-card p,.launch-hub .site-footer p,.launch-hub .site-footer li')];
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
 await check('No uncaught JS errors or failed local requests',async()=>{
  if(pageErrors.length)throw Error(pageErrors.join(' | '));
  const local=failedRequests.filter(x=>x.includes('127.0.0.1'));if(local.length)throw Error(local.join(' | '));
 });
}finally{await browser.close();}
if(failures.length){console.error('\n'+failures.length+' BROWSER CHECK(S) FAILED');process.exitCode=1;}
else console.log('\nALL BROWSER SMOKE TESTS PASSED');
