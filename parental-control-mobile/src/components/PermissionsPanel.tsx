import React,{useEffect,useState} from 'react';
import {Text,TouchableOpacity,View,StyleSheet,Platform} from 'react-native';
import {Ionicons} from '@expo/vector-icons';
import {Camera} from 'expo-camera';
import {requireOptionalNativeModule} from 'expo';
import {useFamilyLink} from '../services/familyLink';
import {readAccess} from '../services/useChildAccess';
import {nativeUsage} from '../services/screenTime';

const bridge=Platform.OS==='android'?requireOptionalNativeModule<{noticePermission?:()=>boolean}>('KibboDisplay'):null;
const names={notifications:'Notificaciones de Kibbo',notices:'Acceso a avisos de otras apps',location:'Ubicación',camera:'Cámara para vincular por QR',usage:'Estadísticas de uso'};
type AccessReport=Partial<Record<keyof typeof names,boolean>>;
export async function permissionReport():Promise<AccessReport>{
  const [base,camera]=await Promise.all([readAccess(),Camera.getCameraPermissionsAsync().catch(()=>null)]);
  const report:AccessReport={};
  if(base.notifications!=='unavailable')report.notifications=base.notifications==='granted';
  if(base.location!=='unavailable')report.location=base.location==='granted'||base.location==='disabled';
  if(camera)report.camera=camera.granted;
  if(nativeUsage)report.usage=nativeUsage.usageAllowed();
  if(bridge?.noticePermission)report.notices=bridge.noticePermission();
  return report;
}
export function PermissionsPanel({id}:{id:string}){
  const {state}=useFamilyLink(id,'parent');
  const [open,toggle]=useState(false);
  const [now,tick]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),5000);return ()=>clearInterval(timer)},[]);
  const reading=state.reading;
  const report=reading && now-reading.at<75000?reading.permissions:undefined;
  return <View style={s.box}>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:open}} style={s.row} onPress={()=>toggle(!open)}>
      <Ionicons name="shield-checkmark-outline" size={22} color="#55D5FF"/>
      <Text style={[s.label,{fontWeight:'700',fontSize:16}]}>Permisos</Text>
      <Ionicons name={open?'chevron-up':'chevron-down'} size={18} color="#A5B4FC"/>
    </TouchableOpacity>
    {open && <>
      <Text style={s.note}>{report && reading ? 'Última revisión · '+new Date(reading.at).toLocaleTimeString() : 'Sin lectura reciente. Abre el panel del teléfono vinculado.'}</Text>
      {Object.entries(names).map(([key,label])=>{
        const value=report?.[key];
        const status=value===true?['Autorizado','#34D399']:value===false?['No autorizado','#FBBF24']:['Sin verificar','#A6B4CA'];
        return <View key={key} style={s.row}><Text style={s.label}>{label}</Text><Text style={{color:status[1],fontSize:13}}>{status[0]}</Text></View>
      })}
      <Text style={s.note}>Los permisos se cambian en el teléfono del hijo. Autorizar un permiso no activa el envío de datos.</Text>
    </>}
  </View>
}
const s=StyleSheet.create({
  box:{paddingHorizontal:14,paddingVertical:5,backgroundColor:'#111D31',borderRadius:16,marginTop:14},
  row:{flexDirection:'row',alignItems:'center',gap:10,paddingVertical:12},
  label:{flex:1,color:'#F1F5F9',fontSize:14},note:{color:'#B2C2D8',fontSize:13,lineHeight:18,marginBottom:10}
});
