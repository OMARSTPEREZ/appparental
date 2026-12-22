const ts=require('typescript'),fs=require('fs'),assert=require('node:assert/strict');
const js=ts.transpile(fs.readFileSync('src/services/pairing.ts','utf8'),{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS});
const api={}; let saved=[],used=false,hang=false,aborted=false;
const qr={parent_id:'p',child_id:'c'};
const db={from(){return this},update(v){assert.deepEqual(v,{pairing_token:null,name:"Mi teléfono"});this.writing=true;return this},eq(k,v){assert.equal(v,({id:'c',parent_id:'p',pairing_token:qr.token})[k]);return this},select(){return this},abortSignal(s){s.onabort=()=>aborted=true;return this},maybeSingle(){if(hang)return new Promise(()=>{});if(used)return {data:null};if(this.writing)used=true;return {data:{id:'c'}}}};
new Function('exports','require','setTimeout',js)(api,()=>({getRandomBytes:require('crypto').randomBytes,randomUUID:require('crypto').randomUUID,pairingClient:db,storageService:{savePairing:(id,name)=>saved.push([id,name])}}),(fn,ms)=>{assert.equal(ms,15000);return setTimeout(fn,15)});
(async()=>{
const now=Date.now;let clock=now();Date.now=()=>clock;
qr.token=api.newPairingToken();
const codes=new Set();
for(let i=0;i<1000;i++){
const token=api.newPairingToken(qr.token);
assert.match(token.split('_')[2],/^[0-9]{8}$/);
assert.notEqual(token.split('_')[2],qr.token.split('_')[2]);
codes.add(token);
}
assert.equal(codes.size,1000);
assert.equal(api.remainingMs(qr.token),60000);
clock+=59999;
assert.equal(api.remainingMs(qr.token),1);
clock++;
assert.equal(api.remainingMs(qr.token),0);
await assert.rejects(api.pairPhone(JSON.stringify(qr),"  Mi teléfono  "),/EXPIRED/);
Date.now=now;
qr.token=api.newPairingToken(qr.token);
console.log('OK 1000 unique QR, eight digits, 59.999s and 60s');

await assert.rejects(api.pairPhone('bad'),/INVALID/);
await assert.rejects(api.pairPhone(JSON.stringify({...qr,token:'KIBBO_1_'+require('crypto').randomUUID()})),/INVALID/);
assert.equal(api.checkPairing(JSON.stringify(qr)),qr.token);
assert.equal(used,false);assert.equal(saved.length,0);
await assert.rejects(api.pairPhone(JSON.stringify(qr),'    '),/NAME/);
await assert.rejects(api.pairPhone(JSON.stringify(qr),'x'.repeat(41)),/NAME/);
assert.equal(used,false);
console.log('OK scan without consuming, blank and long names rejected');
await api.pairPhone(JSON.stringify(qr),"  Mi teléfono  ");
await assert.rejects(api.pairPhone(JSON.stringify(qr),"  Mi teléfono  "),/INVALID/);
hang=true;
await assert.rejects(api.pairPhone(JSON.stringify(qr),"  Mi teléfono  "),/TIMEOUT/);
assert.ok(aborted);assert.deepEqual(saved,[["c","Mi teléfono"]]);console.log('OK invalid, expired, success, reuse, timeout and abort');

hang=false;used=false;db.writing=false;
const code='00123456';
qr.token=api.newPairingToken().replace(/_[0-9]{8}_/,'_'+code+'_');
let matches=0, current=qr.token;
Object.assign(db,{
 like(key,value){assert.equal(key,'pairing_token');assert.equal(value,'K3_*_'+code+'_*');this.lookup=true;return this},
 gte(){return this},lt(){return this},limit(n){assert.equal(n,2);return this},
 abortSignal(){if(!this.lookup)return this;this.lookup=false;return {data:Array.from({length:matches},()=>({id:'c',parent_id:'p',pairing_token:current}))}}
});
const submit=()=>api.pairPhone(code,'Mi teléfono',true);
await assert.rejects(api.pairPhone('0012','test',true),/INVALID/);
await assert.rejects(submit(),/INVALID/);
matches=2;await assert.rejects(submit(),/INVALID/);
matches=1;current=qr.token.replace(/_[0-9]{13}_/,'_'+(Date.now()-61000)+'_');
await assert.rejects(submit(),/EXPIRED/);
assert.equal(saved.length,1);
current=qr.token;
await submit();assert.equal(saved.length,2);
await assert.rejects(submit(),/INVALID/);
await assert.rejects(submit(),/LIMIT/);
console.log('OK manual: leading zeroes, length, unknown, ambiguous, expired, named, reused, limit');
})().catch(e=>{console.error(e);process.exitCode=1});
