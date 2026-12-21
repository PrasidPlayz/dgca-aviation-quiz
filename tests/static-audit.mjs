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
const earlyScript=scripts[0]?.[1]||'';
if(/\bstorage(?:Get|Set|Remove)\(/.test(earlyScript))fail('Early preference bootstrap','The head script must not call helpers declared later in the document');
else if(/window\.localStorage\.getItem/.test(earlyScript)&&!earlyScript.includes('catch'))fail('Early preference bootstrap','The head storage read must be protected');
else pass('Early preference bootstrap','Runs before the application without relying on later helpers');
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
for(const file of banks){
 const full=path.join(root,file);
 if(!fs.existsSync(full)){fail('Question bank '+file,'File missing');continue;}
 let bank;try{bank=JSON.parse(fs.readFileSync(full,'utf8'));}catch(e){fail('Question bank '+file,'Invalid JSON: '+e.message);continue;}
 const qs=bank.questions;
 if(!Array.isArray(qs)||!qs.length){fail('Question bank '+file,'questions must be a non-empty array');continue;}
 total+=qs.length;if(file.startsWith('cpl-'))cpl+=qs.length;else atpl+=qs.length;
 const problems=[],seen=new Set(),seenStems=new Set(),qids=new Set(qs.map(q=>q.id));
 for(let i=0;i<qs.length;i++){
  const q=qs[i],label='Q'+(q.id??i+1);
  if(!Number.isInteger(q.id)||seen.has(q.id))problems.push(label+': missing/duplicate ID');seen.add(q.id);
  if(q.id!==i+1)problems.push(label+': ID sequence gap');
  if(typeof q.question!=='string'||!q.question.trim())problems.push(label+': empty question');
  else{const stem=q.question.normalize('NFKC').toLocaleLowerCase('en').trim().replace(/\s+/g,' ');if(seenStems.has(stem))problems.push(label+': duplicate question stem');seenStems.add(stem);}
  if(!Array.isArray(q.options)||q.options.length!==4)problems.push(label+': not four options');
  else{const vals=q.options.map(o=>o.value),labels=q.options.map(o=>typeof o.label==='string'?o.label.normalize('NFKC').toLocaleLowerCase('en').trim().replace(/\s+/g,' '):'');if(new Set(vals).size!==4)problems.push(label+': duplicate option keys');if(new Set(labels).size!==4)problems.push(label+': duplicate option text');if(!vals.includes(q.answer))problems.push(label+': invalid answer key');if(q.options.some(o=>typeof o.label!=='string'||!o.label.trim()))problems.push(label+': empty option label');}
  if(typeof q.explanation!=='string'||!q.explanation.trim())problems.push(label+': empty explanation');
  if(!Number.isInteger(q.section))problems.push(label+': invalid section ID');
 }
 if(qs.length===200){const distribution=Object.fromEntries(['A','B','C','D'].map(key=>[key,qs.filter(q=>q.answer===key).length]));if(Object.values(distribution).some(count=>count!==50))problems.push('Answer-key distribution is not 50/50/50/50: '+JSON.stringify(distribution));}
 if(!Array.isArray(bank.sections)||!bank.sections.length)problems.push('No sections');
 else{
  const sectionIds=new Set();
  for(const sec of bank.sections){
   if(!Number.isInteger(sec.id)||sectionIds.has(sec.id))problems.push('Section '+sec.id+': missing or duplicate section ID');sectionIds.add(sec.id);
   if(!Number.isInteger(sec.start)||!Number.isInteger(sec.end)||sec.end<sec.start){problems.push('Section '+sec.id+': invalid range');continue;}
   const actual=qs.filter(q=>q.section===sec.id);
   if(actual.length!==sec.end-sec.start+1)problems.push('Section '+sec.id+': range/count mismatch');
   for(let id=sec.start;id<=sec.end;id++)if(!qids.has(id))problems.push('Section '+sec.id+': missing Q'+id);
  }
  for(const q of qs)if(!bank.sections.some(sec=>sec.id===q.section))problems.push('Q'+q.id+': unknown section');
 }
 if(problems.length)fail('Question bank '+file,problems.length+' issue(s): '+problems.slice(0,10).join('; '));
 else pass('Question bank '+file,qs.length+' questions / '+bank.sections.length+' sections');
}
if(cpl!==600)fail('CPL total','Expected 600, found '+cpl);else pass('CPL total',String(cpl));
if(atpl!==1550)fail('ATPL total','Expected 1550, found '+atpl);else pass('ATPL total',String(atpl));
if(total!==2150)fail('Overall total','Expected 2150, found '+total);else pass('Overall total',String(total));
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
 if(!Array.isArray(patch.notes)||patch.notes.length>20)fail('Patch-note count','Expected <= 20, found '+patch.notes?.length);else pass('Patch-note count',patch.notes.length+' major entries');
}catch(e){fail('Patch notes JSON',e.message);}
const insecureBlankLinks=[...html.matchAll(/<a\b(?=[^>]*\btarget=["']_blank["'])(?![^>]*\brel=["'][^"']*\bnoopener\b)([^>]*)>/gi)];
if(insecureBlankLinks.length)fail('External blank-link isolation',insecureBlankLinks.length+' target=_blank link(s) missing rel=noopener');
else pass('External blank-link isolation','All new-tab links use opener isolation');
if(/\b(?:TODO|FIXME|HACK|XXX)\b|\bdebugger\s*;|console\.(?:log|debug|info)\s*\(/i.test(js))fail('Development residue','Debug markers or console logging remain in application scripts');
else pass('Development residue','No TODO/FIXME/HACK markers, debugger statements or debug logging');
const unguardedStorage=[...js.matchAll(/(?<!window\.)\blocalStorage\.(?:getItem|setItem|removeItem)\(/g)];
if(unguardedStorage.length)fail('Guarded browser storage',unguardedStorage.length+' direct storage call(s) bypass the safe wrappers');
else pass('Guarded browser storage','All reads and writes use safe wrappers');
for(const [name,needle] of [
 ['Lazy question-bank initialization','window.skyleadEnsureAppReady'],['Race-safe bank loading','bankLoadRequest'],['Validated saved-attempt restore','function readSavedAttempt()'],['Incremental question navigator','function updateQuestionNavigator()'],['Throttled exam timer persistence','if(left%10===0)save()'],['Elapsed exam timer restore','Date.now()-saved.savedAt'],['Paused exam timer restore','saved.page===\'quiz\''],['Deep history import validation','Some records are invalid or duplicated. Nothing was imported.'],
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
if(errors.length){console.error('\n'+errors.length+' FAILED CHECK(S)');for(const e of errors)console.error('FAIL',e.name,e.detail);process.exitCode=1;}
else console.log('\nALL STATIC QA CHECKS PASSED');
