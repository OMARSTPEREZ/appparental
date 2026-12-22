import {Ionicons} from '@expo/vector-icons';
import {notificationService} from '../services/notificationService';
import React,{useEffect,useState} from 'react';
import {AppState,StyleSheet,Text,TouchableOpacity,View} from 'react-native';
import {supabase} from '../config/supabase';
import {useFamilyLink} from '../services/familyLink';
import {nativeUsage,limitValue,warning,type Usage} from '../services/screenTime';

const choices=[60,180,360,720,1440,0];
function formatLimit(value:number){
  if(value===0)return 'Sin restricción';
  if(value===1440)return '1 día';
  if(value===60)return '1 hora';
  return value%60===0?value/60+' horas':value+' min';
}
function Meter({usage,limit}:{usage?:Usage|null;limit:number}) {
  const message=usage && warning(usage.minutes,limit);
  return <>
    <Text style={s.title}>Tiempo en pantalla hoy</Text>
    <Text style={s.value}>{usage ? usage.minutes+' min' : 'Sin lectura'}{limit ? ' / '+formatLimit(limit) : ' · Sin restricción'}</Text>
    {!!usage && limit>0 && <View style={s.track}><View style={{height:7,width:Math.min(100,100*usage.minutes/limit)+'%' as `${number}%`,backgroundColor:message?'#F59E0B':'#34D399'}}/></View>}
    {!!message && <Text style={s.warning}>{message}</Text>}
    <Text style={s.body}>Pantalla desbloqueada · Se reinicia a medianoche en el teléfono.</Text>
  </>;
}

export function PhoneUsage({id,setup=false}:{id:string;setup?:boolean}) {
  const [enabled,setEnabled]=useState(false);
  const [allowed,setAllowed]=useState(false);
  const [usage,setUsage]=useState<Usage|null>(null);
  const [error,setError]=useState('');
  const [refresh,reload]=useState(0);
  useEffect(()=>{
    const bridge=nativeUsage;
    if(!bridge || !id)return;
    let active=true, busy=false;
    async function update(){
      if(!bridge || busy || AppState.currentState!=='active')return;
      busy=true;
      try {
        const ok=bridge.usageAllowed(), on=bridge.usageEnabled(id);
        if(!active)return;
        setAllowed(ok); setEnabled(on);
        if(!ok || !on){setUsage(null);return}
        const reading=await bridge.today(id);
        if(active)setUsage(reading);
        const {data,error}=await supabase.from('children').select('daily_time_limit_minutes').eq('id',id).single();
        if(!active || !bridge.usageEnabled(id))return;
        const limit=limitValue(String(data?.daily_time_limit_minutes));
        if(error || limit===null)throw Error();
        if(reading?.limit!==limit) {
          await bridge.configureUsage(id,limit);
          const next=await bridge.today(id);
          if(active)setUsage(next);
        }
        if(active)setError('');
      } catch {if(active)setError('No se pudo actualizar el límite. Se volverá a intentar.')}
      finally {busy=false}
    }
    void update();
    const timer=setInterval(update,25000);
    const sub=AppState.addEventListener('change',()=>void update());
    return ()=>{active=false;clearInterval(timer);sub.remove()};
  },[id,refresh]);
  if(!nativeUsage)return <View style={s.card}><Text style={s.title}>Tiempo de pantalla</Text>
    <Text style={s.body}>Requiere la APK de Kibbo en Android 9 o posterior. Expo Go no puede medirlo.</Text></View>;
  async function toggle(){
    if(!nativeUsage || !id)return;
    try {
      if(!allowed && !enabled){nativeUsage.openUsage();return}
      await nativeUsage.configureUsage(id,enabled?-1:0);
      setUsage(null);setError('');reload(v=>v+1);
    } catch {setError('Revisa Ajustes → Acceso especial → Acceso a datos de uso.')}
  }
  return <View style={s.card}>
    {setup || !enabled ? <Text style={s.title}>Tiempo de pantalla</Text> : <Meter usage={usage} limit={usage?.limit??0}/>}
    <Text style={s.body}>Kibbo comparte con tu familia los minutos de hoy y el límite mientras el panel está visible. No envía la lista de aplicaciones. Los avisos locales pueden llegar en segundo plano. Puedes detenerlo aquí.</Text>
    {!allowed && <Text style={s.warning}>En Android, permite el acceso a datos de uso para Kibbo y vuelve aquí.</Text>}
    <TouchableOpacity disabled={!id} style={s.button} onPress={toggle}>
      <Text style={s.title}>{enabled?'Dejar de compartir el uso':allowed?'Compartir minutos con mi familia':'Abrir acceso de uso'}</Text>
    </TouchableOpacity>
    {!!error && <Text style={s.warning}>{error}</Text>}
  </View>
}

