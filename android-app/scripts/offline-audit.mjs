import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
const root = path.resolve('android-app/app/src/main/assets/site');
const banks = [
'cpl-general-navigation-question-bank.json','cpl-aviation-meteorology-question-bank.json','cpl-technical-general-question-bank.json',
'atpl-air-navigation-question-bank.json','atpl-aviation-meteorology-question-bank.json','atpl-air-regulations-question-bank.json',
'atpl-radio-aids-and-instruments-question-bank.json','atpl-aircraft-and-engines-question-bank.json','atpl-technical-performance-question-bank.json',
'atpl-rtr-a-question-bank.json','atpl-specific-a320.json','atpl-specific-b737.json','atpl-specific-atr72.json'
];

const trustedPublicKeyDer = Buffer.from(
  'MCowBQYDK2VwAyEAxkg3CfVlJ0J+BMxSFPWecKfw0w8fu33Bwwyq03UAIQY=',
  'base64'
);
const trustedPublicKey = crypto.createPublicKey({
  key: trustedPublicKeyDer, format: 'der', type: 'spki'
});
const manifestPath = path.join(root, 'content-manifest.json');

function signContentManifest() {
  const keyPath = process.env.SKYLEAD_CONTENT_SIGNING_KEY_FILE;
  if (!keyPath || !fs.existsSync(keyPath)) {
    throw new Error('Set SKYLEAD_CONTENT_SIGNING_KEY_FILE to your offline Ed25519 private-key PEM path.');
  }
  const resolvedKeyPath = path.resolve(keyPath);
  const relativeKeyPath = path.relative(process.cwd(), resolvedKeyPath);
  if (!relativeKeyPath.startsWith('..') && !path.isAbsolute(relativeKeyPath)) {
    throw new Error('Keep the private signing key outside the repository directory.');
  }
  const privateKey = crypto.createPrivateKey(fs.readFileSync(resolvedKeyPath));
  let previous = null;
  if (fs.existsSync(manifestPath)) {
    const oldEnvelope = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const oldPayloadBytes = Buffer.from(oldEnvelope.payload, 'base64url');
    const oldSignature = Buffer.from(oldEnvelope.signature, 'base64url');
    if (oldEnvelope.keyId !== 'skylead-content-2026' ||
        !crypto.verify(null, oldPayloadBytes, trustedPublicKey, oldSignature)) {
      throw new Error('Existing content manifest signature is invalid; refusing to build on it.');
    }
    previous = JSON.parse(oldPayloadBytes.toString('utf8'));
  }
  const branch = process.env.SKYLEAD_CONTENT_BRANCH || 'android/security-first-prototype';
  const now = Math.floor(Date.now() / 1000);
  const assets = banks.map(file => {
    const raw = fs.readFileSync(path.join(root, file));
    const hash = crypto.createHash('sha256').update(raw).digest('hex');
    const id = file.slice(0, -5);
    const old = previous?.assets?.find(asset => asset.id === id);
    return {
      id,
      version: old ? old.version + (old.sha256 === hash ? 0 : 1) : 1,
      sizeBytes: raw.length,
      sha256: hash,
      mimeType: 'application/json'
    };
  });
  const payload = {
    schemaVersion: 1,
    contentVersion: previous ? previous.contentVersion + 1 : 1,
    issuedAt: now,
    expiresAt: now + 365 * 24 * 60 * 60,
    assets
  };
  const payloadBytes = Buffer.from(JSON.stringify(payload), 'utf8');
  const signature = crypto.sign(null, payloadBytes, privateKey);
  const envelope = {
    keyId: 'skylead-content-2026',
    payload: payloadBytes.toString('base64url'),
    signature: signature.toString('base64url')
  };
  fs.writeFileSync(manifestPath, JSON.stringify(envelope, null, 2) + '\n');
  console.log('Signed content manifest v' + payload.contentVersion + ' with ' + assets.length + ' question banks.');
}

if (process.argv.includes('--sign-content-manifest')) signContentManifest();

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
  else {
   const values=q.options.map(o=>o.value);
   if(values.some(v=>typeof v!=='string'||!v.trim())||new Set(values).size!==4)failures.push(file+': blank or duplicate option values '+q.id);
   if(q.options.some(o=>typeof o.label!=='string'||!o.label.trim()))failures.push(file+': blank option label '+q.id);
   if(!values.includes(q.answer))failures.push(file+': invalid answer '+q.id);
  }
  if(typeof q.explanation!=='string'||!q.explanation.trim())failures.push(file+': missing explanation '+q.id);
 });
}
if(total!==2150)failures.push('expected 2,150 questions, found '+total);
for(const f of ['index.html','patch-notes.json','atpl-question-bank-index.json'])if(!fs.existsSync(path.join(root,f)))failures.push(f+': missing');

