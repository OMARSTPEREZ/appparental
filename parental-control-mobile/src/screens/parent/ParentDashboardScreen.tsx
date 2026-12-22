import {PermissionsPanel} from '../../components/PermissionsPanel';
import {wifiHint} from '../../services/wifiName';
import {ReceiveNotices,ParentNotices} from '../../components/AppNotices';
import {ParentUsage,UsageAlerts} from '../../components/UsagePanel';
import { TrustPanel } from '../../components/ShareRoute';
import { useFamilyLink } from '../../services/familyLink';
import { useConnection } from '../../services/useConnection';
import { batteryAlertTitle, batteryAlerts, chargeLabel } from '../../services/battery';
import { notificationService } from '../../services/notificationService';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  BackHandler,
  ScrollView,
  Alert,
  ActivityIndicator,
  RefreshControl,
  Image,
  Modal,
  Platform,
  TextInput,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { MaterialCommunityIcons, Ionicons, FontAwesome5 } from '@expo/vector-icons';
import { ParentStackParamList, ChildProfile } from '../../types';
import { supabase } from '../../config/supabase';
import { storageService } from '../../services/storageService';
import { realtimeService } from '../../services/realtimeService';
import { formatRelativeTime } from '../../utils/formatTime';
import { theme } from '../../theme/theme';

type Props = {
  navigation: NativeStackNavigationProp<ParentStackParamList, 'ParentDashboard'>;
};

function ConnectionBadge({ device, childId }: { childId:string; device: ChildProfile['device'] }) {
  const family = useFamilyLink(childId,'parent');
  const status = useConnection(device, family.state.reading);
  return <>
    <View style={[styles.onlineDot, { backgroundColor: status.color }]} />
    <Text style={[styles.statusText, { color: status.color }]}>{status.label}</Text>
  </>;
}

function BatteryPanel({ device, childId }: { device: ChildProfile['device']; childId:string }) {
  const family = useFamilyLink(childId,'parent');
  const status = useConnection(device, family.state.reading);
  const fresh = status.fresh;
  const level = fresh ? device.batteryLevel : null;
  const label = fresh ? chargeLabel(device.chargeState) : 'Sin lectura reciente';
  const charging = fresh && device.chargeState === 'charging';
  const color = level == null ? '#94A3B8' : level <= 3 ? '#FB7185' : level <= 20 ? '#FBBF24' : '#34D399';

  return (
    <View style={{ marginTop: 14, padding: 13, borderRadius: 14, backgroundColor: '#101B2C' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 }}>
        <MaterialCommunityIcons size={23} color={color}
          name={charging ? 'battery-charging' : level == null ? 'battery-unknown' : level <= 20 ? 'battery-alert' : 'battery'} />
        <Text style={{ fontSize: 18, fontWeight: '700', color: '#F8FAFC' }}>{level == null ? 'Sin dato' : level + '%'}</Text>
        {!!label && <Text style={{ color: charging ? '#34D399' : '#CBD5E1', fontSize: 13, fontWeight: '600' }}>
          {label}
        </Text>}
      </View>
      <View style={{ marginVertical: 9, height: 6, backgroundColor: '#334155', borderRadius: 4 }}>
        <View style={{ width: ((level ?? 0) + '%') as `${number}%`, height: 6, borderRadius: 4, backgroundColor: color }} />
      </View>
      {(status.detail || (level != null && level <= 20)) ? (
        <Text style={{ color: '#AABBD0', fontSize: 12, marginBottom: 5 }}>
          {[level != null && level <= 3 ? 'Batería crítica' : level != null && level <= 20 ? 'Batería baja' : '', status.detail].filter(Boolean).join(' · ')}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 5 }}>
        <Ionicons name={!fresh ? 'cloud-offline-outline' : status.network.startsWith('Wi-Fi') ? 'wifi' : status.network === 'Datos móviles' ? 'cellular' : 'globe-outline'} size={16} color="#94A3B8" />
        <Text selectable style={{ color: '#D5E1F1', fontSize: 13, flexShrink: 1 }}>Red: {status.network}</Text>
      </View>
      {status.network==='Wi-Fi' && <Text style={{color:'#AABBD0',fontSize:12,marginBottom:6}}>
        {wifiHint(family.state.reading?.wifiIssue)}
      </Text>}
      <Text style={{ color: '#AABBD0', fontSize: 12 }}>
        Última conexión: {status.last}
      </Text>
      {(family.state.code || family.state.error) && <TrustPanel {...family} />}
    </View>
  );
}

