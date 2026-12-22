export type Presence = {
  lastSeen?: string;
  network?: string;
  ssid?: string;
  isGpsOn?: boolean;
  screenOff?: boolean | null;
  background?: boolean;
};

export function connection(info: Presence, now: number) {
  const at = Date.parse(info.lastSeen ?? '');
  const known = Number.isFinite(at);
  const fresh = known && at <= now + 60000 && now - at < 180000;
  const inactive = fresh && info.screenOff === true;
  const networks: Record<string, string> = {
    WIFI: 'Wi-Fi', CELLULAR: 'Datos móviles', ETHERNET: 'Ethernet',
    VPN: 'VPN', BLUETOOTH: 'Bluetooth', OTHER: 'Otra red',
  };
  const type = info.network ?? '';
  return {
    fresh,
    label: !fresh ? 'Sin conexión' : inactive ? 'Inactivo' : 'En línea',
    color: !fresh ? '#FB7185' : inactive ? '#FBBF24' : '#34D399',
    detail: !fresh ? '' : inactive ? 'Pantalla apagada' : info.background ? 'Kibbo en segundo plano' : '',
    network: !fresh ? 'Sin conexión' : !type ? 'Esperando lectura'
      : type === 'WIFI' && info.ssid ? 'Wi-Fi · ' + info.ssid
      : Object.prototype.hasOwnProperty.call(networks, type) ? networks[type] : 'No disponible',
    last: known ? new Date(at).toLocaleString('es-CO', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit',
      minute: '2-digit', second: '2-digit', hour12: false,
    }) : 'Sin registros',
  };
}
