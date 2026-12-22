import React,{useEffect,useState} from 'react';
import {AppState,Platform,ScrollView,StyleSheet,Switch,Text,TouchableOpacity,View} from 'react-native';
import {requireOptionalNativeModule} from 'expo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {useIsFocused} from '@react-navigation/native';
import {apps,known,match,type Notice} from '../services/appNotices';
import {useFamilyLink} from '../services/familyLink';
import {notificationService} from '../services/notificationService';

const bridge=Platform.OS==='android'?requireOptionalNativeModule<{
  listenerConnected():boolean;openNotices():void;selectNotices(packages:string[]):void;
  recentNotices():Notice[];
}>('KibboDisplay'):null;
export const listener=bridge?.recentNotices ? bridge : null;

const pref=(id:string)=>'kibbo:notice-prefs:'+id;
const history=(id:string)=>'kibbo:notice-list:'+id;
const observers=new Map<string,Set<()=>void>>();
function notify(id:string){observers.get(id)?.forEach(f=>f())}
function observe(id:string,fn:()=>void){
  const set=observers.get(id)??new Set<()=>void>();
  set.add(fn);observers.set(id,set);
  return ()=>{set.delete(fn);if(!set.size)observers.delete(id)};
}
async function settings(id:string):Promise<{chosen:string[];after:number}>{
  const stored=JSON.parse(await AsyncStorage.getItem(pref(id))||'{}');
  return {chosen:Array.isArray(stored.chosen)?stored.chosen.filter(known):[],after:stored.after??0};
}
async function readList(id:string):Promise<Notice[]>{
  return JSON.parse(await AsyncStorage.getItem(history(id))||'[]');
}

export function ReceiveNotices({id,name}:{id:string;name:string}){
  const {state}=useFamilyLink(id,'parent');
  const incoming=state.reading?.notices;
  const queue=React.useRef(Promise.resolve());
  useEffect(()=>{
    if(!incoming?.length)return;
    queue.current=queue.current.then(async()=>{
      const {chosen,after}=await settings(id);
      const old=await readList(id);
      const fresh=match(incoming,chosen,after).filter(n=>!old.some(o=>o.at===n.at && o.pkg===n.pkg));
      if(!fresh.length)return;
      await AsyncStorage.setItem(history(id),JSON.stringify([...fresh.reverse(),...old].slice(0,60)));
      notify(id);
      const names=Array.from(new Set(fresh.map(n=>apps[n.pkg]))).join(', ');
      await notificationService.sendLocalAlert('Kibbo · '+name,names+' · '+new Date(fresh[0].at).toLocaleTimeString());
    }).catch(()=>console.warn('No se pudo registrar el aviso local.'));
  },[incoming,id,name]);
  return null;
}

function Picker({chosen,change}:{chosen:string[];change:(list:string[])=>void}){
  const [open,setOpen]=useState(false);
  return <>
    <TouchableOpacity style={s.button} onPress={()=>setOpen(!open)}>
      <Text style={s.title}>{open?'Cerrar selección':'Elegir aplicaciones'} · {chosen.length}</Text>
    </TouchableOpacity>
    {open && <>
      <ScrollView nestedScrollEnabled style={{maxHeight:260}}>
        {Object.entries(apps).map(([pkg,label])=><View key={pkg} style={s.row}>
          <Text style={s.body}>{label}</Text>
          <Switch accessibilityLabel={label} value={chosen.includes(pkg)}
            onValueChange={on=>change(on?[...chosen,pkg]:chosen.filter(p=>p!==pkg))}/>
        </View>)}
      </ScrollView>
      <TouchableOpacity onPress={()=>change([])} style={s.button}><Text style={s.title}>Desactivar todas</Text></TouchableOpacity>
    </>}
  </>
}

