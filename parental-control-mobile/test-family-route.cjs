const fs=require('fs'),ts=require('typescript'),assert=require('node:assert/strict');
const disk=new Map(), channels=new Set();
const storage={getItem:async k=>disk.get(k),setItem:async(k,v)=>disk.set(k,v)};
const server={auth:{getSession:async()=>({data:{session:{user:{id:'owner'}}}})},from(){return this},select(){return this},eq(){return this},maybeSingle:async()=>({data:{id:'test'}}),
 channel(name){
 const channel={name,handlers:{},on(_,filter,fn){this.handlers[filter.event]=fn;return this},subscribe(fn){channels.add(this);fn('SUBSCRIBED');return this},
 async send({event,payload}){for(const c of channels)if(c!==this && c.name===name)c.handlers[event]?.({payload});return 'ok'}};
 return channel;
 },removeChannel:c=>channels.delete(c)};
const mocks={'react':{},'@react-native-async-storage/async-storage':storage,'expo-crypto':{getRandomBytesAsync:require('crypto').randomBytes},'../config/supabase':{supabase:server}};
function load(file){
 const api={};const src=fs.readFileSync('src/services/'+file+'.ts','utf8');
 new Function('exports','require',ts.transpile(src,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}))(api,k=>mocks[k]||require(k));return api;
}
const signal=mocks['./appNotices']=load('appNotices');
const t=Date.now();
const sample=signal.notices([{pkg:'com.whatsapp',at:t,title:'private'},{pkg:'com.facebook.katana',at:t},{pkg:'unknown',at:t},{pkg:'com.twitter.android',at:t-91000}],t);
assert.deepEqual(signal.match(sample,['com.whatsapp'],t-1),[{pkg:'com.whatsapp',at:t}]);
assert.equal(signal.match(sample,[],t-1).length,0);
assert.equal(signal.match(sample,['com.whatsapp'],t).length,0);
assert.equal(sample.length,2);
console.log('OK selected apps, no message content, unknown and stale rejected');
mocks['./usageValues']=load('usageValues');
const {validUsage,warning,limitValue}=mocks['./usageValues'];
assert.equal(limitValue('0'),0);
assert.equal(limitValue('1440'),1440);
for(const bad of ['-1','','1441','12.5','NaN'])assert.equal(limitValue(bad),null);
assert(!validUsage({minutes:-1,end:1234,limit:0},1000));
assert(!validUsage({minutes:25,end:1000,limit:0},1000));
assert(!warning(120,0));assert(!warning(49,60));assert(warning(50,60));assert(warning(60,60));
console.log('OK limits, midnight, warnings');
const r=mocks['./familyRoute']=load('familyRoute'),api=load('familyLink');
async function run(qr){
 const id=qr?'paired':'previous';
 if(qr)await api.acceptProvision(id,await api.provision('owner',id));
 const pc=new api.FamilyLink(id,'parent'),phone=new api.FamilyLink(id,'phone');
 try{
 await pc.start();await phone.start();
 await pc.channel.send({event:'hello',payload:{side:'parent',pub:require('base64-js').fromByteArray(require('tweetnacl').box.keyPair.fromSecretKey(require('base64-js').toByteArray(pc.keys.secret)).publicKey)}});
 if(!qr){
 assert(!phone.state.ready);assert(pc.state.code);assert.equal(pc.state.code,phone.state.code);
 await phone.approve(phone.state.code);await pc.approve(pc.state.code);
 }
 assert(pc.state.ready && phone.state.ready);
 const p={latitude:4.125,longitude:-73.62,timestamp:Date.now(),accuracy:5};
 const usage={minutes:58,limit:60,end:Date.now()+3600000};
 await phone.send({permissions:{notifications:true,location:false,notices:true,usage:'unknown',extra:true},notices:sample,usage,point:p,sharing:true,network:'WIFI',ssid:'Demo wifi'});
 assert.deepEqual(pc.state.reading.permissions,{notifications:true,location:false,notices:true});assert.deepEqual(pc.state.reading.usage,usage);assert.deepEqual(pc.state.reading.notices,sample);
 assert.deepEqual(pc.state.reading.point,p);assert.equal(pc.state.reading.ssid,'Demo wifi');
 await new Promise(resolve=>setTimeout(resolve,5));
 await phone.send({usage:{...usage,end:Date.now()-1},network:'CELLULAR',sharing:false,point:null});
 assert.equal(pc.state.reading.permissions,undefined);assert.equal(pc.state.reading.usage,undefined);
 assert.equal(pc.state.reading.network,'CELLULAR');assert.equal(pc.state.reading.ssid,undefined);assert.equal(pc.state.reading.point,null);
 assert.equal(new URL(r.directions(p)).searchParams.get('destination'),'4.125,-73.62');
 assert.equal(new URL(r.directions(p,true)).searchParams.get('ll'),'4.125,-73.62');
 assert.throws(()=>r.directions({...p,timestamp:0}));
 console.log('OK:',id,'authorization, Wi-Fi, cellular, stop, Maps, Waze, stale');
 } finally{pc.close();phone.close()}
}
(async()=>{assert.equal(api.cleanSSID('<unknown ssid>'),undefined);await run(true);await run(false)})().catch(e=>{console.error(e);process.exitCode=1});