import {notices,type Notice} from './appNotices';
import {validUsage} from './usageValues';
import type {Usage} from './screenTime';
import { useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getRandomBytesAsync } from 'expo-crypto';
import nacl from 'tweetnacl';
import { fromByteArray as encode, toByteArray as decode } from 'base64-js';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../config/supabase';
import type { LocationData } from '../types';
import { recent } from './familyRoute';

type Keys = { secret: string; peer?: string; proposed?: string };
type Side = 'parent' | 'phone';
type Reading = { permissions?:Record<string,boolean>; notices?:Notice[]; usage?:Usage; at: number; network: string; ssid?: string; wifiIssue?:string; point: LocationData | null; sharing: boolean };
export type LinkState = { ready: boolean; code?: string; reading?: Reading; error?: string };
const empty: LinkState = { ready: false };
const keyName = (side: Side, owner: string, id: string) => 'family-v1:' + side + ':' + owner + ':' + id;
const generate = async () => nacl.box.keyPair.fromSecretKey(await getRandomBytesAsync(32));
const valid = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(s);

export async function provision(owner: string, child: string) {
  const parent = await generate(), phone = await generate();
  await AsyncStorage.setItem(keyName('parent', owner, child), JSON.stringify({
    secret: encode(parent.secretKey), proposed: encode(phone.publicKey),
  }));
  return { secret: encode(phone.secretKey), peer: encode(parent.publicKey) };
}

export async function acceptProvision(child: string, keys?: Keys) {
  if (!keys || !valid(keys.secret) || !valid(keys.peer)) return;
  await AsyncStorage.setItem(keyName('phone', '', child), JSON.stringify({ secret: keys.secret, peer: keys.peer }));
}

export function cleanSSID(value: unknown) {
  if (typeof value !== 'string') return undefined;
  const name = value.trim().replace(/^"|"$/g, '').trim();
  return !name || name.length > 64 || /^(<unknown ssid>|unknown ssid|0x)$/i.test(name) ? undefined : name;
}

