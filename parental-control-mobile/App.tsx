import React from 'react';
import { Platform } from 'react-native';
import { PortalEmpleado } from './src/screens/PortalEmpleado';

export default function App() {
  if (process.env.EXPO_PUBLIC_SST_ADMIN_BUILD === 'true' ||
      (Platform.OS === 'web' && typeof window !== 'undefined' && /^\/(?:administrador|role|equipos-corporativos)\/?$/.test(window.location.pathname))) {
    const PanelAdministrativo = require('./PanelAdministrativo').default;
    return <PanelAdministrativo />;
  }

  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.pathname === '/') {
    window.location.replace('/sst/index.html');
    return null;
  }


  return <PortalEmpleado />;
}
