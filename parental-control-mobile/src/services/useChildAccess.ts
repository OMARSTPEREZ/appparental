import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { notificationService } from './notificationService';

type Access = 'granted' | 'pending' | 'settings' | 'unavailable' | 'disabled';
export type AccessKey = 'location' | 'notifications';
type AccessState = Record<AccessKey, Access>;
export const labels: Record<Access, string> = {
  granted: 'Permitido', pending: 'Pendiente', settings: 'Revisar en Ajustes',
  unavailable: 'Sin verificar', disabled: 'Ubicación apagada',
};

function classify(p: { granted: boolean; canAskAgain: boolean }): Access {
  return p.granted ? 'granted' : p.canAskAgain ? 'pending' : 'settings';
}

export async function readAccess(): Promise<AccessState> {
  const [location, notifications] = await Promise.all([
    (async (): Promise<Access> => {
      const access = classify(await Location.getForegroundPermissionsAsync());
      if (access !== 'granted') return access;
      return await Location.hasServicesEnabledAsync() ? 'granted' : 'disabled';
    })().catch(() => 'unavailable' as const),
    (async (): Promise<Access> => {
      if (Platform.OS === 'web') {
        if (typeof Notification === 'undefined') return 'unavailable';
        return Notification.permission === 'granted' ? 'granted' :
          Notification.permission === 'denied' ? 'settings' : 'pending';
      }
      const access = classify(await Notifications.getPermissionsAsync());
      if (access === 'granted' && Platform.OS === 'android' && Number(Platform.Version) >= 26) {
        const channel = await Notifications.getNotificationChannelAsync('parental-alerts');
        if (channel?.importance === AndroidImportance.NONE) return 'settings';
      }
      return access;
    })().catch(() => 'unavailable' as const),
  ]);
  return { location, notifications };
}

export function useChildAccess() {
  const [state, setState] = useState<AccessState | null>(null);
  const [busy, setBusy] = useState<AccessKey | null>(null);
  const [message, setMessage] = useState('');
  const sequence = useRef(0);
  const refresh = useCallback(async () => {
    const id = ++sequence.current;
    const next = await readAccess();
    if (id === sequence.current) setState(next);
    return next;
  }, []);
  useEffect(() => {
    void refresh();
    const sub = AppState.addEventListener('change', value => {
      if (value === 'active') void refresh();
    });
    return () => { sub.remove(); sequence.current++; };
  }, [refresh]);

  async function request(key: AccessKey) {
    if (busy || !state) return;
    let allowed = false;
    setBusy(key);
    setMessage('');
    try {
      if (state[key] === 'disabled' && Platform.OS === 'android') {
        await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      } else if (state[key] === 'settings' || state[key] === 'disabled') {
        if (Platform.OS === 'web') setMessage('Revisa los permisos del sitio en tu navegador.');
        else await Linking.openSettings();
      } else if (key === 'location') {
        await Location.requestForegroundPermissionsAsync();
      } else {
        await notificationService.requestPermissions();
      }
    } catch {
      setMessage('No se pudo abrir la solicitud. Revisa los permisos de la aplicación en Ajustes.');
    } finally {
      allowed = (await refresh())[key] === 'granted';
      setBusy(null);
    }
    return allowed;
  }

  const count = Number(state?.location === 'granted') + Number(state?.notifications === 'granted');
  return { state, count, ready: count === 2, busy, message, request, refresh };
}