export const ParentDashboardScreen: React.FC<Props> = ({ navigation }) => {
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [children, setChildren] = useState<ChildProfile[]>([]);
  const [selectedId, selectDevice] = useState<string | null>(null);
  const [settings, showSettings] = useState(false);
  const selected = children.find(c => c.id === selectedId);

  useEffect(() => {
    if (!selectedId && !settings) return;
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!navigation.isFocused()) return false;
      selectDevice(null);
      showSettings(false);
      return true;
    });
    return () => back.remove();
  }, [navigation, selectedId, settings]);
  const [activeSosAlert, setActiveSosAlert] = useState<{
    childId: string;
    latitude?: number;
    longitude?: number;
    timestamp: number;
  } | null>(null);

  const [parentProfile, setParentProfile] = useState<{
    name: string;
    avatarUrl: string | null;
  }>({
    name: 'Padre',
    avatarUrl: null,
  });

  // Admin PIN / Password Management State
  const [isPinModalVisible, setIsPinModalVisible] = useState(false);
  const [currentAdminPin, setCurrentAdminPin] = useState('0000');
  const [newAdminPin, setNewAdminPin] = useState('');
  const [confirmAdminPin, setConfirmAdminPin] = useState('');
  const [isSavingPin, setIsSavingPin] = useState(false);

  // Unhide App Guide Modal State
  const [isUnhideModalVisible, setIsUnhideModalVisible] = useState(false);
  const [isSendingUnhideCommand, setIsSendingUnhideCommand] = useState(false);

  if (selectedId && !selected) {
    selectDevice(null);

    setIsUnhideModalVisible(false);
  }

  const handleRemoteUnhideApp = async () => {
    if (!selected) return;
    const targetId = selected.id;
    try {
      setIsSendingUnhideCommand(true);
      await realtimeService.sendCommand(targetId, 'TOGGLE_HIDE_ICON', { hidden: false });
      await storageService.saveAppIconHidden(false);

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') {
          window.alert('¡Comando enviado! El icono de Kibbo volverá a ser visible en el celular del menor.');
        }
      } else {
        Alert.alert(
          'Icono Restaurado',
          'Se ha transmitido la orden por satélite/internet. El icono de Kibbo volverá a aparecer en el menú del menor.',
          [{ text: 'Entendido' }]
        );
      }
    } catch (err: any) {
      Alert.alert('Error', 'No se pudo enviar el comando: ' + err.message);
    } finally {
      setIsSendingUnhideCommand(false);
    }
  };

  useEffect(() => {
    storageService.getAdminPin().then((pin) => {
      if (pin) setCurrentAdminPin(pin);
    });
  }, []);

  const handleSaveNewAdminPin = async () => {
    if (!newAdminPin || newAdminPin.length < 4) {
      Alert.alert('PIN Inválido', 'El PIN debe tener al menos 4 dígitos numéricos.');
      return;
    }
    if (newAdminPin !== confirmAdminPin) {
      Alert.alert('Error', 'Los PINs ingresados no coinciden. Por favor verifica.');
      return;
    }

    try {
      setIsSavingPin(true);
      await storageService.saveAdminPin(newAdminPin);
      setCurrentAdminPin(newAdminPin);

      try {
        const { data } = await supabase.auth.getSession();
        const userId = data?.session?.user?.id;
        if (userId) {
          await supabase.from('parents').update({ admin_pin: newAdminPin }).eq('id', userId);
        }
      } catch (err) {
        console.warn('Could not sync admin_pin with Supabase parents table:', err);
      }

      for (const child of children) {
        try {
          await realtimeService.sendCommand(child.id, 'UPDATE_ADMIN_PIN', {
            pin: newAdminPin,
          });
        } catch (e) {
          console.warn('Error broadcasting new PIN to child:', child.id, e);
        }
      }

      setIsPinModalVisible(false);
      setNewAdminPin('');
      setConfirmAdminPin('');

      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined') {
          window.alert(`¡PIN de Administrador actualizado con éxito a: ${newAdminPin}!`);
        }
      } else {
        Alert.alert(
          '¡PIN Actualizado!',
          `La nueva contraseña/PIN de administrador es "${newAdminPin}". Ha sido sincronizado con todos los dispositivos de tus hijos.`,
          [{ text: 'Entendido' }]
        );
      }
    } catch (err: any) {
      Alert.alert('Error', 'No se pudo guardar el nuevo PIN: ' + err.message);
    } finally {
      setIsSavingPin(false);
    }
  };

  useEffect(() => {
    const loadParentProfile = async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const user = data?.session?.user;
        if (user) {
          const rawName =
            user.user_metadata?.full_name ||
            user.user_metadata?.name ||
            (user.email ? user.email.split('@')[0] : 'Padre');
          const firstName = rawName.split(' ')[0];
          const avatar =
            user.user_metadata?.avatar_url ||
            user.user_metadata?.picture ||
            null;
          setParentProfile({
            name: firstName,
            avatarUrl: avatar,
          });
        }
      } catch (e) {
        console.warn('Error loading parent session profile:', e);
      }
    };
    loadParentProfile();
  }, []);

  const fetchChildrenFromSupabase = async () => {
    try {
      const { data: session } = await supabase.auth.getSession();
      const parentId = session.session?.user.id;
      if (!parentId) { setChildren([]);  return; }
      const { data, error } = await supabase
        .from('children')
        .select(`
          id,
          name,
          daily_time_limit_minutes,
          time_used_today_minutes,
          is_locked,
          devices (
            id,
            battery_level,
            is_gps_on,
            last_seen
          )
        `).eq('parent_id', parentId).neq('name', '');

      if (error || !data || data.length === 0) {
        setChildren([]);
        
        return;
      } else {
        const mapped: ChildProfile[] = data.map((item: any) => {
          const dev = Array.isArray(item.devices) ? item.devices.find((d: any) => d.id === 'battery_' + item.id) : item.devices;
          return {
            id: item.id,
            name: item.name,
            dailyTimeLimitMinutes: item.daily_time_limit_minutes ?? 0,
            timeUsedTodayMinutes: item.time_used_today_minutes || 0,
            isLocked: !!item.is_locked,
            activeRulesCount: 0,
            device: {
              id: dev?.id || 'dev_unknown',
              name: 'Dispositivo Android',
              model: 'Android Phone',
              batteryLevel: dev && Date.now() - Date.parse(dev.last_seen) < 180000 ? dev.battery_level : null,
              isGpsOn: dev?.is_gps_on === true,
              isOnline: !!dev && Date.now() - Date.parse(dev.last_seen) < 180000,
              lastSeen: dev?.last_seen ?? '',
            },
          };
        });
        setChildren(previous => mapped.map(child => {
          const live = previous.find(c => c.id === child.id)?.device;
          if (!live?.lastSeen || !live.chargeState || !child.device.isOnline) return child;
          if (Date.parse(live.lastSeen) < Date.parse(child.device.lastSeen)) return child;
          return { ...child, device: { ...child.device, ...live } };
        }));
      }

    } catch (err) {
      console.warn('Error fetching data from Supabase:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const start = setTimeout(fetchChildrenFromSupabase, 0);
    const unsubscribe = navigation.addListener('focus', fetchChildrenFromSupabase);
    return () => { clearTimeout(start); unsubscribe(); };
  }, [navigation]);

  const [shouldNotify] = useState(batteryAlerts);
  useEffect(() => {
    for (const child of children) {
      const { batteryLevel, isOnline } = child.device;
      if (isOnline && batteryLevel != null && shouldNotify(child.id, batteryLevel)) {
        void notificationService.sendLocalAlert(batteryAlertTitle(batteryLevel), child.name + ': ' + batteryLevel + '%');
      }
    }
  }, [children, shouldNotify]);

  const ids = JSON.stringify(children.map(child => child.id));
  useEffect(() => {
    const linked: string[] = JSON.parse(ids);

    const cleanup = linked.flatMap(childId => [
      realtimeService.subscribeToStatusUpdates(childId, (id, status) => {
        if (id !== childId || !status.device) return;
        const { batteryLevel: level, chargeState, lastSeen, network, screenOff, background, isGpsOn } = status.device;
        if (!Number.isFinite(Date.parse(lastSeen))) return;
        if (level !== null && (!Number.isInteger(level) || level < 0 || level > 100)) return;
        setChildren(list => list.map(c => c.id !== id || Date.parse(c.device.lastSeen) > Date.parse(lastSeen) ? c : {
          ...c, device: { ...c.device, batteryLevel: level, isOnline: true, chargeState, lastSeen, network, screenOff, background, isGpsOn: isGpsOn === true }
        }));
      }),
      realtimeService.subscribeToSosAlerts(childId, alert => {
        if (alert.childId !== childId) return;
        setActiveSosAlert(alert);
        void notificationService.sendLocalAlert('Kibbo · SOS', 'Tu familia solicita ayuda. Abre el panel.');
      }),
    ]);
    const timer = setInterval(fetchChildrenFromSupabase, 90000);
    return () => { clearInterval(timer); cleanup.forEach(fn => fn()); };
  }, [ids]);

  const handleToggleLock = async (childId: string, currentLocked: boolean) => {
    const nextLocked = !currentLocked;

    // Send realtime command through Supabase Realtime Channel
    await realtimeService.sendCommand(childId, nextLocked ? 'LOCK' : 'UNLOCK', {
      reason: 'PAUSA_FAMILIAR',
      triggeredBy: 'Padre',
    });

    // Sync with Supabase children table
    try {
      await supabase
        .from('children')
        .update({ is_locked: nextLocked })
        .eq('id', childId);
    } catch (err) {
      console.warn('Sync error:', err);
    }

    setChildren((prev) =>
      prev.map((c) => (c.id === childId ? { ...c, isLocked: nextLocked } : c))
    );

    Alert.alert(
      nextLocked ? '🔒 Pausa Familiar Activada' : '🔓 Dispositivo Desbloqueado',
      nextLocked
        ? `Pantalla del menor pausada en tiempo real.`
        : `Acceso al dispositivo reactivado con éxito.`
    );
  };

  const handleDeleteChild = (cId: string, cName: string) => {
    const executeDelete = async () => {
      setChildren((prev) => prev.filter((c) => c.id !== cId));
      try {
        await supabase.from('children').delete().eq('id', cId);
      } catch (err: any) {
        console.warn('Error deleting child:', err);
      }
    };

    if (Platform.OS === 'web') {
      const confirmed = typeof window !== 'undefined' ? window.confirm(`¿Deseas desvincular y eliminar "${cName}" de tu panel de supervisión?`) : true;
      if (confirmed) {
        executeDelete();
      }
      return;
    }

    Alert.alert(
      'Desvincular Dispositivo',
      `¿Deseas desvincular y eliminar "${cName}" de tu panel de supervisión?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Desvincular',
          style: 'destructive',
          onPress: executeDelete,
        },
      ]
    );
  };

  const handleLogoutAndSwitchRole = async () => {
    try {
      // 1. Sign out from active Supabase session
      await notificationService.unregister().catch(console.warn);
      await supabase.auth.signOut();
    } catch (err) {
      console.warn('Supabase sign out error:', err);
    }
    // 2. Clear all local storage tokens & cache
    await storageService.clearAll();

    // 3. Return to RoleSelection
    // @ts-ignore
    navigation.getParent()?.replace('RoleSelection');
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      {children.map(c=><ReceiveNotices key={"notices:"+c.id} id={c.id} name={c.name}/>)}
      {children.map(c=><UsageAlerts key={c.id} id={c.id} name={c.name}/>)}
      <ScrollView
        key={selectedId ?? "home"}
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              fetchChildrenFromSupabase();
            }}
            tintColor={theme.colors.parentAccent}
          />
        }
      >
        {!selected && <>
        {/* Brand Header with Avatar & Greeting */}
        <View style={styles.header}>
          <View style={styles.brandRow}>
            {parentProfile.avatarUrl ? (
              <Image
                source={{ uri: parentProfile.avatarUrl }}
                style={styles.avatarImage}
              />
            ) : (
              <View style={styles.avatarPlaceholder}>
                <Ionicons name="person" size={20} color={theme.colors.parentAccent} />
              </View>
            )}
            <View>
              <Text style={styles.title}>¡Hola, {parentProfile.name}! 👋</Text>
              <Text style={styles.subtitleHeader}>Panel de Protección Familiar</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogoutAndSwitchRole}>
            <Ionicons name="log-out-outline" size={18} color={theme.colors.danger} />
            <Text style={styles.logoutButtonText}>Cerrar Sesión</Text>
          </TouchableOpacity>
        </View>

        </>}
        {/* Emergency SOS Banner */}
        {activeSosAlert && (
          <View style={styles.sosAlertCard}>
            <View style={styles.sosAlertHeader}>
              <MaterialCommunityIcons name="alert-octagon" size={32} color={theme.colors.white} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={styles.sosAlertTitle}>🚨 ¡ALERTA SOS EN VIVO!</Text>
                <Text style={styles.sosAlertSub}>
                  {children.find(c => c.id === activeSosAlert.childId)?.name} solicita ayuda.
                </Text>
              </View>
              <TouchableOpacity onPress={() => setActiveSosAlert(null)} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Ionicons name="close-circle" size={24} color={theme.colors.white} />
              </TouchableOpacity>
            </View>

            <View style={styles.sosAlertCoords}>
              <Ionicons name="location" size={16} color={theme.colors.white} />
              <Text style={styles.sosAlertCoordsText}>
                Coordenadas GPS: {activeSosAlert.latitude?.toFixed(4) ?? '—'}° N, {activeSosAlert.longitude?.toFixed(4) ?? '—'}° W
              </Text>
            </View>

            <View style={styles.sosAlertActions}>
              <TouchableOpacity
                style={styles.sosAlertActionBtn}
                activeOpacity={0.88}
                onPress={() => navigation.push('ParentMonitor', { childId: activeSosAlert.childId })}
              >
                <Ionicons name="navigate" size={16} color={theme.colors.danger} />
                <Text style={styles.sosAlertActionBtnText}>Ver en Mapa / Monitorear</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.sosAlertDismissBtn}
                onPress={() => setActiveSosAlert(null)}
              >
                <Text style={styles.sosAlertDismissText}>Descartar</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {!selected ? <>
          <Text style={styles.sectionTitle}>Dispositivos supervisados</Text>
          {loading && !children.length ? <ActivityIndicator color={theme.colors.parentAccent} /> :
            !children.length ? <Text style={styles.suiteCardSub}>Vincula un teléfono para empezar.</Text> :
            children.map(child => (
              <TouchableOpacity key={child.id} accessibilityRole="button"
                accessibilityLabel={'Abrir ficha de ' + child.name}
                style={[styles.childCard, {flexDirection:'row', alignItems:'center'}]}
                onPress={() => { showSettings(false); selectDevice(child.id); }}>
                <View style={styles.childAvatar}>
                  <Ionicons name="phone-portrait-outline" size={24} color={theme.colors.parentAccent} />
                </View>
                <View style={{flex:1, marginHorizontal:14, gap:5}}>
                  <Text style={styles.childName}>{child.name}</Text>
                  <ConnectionBadge device={child.device} childId={child.id} />
                  {children.some(c => c.id !== child.id && c.name === child.name) &&
                    <Text style={styles.suiteCardSub}>ID · {child.id.slice(-6)}</Text>}
                </View>
                <Ionicons name="chevron-forward" size={22} color="#38BDF8" />
              </TouchableOpacity>
            ))}
          <TouchableOpacity style={styles.viewUsageReportsBtn} onPress={() => navigation.navigate('ParentLinkQR')}>
            <Text style={styles.viewUsageReportsTitle}>＋ Vincular dispositivo</Text>
            <Ionicons name="qr-code-outline" size={20} color="#38BDF8" />
          </TouchableOpacity>
          <View style={styles.familySettings}>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:settings}}
              style={styles.settingsHeader} onPress={()=>showSettings(!settings)}>
              <Ionicons name="settings-outline" color="#A5B4FC" size={20}/>
              <Text style={[styles.settingsTitle,{flex:1}]}>Ajustes familiares</Text>
              <Ionicons name={settings?'chevron-up':'chevron-down'} color="#A5B4FC" size={18}/>
            </TouchableOpacity>
            {settings && <>
              <TouchableOpacity accessibilityRole="button" style={styles.settingsRow} onPress={()=>{
                setNewAdminPin('');
                setConfirmAdminPin('');
                setIsPinModalVisible(true);
              }}>
                <View style={[styles.settingsIcon,{backgroundColor:'#183B54'}]}>
                  <Ionicons name="key-outline" size={21} color="#60D2FF"/>
                </View>
                <View style={{flex:1}}>
                  <Text style={styles.settingsTitle}>PIN de administrador</Text>
                  <Text style={styles.settingsDetail}>Cambiar el PIN familiar</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8"/>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button" style={styles.settingsRow} onPress={async()=>{
                const result=await notificationService.enableParentAlerts();
                if(Platform.OS==='web')window.alert(result);
                else Alert.alert('Kibbo',result);
              }}>
                <View style={[styles.settingsIcon,{backgroundColor:'#3B3227'}]}>
                  <MaterialCommunityIcons name="bell-ring-outline" size={21} color="#FBBF24"/>
                </View>
                <View style={{flex:1}}>
                  <Text style={styles.settingsTitle}>Alertas SOS y de batería</Text>
                  <Text style={styles.settingsDetail}>Activar en este equipo</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color="#94A3B8"/>
              </TouchableOpacity>
            </>}
          </View>
        </> : <>
          <TouchableOpacity style={styles.stealthHintRow} onPress={() => selectDevice(null)}>
            <Ionicons name="arrow-back" size={20} color="#38BDF8" />
            <Text style={styles.viewUsageReportsTitle}>Mis dispositivos</Text>
          </TouchableOpacity>
          
              <View key={selected.id} style={styles.childCard}>
                {/* Child Header */}
                <View style={styles.childHeader}>
                  <View style={styles.childAvatar}>
                    <FontAwesome5 name="user-astronaut" size={24} color={theme.colors.parentAccent} />
                  </View>
                  <View style={{ flex: 1, marginLeft: theme.spacing.md }}>
                    <Text style={styles.childName}>{selected.name}</Text>
                    {/* Real-time Telemetry Row: Online, Battery %, GPS status */}
                    <View style={styles.statusRow}>
                      <ConnectionBadge device={selected.device} childId={selected.id} />
                      {/* GPS Badge */}
                      <View style={styles.telemetryBadge}>
                        <Ionicons
                          name="navigate"
                          size={11}
                          color={selected.device.isGpsOn ? theme.colors.parentAccent : theme.colors.textMuted}
                        />
                        <Text
                          style={[
                            styles.telemetryBadgeText,
                            { color: selected.device.isGpsOn ? theme.colors.parentAccent : theme.colors.textMuted },
                          ]}
                        >
                          {selected.device.isGpsOn ? 'Ubicación permitida' : 'Ubicación pendiente'}
                        </Text>
                      </View>
                    </View>
                  </View>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    {selected.isLocked && (
                      <View style={styles.lockedBadge}>
                        <Ionicons name="lock-closed" size={13} color={theme.colors.danger} />
                        <Text style={styles.lockedText}>Bloqueado</Text>
                      </View>
                    )}
                    <TouchableOpacity
                      style={styles.deleteChildBtn}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      onPress={() => handleDeleteChild(selected.id, selected.name)}
                    >
                      <Ionicons name="trash-outline" size={16} color="#94A3B8" />
                    </TouchableOpacity>
                  </View>
                </View>

                <BatteryPanel device={selected.device} childId={selected.id} />

                {/* Actions */}
                <View style={styles.actionsRow}>
                  <TouchableOpacity
                    style={[
                      styles.actionButton,
                      selected.isLocked ? styles.actionUnlock : styles.actionLock,
                    ]}
                    onPress={() => handleToggleLock(selected.id, selected.isLocked)}
                  >
                    <Ionicons
                      name={selected.isLocked ? 'lock-open-outline' : 'lock-closed-outline'}
                      size={17}
                      color={theme.colors.white}
                    />
                    <Text style={styles.actionButtonText}>
                      {selected.isLocked ? 'Desbloquear' : 'Pausa Familiar'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionButton, styles.actionMonitor]}
                    onPress={() => navigation.push('ParentMonitor', { childId: selected.id })}
                  >
                    <Ionicons name="videocam-outline" size={17} color={theme.colors.white} />
                    <Text style={styles.actionButtonText}>GPS y monitor</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.actionButton, styles.actionRules]}
                    onPress={() => navigation.navigate('ParentRules', { childId: selected.id })}
                  >
                    <Ionicons name="options-outline" size={17} color={theme.colors.white} />
                    <Text style={styles.actionButtonText}>Reglas</Text>
                  </TouchableOpacity>
                </View>
                <TouchableOpacity style={styles.viewUsageReportsBtn}
                  onPress={() => navigation.push('NotificationHistory', {childId:selected.id})}>
                  <Text style={styles.viewUsageReportsTitle}>Historial de alertas de Kibbo</Text>
                  <Ionicons name="chevron-forward" size={18} color="#38BDF8"/>
                </TouchableOpacity>
                <ParentNotices key={"prefs:"+selected.id} id={selected.id}/>
                <ParentUsage key={selected.id} id={selected.id} initial={selected.dailyTimeLimitMinutes}
                  onSave={value=>setChildren(list=>list.map(c=>c.id===selected.id ? {...c,dailyTimeLimitMinutes:value}:c))}/>

                {/* Botón informativo de app oculta / cómo abrirla o restaurarla */}
                <TouchableOpacity
                  style={styles.stealthHintRow}
                  activeOpacity={0.82}
                  onPress={() => setIsUnhideModalVisible(true)}
                >
                  <Ionicons name="eye-off-outline" size={15} color="#818CF8" />
                  <Text style={styles.stealthHintText}>
                    ¿La app está oculta en este celular? <Text style={{ fontWeight: '700', color: '#C7D2FE' }}>Toca aquí para ver cómo abrirla o restaurarla</Text>
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color="#818CF8" />
                </TouchableOpacity>

                <PermissionsPanel key={selected.id} id={selected.id}/>
              </View>
        </>}
      </ScrollView>

      {/* ── MODAL: ASIGNAR NUEVA CONTRASEÑA / PIN DE ADMINISTRADOR ── */}
      <Modal
        visible={isPinModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setIsPinModalVisible(false)}
      >
        <View style={styles.pinModalOverlay}>
          <View style={styles.pinModalCard}>
            <View style={styles.pinModalIconCircle}>
              <Ionicons name="key" size={32} color="#F59E0B" />
            </View>

            <Text style={styles.pinModalTitle}>Contraseña de Administrador</Text>
            <Text style={styles.pinModalDesc}>
              Asigna o actualiza el PIN maestro. Este PIN es obligatorio para desinstalar, desvincular o desbloquear dispositivos de tus hijos.
            </Text>

            <View style={styles.currentPinBanner}>
              <Text style={styles.currentPinLabel}>PIN ACTUAL:</Text>
              <Text style={styles.currentPinValue}>{currentAdminPin}</Text>
            </View>

            <View style={styles.pinInputGroup}>
              <Text style={styles.inputFieldLabel}>Nuevo PIN (4 a 6 dígitos):</Text>
              <TextInput
                style={styles.pinInputField}
                placeholder="Ej. 1234"
                placeholderTextColor="#64748B"
                keyboardType="numeric"
                maxLength={6}
                secureTextEntry
                value={newAdminPin}
                onChangeText={setNewAdminPin}
              />
            </View>

            <View style={styles.pinInputGroup}>
              <Text style={styles.inputFieldLabel}>Confirmar Nuevo PIN:</Text>
              <TextInput
                style={styles.pinInputField}
                placeholder="Repite el nuevo PIN"
                placeholderTextColor="#64748B"
                keyboardType="numeric"
                maxLength={6}
                secureTextEntry
                value={confirmAdminPin}
                onChangeText={setConfirmAdminPin}
              />
            </View>

            <View style={styles.pinModalButtonsRow}>
              <TouchableOpacity
                style={styles.pinCancelBtn}
                onPress={() => setIsPinModalVisible(false)}
              >
                <Text style={styles.pinCancelBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.pinConfirmBtn}
                onPress={handleSaveNewAdminPin}
                disabled={isSavingPin}
              >
                {isSavingPin ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.pinConfirmBtnText}>Guardar PIN</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ── MODAL: CÓMO ABRIR O DESOCULTAR LA APP DEL HIJO ── */}
      <Modal
        visible={isUnhideModalVisible}
        animationType="fade"
        transparent
        onRequestClose={() => setIsUnhideModalVisible(false)}
      >
        <View style={styles.pinModalOverlay}>
          <View style={styles.unhideModalCard}>
            <View style={styles.unhideModalHeader}>
              <View style={styles.unhideIconCircle}>
                <Ionicons name="eye-outline" size={26} color="#818CF8" />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.unhideModalTitle}>Recuperar Visibilidad de la App</Text>
                <Text style={styles.unhideModalSub}>Guía para abrir o desocultar Kibbo en el teléfono de tu hijo</Text>
              </View>
              <TouchableOpacity onPress={() => setIsUnhideModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
                <Ionicons name="close" size={22} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 370, width: '100%', marginVertical: 10 }} showsVerticalScrollIndicator={false}>
              {/* Opción 1: Desocultar Remotamente */}
              <View style={styles.unhideOptionBox}>
                <View style={styles.unhideOptionBadge}>
                  <Text style={styles.unhideOptionBadgeText}>OPCIÓN 1: REMOTA (RECOMENDADA)</Text>
                </View>
                <Text style={styles.unhideOptionTitle}>Hacer visible el icono por internet</Text>
                <Text style={styles.unhideOptionDesc}>
                  Envía una señal instantánea al celular de tu hijo para que el icono vuelva a aparecer en su menú sin necesidad de manipular su teléfono.
                </Text>

                <TouchableOpacity
                  style={styles.remoteUnhideBtn}
                  activeOpacity={0.85}
                  onPress={handleRemoteUnhideApp}
                  disabled={isSendingUnhideCommand}
                >
                  {isSendingUnhideCommand ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <>
                      <Ionicons name="send" size={16} color="#FFFFFF" />
                      <Text style={styles.remoteUnhideBtnText}>Restaurar Icono Remotamente</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              {/* Opción 2: Marcador Telefónico Físico */}
              <View style={styles.unhideOptionBox}>
                <View style={styles.unhideOptionBadge}>
                  <Text style={styles.unhideOptionBadgeText}>OPCIÓN 2: MARCADOR DE LLAMADAS</Text>
                </View>
                <Text style={styles.unhideOptionTitle}>Código Secreto en el Teléfono</Text>
                <Text style={styles.unhideOptionDesc}>
                  Abre la app de llamadas en el celular del hijo y marca el código:
                </Text>
                <View style={styles.codePillBox}>
                  <Ionicons name="keypad" size={18} color="#38BDF8" />
                  <Text style={styles.codePillNumber}>*#54226#</Text>
                </View>
                <Text style={styles.codePillHint}>La aplicación se abrirá de inmediato en pantalla.</Text>
              </View>

              {/* Opción 3: Enlace Navegador */}
              <View style={styles.unhideOptionBox}>
                <View style={styles.unhideOptionBadge}>
                  <Text style={styles.unhideOptionBadgeText}>OPCIÓN 3: ENLACE RÁPIDO EN NAVEGADOR</Text>
                </View>
                <Text style={styles.unhideOptionTitle}>Desde Google Chrome</Text>
                <Text style={styles.unhideOptionDesc}>
                  Escribe en la barra de direcciones de Chrome del celular del hijo:
                </Text>
                <View style={styles.codePillBox}>
                  <Ionicons name="globe-outline" size={18} color="#10B981" />
                  <Text style={[styles.codePillNumber, { color: '#10B981' }]}>kibbo://settings</Text>
                </View>
              </View>

              {/* Opción 4: PIN de Administrador */}
              <View style={[styles.unhideOptionBox, { borderColor: '#F59E0B' }]}>
                <View style={[styles.unhideOptionBadge, { backgroundColor: 'rgba(245, 158, 11, 0.2)' }]}>
                  <Text style={[styles.unhideOptionBadgeText, { color: '#F59E0B' }]}>PIN MAESTRO REQUERIDO</Text>
                </View>
                <Text style={styles.unhideOptionDesc}>
                  Para cambiar ajustes o desvincular la app una vez abierta, se exigirá tu PIN actual: <Text style={{ color: '#F8FAFC', fontWeight: '800' }}>{currentAdminPin}</Text>
                </Text>
                <TouchableOpacity
                  style={{
                    marginTop: 10,
                    backgroundColor: '#F59E0B',
                    paddingVertical: 10,
                    paddingHorizontal: 16,
                    borderRadius: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                  }}
                  onPress={() => {
                    setIsUnhideModalVisible(false);
                    setIsPinModalVisible(true);
                  }}
                >
                  <Ionicons name="key-outline" size={16} color="#FFFFFF" />
                  <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>Cambiar este PIN</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>

            <TouchableOpacity
              style={styles.unhideCloseBtn}
              onPress={() => setIsUnhideModalVisible(false)}
            >
              <Text style={styles.unhideCloseBtnText}>Entendido</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Modal para Cambiar el PIN de Administrador */}
      <Modal
        visible={isPinModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIsPinModalVisible(false)}
      >
        <View style={styles.pinModalOverlay}>
          <View style={[styles.unhideModalCard, { maxHeight: '80%' }]}>
            <View style={{ alignItems: 'center', marginBottom: 16 }}>
              <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: 'rgba(245, 158, 11, 0.15)', alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
                <Ionicons name="shield-checkmark" size={28} color="#F59E0B" />
              </View>
              <Text style={styles.unhideModalTitle}>Cambiar PIN Maestro</Text>
              <Text style={[styles.unhideModalSub, { textAlign: 'center' }]}>
                Este PIN se usará para autorizar desinstalaciones o cambiar ajustes en el celular de tus hijos.
              </Text>
            </View>

            <View style={{ width: '100%', marginBottom: 16 }}>
              <Text style={{ color: '#94A3B8', fontSize: 13, marginBottom: 6, fontWeight: '600' }}>Nuevo PIN (4 dígitos numéricos):</Text>
              <TextInput
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.7)',
                  borderWidth: 1,
                  borderColor: 'rgba(255, 255, 255, 0.15)',
                  borderRadius: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  color: '#FFFFFF',
                  fontSize: 18,
                  textAlign: 'center',
                  letterSpacing: 4,
                  fontWeight: '700',
                }}
                value={newAdminPin}
                onChangeText={setNewAdminPin}
                placeholder="Ej. 1234"
                placeholderTextColor="#64748B"
                keyboardType="numeric"
                maxLength={6}
                secureTextEntry
              />
            </View>

            <View style={{ width: '100%', marginBottom: 24 }}>
              <Text style={{ color: '#94A3B8', fontSize: 13, marginBottom: 6, fontWeight: '600' }}>Confirmar Nuevo PIN:</Text>
              <TextInput
                style={{
                  backgroundColor: 'rgba(15, 23, 42, 0.7)',
                  borderWidth: 1,
                  borderColor: 'rgba(255, 255, 255, 0.15)',
                  borderRadius: 12,
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  color: '#FFFFFF',
                  fontSize: 18,
                  textAlign: 'center',
                  letterSpacing: 4,
                  fontWeight: '700',
                }}
                value={confirmAdminPin}
                onChangeText={setConfirmAdminPin}
                placeholder="Repite el PIN"
                placeholderTextColor="#64748B"
                keyboardType="numeric"
                maxLength={6}
                secureTextEntry
              />
            </View>

            <View style={{ flexDirection: 'row', gap: 12, width: '100%' }}>
              <TouchableOpacity
                style={{
                  flex: 1,
                  backgroundColor: 'rgba(255, 255, 255, 0.08)',
                  paddingVertical: 14,
                  borderRadius: 12,
                  alignItems: 'center',
                }}
                onPress={() => {
                  setIsPinModalVisible(false);
                  setNewAdminPin('');
                  setConfirmAdminPin('');
                }}
              >
                <Text style={{ color: '#94A3B8', fontWeight: '700' }}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={{
                  flex: 1,
                  backgroundColor: '#F59E0B',
                  paddingVertical: 14,
                  borderRadius: 12,
                  alignItems: 'center',
                }}
                disabled={isSavingPin}
                onPress={handleSaveNewAdminPin}
              >
                <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>
                  {isSavingPin ? 'Guardando...' : 'Guardar PIN'}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    padding: theme.spacing.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarImage: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 2,
    borderColor: theme.colors.parentAccent,
  },
  avatarPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(14, 165, 233, 0.15)',
    borderWidth: 2,
    borderColor: theme.colors.parentAccent,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.text,
    fontSize: 20,
    fontWeight: '700',
  },
  subtitleHeader: {
    fontSize: 13,
    fontWeight: '600',
    color: '#38BDF8',
    marginTop: 3,
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(239, 68, 68, 0.12)',
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
  },
  logoutButtonText: {
    ...theme.typography.caption,
    color: theme.colors.danger,
    fontWeight: '700',
  },
  suiteSection: {
    marginBottom: theme.spacing.lg,
  },
  suiteSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.sm,
  },
  suiteSectionTitle: {
    ...theme.typography.h3,
    color: theme.colors.text,
    fontSize: 17,
  },
  freeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: theme.borderRadius.full,
    gap: 4,
  },
  freeBadgeText: {
    ...theme.typography.caption,
    color: theme.colors.success,
    fontSize: 10,
    fontWeight: '700',
  },
  suiteGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  familySettings:{marginVertical:16,borderRadius:18,overflow:'hidden',backgroundColor:'#1B273B',borderColor:'#33445E',borderWidth:1},
  settingsHeader:{flexDirection:'row',alignItems:'center',gap:10,padding:16,backgroundColor:'#202D46'},
  settingsRow:{flexDirection:'row',alignItems:'center',gap:12,paddingVertical:16,marginHorizontal:14,borderTopWidth:1,borderTopColor:'#33445E'},
  settingsIcon:{width:40,height:40,borderRadius:13,alignItems:'center',justifyContent:'center'},
  settingsTitle:{fontSize:15,lineHeight:20,fontWeight:'600',color:'#F1F5F9'},
  settingsDetail:{fontSize:13,lineHeight:18,marginTop:3,color:'#B2C2D8'},
  suiteCardSub: {
    ...theme.typography.caption,
    color: '#38BDF8',
    fontSize: 10,
    marginTop: 2,
    lineHeight: 13,
  },
  sectionTitle: {
    ...theme.typography.h3,
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  childCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    marginBottom: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    ...theme.shadows.card,
  },
  childHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  childAvatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(14, 165, 233, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  childName: {
    ...theme.typography.h3,
    color: theme.colors.text,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    gap: 6,
    flexWrap: 'wrap',
  },
  onlineDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  telemetryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceCard,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: theme.borderRadius.full,
    gap: 4,
  },
  telemetryBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.textSecondary,
  },
  lockedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(239, 68, 68, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
    gap: 4,
  },
  lockedText: {
    ...theme.typography.caption,
    color: theme.colors.danger,
    fontWeight: '700',
  },
  timeSection: {
    marginVertical: theme.spacing.sm,
  },
  timeLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  timeLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  timeValue: {
    ...theme.typography.caption,
    color: theme.colors.parentAccent,
    fontWeight: '700',
  },
  progressBarBackground: {
    height: 8,
    backgroundColor: theme.colors.surfaceCard,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: theme.colors.parentAccent,
    borderRadius: 4,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: theme.spacing.md,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: theme.borderRadius.md,
    gap: 5,
  },
  actionLock: {
    backgroundColor: theme.colors.danger,
  },
  actionUnlock: {
    backgroundColor: theme.colors.success,
  },
  actionMonitor: {
    backgroundColor: theme.colors.parentAccent,
  },
  actionRules: {
    backgroundColor: theme.colors.surfaceCard,
  },
  actionButtonText: {
    ...theme.typography.caption,
    color: theme.colors.white,
    fontWeight: '600',
  },
  notifSectionCard: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.xl,
    ...theme.shadows.card,
  },
  notifHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  notifIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  notifSectionTitle: {
    ...theme.typography.bodyBold,
    color: theme.colors.text,
  },
  notifSectionSub: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
  },
  notifItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surfaceCard,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginBottom: 8,
    gap: 12,
  },
  appNamePill: {
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  appNameText: {
    fontSize: 11,
    fontWeight: '700',
    color: theme.colors.warning,
  },
  notifItemTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  notifItemTitle: {
    ...theme.typography.caption,
    fontWeight: '700',
    color: theme.colors.text,
    flex: 1,
  },
  notifItemTime: {
    ...theme.typography.caption,
    fontSize: 10,
    color: '#94A3B8',
    marginLeft: 6,
  },
  notifItemMessage: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginTop: 2,
    fontSize: 12,
    lineHeight: 16,
  },
  viewAllNotifsFooterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    gap: 8,
  },
  viewAllNotifsFooterText: {
    ...theme.typography.caption,
    color: '#38BDF8',
    fontWeight: '700',
    fontSize: 12,
  },
  sosAlertCard: {
    backgroundColor: theme.colors.danger,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.lg,
    ...theme.shadows.glowDanger,
  },
  sosAlertHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  sosAlertTitle: {
    ...theme.typography.bodyBold,
    color: theme.colors.white,
    fontSize: 16,
  },
  sosAlertSub: {
    ...theme.typography.caption,
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 2,
  },
  sosAlertCoords: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: theme.borderRadius.sm,
    gap: 6,
    marginBottom: 10,
  },
  sosAlertCoordsText: {
    ...theme.typography.caption,
    color: theme.colors.white,
    fontWeight: '700',
  },
  sosAlertActions: {
    flexDirection: 'row',
    gap: 10,
  },
  sosAlertActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.white,
    paddingVertical: 10,
    borderRadius: theme.borderRadius.md,
    gap: 6,
  },
  sosAlertActionBtnText: {
    ...theme.typography.caption,
    color: theme.colors.danger,
    fontWeight: '700',
  },
  sosAlertDismissBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: theme.borderRadius.md,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  sosAlertDismissText: {
    ...theme.typography.caption,
    color: theme.colors.white,
    fontWeight: '600',
  },
  // Botón Ver Reportes de Uso en la Tarjeta
  viewUsageReportsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(56, 189, 248, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    borderRadius: theme.borderRadius.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 10,
    marginBottom: 6,
  },
  deleteChildBtn: {
    padding: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(30, 41, 59, 0.6)',
  },
  viewUsageReportsLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
    marginRight: 8,
  },
  viewUsageReportsIcon: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  viewUsageReportsTitle: {
    ...theme.typography.bodyBold,
    color: '#F8FAFC',
    fontSize: 13,
  },
  viewUsageReportsSub: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 1,
  },
  viewUsageReportsRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  viewUsageReportsBadgeBox: {
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.35)',
  },
  viewUsageReportsBadgeText: {
    color: '#38BDF8',
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },

  // Modal de Reportes de Bienestar Digital
  reportModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.78)',
    justifyContent: 'flex-end',
  },
  reportModalContent: {
    backgroundColor: '#070D1E',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: theme.spacing.lg,
    maxHeight: '90%',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.25)',
    ...theme.shadows.card,
  },
  reportModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(51, 65, 85, 0.4)',
  },
  reportIconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reportModalTitle: {
    ...theme.typography.h3,
    color: '#F8FAFC',
    fontSize: 17,
  },
  reportModalSub: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 11.5,
    marginTop: 2,
  },
  reportCloseBtn: {
    padding: 6,
    borderRadius: 20,
    backgroundColor: 'rgba(30, 41, 59, 0.7)',
  },
  reportScrollBody: {
    marginTop: 12,
  },
  reportSummaryCard: {
    backgroundColor: '#0F172A',
    borderRadius: theme.borderRadius.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.2)',
    marginBottom: 16,
  },
  reportSummaryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  reportSummaryLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: '#94A3B8',
    letterSpacing: 0.5,
  },
  reportBigHours: {
    fontSize: 26,
    fontWeight: '900',
    color: '#38BDF8',
  },
  reportLimitText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
  },
  reportHealthBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
    borderWidth: 1,
    borderColor: 'rgba(16, 185, 129, 0.3)',
  },
  reportHealthBadgeText: {
    color: '#10B981',
    fontSize: 11,
    fontWeight: '700',
  },
  stackedBarContainer: {
    flexDirection: 'row',
    height: 12,
    borderRadius: 6,
    overflow: 'hidden',
    backgroundColor: '#1E293B',
    marginBottom: 10,
  },
  stackedSegment: {
    height: '100%',
  },
  reportLimitWarning: {
    ...theme.typography.caption,
    color: '#CBD5E1',
    fontSize: 11,
  },
  reportSectionHeader: {
    ...theme.typography.bodyBold,
    color: '#F8FAFC',
    fontSize: 14,
    marginTop: 8,
    marginBottom: 10,
  },
  categoryCard: {
    backgroundColor: '#0F172A',
    borderRadius: theme.borderRadius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 8,
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  categoryIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    justifyContent: 'center',
    alignItems: 'center',
  },
  categoryNameText: {
    ...theme.typography.bodyBold,
    color: '#F8FAFC',
    fontSize: 13,
  },
  categoryAppsText: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 11,
    marginTop: 1,
  },
  categoryTimeText: {
    fontSize: 13,
    fontWeight: '800',
  },
  categoryPctText: {
    fontSize: 10,
    color: '#94A3B8',
  },
  categoryBarBackground: {
    height: 6,
    backgroundColor: '#1E293B',
    borderRadius: 3,
    overflow: 'hidden',
  },
  categoryBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  topAppsCard: {
    backgroundColor: '#0F172A',
    borderRadius: theme.borderRadius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 12,
  },
  topAppRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(30, 41, 59, 0.6)',
  },
  rankBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(56, 189, 248, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  rankBadgeText: {
    color: '#38BDF8',
    fontSize: 10,
    fontWeight: '800',
  },
  appMiniIcon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
  },
  topAppName: {
    ...theme.typography.bodyBold,
    color: '#F8FAFC',
    fontSize: 13,
  },
  topAppCategory: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 10.5,
  },
  topAppTime: {
    ...theme.typography.bodyBold,
    color: '#38BDF8',
    fontSize: 13,
  },
  weeklyChartCard: {
    backgroundColor: '#0F172A',
    borderRadius: theme.borderRadius.lg,
    padding: 14,
    borderWidth: 1,
    borderColor: '#1E293B',
    marginBottom: 12,
  },
  weeklyBarsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    height: 110,
    paddingBottom: 6,
  },
  weeklyCol: {
    alignItems: 'center',
    flex: 1,
  },
  weeklyHourText: {
    fontSize: 9.5,
    color: '#94A3B8',
    marginBottom: 4,
    fontWeight: '600',
  },
  weeklyBarBack: {
    width: 14,
    height: 70,
    backgroundColor: '#1E293B',
    borderRadius: 7,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  weeklyBarFill: {
    width: '100%',
    backgroundColor: 'rgba(56, 189, 248, 0.45)',
    borderRadius: 7,
  },
  weeklyBarFillCurrent: {
    backgroundColor: '#38BDF8',
  },
  weeklyDayLabel: {
    fontSize: 10.5,
    color: '#94A3B8',
    marginTop: 6,
    fontWeight: '600',
  },
  weeklyDayLabelCurrent: {
    color: '#38BDF8',
    fontWeight: '800',
  },
  weeklyAverageRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  weeklyAverageText: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 11,
  },
  insightBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.1)',
    borderRadius: theme.borderRadius.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.25)',
    marginBottom: 16,
  },
  insightIconBox: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(245, 158, 11, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  insightTitle: {
    ...theme.typography.bodyBold,
    color: '#F8FAFC',
    fontSize: 13,
  },
  insightSub: {
    ...theme.typography.caption,
    color: '#CBD5E1',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  reportModalFooter: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#1E293B',
  },
  reportAdjustRulesBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.parentAccent,
    paddingVertical: 12,
    borderRadius: theme.borderRadius.md,
    gap: 6,
  },
  reportAdjustRulesBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  reportDoneBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: theme.borderRadius.md,
    backgroundColor: '#1E293B',
    justifyContent: 'center',
    alignItems: 'center',
  },
  reportDoneBtnText: {
    color: '#CBD5E1',
    fontWeight: '600',
    fontSize: 13,
  },
  pinHeaderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.3)',
  },
  pinHeaderButtonText: {
    ...theme.typography.caption,
    color: '#F59E0B',
    fontWeight: '700',
    fontSize: 12,
  },
  pinModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  pinModalCard: {
    backgroundColor: '#0F172A',
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    padding: 24,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  pinModalIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  pinModalTitle: {
    ...theme.typography.h3,
    color: '#F8FAFC',
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  pinModalDesc: {
    ...theme.typography.caption,
    color: '#94A3B8',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 16,
  },
  currentPinBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    width: '100%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 16,
  },
  currentPinLabel: {
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  currentPinValue: {
    color: '#F59E0B',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 2,
  },
  pinInputGroup: {
    width: '100%',
    marginBottom: 14,
  },
  inputFieldLabel: {
    ...theme.typography.caption,
    color: '#CBD5E1',
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 6,
  },
  pinInputField: {
    backgroundColor: '#1E293B',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    color: '#F8FAFC',
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#334155',
    textAlign: 'center',
    fontWeight: '700',
    letterSpacing: 2,
  },
  pinModalButtonsRow: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 8,
  },
  pinCancelBtn: {
    flex: 1,
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  pinCancelBtnText: {
    color: '#94A3B8',
    fontWeight: '700',
    fontSize: 13,
  },
  pinConfirmBtn: {
    flex: 1,
    backgroundColor: '#F59E0B',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  pinConfirmBtnText: {
    color: '#000000',
    fontWeight: '800',
    fontSize: 13,
  },
  stealthHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(99, 102, 241, 0.1)',
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: theme.borderRadius.md,
    marginTop: 10,
    marginBottom: 4,
    borderWidth: 1,
    borderColor: 'rgba(99, 102, 241, 0.22)',
  },
  stealthHintText: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 11.5,
    flex: 1,
    marginLeft: 8,
  },
  unhideModalCard: {
    backgroundColor: '#0F172A',
    width: '100%',
    maxWidth: 420,
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
    borderColor: '#334155',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
  },
  unhideModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#1E293B',
  },
  unhideIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(129, 140, 248, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  unhideModalTitle: {
    ...theme.typography.bodyBold,
    color: '#F8FAFC',
    fontSize: 16,
    fontWeight: '700',
  },
  unhideModalSub: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 11.5,
    marginTop: 2,
  },
  unhideOptionBox: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
    marginBottom: 10,
  },
  unhideOptionBadge: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(129, 140, 248, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginBottom: 6,
  },
  unhideOptionBadgeText: {
    color: '#818CF8',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  unhideOptionTitle: {
    ...theme.typography.bodyBold,
    color: '#F8FAFC',
    fontSize: 14,
    marginBottom: 4,
  },
  unhideOptionDesc: {
    ...theme.typography.caption,
    color: '#94A3B8',
    fontSize: 12,
    lineHeight: 16,
  },
  remoteUnhideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#6366F1',
    paddingVertical: 10,
    borderRadius: 8,
    marginTop: 10,
  },
  remoteUnhideBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  codePillBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#0F172A',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    marginTop: 6,
    gap: 8,
  },
  codePillNumber: {
    color: '#38BDF8',
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 1.5,
  },
  codePillHint: {
    ...theme.typography.caption,
    color: '#64748B',
    fontSize: 11,
    marginTop: 4,
  },
  unhideCloseBtn: {
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
    marginTop: 4,
  },
  unhideCloseBtnText: {
    color: '#F8FAFC',
    fontWeight: '700',
    fontSize: 13,
  },
});
