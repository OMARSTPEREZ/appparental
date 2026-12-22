import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Alert,
  ActivityIndicator,
  Platform,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { ChildStackParamList } from '../../types';
import { pairPhone, checkPairing, remainingMs } from '../../services/pairing';
import { theme } from '../../theme/theme';

type Props = {
  navigation: NativeStackNavigationProp<ChildStackParamList, 'ChildQRScanner'>;
};

export const ChildQRScannerScreen: React.FC<Props> = ({ navigation }) => {
  const [permission, requestPermission] = useCameraPermissions();
  const [scanned, setScanned] = useState(false);
  const [validating, setValidating] = useState(false);

  const [manual, setManual] = useState(Platform.OS === 'web');
  const [code, setCode] = useState('');
  useEffect(() => {
    if (!manual && permission?.status === 'undetermined') void requestPermission();
  }, [manual, permission?.status, requestPermission]);

  const [pending, setPending] = useState<{ raw: string; token: string } | null>(null);
  const [name, setName] = useState('');
  const [seconds, setSeconds] = useState(0);
  const busy = React.useRef(false);
  const saving = React.useRef(false);
  const retry = () => {
    busy.current = false;
    setScanned(false);
    setPending(null);
  };
  const switchMode = (value: boolean) => {
    retry();
    setCode('');
    setManual(value);
  };
  const close = () => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.getParent()?.reset({ index: 0, routes: [{ name: 'RoleSelection' }] });
  };
  useEffect(() => {
    if (!pending) return;
    const interval = setInterval(() => setSeconds(Math.ceil(remainingMs(pending.token) / 1000)), 250);
    return () => clearInterval(interval);
  }, [pending]);

  const busyMessage = 'Verificando código…';
  const handleBarCodeScanned = async ({ data }: { data: string }) => {
    if (busy.current || !navigation.isFocused()) return;
    busy.current = true;
    setScanned(true);
    await processCode(data, false);
  };

  const processCode = async (data: string, confirm: boolean) => {
    if (saving.current) return;
    saving.current = true;
    setValidating(true);
    try {
      if (!confirm) {
        const token = checkPairing(data);
        if (navigation.isFocused()) {
          setSeconds(Math.ceil(remainingMs(token) / 1000));
          const suggested = JSON.parse(data).name;
          if (typeof suggested === 'string' && suggested.trim()) setName(suggested.trim().slice(0, 40));
          setPending({ raw: data, token });
        }
        return;
      }
      await pairPhone(data, name, manual);
      if (!navigation.isFocused()) return;
      navigation.reset({ index: 0, routes: [{ name: 'ChildDashboard' }] });
    } catch (err) {
      if (!navigation.isFocused()) return;
      if (err instanceof Error && err.message === 'NAME') {
        Alert.alert('Falta el nombre', 'Escribe un nombre para este teléfono antes de vincularlo.');
        return;
      }
      const messages: Record<string, string> = {
        LIMIT: 'Espera un minuto antes de volver a escribir el código.',
        INVALID: 'Código incorrecto, vencido o utilizado. Usa el código actual del PC.',
        EXPIRED: 'El QR dura 60 segundos. Escanea el nuevo código y comprueba la hora automática del teléfono.',
        TIMEOUT: 'El servidor no confirmó el vínculo. Revisa en el PC si se guardó antes de reintentar.',
        DENIED: 'El servidor no autorizó la vinculación. Revisa los permisos de Supabase.',
        NETWORK: 'El servidor no pudo validar el QR. Revisa la conexión e inténtalo de nuevo.',
      };
      const message = err instanceof Error ? messages[err.message] : undefined;
      Alert.alert('Vinculación pendiente', message || 'No se pudo guardar el vínculo. Genera un QR nuevo.', [
        { text: 'Reintentar', onPress: retry },
        { text: manual ? 'Escanear QR' : 'Escribir código', onPress: () => switchMode(!manual) },
        { text: 'Salir', onPress: close },
      ], { cancelable: false });
    } finally {
      saving.current = false;
      if (navigation.isFocused()) setValidating(false);
    }
  };

  if (pending || manual) {
    const expired = !manual && seconds <= 0;
    const disabled = validating || (manual && code.length !== 8) || (!manual && !expired && !name.trim());
    return (
      <SafeAreaView style={[styles.safeArea, { backgroundColor: '#0F172A' }]}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 26, paddingTop: 72 }}>
          <Ionicons name="phone-portrait-outline" size={40} color="#34D399" />
          <Text style={{ color: 'white', fontSize: 25, fontWeight: '700', marginVertical: 16 }}>{manual ? 'Escribir código' : 'Nombra este teléfono'}</Text>
          {manual && <>
            <Text style={{ color: '#CBD5E1', marginTop: 8 }}>Escribe los 8 dígitos que aparecen debajo del QR en el PC. Cambian cada minuto.</Text>
            <TextInput autoFocus accessibilityLabel="Código de seguridad de ocho dígitos"
              keyboardType="number-pad" placeholder="00000000" placeholderTextColor="#64748B"
              value={code} onChangeText={text => setCode(text.replace(/[^0-9]/g, '').slice(0, 8))}
              editable={!validating} style={{ fontSize: 26, letterSpacing: 5, color: 'white',
                backgroundColor: '#1E293B', borderRadius: 12, padding: 15, marginVertical: 16, textAlign: 'center' }} />
            <Text style={{ color: 'white', fontSize: 18, fontWeight: '700', marginBottom: 8 }}>Nombre del teléfono</Text>
          </>}
          <Text style={{ color: '#CBD5E1', fontSize: 16, lineHeight: 23 }}>{manual ? 'Si ya lo nombraste en el PC, deja este campo en blanco. Si no, escribe un nombre aquí.' : 'Confirma o escribe el nombre que aparecerá en el panel familiar.'}</Text>
          <TextInput
            accessibilityLabel="Nombre del teléfono" autoFocus={!manual} maxLength={40}
            placeholder="Nombre del teléfono" placeholderTextColor="#94A3B8"
            value={name} onChangeText={setName} editable={!validating}
            style={{ padding: 16, color: 'white', fontSize: 18, backgroundColor: '#1E293B', borderRadius: 12, marginVertical: 18 }}
          />
          <Text style={{ color: expired ? '#FBBF24' : '#6EE7B7' }}>
            {manual ? '' : expired ? 'El QR venció. Escanea el nuevo código del PC. Conservaremos el nombre.' : 'El QR vence en ' + seconds + ' s'}
          </Text>
          <TouchableOpacity disabled={disabled}
            onPress={() => expired ? retry() : processCode(manual ? code : pending!.raw, true)}
            style={{ marginTop: 22, backgroundColor: '#34D399', padding: 16, borderRadius: 12, opacity: disabled ? 0.5 : 1 }}>
            <Text style={{ textAlign: 'center', color: '#042F2E', fontSize: 17, fontWeight: '700' }}>
              {validating ? 'Guardando…' : expired ? 'Escanear nuevo QR' : 'Guardar y vincular'}
            </Text>
          </TouchableOpacity>
          {Platform.OS !== 'web' && <TouchableOpacity disabled={validating} onPress={() => switchMode(!manual)} style={{ padding: 16 }}>
            <Text style={{ color: '#6EE7B7', textAlign: 'center' }}>{manual ? 'Escanear QR' : 'Escribir código'}</Text>
          </TouchableOpacity>}
          <TouchableOpacity disabled={validating} onPress={close} style={{ padding: 20 }}>
            <Text style={{ color: '#CBD5E1', textAlign: 'center' }}>Cancelar</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <View style={styles.container}>
        {/* Header */}
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} onPress={close}>
            <Ionicons name="close" size={28} color={theme.colors.white} />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Escanear Código QR</Text>
          <View style={{ width: 40 }} />
        </View>

        {/* Camera View */}
        <View style={styles.cameraContainer}>
          {Platform.OS !== 'web' && permission?.granted ? (
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              onBarcodeScanned={scanned || validating ? undefined : handleBarCodeScanned}
              barcodeScannerSettings={{
                barcodeTypes: ['qr'],
              }}
            />
          ) : (
            <View style={styles.permissionFallback}>
              <MaterialCommunityIcons name={Platform.OS === 'web' ? "qrcode-scan" : "camera-off"} size={54} color={theme.colors.childAccent} />
              <Text style={styles.permissionText}>
                {Platform.OS === 'web' 
                  ? "Escanea desde Kibbo en Android."
                  : "Se requiere permiso de cámara para escanear el QR"}
              </Text>
              {Platform.OS !== 'web' && (
                <TouchableOpacity style={styles.grantBtn} onPress={requestPermission}>
                  <Text style={styles.grantBtnText}>Permitir Cámara</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Scanner Reticle Overlay */}
          <View style={styles.overlay} pointerEvents="none">
            <View style={styles.targetFrame}>
              <View style={[styles.corner, styles.topLeft]} />
              <View style={[styles.corner, styles.topRight]} />
              <View style={[styles.corner, styles.bottomLeft]} />
              <View style={[styles.corner, styles.bottomRight]} />
              {validating && (
                <View style={styles.validatingBox}>
                  <ActivityIndicator size="large" color={theme.colors.childAccent} />
                  <Text style={styles.validatingText}>{busyMessage}</Text>
                </View>
              )}
            </View>
          </View>
        </View>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.instructions}>
            Apunta la cámara al código QR generado en el panel del PC.
          </Text>

          <TouchableOpacity accessibilityRole="button" disabled={validating} onPress={() => switchMode(true)}
            style={{ backgroundColor: '#34D399', paddingVertical: 14, paddingHorizontal: 24, borderRadius: 14 }}>
            <Text style={{ fontSize: 17, color: '#042F2E', fontWeight: '700' }}>Escribir código de 8 dígitos</Text>
          </TouchableOpacity>
        </View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
  container: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    zIndex: 10,
  },
  backButton: {
    padding: theme.spacing.xs,
  },
  headerTitle: {
    ...theme.typography.h3,
    color: theme.colors.white,
  },
  cameraContainer: {
    flex: 1,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  permissionFallback: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.xl,
  },
  permissionText: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  grantBtn: {
    backgroundColor: theme.colors.childAccent,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
  },
  grantBtnText: {
    ...theme.typography.button,
    color: theme.colors.white,
  },
  overlay: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  targetFrame: {
    width: 250,
    height: 250,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  corner: {
    position: 'absolute',
    width: 32,
    height: 32,
    borderColor: theme.colors.childAccent,
  },
  topLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
  },
  topRight: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
  },
  bottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
  },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
  },
  validatingBox: {
    backgroundColor: 'rgba(15, 23, 42, 0.9)',
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
  },
  validatingText: {
    ...theme.typography.caption,
    color: theme.colors.childAccent,
    marginTop: 8,
    fontWeight: '700',
  },
  footer: {
    padding: theme.spacing.xl,
    alignItems: 'center',
    backgroundColor: '#000000',
  },
  instructions: {
    ...theme.typography.body,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: theme.spacing.md,
  },
  simulateBtn: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: theme.borderRadius.full,
    backgroundColor: 'rgba(255,255,255,0.1)',
  },
  simulateBtnText: {
    ...theme.typography.caption,
    color: theme.colors.childAccent,
  },
});