export function PhoneNotices({blocked}:{blocked:boolean}){
  const [chosen,setChosen]=useState<string[]>([]);
  const [connected,setConnected]=useState(false);
  const [error,setError]=useState(false);
  const [front,setFront]=useState(AppState.currentState==='active');
  const focused=useIsFocused();
  const active=connected && focused && front && !blocked;
  useEffect(()=>{
    if(!listener)return;
    const check=()=>setConnected(listener.listenerConnected());
    check();
    const timer=setInterval(check,2000);
    const sub=AppState.addEventListener('change',v=>{setFront(v==='active');check()});
    return ()=>{clearInterval(timer);sub.remove()};
  },[]);
  useEffect(()=>{
    if(!listener)return;
    listener.selectNotices(active?chosen:[]);
    return ()=>listener.selectNotices([]);
  },[active,chosen]);
  return <View style={s.box}>
    <Text style={s.title}>Avisos de aplicaciones</Text>
    {!listener?<Text style={s.body}>Se necesita la APK de Kibbo para Android.</Text>:<>
      <Text style={s.body}>Android concede acceso amplio a las notificaciones. Kibbo solo comparte el nombre de las apps que elijas y la hora, sin leer mensajes. Funciona mientras este panel esté visible.</Text>
      <Text style={s.info}>{active && chosen.length?'Compartiendo con tu familia · '+chosen.map(p=>apps[p]).join(', '):'Sin compartir avisos'}</Text>
      {connected && <Picker chosen={chosen} change={setChosen}/>}
      {chosen.length>0 && <TouchableOpacity style={s.stop} onPress={()=>setChosen([])}><Text style={s.title}>Dejar de compartir</Text></TouchableOpacity>}
      <TouchableOpacity style={s.button} onPress={()=>{try{listener.openNotices()}catch{setError(true)}}}>
        <Text style={s.title}>{connected?'Revisar o revocar el acceso':'Abrir acceso a notificaciones'}</Text>
      </TouchableOpacity>
      {error && <Text style={s.body}>En Ajustes de Android, busca Acceso a notificaciones.</Text>}
    </>}
  </View>
}

export function ParentNotices({id}:{id:string}){
  const [chosen,setChosen]=useState<string[]>([]);
  const [list,setList]=useState<Notice[]>([]);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    const load=()=>{void Promise.all([settings(id),readList(id)]).then(([config,items])=>{
      if(active){setChosen(config.chosen);setList(items)}
    }).catch(()=>setError(true))};
    load();
    const unsubscribe=observe(id,load);
    return ()=>{active=false;unsubscribe()};
  },[id]);
  const [permission,setPermission]=useState('');
  const save=(next:string[])=>{
    setChosen(next);
    void AsyncStorage.setItem(pref(id),JSON.stringify({chosen:next,after:Date.now()}))
      .then(()=>{setError(false);notify(id)}).catch(()=>setError(true));
  };
  return <View style={s.box}>
    <Text style={s.title}>Avisos de redes y aplicaciones</Text>
    <Text style={s.body}>Elige qué recibir aquí. Activa las mismas apps en el Android. Ambos paneles deben estar abiertos.</Text>
    <Picker chosen={chosen} change={save}/>
    <TouchableOpacity style={s.button} onPress={async()=>setPermission(await notificationService.enableParentAlerts())}>
      <Text style={s.title}>Permitir avisos en este equipo</Text>
    </TouchableOpacity>
    {!!permission && <Text style={s.body}>{permission}</Text>}
    {error && <Text style={s.body}>No se pudieron actualizar los ajustes locales.</Text>}
    <Text style={s.info}>Últimos avisos en este equipo</Text>
    {!list.length && <Text style={s.body}>Todavía no hay avisos.</Text>}
    <ScrollView nestedScrollEnabled style={{maxHeight:180}}>
      {list.map((item,i)=><View style={s.row} key={item.at+':'+i}>
        <Text style={s.body}>{apps[item.pkg]}</Text><Text style={s.body}>{new Date(item.at).toLocaleString()}</Text>
      </View>)}
    </ScrollView>
    {!!list.length && <TouchableOpacity onPress={()=>void AsyncStorage.removeItem(history(id)).then(async()=>{const saved=await settings(id);await AsyncStorage.setItem(pref(id),JSON.stringify({...saved,after:Date.now()}));setList([]);notify(id)}).catch(()=>setError(true))}><Text style={s.info}>Borrar avisos locales</Text></TouchableOpacity>}
  </View>
}
const s=StyleSheet.create({
  box:{backgroundColor:'#111D31',padding:15,borderRadius:16,marginVertical:10,gap:10},
  row:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',paddingVertical:6,flexWrap:'wrap'},
  button:{backgroundColor:'#086A95',padding:12,borderRadius:12,alignItems:'center'},
  stop:{backgroundColor:'#AA3344',padding:12,borderRadius:12,alignItems:'center'},
  title:{color:'white',fontWeight:'700',fontSize:15},body:{color:'#C6D4E6',fontSize:13,lineHeight:19},
  info:{color:'#55D5FF',fontWeight:'600'},
});