// Keep one subscription per linked device even when another card is open.
export function UsageAlerts({id,name}:{id:string;name:string}) {
  const {state}=useFamilyLink(id,'parent');
  const seen=React.useRef('');
  useEffect(()=>{
    const u=state.reading?.usage;
    if(!u || u.end<=Date.now())return;
    const message=warning(u.minutes,u.limit);
    const key=[u.end,u.limit,u.minutes>=u.limit].join(':');
    if(!message || seen.current===key)return;
    seen.current=key;
    void notificationService.sendLocalAlert('Kibbo · '+name,message+' · Tiempo de pantalla');
  },[name,state.reading]);
  return null;
}

export function ParentUsage({id,initial,onSave}:{id:string;initial:number;onSave:(value:number)=>void}) {
  const {state}=useFamilyLink(id,'parent');
  const [open,toggle]=useState(false);
  const [draft,setDraft]=useState<string|null>(null);
  const [busy,setBusy]=useState(false);
  const [note,setNote]=useState('');
  const [now,tick]=useState(Date.now);
  useEffect(()=>{const timer=setInterval(()=>tick(Date.now()),10000);return ()=>clearInterval(timer)},[]);
  const r=state.reading;
  const usage=r?.usage && r.usage.end>now && now-r.at<90000 ? r.usage : null;
  async function save(){
    const limit=limitValue(draft??String(initial));
    if(limit===null)return setNote('Escribe entre 0 y 1440 minutos.');
    setBusy(true);
    try {
      const {data:session}=await supabase.auth.getSession();
      const owner=session.session?.user.id;
      if(!owner)throw Error();
      const {data,error}=await supabase.from('children').update({daily_time_limit_minutes:limit})
        .eq('parent_id',owner).eq('id',id).select('id').single();
      if(error || !data)throw Error();
      onSave(limit);setDraft(null);setNote('Límite guardado.');
    }catch{setNote('No se pudo guardar. Revisa tu sesión y conexión.')}
    finally{setBusy(false)}
  }
  return <View style={s.card}>
    <Meter usage={usage} limit={initial}/>
    <Text style={s.body}>{usage && r ? 'Actualizado a las '+new Date(r.at).toLocaleTimeString() : 'Abre la APK en el teléfono y activa el acceso y el envío de minutos.'}</Text>
    <Text style={s.title}>Límite diario</Text>
    <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:open}} style={s.select} disabled={busy} onPress={()=>toggle(!open)}>
      <Text style={s.title}>{formatLimit(Number(draft??initial))}</Text>
      <Ionicons name={open?'chevron-up':'chevron-down'} color="#7DD3FC" size={20}/>
    </TouchableOpacity>
    {open && <View style={{backgroundColor:'#1C2B42',borderRadius:12}}>
      {choices.map(value=><TouchableOpacity key={value} style={s.option} accessibilityRole="button"
        accessibilityState={{selected:value===Number(draft??initial)}} onPress={()=>{setDraft(String(value));toggle(false);setNote('')}}>
        <Text style={s.title}>{formatLimit(value)}</Text>
        {Number(draft??initial)===value && <Ionicons name="checkmark" color="#34D399" size={20}/>}
      </TouchableOpacity>)}
    </View>}
    {draft!==null && Number(draft)!==initial && <TouchableOpacity style={s.button} disabled={busy} onPress={save}>
      <Text style={s.title}>{busy?'Guardando…':'Guardar límite'}</Text>
    </TouchableOpacity>}
    {initial>0 && <Text style={s.body}>Aviso hasta 10 min antes y al alcanzar el límite. Sin bloqueo automático.</Text>}
    {!!note && <Text style={s.body}>{note}</Text>}
    {usage?.limit!==initial && <Text style={s.warning}>Pendiente de confirmación del teléfono</Text>}
  </View>
}
const s=StyleSheet.create({
  card:{backgroundColor:'#111D31',borderRadius:18,padding:16,gap:12,marginVertical:12},
  title:{color:'white',fontWeight:'700',fontSize:15},value:{color:'#55D5FF',fontSize:22,fontWeight:'800'},
  track:{height:7,backgroundColor:'#334155',overflow:'hidden',borderRadius:6},
  body:{color:'#C6D4E6',lineHeight:19,fontSize:13},warning:{color:'#FBBF24'},
  button:{padding:12,borderRadius:12,backgroundColor:'#086A95',alignItems:'center'},
  select:{borderWidth:1,borderColor:'#48637A',borderRadius:12,padding:14,flexDirection:'row',alignItems:'center',justifyContent:'space-between'},
  option:{padding:14,flexDirection:'row',justifyContent:'space-between',alignItems:'center'},
});
