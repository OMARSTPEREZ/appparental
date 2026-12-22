import React, { useEffect, useState } from 'react';
import { Linking, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useFamilyLink } from '../services/familyLink';
import { TrustPanel } from './ShareRoute';
import Svg, { Circle, Polyline } from 'react-native-svg';

import type { LocationData } from '../types';
import { directions, recent } from '../services/familyRoute';

function coords(p: LocationData) {
  return p.latitude.toFixed(5) + ', ' + p.longitude.toFixed(5);
}
function stamp(p: LocationData) {
  return new Date(p.timestamp).toLocaleTimeString('es-CO') +
    (p.accuracy == null ? ' · Precisión desconocida' : ' · ±' + Math.round(p.accuracy) + ' m');
}
function Trace({ points }: { points: LocationData[] }) {
  const cos = Math.cos(points[0].latitude * Math.PI / 180);
  const x = points.map(p => p.longitude * cos);
  const y = points.map(p => -p.latitude);
  const left = Math.min(...x), top = Math.min(...y);
  const w = Math.max(...x) - left, h = Math.max(...y) - top;
  const scale = Math.min(266 / Math.max(w, 0.0001), 120 / Math.max(h, 0.0001));
  const xy = points.map((_, i) => [145 + (x[i] - left - w / 2) * scale, 72 + (y[i] - top - h / 2) * scale]);
  return <Svg viewBox="0 0 290 144" width="100%" height={144}>
    <Polyline points={xy.map(v => v.join(',')).join(' ')} fill="none" stroke="#38BDF8" strokeWidth={3} />
    <Circle cx={xy[0][0]} cy={xy[0][1]} r={5} fill="#FBBF24" />
    <Circle cx={xy[xy.length-1][0]} cy={xy[xy.length-1][1]} r={6} fill="#34D399" />
  </Svg>;
}

export function useRouteSession(child: string) {
  const family = useFamilyLink(child, 'parent');
  const reading = family.state.reading;
  const [points, setPoints] = useState<LocationData[]>([]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 2000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const p = reading?.point;
    if (!p) return;
    const timer = setTimeout(() => setPoints(prev =>
      prev.length && prev[prev.length - 1].timestamp >= p.timestamp ? prev : [...prev.slice(-239), p]), 0);
    return () => clearTimeout(timer);
  }, [reading]);
  const latest = points[points.length - 1] ?? null;
  const current = reading?.sharing && recent(latest,now) ? latest : null;
  const message = !family.state.ready ? '' : !reading || now - reading.at >= 180000 ? 'Esperando comunicación del teléfono.'
    : !reading.sharing ? 'Ubicación en pausa. Revisa los permisos en el teléfono.'
    : !current ? 'Esperando una lectura GPS reciente…' : '';
  return {family, current, latest, points, message};
}

export function RoutePanel({ session }: { session: ReturnType<typeof useRouteSession> }) {
  const {family, current, latest, points, message} = session;
  const [history, setHistory] = useState(false);
  const [maps, setMaps] = useState(false);
  const [error, setError] = useState('');
  async function navigate(waze: boolean) {
    if (!current || !recent(current)) return;
    try {
      const url = directions(current, waze);
      if (Platform.OS === 'web') window.open(url, '_blank', 'noopener,noreferrer');
      else await Linking.openURL(url);
      setError('');
    } catch { setError('No se pudo abrir el mapa.'); }
  }
  return <View style={s.card}>
    <Text style={s.title}>Ubicación familiar</Text>
    {!!message && <Text style={s.note}>{message}</Text>}
    <TrustPanel {...family}/>
    {latest && <View style={s.box}>
      <Text style={s.tag}>{current ? 'Último punto recibido' : 'Ubicación anterior · sin señal reciente'}</Text>
      <Text selectable style={s.title}>{coords(latest)}</Text>
      <Text style={s.note}>{stamp(latest)}</Text>
    </View>}
    <View style={s.row}>
      <TouchableOpacity disabled={!current} style={[s.primary,{flex:1,opacity:current?1:0.45}]} onPress={()=>setMaps(!maps)}>
        <Text style={s.button}>Navegar</Text>
      </TouchableOpacity>
      <TouchableOpacity style={[s.secondary,{flex:1}]} onPress={()=>setHistory(!history)}>
        <Text style={s.button}>{history ? 'Ocultar rutas' : 'Histórico de rutas'}</Text>
      </TouchableOpacity>
    </View>
    {maps && current && <>
      <Text style={s.note}>El mapa recibirá el último punto. Si el teléfono se mueve, vuelve a abrir la ruta.</Text>
      <View style={s.row}>{['Google Maps','Waze'].map((title,i)=>
        <TouchableOpacity key={title} onPress={()=>navigate(i===1)} style={[s.secondary,{flex:1}]}><Text style={s.button}>{title}</Text></TouchableOpacity>)}</View>
      {!!error && <Text style={s.note}>{error}</Text>}
    </>}

    {history && <View style={s.box}>
      <Text style={s.tag}>Recorrido de esta sesión · {points.length} puntos</Text>
      <Text style={s.note}>Se borra al salir del monitor.</Text>
      {points.length > 1 ? <><Trace points={points}/><Text style={s.note}>Inicio amarillo · Último punto verde. Las líneas unen lecturas GPS, sin seguir calles.</Text></> :
        <Text style={s.note}>Se necesitan dos lecturas para trazar el recorrido.</Text>}
      {points.slice(-12).reverse().map(p=><View key={p.timestamp}><Text style={s.button}>{coords(p)}</Text><Text style={s.note}>{stamp(p)}</Text></View>)}
    </View>}
  </View>;
}

const s=StyleSheet.create({
  card:{backgroundColor:'#1E293B',borderRadius:20,padding:18,gap:13,marginBottom:18},
  box:{backgroundColor:'#0F172A',borderRadius:14,padding:14,gap:8},
  title:{color:'white',fontSize:18,fontWeight:'700'},
  tag:{color:'#5EEAD4',fontSize:14,fontWeight:'600'},
  note:{color:'#CBD5E1',fontSize:13,lineHeight:19},
  row:{flexDirection:'row',gap:10},
  primary:{backgroundColor:'#036DA9',padding:13,borderRadius:14,justifyContent:'center'},
  secondary:{backgroundColor:'#164463',padding:12,borderRadius:14,justifyContent:'center'},
  button:{color:'white',fontSize:14,fontWeight:'700',textAlign:'center'}
});
