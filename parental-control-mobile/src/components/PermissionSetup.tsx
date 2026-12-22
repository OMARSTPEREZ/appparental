import {listener} from './AppNotices';
import {PhoneUsage} from './UsagePanel';
import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { labels, type AccessKey, type useChildAccess } from '../services/useChildAccess';

const permissions = [
  { key: 'location', title: 'Ubicación al usar Kibbo', icon: 'location-outline',
    description: 'Permite incluir tu ubicación en un SOS. Tú eliges si también compartes el recorrido familiar.' },
  { key: 'notifications', title: 'Notificaciones locales', icon: 'notifications-outline',
    description: 'Muestra avisos en este teléfono, por ejemplo cuando comienza una pausa familiar.' },
] as const;

type Props = {
  childId:string;
  access: ReturnType<typeof useChildAccess>;
  onDone: () => void;
  onSOS: () => void;
  sharing: boolean;
  onShare: (next: boolean) => void;
};

export function PermissionSetup({ childId, access, onDone, onSOS, sharing, onShare }: Props) {
  const { state, count, ready, busy, request } = access;
  const action = (key: AccessKey) => {
    if (!state || busy === key) return 'Comprobando…';
    if (state[key] === 'disabled') return 'Activar ubicación';
    if (state[key] === 'settings') return 'Abrir Ajustes';
    return key === 'location' ? 'Permitir solo para SOS' : 'Permitir notificaciones';
  };
  return (
    <ScrollView contentContainerStyle={s.page} style={{ backgroundColor: '#080F21' }}>
      <View style={s.row}>
        <Text style={s.tag}>TELÉFONO VINCULADO</Text>
        <TouchableOpacity onPress={onSOS} accessibilityLabel="Enviar SOS" style={s.sos}>
          <Text style={s.sosText}>SOS</Text>
        </TouchableOpacity>
      </View>
      <Text style={s.title}>{ready ? 'Permisos concedidos' : 'Configura los permisos'}</Text>
      <Text style={s.body}>{ready ? 'La ubicación y los avisos locales están disponibles.' :
        'Elige qué quieres permitir. Si falta un permiso, la función correspondiente queda limitada.'}</Text>
      <Text style={s.progress}>{state ? count + ' de 2 permisos concedidos' : 'Revisando permisos…'}</Text>
      <View style={s.track}><View style={[s.fill, { width: count === 2 ? '100%' : count ? '50%' : '0%' }]} /></View>
      {permissions.map(p => {
        const ok = state?.[p.key] === 'granted';
        return <View key={p.key} style={s.card}>
          <View style={s.row}>
            <Ionicons name={p.icon} color="#50DDB9" size={23} />
            <Text style={s.heading}>{p.title}</Text>
          </View>
          <Text style={s.body}>{p.description}</Text>
          <Text style={[s.status, { color: ok ? '#50DDB9' : '#FBBF24' }]}>
            {state ? labels[state[p.key]] : 'Comprobando…'}
          </Text>
          {!ok && <TouchableOpacity accessibilityRole="button" disabled={!!busy || !state}
            style={[s.button, !!busy && { opacity: 0.55 }]} onPress={() => request(p.key)}>
            <Text style={s.buttonText}>{action(p.key)}</Text>
          </TouchableOpacity>}
        </View>;
      })}
      <View style={s.card}>
        <Text style={s.heading}>Ubicación familiar</Text>
        <Text style={s.body}>Tu familia podrá ver la ubicación, el recorrido y el nombre del Wi-Fi mientras Kibbo esté visible. Puedes detenerlo desde el panel.</Text>
        <TouchableOpacity style={s.button} disabled={!!busy || !state} onPress={async () => {
          if (sharing) onShare(false);
          else if (state?.location === 'granted' || await request('location')) onShare(true);
        }}>
          <Text style={s.buttonText}>{sharing ? 'Dejar de compartir' : 'Permitir y compartir con mi familia'}</Text>
        </TouchableOpacity>
      </View>
      {!!listener && <View style={s.card}>
        <Text style={s.heading}>Avisos de otras aplicaciones</Text>
        <Text style={s.body}>Android concede acceso amplio a las notificaciones. En el panel puedes elegir compartir solo la app y la hora.</Text>
        <TouchableOpacity style={s.button} onPress={()=>{try{listener?.openNotices()}catch{Alert.alert('Android','Busca Acceso a notificaciones en Ajustes.')}}}>
          <Text style={s.buttonText}>Revisar acceso a notificaciones</Text>
        </TouchableOpacity>
      </View>}
      {!!childId && <PhoneUsage key={childId} id={childId} setup/>}
      {!!access.message && <Text style={s.body}>{access.message}</Text>}
      <Text style={s.note}>La cámara es opcional para la vinculación inicial. Estos permisos no activan la supervisión en segundo plano.</Text>
      <TouchableOpacity disabled={!!busy} onPress={onDone} style={ready ? s.button : s.later}>
        <Text style={ready ? s.buttonText : s.link}>{ready ? 'Ir al panel' : 'Continuar con funciones limitadas'}</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}
const s = StyleSheet.create({
  page: { paddingHorizontal: 22, paddingTop: 44, paddingBottom: 42 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  tag: { fontWeight: '800', color: '#50DDB9', fontSize: 12, letterSpacing: 1 },
  sos: { borderRadius: 18, paddingVertical: 9, paddingHorizontal: 18, backgroundColor: '#AD233B' },
  sosText: { color: 'white', fontWeight: '800' },
  title: { color: '#F8FAFC', fontSize: 27, fontWeight: '800', marginVertical: 12 },
  body: { color: '#CBD5E1', fontSize: 15, lineHeight: 21 },
  progress: { color: '#E2E8F0', marginTop: 19, fontWeight: '600' },
  track: { backgroundColor: '#243448', height: 6, borderRadius: 4, marginTop: 9, marginBottom: 4 },
  fill: { height: 6, borderRadius: 4, backgroundColor: '#34D399' },
  card: { backgroundColor: '#162238', borderRadius: 18, marginTop: 14, padding: 17, gap: 9 },
  heading: { flex: 1, fontSize: 17, fontWeight: '700', color: '#FFFFFF' },
  status: { fontWeight: '600', fontSize: 14 },
  button: { padding: 14, borderRadius: 13, alignItems: 'center', backgroundColor: '#34D399', marginTop: 5 },
  buttonText: { color: '#042F2E', fontWeight: '700', fontSize: 16 },
  note: { color: '#AABBD0', fontSize: 13, lineHeight: 19, marginVertical: 14 },
  later: { padding: 14 },
  link: { textAlign: 'center', color: '#D4E2F3', fontWeight: '600' },
});
