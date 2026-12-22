import { useState, useEffect } from 'react';
import { connection, type Presence } from './connection';

export function useConnection(info: Presence, live?: {at:number;network:string;ssid?:string}) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(timer);
  }, []);
  if (!live || now - live.at >= 75000) return connection(info, now);
  const lastSeen = Date.parse(info.lastSeen ?? '') > live.at ? info.lastSeen : new Date(live.at).toISOString();
  const newer = Date.parse(info.lastSeen ?? '') > live.at && info.network && info.network !== 'UNKNOWN';
  const network = newer || live.network === 'UNKNOWN' ? info.network : live.network;
  return connection({...info,lastSeen,network,ssid:live.ssid}, now);
}
