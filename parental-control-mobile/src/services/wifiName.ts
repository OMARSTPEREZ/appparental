import NetInfo from '@react-native-community/netinfo';
import * as Location from 'expo-location';
import {Platform} from 'react-native';
import {cleanSSID} from './familyLink';

export async function wifiName(visible:boolean):Promise<{ssid?:string;wifiIssue?:string}> {
  if(!visible)return {wifiIssue:'paused'};
  try {
    if(Platform.OS==='android'){
      const p=await Location.getForegroundPermissionsAsync();
      if(!p.granted || p.android && p.android.accuracy!=='fine')return {wifiIssue:'permission'};
      if(!await Location.hasServicesEnabledAsync())return {wifiIssue:'services'};
    }
    // Request the interface explicitly to bypass NetInfo's pre-permission cache.
    const wifi=await NetInfo.fetch('wifi');
    const ssid=wifi.type==='wifi' && wifi.isConnected ? cleanSSID(wifi.details?.ssid):undefined;
    if(ssid)return {ssid};
  }catch{ /* A missing SSID must not interrupt other readings. */ }
  return {wifiIssue:'unavailable'};
}

export function wifiHint(issue?:string){
  switch(issue){
    case 'permission':return 'Permite la ubicación precisa para Kibbo en Android.';
    case 'services':return 'Activa la ubicación del teléfono.';
    case 'paused':return 'Para ver el nombre, abre Kibbo y activa la ubicación familiar en el teléfono.';
    case 'unavailable':return 'Android no ha facilitado el nombre de la red.';
    default:return 'Abre Kibbo en el teléfono y comprueba la ubicación familiar y el permiso de ubicación precisa.';
  }
}
