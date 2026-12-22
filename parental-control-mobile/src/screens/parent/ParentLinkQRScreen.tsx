import { provision } from '../../services/familyLink';
import { Linking, Platform } from 'react-native';
import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  ActivityIndicator,
  Share,
  TextInput,
  Alert,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import QRCode from 'react-native-qrcode-svg';
import { Ionicons, MaterialCommunityIcons, FontAwesome5 } from '@expo/vector-icons';
import { ParentStackParamList } from '../../types';
import { supabase } from '../../config/supabase';
import { randomUUID } from 'expo-crypto';
import { newPairingToken, remainingMs, withPairingDeadline } from '../../services/pairing';
import { theme } from '../../theme/theme';

type Props = {
  navigation: NativeStackNavigationProp<ParentStackParamList, 'ParentLinkQR'>;
};

interface SecureQrPayload {
  parent_id: string;
  child_id: string;
  token: string;
  link: Awaited<ReturnType<typeof provision>>;


}

export const ParentLinkQRScreen: React.FC<Props> = ({ navigation }) => {
  const [tokenReady, setTokenReady] = useState(false);
  const [childName, setChildName] = useState('');
  const [pairingPayload, setPairingPayload] = useState<SecureQrPayload | null>(null);
  const [generating, setGenerating] = useState(false);
  const [problem, setProblem] = useState('');
  const [seconds, setSeconds] = useState(0);
  const draft = React.useRef<SecureQrPayload | null>(null);
  const inFlight = React.useRef(false);

  const generateSecurePairingToken = async (targetChildName: string, previous?: SecureQrPayload | null) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setGenerating(true);
    setTokenReady(false);
    setPairingPayload(null);
    setProblem('');
    try {
      const payload = await withPairingDeadline(async signal => {
        const { data: sessionData } = await supabase.auth.getSession();
        const parent = sessionData.session?.user.id;
        if (!parent) throw new Error('SESSION');
        const name = targetChildName.trim();
        const current = previous ?? draft.current;
        const id = current?.child_id || 'child_' + randomUUID();
        const token = newPairingToken(current?.token);
        let query;
        if (current) {
          const change = supabase.from('children').update({ pairing_token: token, name })
            .eq('id', id).eq('parent_id', parent);
          query = current.token ? change.eq('pairing_token', current.token) : change.is('pairing_token', null);
        } else {
          query = supabase.from('children').insert({ id, parent_id: parent, name, pairing_token: token, daily_time_limit_minutes: 0 });
        }
        const saved = await query.select('id').abortSignal(signal).maybeSingle();
        if (saved.error) throw saved.error;
        if (!saved.data) throw new Error('CHANGED');
        const link = await provision(parent, id);
        return { parent_id: parent, child_id: id, token, link };
      });
      draft.current = payload;
      setSeconds(Math.ceil(remainingMs(payload.token) / 1000));
      setPairingPayload(payload);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      if (reason === 'CHANGED') draft.current = null;
      setProblem(reason === 'CHANGED' ? 'El QR ya se utilizó o se renovó en otro panel.' :
        reason === 'SESSION' ? 'Vuelve a iniciar sesión en el panel.' :
        reason === 'TIMEOUT' ? 'Sin respuesta en 15 segundos. Pulsa renovar.' :
        'No se pudo guardar el QR. Revisa la conexión y pulsa renovar.');
    } finally {
      inFlight.current = false;
      setGenerating(false);
      setTokenReady(true);
    }
  };

  useEffect(() => {
    const start = setTimeout(() => void generateSecurePairingToken(childName), 0);
    return () => clearTimeout(start);
  }, []);

  useEffect(() => {
    if (!pairingPayload) return;
    let checking = false;
    let active = true;
    const tick = setInterval(() => {
      const left = remainingMs(pairingPayload.token);
      setSeconds(Math.ceil(left / 1000));
      if (!left && navigation.isFocused()) void generateSecurePairingToken(childName, pairingPayload);
    }, 250);
    const poll = setInterval(async () => {
      if (checking || inFlight.current || !navigation.isFocused()) return;
      checking = true;
      try {
        const { data, error } = await withPairingDeadline(async signal =>
          await supabase.from('children').select('pairing_token')
            .eq('parent_id', pairingPayload.parent_id).eq('id', pairingPayload.child_id)
            .abortSignal(signal).maybeSingle());
        if (!active || error || inFlight.current || data?.pairing_token === pairingPayload.token) return;
        draft.current = null;
        setPairingPayload(null);
        setProblem(data?.pairing_token === null ? 'Teléfono vinculado. Ya puedes volver al panel.' : 'Este QR dejó de estar activo.');
      } catch { /* The conditional update also checks consumption at expiry. */ }
      finally { checking = false; }
    }, 4000);
    return () => { active = false; clearInterval(tick); clearInterval(poll); };
  }, [pairingPayload, navigation, childName]);

  const landingUrl = 'https://is.gd/kibboapp';
  const directApkUrl = 'https://expo.dev/artifacts/eas/SYO5TVBi-L25cbe8_jjPl9IB_tdH1ML3_ke2prdbOvg.apk';

  const handleShareApk = async () => {
    try {
      await Share.share({
        message: `🛡️ Kibbo - Seguridad Familiar\n\nDescarga la aplicación oficial de Kibbo para vincular y proteger el teléfono de tu hijo:\n${landingUrl}`,
        title: 'Kibbo - Seguridad Familiar',
      });
    } catch (error: any) {
      Alert.alert('Compartir', error.message || 'No se pudo abrir el menú para compartir.');
    }
  };

  const handleDirectDownload = async () => {
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(landingUrl, '_blank');
      } else {
        await Linking.openURL(landingUrl);
      }
    } catch (error: any) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.location.href = landingUrl;
      } else {
        Alert.alert('Descarga', error.message || 'No se pudo abrir la página de descarga.');
      }
    }
  };

  const qrString = pairingPayload ? JSON.stringify({ ...pairingPayload, name: childName.trim() }) : '';

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <ScrollView contentContainerStyle={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
          </TouchableOpacity>
          <Text style={styles.title}>Vincular con QR</Text>
          <View style={{ width: 40 }} />
        </View>

        <Text style={styles.subtitle}>
          Vincula el dispositivo del menor con cifrado único y verificación en tiempo real.
        </Text>

        {/* Child Profile Configuration */}
        <View style={styles.childConfigCard}>
          <Text style={styles.childConfigLabel}>Nombre del teléfono</Text>
          <View style={styles.inputRow}>
            <FontAwesome5 name="user-astronaut" size={18} color={theme.colors.parentAccent} style={styles.inputIcon} />
            <TextInput
              style={styles.childNameInput}
              value={childName}
              editable={!generating}
              onChangeText={value => { setChildName(value); setPairingPayload(null); setProblem("Pulsa renovar para generar el QR."); }}
              maxLength={40}
              placeholder="Escribe un nombre"
              onSubmitEditing={() => generateSecurePairingToken(childName, pairingPayload)}
              placeholderTextColor={theme.colors.textMuted}
            />
            <TouchableOpacity
              style={styles.refreshQrBtn}
              activeOpacity={0.8}
              disabled={generating}
              onPress={() => generateSecurePairingToken(childName, pairingPayload)}
            >
              <Ionicons name="refresh" size={18} color={theme.colors.white} />
            </TouchableOpacity>
          </View>
          <Text style={[styles.tokenLabel, { marginTop: 10, lineHeight: 19 }]}>
            Ponle un nombre aquí y pulsa ↻, o déjalo en blanco y nómbralo al vincularlo desde el celular.
          </Text>
        </View>

        {/* Two Action Buttons: Share Link & Direct Download */}
        {!__DEV__ && <View style={styles.actionButtonsRow}>
          <TouchableOpacity
            style={styles.shareLinkButton}
            activeOpacity={0.88}
            onPress={handleShareApk}
          >
            <MaterialCommunityIcons name="share-variant" size={20} color={theme.colors.white} />
            <Text style={styles.actionButtonText}>Compartir Enlace</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.downloadApkButton}
            activeOpacity={0.88}
            onPress={handleDirectDownload}
          >
            <Ionicons name="download-outline" size={20} color={theme.colors.white} />
            <Text style={styles.actionButtonText}>Descargar App</Text>
          </TouchableOpacity>
        </View>}

        {/* QR Code Container */}
        <View style={styles.qrCard}>
          <View style={styles.securityBadge}>
            <Ionicons name="shield-checkmark" size={14} color={theme.colors.success} />
            <Text style={styles.securityBadgeText}>{pairingPayload ? 'SE RENUEVA EN ' + seconds + ' s' : 'VINCULACIÓN'}</Text>
          </View>

          {!tokenReady || generating ? (
            <ActivityIndicator size="large" color={theme.colors.parentAccent} style={{ margin: 60 }} />
          ) : !pairingPayload || seconds === 0 ? (
            <Text style={styles.subtitle}>{problem}</Text>
          ) : (
            <View style={styles.qrWrapper}>
              <QRCode
                value={qrString}
                size={220}
                color="#0F172A"
                backgroundColor="#FFFFFF"
              />
            </View>
          )}

          {pairingPayload && seconds > 0 && (
            <View style={styles.tokenContainer}>
              <Text style={styles.tokenLabel}>¿No puedes escanear? Escribe estos 8 dígitos</Text>
              <Text style={styles.tokenCode}>{pairingPayload.token.split('_')[2]}</Text>
            </View>
          )}
        </View>

        {/* Clean Onboarding Steps */}
        <View style={styles.stepsCard}>
          <Text style={styles.stepsTitle}>Pasos de Vinculación:</Text>
          <View style={styles.stepRow}>
            <View style={styles.stepBadge}><Text style={styles.stepNumber}>1</Text></View>
            <Text style={styles.stepText}>
              {__DEV__ ? 'En Android abre Kibbo desde Expo Go. Comprueba que el escáner indique QR 3.' : 'Instala la versión actualizada de Kibbo en Android.'}
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.stepBadge}><Text style={styles.stepNumber}>2</Text></View>
            <Text style={styles.stepText}>
              Abre Kibbo en su celular y presiona «Dispositivo del Hijo».
            </Text>
          </View>
          <View style={styles.stepRow}>
            <View style={styles.stepBadge}><Text style={styles.stepNumber}>3</Text></View>
            <Text style={styles.stepText}>
              Escanea este código QR para vincular el dispositivo de forma única y segura.
            </Text>
          </View>
        </View>

        <TouchableOpacity style={styles.finishButton} onPress={() => navigation.goBack()}>
          <MaterialCommunityIcons name="check-circle-outline" size={20} color={theme.colors.white} />
          <Text style={styles.finishButtonText}>Volver al Panel de Padres</Text>
        </TouchableOpacity>
      </ScrollView>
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
    alignItems: 'center',
  },
  header: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: theme.spacing.md,
  },
  backButton: {
    padding: theme.spacing.xs,
  },
  title: {
    ...theme.typography.h2,
    color: theme.colors.text,
  },
  subtitle: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.md,
    lineHeight: 22,
  },
  childConfigCard: {
    width: '100%',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    marginBottom: theme.spacing.md,
  },
  childConfigLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginBottom: 8,
    fontWeight: '600',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  inputIcon: {
    marginRight: 10,
  },
  childNameInput: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: 10,
    paddingHorizontal: 12,
    color: theme.colors.text,
    fontSize: 14,
  },
  refreshQrBtn: {
    backgroundColor: theme.colors.parentAccent,
    padding: 11,
    borderRadius: theme.borderRadius.md,
    marginLeft: 8,
  },
  actionButtonsRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 12,
    marginBottom: theme.spacing.lg,
  },
  shareLinkButton: {
    flex: 1,
    backgroundColor: '#0284C7',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: theme.borderRadius.lg,
    gap: 8,
    shadowColor: '#0284C7',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  downloadApkButton: {
    flex: 1,
    backgroundColor: '#059669',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: theme.borderRadius.lg,
    gap: 8,
    shadowColor: '#059669',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    elevation: 4,
  },
  actionButtonText: {
    ...theme.typography.button,
    color: theme.colors.white,
    fontWeight: '700',
    fontSize: 13,
  },
  qrCard: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.xl,
    borderRadius: theme.borderRadius.xl,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.borderParent,
    width: '100%',
    marginBottom: theme.spacing.lg,
    ...theme.shadows.card,
  },
  securityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: theme.borderRadius.full,
    marginBottom: theme.spacing.md,
  },
  securityBadgeText: {
    ...theme.typography.caption,
    fontSize: 10,
    fontWeight: '700',
    color: theme.colors.success,
  },
  qrWrapper: {
    padding: 16,
    backgroundColor: theme.colors.white,
    borderRadius: theme.borderRadius.lg,
  },
  tokenContainer: {
    marginTop: theme.spacing.lg,
    alignItems: 'center',
  },
  tokenLabel: {
    ...theme.typography.caption,
    color: theme.colors.textSecondary,
    marginBottom: 4,
  },
  tokenCode: {
    ...theme.typography.h2,
    color: theme.colors.parentAccent,
    letterSpacing: 4,
    fontSize: 26,
    fontWeight: '700',
  },
  stepsCard: {
    width: '100%',
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.lg,
    borderRadius: theme.borderRadius.lg,
    marginBottom: theme.spacing.xl,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  stepsTitle: {
    ...theme.typography.h3,
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: theme.spacing.sm,
  },
  stepBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: theme.colors.parentAccent,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: theme.spacing.sm,
    marginTop: 2,
  },
  stepNumber: {
    color: theme.colors.white,
    fontWeight: '700',
    fontSize: 12,
  },
  stepText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    flex: 1,
    lineHeight: 20,
  },
  finishButton: {
    width: '100%',
    backgroundColor: theme.colors.parentAccent,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.lg,
    gap: 8,
    ...theme.shadows.glowParent,
  },
  finishButtonText: {
    ...theme.typography.button,
    color: theme.colors.white,
  },
});
