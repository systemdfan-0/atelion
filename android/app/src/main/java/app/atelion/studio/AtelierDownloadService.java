package app.atelion.studio;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import androidx.core.app.NotificationCompat;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Uninterrupted Android Foreground Service for downloading the Atelier model in the background,
 * continuing cleanly when the user exits to the home screen or locks their device.
 */
public class AtelierDownloadService extends Service {
    public static final String ACTION_START = "app.atelion.studio.action.START_DL";
    public static final String ACTION_CANCEL = "app.atelion.studio.action.CANCEL_DL";
    public static final String EXTRA_URL = "url";

    private static final String CHANNEL_ID = "atelion_model_dl";
    private static final int NOTIF_ID = 2042;

    public static final AtomicBoolean IS_DOWNLOADING = new AtomicBoolean(false);
    public static final AtomicBoolean CANCEL_REQUESTED = new AtomicBoolean(false);
    public static volatile long DOWNLOADED_BYTES = 0;
    public static volatile long TOTAL_BYTES = 0;
    public static volatile int PERCENT = 0;
    public static volatile String LAST_ERROR = null;

    private Thread workerThread;
    private PowerManager.WakeLock wakeLock;

    public interface ProgressListener {
        void onProgress(String state, long downloaded, long total, int percent, String error);
    }

    private static volatile ProgressListener listener;

    public static void setListener(ProgressListener l) {
        listener = l;
    }

