import {permissionReport} from './PermissionsPanel';
import {wifiName,wifiHint} from '../services/wifiName';
import {listener} from './AppNotices';
import {nativeUsage} from '../services/screenTime';
import React, {useEffect, useState} from 'react';
import {AppState, Text, TouchableOpacity, View} from 'react-native';
import {useIsFocused} from '@react-navigation/native';
import NetInfo from '@react-native-community/netinfo';
import * as Location from 'expo-location';
import {useFamilyLink} from '../services/familyLink';
import {recent} from '../services/familyRoute';
import type {LocationData} from '../types';

type Link = ReturnType<typeof useFamilyLink>;
export function TrustPanel({link,state}:Link) {
  const [failed,setFailed]=useState(false);
  if(state.ready)return null;
  return <View style={{padding:12,backgroundColor:'#20304B',borderRadius:12,marginVertical:8}}>
    <Text style={{color:'#E2E8F0',lineHeight:20}}>{state.error || (state.code ?
      'Compara este código en el PC y en el teléfono. Confirma en ambos solo si coincide.' :
      'Abre el panel familiar en el PC y Kibbo en el teléfono para verificar el enlace privado.')}</Text>
    {!!state.code && <><Text selectable style={{color:'#7DD3FC',fontSize:20,letterSpacing:2,marginVertical:8}}>{state.code}</Text>
      <TouchableOpacity style={{padding:10,backgroundColor:'#116456',borderRadius:10}} onPress={()=>{if(state.code)void link?.approve(state.code).catch(()=>setFailed(true))}}>
        <Text style={{color:'white',textAlign:'center',fontWeight:'700'}}>Los códigos coinciden</Text>
      </TouchableOpacity></>}
    {failed && <Text style={{color:'#FBBF24'}}>No se pudo guardar la autorización.</Text>}
  </View>;
}

export function ShareRoute({childId,enabled,sharing,onChange,blocked}:{
  childId:string;enabled:boolean;sharing:boolean;onChange:(next:boolean)=>void;blocked:boolean
}) {
  const family=useFamilyLink(childId,'phone');
  const {link,state}=family;
  const focused=useIsFocused();
  const [wifiText,setWifiText]=useState('');
  const [message,setMessage]=useState('');
  const [foreground,setForeground]=useState(AppState.currentState==='active');
  const live=enabled && sharing && !blocked && focused && foreground && state.ready;
  useEffect(()=>{
    const listener=AppState.addEventListener('change',s=>setForeground(s==='active'));
    return ()=>listener.remove();
  },[]);
  useEffect(()=>{
    if(!link || !state.ready)return;
    let active=true;
    let point:LocationData|null=null;
    let version=0;
    let watch:Location.LocationSubscription|undefined;
    async function publish(){
      const seq=++version;
      try {
        const net=await NetInfo.fetch();
        if(!active || seq!==version)return;
        const network=net.type.toUpperCase();
        const visible=live && AppState.currentState==='active';
        const wifi=net.type==='wifi'?await wifiName(visible):{};
        const p=visible && recent(point)?point:null;
        const permissions=focused && foreground && !blocked ? await permissionReport().catch(()=>undefined) : undefined;
        const usage=focused && foreground && !blocked && nativeUsage
          ? await nativeUsage.today(childId).catch(()=>null) : null;
        if(!active || seq!==version)return;
        const notices=focused && foreground && !blocked && AppState.currentState==='active' ? listener?.recentNotices() : undefined;
        if(visible && AppState.currentState!=='active')return;
        setWifiText(wifi.ssid?'Wi-Fi · '+wifi.ssid:wifi.wifiIssue?wifiHint(wifi.wifiIssue):'');
        await link?.send({permissions,notices,usage:usage??undefined,network,...wifi,point:p,sharing:visible});
        if(active && visible)setMessage(p?'Última lectura: '+new Date(p.timestamp).toLocaleTimeString():'Buscando señal GPS…');
      }catch{if(active)setMessage('Revisa la conexión del teléfono.')}
    }
    link.listen(publish);
    const remove=NetInfo.addEventListener(publish);
    const timer=setInterval(publish,25000);
    let last='';
    const check=listener && focused && foreground && !blocked ? setInterval(()=>{
      const key=JSON.stringify(listener?.recentNotices());
      if(last!==key){last=key;void publish()}
    },3000):undefined;
    void publish();
    if(live){
      const fail=()=>{if(active)setMessage('Sin lectura GPS. Comprueba la ubicación en Ajustes.')};
      void Location.watchPositionAsync({accuracy:Location.Accuracy.High,timeInterval:15000,distanceInterval:0},fix=>{
        if(!active || fix.mocked || AppState.currentState!=='active')return;
        point={latitude:fix.coords.latitude,longitude:fix.coords.longitude,accuracy:fix.coords.accuracy,timestamp:fix.timestamp};
        void publish();
      },fail).then(sub=>{if(active)watch=sub;else sub.remove()}).catch(fail);
    }
    return ()=>{
      active=false;
      clearInterval(timer);
      clearInterval(check);
      link.listen();
      remove();
      watch?.remove();
      if(live)void link?.send({network:'UNKNOWN',point:null,sharing:false}).catch(()=>undefined);
    };
  },[link,live,state.ready,childId,blocked,focused,foreground]);
  return <View style={{padding:16,marginVertical:12,borderRadius:16,backgroundColor:'#172338'}}>
    <Text style={{color:live?'#34D399':'#F1F5F9',fontSize:17,fontWeight:'700'}}>{live?'Ubicación compartida con tu familia':'Ubicación familiar en pausa'}</Text>
    <Text style={{color:'#CBD5E1',lineHeight:20,marginVertical:8}}>{blocked?'El teléfono debe estar visible para compartir.':!enabled?'Revisa el permiso de ubicación.':live?message:'Comparte la ubicación, el recorrido y el nombre del Wi-Fi solo mientras Kibbo está visible.'}</Text>
    {live && !!wifiText && <Text style={{color:"#7DD3FC",marginBottom:10}}>{wifiText}</Text>}
    <TrustPanel {...family}/>
    {(sharing || enabled && !blocked) && <TouchableOpacity style={{padding:12,backgroundColor:sharing?'#B42340':'#036DA9',borderRadius:12}} onPress={()=>onChange(!sharing)}>
      <Text style={{color:'white',textAlign:'center',fontWeight:'700'}}>{sharing?'Dejar de compartir':'Compartir con mi familia'}</Text>
    </TouchableOpacity>}
  </View>;
}
