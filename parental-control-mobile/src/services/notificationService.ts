import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert, AppState } from 'react-native';
import { supabase } from '../config/supabase';
import Constants from 'expo-constants';

let useDefaultChannel = false;
let registration: string | undefined;
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import * as Device from 'expo-device';
import { Platform } from 'react-native';

// Set notification handler safely
try {
  Notifications.setNotificationHandler({
    // The parent panel does not generate a local alert for remote pause commands.
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
} catch (err) {
  console.warn('Notifications handler init note:', err);
}

export const notificationService = {
  async enableParentAlerts() {
    if (!await this.requestPermissions()) return 'Permiso denegado o no disponible. Se mostrarán avisos dentro de Kibbo.';
    if (Platform.OS === 'web') return 'Avisos activados mientras el panel esté abierto.';
    try {
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) return 'Solo avisos locales. Falta configurar el proyecto de Expo.';
      if (Platform.OS === 'android') {
        try {
          await Notifications.getDevicePushTokenAsync();
        } catch {
          return 'Solo avisos locales. No se obtuvo el registro de Firebase. Revisa la conexión y Google Play Services.';
        }
      }
      const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
      const { error } = await supabase.rpc('kibbo_register_push', { token: data });
      if (error) return 'Solo avisos locales. No se pudo registrar este equipo en Supabase. Revisa la sesión del padre.';
      registration = data;
      await AsyncStorage.setItem('kibbo.push', data);
      return 'Equipo registrado. Comprueba la entrega con una alerta de prueba.';
    } catch {
      return 'Solo avisos locales. No se pudo registrar el dispositivo para alertas remotas.';
    }
  },

  async unregister() {
    if (Platform.OS === 'web') return;
    const token = registration || await AsyncStorage.getItem('kibbo.push');
    if (token) {
      const { error } = await supabase.rpc('kibbo_unregister_push', { token });
      if (error) throw error;
      registration = undefined;
      await AsyncStorage.removeItem('kibbo.push');
    }
  },

  /**
   * Request push/local notification permissions
   */
  async requestPermissions(): Promise<boolean> {
    if (Platform.OS === 'web') {
      return typeof Notification !== 'undefined' && await Notification.requestPermission() === 'granted';
    }

    try {
      if (!Device.isDevice) return false;

      if (Platform.OS === 'android') {
        try {
          const channel = await Notifications.setNotificationChannelAsync('parental-alerts', {
            name: 'Alertas de Control Parental',
            importance: AndroidImportance.HIGH,
          });
          useDefaultChannel = !channel;
        } catch {
          // Expo Go can reject custom channels. Still let Android handle permission.
          useDefaultChannel = true;
        }
      }

      const { status } = await Notifications.getPermissionsAsync();
      return status === 'granted' || (await Notifications.requestPermissionsAsync()).granted;
    } catch (error) {
      console.warn('Notification permissions warning:', error);
      return false;
    }
  },

  /**
   * Schedule or trigger an immediate local alert notification
   */
  async sendLocalAlert(title: string, body: string, data?: Record<string, unknown>): Promise<void> {
    try {
      if (Platform.OS === 'web') {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification(title, { body });
        } else window.alert(title + '\n' + body);
        return;
      }

      if (!(await Notifications.getPermissionsAsync()).granted) {
        if (AppState.currentState === 'active') Alert.alert(title, body);
        return;
      }
      await Notifications.scheduleNotificationAsync({
        content: {
          title,
          body,
          data: data || {},
          sound: true,
        },
        trigger: Platform.OS === 'android' && !useDefaultChannel ? { channelId: 'parental-alerts' } : null,
      });
    } catch (error) {
      if (Platform.OS === 'web') window.alert(title + ' ' + body);
      else Alert.alert(title, body);
    }
  },
};