    private static void emit(String state, long downloaded, long total, int percent, String error) {
        ProgressListener l = listener;
        if (l != null) {
            l.onProgress(state, downloaded, total, percent, error);
        }
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : ACTION_START;

        if (ACTION_CANCEL.equals(action)) {
            CANCEL_REQUESTED.set(true);
            emit("cancelled", 0, 0, 0, null);
            stopForegroundCompat();
            stopSelf();
            return START_NOT_STICKY;
        }

        final String urlStr = intent != null ? intent.getStringExtra(EXTRA_URL) : null;
        if (urlStr == null || urlStr.isEmpty()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (IS_DOWNLOADING.getAndSet(true)) {
            return START_STICKY;
        }

        CANCEL_REQUESTED.set(false);
        LAST_ERROR = null;
        DOWNLOADED_BYTES = 0;
        TOTAL_BYTES = 0;
        PERCENT = 0;

        ensureChannel();
        Notification initial = buildNotification(0, true, "Подготовка загрузки модели Ательер…");
        startForegroundCompat(initial);
        acquireWakeLock();

        workerThread = new Thread(() -> runDownload(urlStr), "AtelierModelDownloader");
        workerThread.start();
        return START_STICKY;
    }

    private void runDownload(String urlStr) {
        File modelsDir = new File(getFilesDir(), "models");
        if (!modelsDir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            modelsDir.mkdirs();
        }
        File partFile = new File(modelsDir, "atelier-v3.bin.part");
        File finalFile = new File(modelsDir, "atelier-v3.bin");
        HttpURLConnection conn = null;

        try {
            emit("downloading", 0, 0, 0, null);
            String currentUrl = urlStr;
            for (int hop = 0; hop < 5; hop++) {
                if (CANCEL_REQUESTED.get()) {
                    throw new InterruptedException("Cancelled");
                }
                URL u = new URL(currentUrl);
                conn = (HttpURLConnection) u.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(30000);
                conn.setRequestProperty("User-Agent", "Atelion-Android/2.0");
                int code = conn.getResponseCode();
                if (code == HttpURLConnection.HTTP_MOVED_TEMP
                        || code == HttpURLConnection.HTTP_MOVED_PERM
                        || code == 307
                        || code == 308) {
                    String nextLoc = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (nextLoc == null || nextLoc.isEmpty()) {
                        throw new Exception("Redirect without Location");
                    }
                    currentUrl = nextLoc;
                    continue;
                }
                if (code < 200 || code >= 300) {
                    throw new Exception("HTTP " + code);
                }
                break;
            }

            long total = conn.getContentLengthLong();
            TOTAL_BYTES = total;
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);

            try (InputStream in = new BufferedInputStream(conn.getInputStream(), 32768);
                 FileOutputStream out = new FileOutputStream(partFile, false)) {
                byte[] buf = new byte[32768];
                long downloaded = 0;
                long lastUiUpdate = 0;
                int read;
                while ((read = in.read(buf)) != -1) {
                    if (CANCEL_REQUESTED.get()) {
                        throw new InterruptedException("Cancelled");
                    }
                    out.write(buf, 0, read);
                    downloaded += read;
                    DOWNLOADED_BYTES = downloaded;
                    int pct = total > 0 ? (int) Math.min(99, (downloaded * 100L) / total) : 0;
                    PERCENT = pct;

                    long now = System.currentTimeMillis();
                    if (now - lastUiUpdate >= 180) {
                        lastUiUpdate = now;
                        emit("downloading", downloaded, total, pct, null);
                        if (nm != null) {
                            String txt = total > 0
                                    ? String.format("%.1f / %.1f МБ (%d%%)", downloaded / 1048576.0, total / 1048576.0, pct)
                                    : String.format("%.1f МБ", downloaded / 1048576.0);
                            nm.notify(NOTIF_ID, buildNotification(pct, total <= 0, txt));
                        }
                    }
                }
                out.getFD().sync();
            }

            if (CANCEL_REQUESTED.get()) {
                throw new InterruptedException("Cancelled");
            }

            if (finalFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                finalFile.delete();
            }
            if (!partFile.renameTo(finalFile)) {
                throw new Exception("Failed to finalize model file");
            }

            PERCENT = 100;
            IS_DOWNLOADING.set(false);
            emit("ready", finalFile.length(), finalFile.length(), 100, null);

            if (nm != null) {
                Notification doneNotif = new NotificationCompat.Builder(this, CHANNEL_ID)
                        .setSmallIcon(android.R.drawable.stat_sys_download_done)
                        .setContentTitle("Модель Ательер готова")
                        .setContentText("Офлайн-помощник для конспектов установлен")
                        .setAutoCancel(true)
                        .build();
                nm.notify(NOTIF_ID + 1, doneNotif);
            }
        } catch (InterruptedException cancelled) {
            if (partFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                partFile.delete();
            }
            IS_DOWNLOADING.set(false);
            DOWNLOADED_BYTES = 0;
            TOTAL_BYTES = 0;
            PERCENT = 0;
            emit("cancelled", 0, 0, 0, null);
        } catch (Exception e) {
            if (partFile.exists()) {
                //noinspection ResultOfMethodCallIgnored
                partFile.delete();
            }
            LAST_ERROR = e.getMessage() != null ? e.getMessage() : "Download error";
            IS_DOWNLOADING.set(false);
            emit("error", DOWNLOADED_BYTES, TOTAL_BYTES, PERCENT, LAST_ERROR);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
            releaseWakeLock();
            stopForegroundCompat();
            stopSelf();
        }
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(
                    CHANNEL_ID,
                    "Загрузка модели Ательер",
                    NotificationManager.IMPORTANCE_LOW
            );
            ch.setDescription("Позволяет скачивать нейросеть в фоне при сворачивании приложения");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (nm != null) {
                nm.createNotificationChannel(ch);
            }
        }
    }

    private Notification buildNotification(int progress, boolean indeterminate, String text) {
        Intent cancelIntent = new Intent(this, AtelierDownloadService.class);
        cancelIntent.setAction(ACTION_CANCEL);
        int piFlags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M
                ? PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                : PendingIntent.FLAG_UPDATE_CURRENT;
        PendingIntent cancelPi = PendingIntent.getService(this, 1, cancelIntent, piFlags);

        return new NotificationCompat.Builder(this, CHANNEL_ID)
                .setSmallIcon(android.R.drawable.stat_sys_download)
                .setContentTitle("Установка модели Ательер")
                .setContentText(text)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setProgress(100, progress, indeterminate)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Остановить", cancelPi)
                .build();
    }

    private void startForegroundCompat(Notification notif) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(NOTIF_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(NOTIF_ID, notif);
            }
        } catch (Throwable ignored) {
            try {
                startForeground(NOTIF_ID, notif);
            } catch (Throwable ignored2) {
                // Continue gracefully if OS blocks foreground notification
            }
        }
    }

    private void stopForegroundCompat() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                //noinspection deprecation
                stopForeground(true);
            }
        } catch (Throwable ignored) {
            // ignore
        }
    }

    private void acquireWakeLock() {
        try {
            PowerManager pm = (PowerManager) getSystemService(POWER_SERVICE);
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "Atelion::ModelDownloadLock");
                wakeLock.acquire(10 * 60 * 1000L);
            }
        } catch (Throwable ignored) {
            wakeLock = null;
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Throwable ignored) {
            // ignore
        }
        wakeLock = null;
    }

    @Override
    public void onDestroy() {
        releaseWakeLock();
        super.onDestroy();
    }
}
