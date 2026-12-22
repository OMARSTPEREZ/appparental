const ts = require('typescript');
const fs = require('fs');
const assert = require('node:assert/strict');
const api = {};
new Function('exports', ts.transpile(fs.readFileSync('src/services/connection.ts','utf8'), {
  module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
}))(api);
const start = Date.UTC(2026,11,21,15,30);
const info = {lastSeen:new Date(start).toISOString(), network:'WIFI'};
const read = (extra, age=0) => api.connection({...info,...extra},start+age);
assert.equal(read({},179999).label,'En línea');
assert.equal(read({screenOff:true}).label,'Inactivo');
assert.equal(read({screenOff:null,background:true}).label,'En línea');
assert.equal(read({background:true}).detail,'Kibbo en segundo plano');
assert.equal(read({screenOff:true},180000).label,'Sin conexión');
assert.equal(read({},180000).last, read({}).last);
assert.equal(read({}).network,'Wi-Fi');
assert.equal(read({network:'CELLULAR'}).network,'Datos móviles');
assert.equal(read({network:'UNKNOWN'}).network,'No disponible');
assert.equal(read({network:undefined}).network,'Esperando lectura');
assert.equal(api.connection({},start).last,'Sin registros');
console.log('OK: 10 connection checks');