if (!fs.existsSync(manifestPath)) {
  failures.push('signed content-manifest.json: missing');
} else {
  try {
    const envelope = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    const payloadBytes = Buffer.from(envelope.payload, 'base64url');
    const signature = Buffer.from(envelope.signature, 'base64url');
    if (envelope.keyId !== 'skylead-content-2026' ||
        !crypto.verify(null, payloadBytes, trustedPublicKey, signature)) {
      throw new Error('signature verification failed');
    }
    const payload = JSON.parse(payloadBytes.toString('utf8'));
    if (payload.schemaVersion !== 1 || !Number.isInteger(payload.contentVersion) ||
        payload.contentVersion < 1 || payload.expiresAt <= payload.issuedAt ||
        !Array.isArray(payload.assets) || payload.assets.length !== banks.length) {
      throw new Error('payload schema or bank count is invalid');
    }
    const seen = new Set();
    const digestMismatches = [];
    for (const file of banks) {
      const id = file.slice(0, -5);
      const asset = payload.assets.find(item => item.id === id);
      if (!asset || seen.has(id)) throw new Error('missing or duplicate asset ' + id);
      seen.add(id);
      const raw = fs.readFileSync(path.join(root, file));
      const hash = crypto.createHash('sha256').update(raw).digest('hex');
      if (asset.version < 1 || Object.hasOwn(asset, 'url') ||
          asset.sizeBytes !== raw.length || asset.sha256 !== hash ||
          asset.mimeType !== 'application/json') {
        digestMismatches.push(file + ': actual sizeBytes=' + raw.length +
          ', actual sha256=' + hash + '; manifest sizeBytes=' + asset.sizeBytes +
          ', manifest sha256=' + asset.sha256);
      }
    }
    if (digestMismatches.length) throw new Error(digestMismatches.join('\\n'));
  } catch (error) {
    failures.push('signed content manifest: ' + error.message);
  }
}
for(const f of ['a320-tech-art.webp','atr72-tech-art.webp','b737-tech-art.webp'])if(!fs.existsSync(path.join(root,'assets/aircraft',f)))failures.push(f+': missing artwork');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
if(!html.includes('Content-Security-Policy'))failures.push('app HTML is missing restrictive Content Security Policy');
const manifest=fs.readFileSync('android-app/app/src/main/AndroidManifest.xml','utf8');
const kotlin=fs.readFileSync('android-app/app/src/main/java/com/skylead/aviation/MainActivity.kt','utf8');
const permissions=[...manifest.matchAll(/<uses-permission android:name=\"([^\"]+)\"/g)].map(m=>m[1]);
const allowedPermissions=['android.permission.INTERNET'];
if(permissions.some(p=>!allowedPermissions.includes(p)))failures.push('unexpected permission in offline baseline: '+permissions.filter(p=>!allowedPermissions.includes(p)).join(', '));
if(permissions.filter(p=>p==='android.permission.INTERNET').length>1)failures.push('duplicate INTERNET permission');
for(const [name,needle] of [['debugging disabled','setWebContentsDebuggingEnabled(false)'],['file access disabled','allowFileAccess = false'],['content access disabled','allowContentAccess = false'],['universal file access disabled','allowUniversalAccessFromFileURLs = false'],['mixed content blocked','MIXED_CONTENT_NEVER_ALLOW'],['network requests blocked','Network is disabled in this offline build']]){
 if(!kotlin.includes(needle))failures.push(name+': invariant missing');
}
if (!kotlin.includes('webView.addJavascriptInterface(ContentUpdateBridge(), "SkyLeadUpdates")') ||
    (kotlin.match(/@JavascriptInterface/g) || []).length !== 1 ||
    !kotlin.includes('fun checkAndInstall(callbackId: String)') ||
    !kotlin.includes('SignedContentManifestVerifier.verify') ||
    !kotlin.includes('VerifiedContentInstaller(this).install')) {
  failures.push('native update bridge is missing or exceeds the single fixed secure-update operation');
}
if(failures.length){console.error(failures.join('\n'));process.exit(1);}
console.log('PASS offline audit: 13 banks, '+total+' questions, all local assets present.');
console.log('PASS security audit: only native INTERNET permission; WebView remains local-only and has no storage/device permissions.');
