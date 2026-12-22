import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { storageService } from '../services/storageService';
import { RootStackParamList, ChildStackParamList } from '../types';
import { ChildDashboardScreen } from '../screens/child/ChildDashboardScreen';
import { ChildQRScannerScreen } from '../screens/child/ChildQRScannerScreen';
import { ChildMonitoringStatusScreen } from '../screens/child/ChildMonitoringStatusScreen';

const Stack = createNativeStackNavigator<ChildStackParamList>();

export const ChildNavigator = ({ route }: NativeStackScreenProps<RootStackParamList, 'ChildStack'>) => {
  const [linked, setLinked] = React.useState<boolean | null>(null);
  const scan = route.params?.scan;
  React.useEffect(() => {
    if (!scan) void storageService.getChildId().then(id => setLinked(Boolean(id)));
  }, [scan]);
  if (!scan && linked === null) return null;
  return (
    <Stack.Navigator
      initialRouteName={scan || !linked ? 'ChildQRScanner' : 'ChildDashboard'}
      screenOptions={{
        headerShown: false,
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="ChildDashboard" component={ChildDashboardScreen} />
      <Stack.Screen name="ChildQRScanner" component={ChildQRScannerScreen} />
      <Stack.Screen name="ChildMonitoringStatus" component={ChildMonitoringStatusScreen} />
    </Stack.Navigator>
  );
};
