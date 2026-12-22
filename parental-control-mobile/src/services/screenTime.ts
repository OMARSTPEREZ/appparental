import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';

export type Usage = { minutes:number; end:number; limit:number };
interface UsageBridge {
  usageAllowed():boolean;
  usageEnabled(id:string):boolean;
  openUsage():void;
  configureUsage(id:string,limit:number):Promise<void>;
  today(id:string):Promise<Usage|null>;
}
const display = Platform.OS==='android' && Number(Platform.Version)>=28
  ? requireOptionalNativeModule<UsageBridge>('KibboDisplay') : null;
export const nativeUsage = display?.today ? display : null;
export {limitValue,warning} from './usageValues';
