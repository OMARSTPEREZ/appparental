const fs=require('node:fs'),path=require('node:path')
const id=require('./app.json').expo.android.package
function validate(doc){
  if(doc.private_key || doc.type==='service_account')throw Error('Se requiere la configuración de Android. Nunca uses la clave del servidor en la APK.')
  const app=doc.client?.find(x=>x.client_info?.android_client_info?.package_name===id)
  const project=doc.project_info
  if(!project?.project_id || !/^\d+$/.test(project.project_number) ||
    !app?.client_info?.mobilesdk_app_id?.startsWith('1:'+project.project_number+':android:') ||
    !app.api_key?.some(k=>k.current_key))throw Error('Configuración de Firebase incompatible con '+id)
  return project.project_id
}
module.exports={validate}
if(require.main===module){
  const file=process.argv[2]||'google-services.json'
  const data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''))
  const project=validate(data)
  const targets=['google-services.json','android/app/google-services.json']
  for(const name of targets){
    if(fs.existsSync(name) && validate(JSON.parse(fs.readFileSync(name,'utf8')))!==project)throw Error('El proyecto configurado es diferente.')
  }
  for(const name of targets)if(path.resolve(name)!==path.resolve(file))fs.writeFileSync(name,JSON.stringify(data,null,2)+'\n')
  console.log('Firebase Android configurado para',id,project)
}