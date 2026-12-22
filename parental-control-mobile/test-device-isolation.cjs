const ts=require('typescript'),assert=require('node:assert/strict'),channels={},api={}
const supabase={channel(name){const handlers=channels[name]={};return {on(_,o,f){handlers[o.event]=f;return this},subscribe(){return this}}}}
new Function('exports','require',ts.transpile(require('fs').readFileSync('src/services/realtimeService.ts','utf8'),{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}))(api,()=>({supabase}))
const counts={A:0,B:0},off={}
for(const id of ['A','B']) off[id]=['Commands','Location','StatusUpdates','NotificationLogs','SosAlerts'].map(k=>api.realtimeService['subscribeTo'+k](id,()=>counts[id]++))
function emit(channel,id){const events=Object.values(channels['kiboo_control_'+channel]);assert.equal(events.length,5);events.forEach(f=>f({payload:{targetChildId:id,childId:id}}))}
emit('B','B');emit('A','B');assert.deepEqual(counts,{A:0,B:5})
off.B.forEach(f=>f());emit('B','B');emit('A','A');assert.deepEqual(counts,{A:5,B:5})
console.log('OK two devices, 5 event types, mismatched channel, unsubscribe')