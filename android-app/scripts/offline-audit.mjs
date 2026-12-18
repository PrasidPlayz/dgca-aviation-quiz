import fs from 'node:fs';
import path from 'node:path';
const root = path.resolve('android-app/app/src/main/assets/site');
const banks = [
'cpl-general-navigation-question-bank.json','cpl-aviation-meteorology-question-bank.json','cpl-technical-general-question-bank.json',
'atpl-air-navigation-question-bank.json','atpl-aviation-meteorology-question-bank.json','atpl-air-regulations-question-bank.json',
'atpl-radio-aids-and-instruments-question-bank.json','atpl-aircraft-and-engines-question-bank.json','atpl-technical-performance-question-bank.json',
'atpl-rtr-a-question-bank.json','atpl-specific-a320.json','atpl-specific-b737.json','atpl-specific-atr72.json'
];
const failures=[]; let total=0;
for(const file of banks){
 const full=path.join(root,file);
 if(!fs.existsSync(full)){failures.push(file+': missing');continue;}
 let bank;try{bank=JSON.parse(fs.readFileSync(full,'utf8'));}catch(e){failures.push(file+': invalid JSON '+e.message);continue;}
 if(!Array.isArray(bank.questions)||!bank.questions.length){failures.push(file+': empty questions');continue;}
 total+=bank.questions.length;
 bank.questions.forEach((q,i)=>{
  if(q.id!==i+1)failures.push(file+': non-sequential ID at '+(i+1));
  if(typeof q.question!=='string'||!q.question.trim())failures.push(file+': empty question '+q.id);
  if(!Array.isArray(q.options)||q.options.length!==4)failures.push(file+': invalid options '+q.id);
  else if(!q.options.some(o=>o.value===q.answer))failures.push(file+': invalid answer '+q.id);
  if(typeof q.explanation!=='string'||!q.explanation.trim())failures.push(file+': missing explanation '+q.id);
 });
}
if(total!==2150)failures.push('expected 2,150 questions, found '+total);
for(const f of ['index.html','patch-notes.json','atpl-question-bank-index.json'])if(!fs.existsSync(path.join(root,f)))failures.push(f+': missing');
for(const f of ['a320-tech-art.webp','atr72-tech-art.webp','b737-tech-art.webp'])if(!fs.existsSync(path.join(root,'assets/aircraft',f)))failures.push(f+': missing artwork');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
if(!html.includes('Content-Security-Policy'))failures.push('app HTML is missing restrictive Content Security Policy');
const manifest=fs.readFileSync('android-app/app/src/main/AndroidManifest.xml','utf8');
const kotlin=fs.readFileSync('android-app/app/src/main/java/com/skylead/aviation/MainActivity.kt','utf8');
const permissions=[...manifest.matchAll(/<uses-permission android:name=\"([^\"]+)\"/g)].map(m=>m[1]);\nconst allowedPermissions=['android.permission.INTERNET'];\nif(permissions.some(p=>!allowedPermissions.includes(p)))failures.push('unexpected permission in offline baseline: '+permissions.filter(p=>!allowedPermissions.includes(p)).join(', '));\nif(permissions.filter(p=>p==='android.permission.INTERNET').length>1)failures.push('duplicate INTERNET permission');
for(const [name,needle] of [['debugging disabled','setWebContentsDebuggingEnabled(false)'],['file access disabled','allowFileAccess = false'],['content access disabled','allowContentAccess = false'],['universal file access disabled','allowUniversalAccessFromFileURLs = false'],['mixed content blocked','MIXED_CONTENT_NEVER_ALLOW'],['network requests blocked','Network is disabled in this offline build']]){
 if(!kotlin.includes(needle))failures.push(name+': invariant missing');
}
if(kotlin.includes('addJavascriptInterface'))failures.push('JavaScript bridge must not be registered');
if(failures.length){console.error(failures.join('\n'));process.exit(1);}
console.log('PASS offline audit: 13 banks, '+total+' questions, all local assets present.');
console.log('PASS security audit: only native INTERNET permission; WebView remains local-only and has no storage/device permissions.');
