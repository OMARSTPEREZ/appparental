# Room constructs this generated class reflectively during WorkManager startup.
-keep class androidx.work.impl.WorkDatabase_Impl { <init>(); }
# WorkManager resolves the reminder by class name after process restarts.
-keep class expo.modules.kibbodisplay.UsageReminder {
    public <init>(android.content.Context, androidx.work.WorkerParameters);
}
