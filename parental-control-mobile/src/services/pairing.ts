import { acceptProvision } from './familyLink';
import { getRandomBytes, randomUUID } from 'expo-crypto';
import { pairingClient } from '../config/supabase';
import { storageService } from './storageService';

export async function withPairingDeadline<T>(run: (signal: AbortSignal) => Promise<T>) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      run(controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('TIMEOUT'));
          controller.abort();
        }, 15000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export const PAIRING_MS = 60000;

export function newPairingToken(previous?: string | null) {
  // Reject the incomplete final range before mapping 32 random bits to eight digits.
  for (;;) {
    const bytes = getRandomBytes(4);
    const n = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
    if (n >= 4200000000) continue;
    const code = String(n % 100000000).padStart(8, '0');
    if (code === previous?.split('_')[2]) continue;
    return ['K3', Date.now(), code, randomUUID().toLowerCase()].join('_');
  }
}

export function remainingMs(token: string) {
  const age = Date.now() - Number(token.split('_')[1]);
  return age >= 0 ? Math.max(0, PAIRING_MS - age) : 0;
}

function readQr(raw: string): { token: string; parent_id: string; child_id: string; link?: { secret:string; peer:string }; name?: string } {
  let qr;
  try { qr = JSON.parse(raw); } catch { throw new Error('INVALID'); }
  const token = qr?.token;
  if (typeof token !== 'string' || !/^K3_[0-9]{13}_[0-9]{8}_[a-f0-9-]{36}$/.test(token) ||
      typeof qr.parent_id !== 'string' || !qr.parent_id || typeof qr.child_id !== 'string' || !qr.child_id) throw new Error('INVALID');
  if (!remainingMs(token)) throw new Error('EXPIRED');

  return qr;
}

export function checkPairing(raw: string) {
  // Only parse here. The conditional update below is the authoritative check.
  return readQr(raw).token;
}

let attempts: number[] = [];
async function lookupCode(code: string, signal: AbortSignal) {
  if (!/^[0-9]{8}$/.test(code)) throw new Error('INVALID');
  const now = Date.now();
  attempts = attempts.filter(t => now - t < 60000);
  if (attempts.length >= 5) throw new Error('LIMIT');
  attempts.push(now);
  const { data, error } = await pairingClient.from('children')
    .select('id,parent_id,pairing_token,name')
    .like('pairing_token', 'K3_*_' + code + '_*')
    .gte('pairing_token', 'K3_' + (now - PAIRING_MS) + '_')
    .lt('pairing_token', 'K3_' + (now + 1) + '_')
    .limit(2).abortSignal(signal);
  if (error) throw new Error(error.code === '42501' ? 'DENIED' : 'NETWORK');
  if (!data || data.length !== 1 || data[0].pairing_token?.split('_')[2] !== code) {
    throw new Error('INVALID');
  }
  const row = data[0];
  return readQr(JSON.stringify({ child_id: row.id, parent_id: row.parent_id, token: row.pairing_token, name: row.name }));
}

export async function pairPhone(raw: string, phoneName = '', manual = false) {
  const parsed = manual ? null : readQr(raw);
  const entered = phoneName.trim();
  if (entered.length > 40) throw new Error('NAME');
  return withPairingDeadline(async signal => {
    const qr = parsed ?? await lookupCode(raw, signal);
    if (signal.aborted) throw new Error('TIMEOUT');
    const name = entered || (typeof qr.name === 'string' ? qr.name.trim() : '');
    if (!name || name.length > 40) throw new Error('NAME');
    const token = qr.token;
    if (!remainingMs(token)) throw new Error('EXPIRED');
    // Confirm the name and consume the current QR in a single conditional update.
    const { data, error } = await pairingClient.from('children')
      .update({ pairing_token: null, name })
      .eq('parent_id', qr.parent_id).eq('id', qr.child_id).eq('pairing_token', token)
      .select('id').abortSignal(signal).maybeSingle();
    if (signal.aborted) throw new Error('TIMEOUT');
    if (error?.message === 'PAIRING_EXPIRED') throw new Error('EXPIRED');
    if (error) throw new Error(error.code === '42501' ? 'DENIED' : 'NETWORK');
    if (!data || data.id !== qr.child_id) throw new Error('INVALID');
    if (!manual && qr.link) await acceptProvision(data.id, qr.link);
    await storageService.savePairing(data.id, name);
  });
}
