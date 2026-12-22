const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');
function load(name, mocks = {}) {
  const source = readFileSync('src/services/' + name + '.ts', 'utf8');
  const code = ts.transpile(source, {module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022});
  const exports = {};
  new Function('exports','require',code)(exports, id => mocks[id] || {});
  return exports;
}
const { percentage, batteryAlertTitle, batteryAlerts, chargeLabel } = load('battery');
assert.deepEqual([-1,0,.029,.2,.815,1,2,NaN].map(percentage),[null,0,3,20,82,100,null,null]);
assert.deepEqual(['charging','unplugged','full','paused','unknown',undefined].map(chargeLabel),
  ['Cargando','','Carga completa','Carga pausada','Estado no disponible','Esperando lectura']);
console.log('OK charging, unplugged, full, paused, unknown, no event');
assert.match(batteryAlertTitle(20), /baja/);
assert.match(batteryAlertTitle(4), /baja/);
assert.match(batteryAlertTitle(3), /crítica/);
assert.match(batteryAlertTitle(0), /crítica/);
const alert = batteryAlerts();
assert.deepEqual([50,2,2,4,3].map(n => alert('jump', n)), [false,true,false,false,true]);
assert.deepEqual([21,20,18,null,3,2,0,80,20].map(n=>alert('one', n)),[false,true,false,false,true,false,false,false,true]);
assert.equal(alert('two', 2),true);
const platform = {OS:'web'};
let handler;
const events = [];
const {notificationService: service} = load('notificationService',{
  'react-native': {Platform:platform,AppState:{currentState:'active'}},
  'expo-notifications': {setNotificationHandler(h){handler=h},getPermissionsAsync:async()=>({granted:true}),
    scheduleNotificationAsync:async n=>events.push(n)}
});
global.window = {alert: msg=>events.push(msg)};
global.Notification = class {
  static permission = 'granted';
  constructor(title, options) { events.push([title,options.body]); }
};
(async()=>{
  await service.sendLocalAlert('SOS','Test');
  assert.deepEqual(events.pop(),['SOS','Test']);
  Notification.permission='denied';
  await service.sendLocalAlert('SOS','Test');
  assert.equal(events.pop(),'SOS\nTest');
  platform.OS='android';
  const calls = [];
  const storage = new Map();
  let failRegistration = true;
  const remote = load('notificationService', {
    'react-native': {Platform:platform},
    'expo-device': {isDevice:true},
    'expo-constants': {__esModule:true,default:{easConfig:{projectId:'test-project'}}},
    'expo-notifications': {
      setNotificationHandler(){},
      AndroidImportance:{HIGH:4},
      setNotificationChannelAsync:async id=>({id}),
      getPermissionsAsync:async()=>({status:'granted'}),
      getDevicePushTokenAsync:async()=>({data:'native'}),
      getExpoPushTokenAsync:async({projectId})=>{
        assert.equal(projectId,'test-project');
        return {data:'ExpoPushToken[test]'};
      }
    },
    '@react-native-async-storage/async-storage':{__esModule:true,default:{
      setItem:async(k,v)=>storage.set(k,v), removeItem:async k=>storage.delete(k)
    }},
    '../config/supabase':{supabase:{rpc:async(name,args)=>{
      calls.push(name);
      assert.equal(args.token,'ExpoPushToken[test]');
      return {error:failRegistration ? Error('offline') : null};
    }}}
  }).notificationService;
  assert.match(await remote.enableParentAlerts(),/Solo avisos locales/);
  assert.equal(storage.size,0);
  failRegistration=false;
  assert.match(await remote.enableParentAlerts(),/Equipo registrado/);
  assert.equal(storage.get('kibbo.push'),'ExpoPushToken[test]');
  await remote.unregister();
  assert.equal(storage.size,0);
  assert.deepEqual(calls,['kibbo_register_push','kibbo_register_push','kibbo_unregister_push']);
  console.log('OK: remote registration, retry and logout (mocks)');
  const pause = await handler.handleNotification({request:{content:{data:{kibboRemote:true,category:'pause'}}}});
  assert.equal(pause.shouldShowBanner,true);
  assert.equal(pause.shouldPlaySound,true);
  await service.sendLocalAlert('SOS','Test');
  const result = events.pop();
  assert.equal(result.trigger.channelId,'parental-alerts');
  assert.equal(result.content.sound,true);
  console.log('OK: battery, thresholds, independent devices, web, fallback, Android scheduling (mocks)');
})().catch(e=>{console.error(e);process.exitCode=1});