export class FamilyLink {
  state: LinkState = empty;
  listeners = new Set<(s: LinkState) => void>();
  channel?: RealtimeChannel;
  timer?: ReturnType<typeof setInterval>;
  keys?: Keys;
  storage = '';
  candidate = '';
  active = true;
  constructor(readonly child: string, readonly side: Side) {}
  emit(state: LinkState) {
    if (!this.active) return;
    this.state = state;
    this.listeners.forEach(fn => fn(state));
  }
  async start() {
    let owner = '';
    if (this.side === 'parent') {
      const { data } = await supabase.auth.getSession();
      if (!data.session) throw Error();
      owner = data.session.user.id;
      const owned = await supabase.from('children').select('id').eq('id',this.child).eq('parent_id',owner).maybeSingle();
      if (!owned.data) throw Error();
    }
    this.storage = keyName(this.side, owner, this.child);
    const saved = await AsyncStorage.getItem(this.storage);
    this.keys = saved ? JSON.parse(saved) : { secret: encode((await generate()).secretKey) };
    if (!this.keys || !valid(this.keys.secret)) throw Error();
    if (!saved) await AsyncStorage.setItem(this.storage, JSON.stringify(this.keys));
    if (!this.active) return;
    const mine = nacl.box.keyPair.fromSecretKey(decode(this.keys.secret));
    const pub = encode(mine.publicKey);
    const hello = () => {
      if (!this.active || !this.channel) return;
      void this.channel.send({type:'broadcast',event:'hello',payload:{side:this.side,pub}}).catch(()=>undefined);
    };
    this.channel = supabase.channel('family-data-v1-' + this.child);
    this.emit({ready:!!this.keys.peer});
    this.channel.on('broadcast',{event:'hello'},({payload})=>{
      if (!this.active || !this.keys || payload?.side === this.side || !valid(payload?.pub)) return;
      if (!this.keys.peer && this.keys.proposed === payload.pub) {
        this.keys.peer = payload.pub;
        this.emit({ready:true});
        void AsyncStorage.setItem(this.storage,JSON.stringify(this.keys));
        return;
      }
      if (this.keys.peer) {
        if (this.keys.peer === payload.pub && this.side === 'phone') this.onRequest?.();
        return;
      }
      if (this.candidate && this.candidate !== payload.pub) return;
      const peer: string = payload.pub;
      const pair = [pub,peer].sort().join(':');
      const digest = nacl.hash(new TextEncoder().encode(pair));
      const code = Array.from(digest.slice(0,5), b=>b.toString(16).padStart(2,'0')).join('').toUpperCase();
      this.candidate = peer;
      this.emit({ready:false,code:code.slice(0,5)+' '+code.slice(5)});
    }).on('broadcast',{event:'reading'},({payload})=>{
      if (this.side !== 'parent' || !this.keys?.peer || typeof payload?.body !== 'string' || payload.body.length > 2048) return;
      try {
        const bytes = nacl.box.open(decode(payload.body),decode(payload.nonce),decode(this.keys.peer),mine.secretKey);
        if (!bytes) return;
        const r = JSON.parse(new TextDecoder().decode(bytes));
        if (r.child !== this.child || !Number.isFinite(r.at) || r.at <= (this.state.reading?.at ?? 0) ||
          Date.now()-r.at > 180000 || r.at > Date.now()+30000) return;
        this.emit({ ready:true, reading:{
          permissions:r.permissions && typeof r.permissions==='object' ?
            Object.fromEntries(['location','notifications','usage','camera','notices'].filter(k=>typeof r.permissions[k]==='boolean').map(k=>[k,r.permissions[k]])):undefined,
          notices:notices(r.notices,r.at), usage:validUsage(r.usage,r.at)?r.usage:undefined, at:r.at,network:typeof r.network==='string'?r.network:'UNKNOWN',
          wifiIssue:r.network==='WIFI' && typeof r.wifiIssue==='string'?r.wifiIssue:undefined,
          ssid:r.network==='WIFI' && r.sharing===true?cleanSSID(r.ssid):undefined,sharing:r.sharing===true,
          point:r.sharing===true && recent(r.point)?r.point:null } });
      } catch { /* Discard invalid packets. */ }
    }).subscribe(status=>{if(status==='SUBSCRIBED')hello()});
    this.timer=setInterval(()=>{if(!this.keys?.peer || this.side==='phone' || this.side==='parent' && Date.now()-(this.state.reading?.at??0)>60000)hello()},12000);
  }
  private onRequest?: () => void;
  listen(fn?: () => void) { this.onRequest=fn; }
  async approve(code: string) {
    if (!this.keys || !this.candidate || code!==this.state.code) return;
    const keys={...this.keys,peer:this.candidate};
    await AsyncStorage.setItem(this.storage,JSON.stringify(keys));
    this.keys=keys;
    this.emit({ready:true});
    this.onRequest?.();
  }
  async send(data: Omit<Reading,'at'>) {
    if (this.side!=='phone' || !this.keys?.peer || !this.channel || !this.active) return;
    const at=Date.now();
    const nonce=await getRandomBytesAsync(24);
    const bytes=new TextEncoder().encode(JSON.stringify({...data,child:this.child,at}));
    const body=nacl.box(bytes,nonce,decode(this.keys.peer),decode(this.keys.secret));
    if (this.active) await this.channel.send({type:'broadcast',event:'reading',payload:{nonce:encode(nonce),body:encode(body)}});
  }
  close() {
    this.active=false;
    clearInterval(this.timer);
    if (this.channel) void supabase.removeChannel(this.channel);
  }
}
const links=new Map<string,FamilyLink>();
export function useFamilyLink(child:string,side:Side) {
  const [view,setView]=useState<{link:FamilyLink;state:LinkState}>();
  useEffect(()=>{
    if(!child)return;
    const key=side+':'+child;
    let link=links.get(key);
    if(!link){
      const created=new FamilyLink(child,side);
      links.set(key,created);
      link=created;
      void created.start().catch(()=>created.emit({ready:false,error:'No se pudo iniciar el enlace privado.'}));
    }
    const current=link;
    const listener=(state:LinkState)=>setView({link:current,state});
    current.listeners.add(listener);
    listener(current.state);
    return ()=>{
      current.listeners.delete(listener);
      if(!current.listeners.size){current.close();links.delete(key)}
    };
  },[child,side]);
  return view?.link.child===child && view.link.side===side ? view : {link:undefined,state:empty};
}
