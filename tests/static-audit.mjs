import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
const root = process.cwd();
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const errors = [];
const pass = (name, detail = '') => console.log('PASS', name, detail);
const fail = (name, detail = '') => errors.push({ name, detail });
const banks = [
'cpl-general-navigation-question-bank.json','cpl-aviation-meteorology-question-bank.json','cpl-technical-general-question-bank.json',
'atpl-air-navigation-question-bank.json','atpl-aviation-meteorology-question-bank.json',
'atpl-air-regulations-question-bank.json','atpl-radio-aids-and-instruments-question-bank.json',
'atpl-aircraft-and-engines-question-bank.json','atpl-technical-performance-question-bank.json',
'atpl-rtr-a-question-bank.json','atpl-specific-a320.json','atpl-specific-b737.json','atpl-specific-atr72.json'
];
const ids = [...html.matchAll(/\bid=["']([^"']+)["']/g)].map(m => m[1]);
const unique = values => [...new Set(values)];
const duplicates = ids.filter((id, i) => ids.indexOf(id) !== i);
if (duplicates.length) fail('Unique HTML IDs', unique(duplicates).join(', ')); else pass('Unique HTML IDs', ids.length + ' IDs');
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)];
for (let i=0;i<scripts.length;i++) {
  try { new vm.Script(scripts[i][1], { filename: 'index.html:inline-script-' + (i+1) }); pass('JavaScript syntax ' + (i+1)); }
  catch (error) { fail('JavaScript syntax ' + (i+1), error.message); }
}
const js = scripts.map(m => m[1]).join('\n');
const refs = [
 ...[...js.matchAll(/\$\(['"]([^'"]+)['"]\)/g)].map(m=>m[1]),
 ...[...js.matchAll(/getElementById\(['"]([^'"]+)['"]\)/g)].map(m=>m[1])
];
const missingRefs = unique(refs.filter(id=>!ids.includes(id)));
if(missingRefs.length) fail('Literal DOM references',missingRefs.join(', ')); else pass('Literal DOM references',unique(refs).length+' unique references');
const anchors=[...html.matchAll(/href=["']#([^"']+)["']/g)].map(m=>m[1]);
const missingAnchors=unique(anchors.filter(id=>!ids.includes(id)));
if(missingAnchors.length)fail('Internal anchor targets',missingAnchors.join(', '));else pass('Internal anchor targets',anchors.length+' references');
const localRefs=[...html.matchAll(/(?:fetch\(\s*['"]|(?:src|href)=["'])([^"'?#]+(?:\.json|\.webp|\.png|\.svg|\.jpg|\.jpeg|\.woff2?))/g)].map(m=>m[1]);
const missingFiles=unique(localRefs.filter(file=>!fs.existsSync(path.join(root,file))));
if(missingFiles.length)fail('Local asset references',missingFiles.join(', '));else pass('Local asset references',unique(localRefs).length+' unique files');

let total=0,cpl=0,atpl=0;
const crossBankStems=new Map(),repeatedExplanationBanks=[];
for(const file of banks){
 const full=path.join(root,file);
 if(!fs.existsSync(full)){fail('Question bank '+file,'File missing');continue;}
 let bank;try{bank=JSON.parse(fs.readFileSync(full,'utf8'));}catch(e){fail('Question bank '+file,'Invalid JSON: '+e.message);continue;}
 const qs=bank.questions;
 if(!Array.isArray(qs)||!qs.length){fail('Question bank '+file,'questions must be a non-empty array');continue;}
 total+=qs.length;if(file.startsWith('cpl-'))cpl+=qs.length;else atpl+=qs.length;
 const problems=[],seen=new Set(),qids=new Set(qs.map(q=>q.id)),sectionIds=new Set(),coveredIds=new Map(),stems=new Map(),explanations=new Map(),answerCounts={A:0,B:0,C:0,D:0};
 const normalize=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 for(let i=0;i<qs.length;i++){
  const q=qs[i],label='Q'+(q.id??i+1),stem=normalize(q.question);
  if(!Number.isInteger(q.id)||seen.has(q.id))problems.push(label+': missing/duplicate ID');seen.add(q.id);
  if(q.id!==i+1)problems.push(label+': ID sequence gap');
  if(typeof q.question!=='string'||!q.question.trim())problems.push(label+': empty question');
  if(stem){if(stems.has(stem))problems.push(label+': duplicate question stem with Q'+stems.get(stem));else stems.set(stem,q.id);const matches=crossBankStems.get(stem)||[];matches.push(file+':Q'+q.id);crossBankStems.set(stem,matches);}
  const explanation=normalize(q.explanation);if(explanation){const ids=explanations.get(explanation)||[];ids.push(q.id);explanations.set(explanation,ids);}
  if(!Array.isArray(q.options)||q.options.length!==4)problems.push(label+': not four options');
  else{const vals=q.options.map(o=>o&&o.value);if(new Set(vals).size!==4)problems.push(label+': duplicate option keys');if(!['A','B','C','D'].every(key=>vals.includes(key)))problems.push(label+': option keys must be A/B/C/D');if(!vals.includes(q.answer))problems.push(label+': invalid answer key');if(q.options.some(o=>!o||typeof o.label!=='string'||!o.label.trim()))problems.push(label+': empty option label');}
  if(answerCounts[q.answer]!==undefined)answerCounts[q.answer]++;
  if(typeof q.explanation!=='string'||!q.explanation.trim())problems.push(label+': empty explanation');
  if(!Number.isInteger(q.section))problems.push(label+': invalid section ID');
 }
 if(!Array.isArray(bank.sections)||!bank.sections.length)problems.push('No sections');
 else{
  for(const sec of bank.sections){
   if(!Number.isInteger(sec.id)||sectionIds.has(sec.id))problems.push('Section '+sec.id+': missing/duplicate section ID');
   sectionIds.add(sec.id);
   if(!Number.isInteger(sec.start)||!Number.isInteger(sec.end)||sec.end<sec.start){problems.push('Section '+sec.id+': invalid range');continue;}
   const actual=qs.filter(q=>q.section===sec.id);
   if(actual.length!==sec.end-sec.start+1)problems.push('Section '+sec.id+': range/count mismatch');
   for(let id=sec.start;id<=sec.end;id++){
    if(coveredIds.has(id))problems.push('Section ranges overlap at Q'+id+' (sections '+coveredIds.get(id)+' and '+sec.id+')');
    else coveredIds.set(id,sec.id);
    if(!qids.has(id))problems.push('Section '+sec.id+': missing Q'+id);
   }
  }
  for(const q of qs)if(!bank.sections.some(sec=>sec.id===q.section))problems.push('Q'+q.id+': unknown section');
  for(const q of qs)if(!coveredIds.has(q.id))problems.push('Q'+q.id+': not covered by a section range');
 }
 const answerValues=Object.values(answerCounts);
 if(Math.max(...answerValues)-Math.min(...answerValues)>2)problems.push('Answer positions are materially imbalanced: '+JSON.stringify(answerCounts));
 if(problems.length)fail('Question bank '+file,problems.length+' issue(s): '+problems.slice(0,10).join('; '));
 else pass('Question bank '+file,qs.length+' questions / '+bank.sections.length+' sections');
 const repeated=[...explanations.values()].filter(ids=>ids.length>1).reduce((count,ids)=>count+ids.length,0);
 if(repeated>0)repeatedExplanationBanks.push(file+': '+repeated+' questions reuse identical explanation text');
}
if(cpl!==600)fail('CPL total','Expected 600, found '+cpl);else pass('CPL total',String(cpl));
if(atpl!==1550)fail('ATPL total','Expected 1550, found '+atpl);else pass('ATPL total',String(atpl));
if(total!==2150)fail('Overall total','Expected 2150, found '+total);else pass('Overall total',String(total));
const crossBankDuplicates=[...crossBankStems].filter(([,matches])=>matches.length>1);
if(crossBankDuplicates.length)console.warn('REVIEW Cross-bank question-stem overlap ('+crossBankDuplicates.length+' groups): '+crossBankDuplicates.map(([stem,matches])=>stem+' ['+matches.join(', ')+']').join(' | '));
if(repeatedExplanationBanks.length)console.warn('REVIEW Repeated explanations: '+repeatedExplanationBanks.join(' | '));
try{
 const readme=fs.readFileSync(path.join(root,'README.md'),'utf8');
 const missingFromReadme=banks.filter(file=>!readme.includes('`'+file+'`'));
 if(missingFromReadme.length)fail('README bank inventory',missingFromReadme.join(', '));else pass('README bank inventory',banks.length+' question-bank files documented');
}catch(error){fail('README bank inventory',error.message);}

try{
 const index=JSON.parse(fs.readFileSync(path.join(root,'atpl-question-bank-index.json'),'utf8'));
 for(const subject of index.subjects||[]){
  if(!fs.existsSync(path.join(root,subject.file)))fail('ATPL index file',subject.label+': '+subject.file+' missing');
  else{const b=JSON.parse(fs.readFileSync(path.join(root,subject.file),'utf8'));if(b.questions.length!==subject.completed||subject.completed!==subject.target)fail('ATPL index count',subject.label+' mismatch');}
 }
 if(index.subjects?.length!==10)fail('ATPL subject index','Expected 10, found '+index.subjects?.length);else pass('ATPL subject index','10 files and counts linked');
}catch(e){fail('ATPL subject index',e.message);}
try{
 const patch=JSON.parse(fs.readFileSync(path.join(root,'patch-notes.json'),'utf8'));
 const version=(js.match(/const CURRENT_VERSION=['"]([^'"]+)['"]/)||[])[1];
 if(patch.version!==version)fail('Release version sync','HTML '+version+', notes '+patch.version);else pass('Release version sync',version);
 if(!Array.isArray(patch.notes)||patch.notes.length>15)fail('Patch-note count','Expected <= 15, found '+patch.notes?.length);else pass('Patch-note count',patch.notes.length+' major entries');
}catch(e){fail('Patch notes JSON',e.message);}
for(const [name,needle] of [
 ['Welcome gate','id="welcomeGate"'],['Terms acceptance','id="welcomeTermsAccepted"'],['Versioned Terms acceptance','skyleadTermsAcceptedVersion'],['Hidden welcome-screen navigation','body:has(#welcomeGate:not([hidden])) .sl-menu-open'],['Launch hub','id="launchHub"'],
 ['Question Banks destination','id="openQuestionBanks"'],['Resources destination','id="openResources"'],
 ['Reduced motion','prefers-reduced-motion:reduce'],
 ['Performance and quality controls','data-experience-toggle'],['Persistent experience preference','skyleadExperienceMode'],['Performance rendering profile','data-performance-mode="performance"'],
 ['Utility drawer','id="slUtilitiesDrawer"'],['Central settings dialog','id="slSettingsOverlay"'],['Utility drawer keyboard close','e.key==="Escape"'],['Exam history in utility drawer','data-utility-action="history"']
]){if(html.includes(needle))pass(name);else fail(name,'Required marker missing');}
const resourceCards=[...html.matchAll(/class="resource-card" href="https:\/\/drive\.google\.com\/drive\/folders\/([^"]+)"/g)];
if(resourceCards.length!==6)fail('CPL resource folders','Expected 6, found '+resourceCards.length);
else if(new Set(resourceCards.map(m=>m[1])).size!==6)fail('CPL resource folders','Folder IDs duplicated');
else pass('CPL resource folders','Six unique subject folders');

const routePage=path.join(root,'question-banks','index.html');
if(fs.existsSync(routePage)&&/__skylead_route=question-banks/.test(fs.readFileSync(routePage,'utf8')))pass('Direct Question Banks route fallback','GitHub Pages folder entry redirects into the app router');else fail('Direct Question Banks route fallback','question-banks/index.html route entry missing');
if(/window\.addEventListener\('popstate'/.test(html)&&/history\.pushState\(\{skyleadRoute:route\}/.test(html))pass('Browser history navigation','Question Banks and launch hub use History API');else fail('Browser history navigation','History API routing markers missing');
const codeChecks=[
 ['Safe storage fallback',/const skyleadStorage=\(\(\)=>/],
 ['Resume does not overwrite saved state',/\$\('resume'\)\.onclick=\(\)=>begin\(true\);/],
 ['Lazy question-bank initialization',/function ensureAppInitialized\(\)/],
 ['Lazy initialization is not called during boot',/initAtplChoices\(\);\s*\/\* Resources/],
 ['Race-safe bank loading',/let bankLoadRequest=0/],
 ['HTTP and JSON bank validation',/if\(!response\.ok\)throw new Error\('HTTP '\+response\.status\)/],
 ['Bank load recovery message',/question bank could not be loaded[\s\S]{0,100}retry/],
 ['Performance-mode transition bypass',/if\(performanceMode\)\{if\(typeof onCovered==='function'\)onCovered\(\)/],
 ['Performance-mode welcome unlock',/const reduced=\(window\.matchMedia[\s\S]{0,180}if\(reduced\)\{unlock\(\);return;\}/],
 ['Daily launch checks bank load',/const loaded=await loadBank\(\);if\(!loaded\)return;/],
 ['History import de-duplicates backup IDs',/seenBackupIds=new Set\(\)/],
 ['History import validates nested question data',/isValidMissedQuestion=/],
 ['Daily bank reuses selected CPL bank',/if\(currentSubject==='navigation'&&currentBank\)dailyBanks\.navigation=currentBank/],
 ['ATPL skips CPL daily-bank loading',/if\(document\.documentElement\.dataset\.level==='atpl'\)\{clearInterval\(dailyTimer\);return;\}/],
 ['Stale bank requests are aborted',/bankLoadController\.abort\(\)/],
 ['Correct achievement pass threshold',/const qualified=total>=20&&c\/total>=\.7/],
 ['Dialog keyboard focus management',/focusableSelector=/],
 ['Modal container focus wrap',/activeIndex=focusable\.indexOf\(document\.activeElement\)/],
 ['Question navigation built once per attempt',/if\(nav\.children\.length!==items\.length\)/],
 ['Linear-time question HUD',/let answered=0,correct=0,attempted=0;for\(const question of items\)/],
];
for(const [name,pattern] of codeChecks){if(pattern.test(html))pass(name);else fail(name,'Expected implementation marker missing');}
if(/\b(?:TODO|FIXME|HACK|XXX|TEMP)\b/i.test(html))fail('No unfinished development markers','TODO/FIXME marker remains');else pass('No unfinished development markers','No TODO/FIXME markers');
const htmlButtons=[...html.matchAll(/<button\b([^>]*)>/gi)];
const buttonsWithoutType=htmlButtons.filter(match=>!/\btype\s*=/.test(match[1]));
if(buttonsWithoutType.length)fail('Explicit button types',buttonsWithoutType.length+' button(s) omit type');else pass('Explicit button types',htmlButtons.length+' buttons have a declared type');
const images=[...html.matchAll(/<img\b([^>]*)>/gi)];
const imagesWithoutAlt=images.filter(match=>!/\balt\s*=/.test(match[1]));
if(imagesWithoutAlt.length)fail('Image alternatives',imagesWithoutAlt.length+' image(s) omit alt text');else pass('Image alternatives',images.length+' image(s) have alt text');
if(/\.innerHTML\s*=/.test(html))fail('Safe DOM rendering','Direct innerHTML assignments remain');else pass('Safe DOM rendering','Dynamic panels use DOM nodes');
if(/\bconsole\.(?:log|debug|warn|error)\s*\(/.test(html))fail('Production console cleanup','Console calls remain in the page');else pass('Production console cleanup','No console calls');
if(/\b(?:eval|document\.write)\s*\(|new Function\s*\(/.test(html))fail('Dynamic code execution','Unsafe dynamic execution API found');else pass('Dynamic code execution','No eval, Function constructor or document.write');
if(/<a\b(?=[^>]*\btarget\s*=\s*["']_blank["'])(?![^>]*\brel\s*=\s*["'][^"']*noopener)[^>]*>/i.test(html))fail('External link isolation','target=_blank without rel=noopener');else pass('External link isolation','New-tab links are isolated');if(errors.length){console.error('\n'+errors.length+' FAILED CHECK(S)');for(const e of errors)console.error('FAIL',e.name,e.detail);process.exitCode=1;}
else console.log('\nALL STATIC QA CHECKS PASSED');
