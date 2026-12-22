export const apps: Record<string,string> = {
  'com.whatsapp':'WhatsApp','com.whatsapp.w4b':'WhatsApp Business',
  'com.facebook.katana':'Facebook','com.facebook.lite':'Facebook Lite',
  'com.facebook.orca':'Messenger','com.instagram.android':'Instagram',
  'com.instagram.lite':'Instagram Lite','com.instagram.barcelona':'Threads',
  'com.zhiliaoapp.musically':'TikTok','com.ss.android.ugc.trill':'TikTok Asia',
  'org.telegram.messenger':'Telegram','com.snapchat.android':'Snapchat',
  'com.twitter.android':'X','com.google.android.youtube':'YouTube',
  'com.discord':'Discord','org.thoughtcrime.securesms':'Signal',
  'com.google.android.apps.messaging':'Mensajes de Google','com.samsung.android.messaging':'Mensajes Samsung',
  'com.pinterest':'Pinterest','com.reddit.frontpage':'Reddit','com.linkedin.android':'LinkedIn',
  'com.google.android.gm':'Gmail','com.microsoft.office.outlook':'Outlook',
};
export type Notice={pkg:string;at:number};
export const known=(key:unknown):key is string=>typeof key==='string' && Object.prototype.hasOwnProperty.call(apps,key);
export function notices(input:unknown,now:number):Notice[]{
  if(!Array.isArray(input))return [];
  return input.slice(-8).filter(n=>known(n?.pkg) && Number.isSafeInteger(n.at) && n.at<=now && now-n.at<90000)
    .map(({pkg,at})=>({pkg,at}));
}
export function match(items:Notice[],chosen:string[],after:number){
  return items.filter(n=>chosen.includes(n.pkg) && n.at>after);
}
