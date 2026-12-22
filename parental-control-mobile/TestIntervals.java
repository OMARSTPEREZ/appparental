package expo.modules.kibbodisplay;
import android.app.usage.UsageEvents.Event;
class TestIntervals {
  static final long M=60000;
  public static void main(String[] args) {
    ScreenIntervals day=new ScreenIntervals(10*M,40*M);
    day.event(Event.KEYGUARD_HIDDEN,7*M);
    day.event(Event.SCREEN_NON_INTERACTIVE,13*M);
    day.event(Event.KEYGUARD_SHOWN,14*M);
    day.event(Event.SCREEN_INTERACTIVE,15*M);
    day.event(Event.KEYGUARD_HIDDEN,18*M);
    day.event(Event.KEYGUARD_HIDDEN,19*M);
    day.event(Event.DEVICE_SHUTDOWN,20*M);
    day.event(Event.DEVICE_STARTUP,22*M);
    day.event(Event.KEYGUARD_HIDDEN,24*M);
    day.event(Event.KEYGUARD_SHOWN,27*M);
    day.event(Event.KEYGUARD_HIDDEN,38*M);
    if(day.minutes()!=10)throw new AssertionError(day.minutes());
    if(new ScreenIntervals(0,3*M).minutes()!=-1)throw new AssertionError();
    ScreenIntervals locked=new ScreenIntervals(0,3*M);
    locked.event(Event.KEYGUARD_SHOWN,0);
    if(locked.minutes()!=0)throw new AssertionError();
    System.out.println("OK crossing midnight, locked, duplicate unlock, reboot, ongoing use, missing events");
  }
}