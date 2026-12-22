import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator } from 'react-native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ParentStackParamList } from '../types';
import { LoginScreen } from '../screens/parent/LoginScreen';
import { ParentDashboardScreen } from '../screens/parent/ParentDashboardScreen';
import { ParentLinkQRScreen } from '../screens/parent/ParentLinkQRScreen';
import { ParentRulesScreen } from '../screens/parent/ParentRulesScreen';
import { ParentMonitorScreen } from '../screens/parent/ParentMonitorScreen';
import { ParentAlertsScreen } from '../screens/parent/ParentAlertsScreen';
import { NotificationHistoryScreen } from '../screens/parent/NotificationHistoryScreen';
import { supabase } from '../config/supabase';
import type { User } from '@supabase/supabase-js';
import { theme } from '../theme/theme';

const Stack = createNativeStackNavigator<ParentStackParamList>();

export const ParentNavigator: React.FC = () => {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const isAuthenticated = user === undefined ? null : Boolean(user);

  useEffect(() => {
    // INITIAL_SESSION also covers a restored session. Never await a database call here.
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user?.email) return;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    // Only create missing profiles. Preserve the existing family PIN and profile.
    void supabase.from('parents').upsert({
      id: user.id, email: user.email, name: user.user_metadata?.full_name || 'Padre / Tutor',
    }, { onConflict: 'id', ignoreDuplicates: true }).abortSignal(controller.signal)
      .then(({ error }) => {
        clearTimeout(timeout);
        if (error && !controller.signal.aborted) console.warn('Perfil pendiente de sincronizar', error.code);
      });
    return () => { clearTimeout(timeout); controller.abort(); };
  }, [user]);

  if (isAuthenticated === null) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: theme.colors.background,
        }}
      >
        <ActivityIndicator size="large" color={theme.colors.parentAccent} />
      </View>
    );
  }

  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        animation: 'fade',
      }}
    >
      {isAuthenticated ? (
        <>
          <Stack.Screen name="ParentDashboard" component={ParentDashboardScreen} />
          <Stack.Screen name="ParentLinkQR" component={ParentLinkQRScreen} />
          <Stack.Screen name="ParentRules" component={ParentRulesScreen} />
          <Stack.Screen name="ParentMonitor" component={ParentMonitorScreen} />
          <Stack.Screen name="ParentAlerts" component={ParentAlertsScreen} />
          <Stack.Screen name="NotificationHistory" component={NotificationHistoryScreen} />
        </>
      ) : (
        <Stack.Screen name="Login" component={LoginScreen} />
      )}
    </Stack.Navigator>
  );
};
