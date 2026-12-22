import type {Usage} from './screenTime';
export function validUsage(value:unknown, at:number):value is Usage {
  const u=value as Usage;
  return !!u && Number.isInteger(u.minutes) && u.minutes>=0 && u.minutes<=1560 &&
    Number.isInteger(u.limit) && u.limit>=0 && u.limit<=1440 &&
    Number.isFinite(u.end) && u.end>at && u.end-at<=93600000;
}
export function limitValue(text:string) {
  return /^\d{1,4}$/.test(text) && +text<=1440 ? +text : null;
}
export function warning(used:number,limit:number) {
  if (!limit) return '';
  if (used>=limit) return 'Límite alcanzado';
  return limit-used<=Math.min(10,Math.max(1,Math.floor(limit/5))) ? 'Quedan '+(limit-used)+' min' : '';
}
