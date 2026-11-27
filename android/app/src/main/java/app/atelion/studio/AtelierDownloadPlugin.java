package app.atelion.studio;

import android.content.Intent;
import android.os.Build;
import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.RandomAccessFile;

@CapacitorPlugin(name = "AtelierDownload")
public class AtelierDownloadPlugin extends Plugin {
    private static final String MODEL_REL = "models/atelier-v3.bin";
    private static final String PART_REL = "models/atelier-v3.bin.part";

    @Override
    public void load() {
        AtelierDownloadService.setListener((state, downloaded, total, percent, error) -> {
            JSObject ev = new JSObject();
            ev.put("state", state);
            ev.put("downloaded", downloaded);
            ev.put("total", total);
            ev.put("progress", percent);
            if (error != null) {
                ev.put("error", error);
            }
            notifyListeners("downloadProgress", ev);
        });
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        File modelFile = new File(getContext().getFilesDir(), MODEL_REL);
        JSObject res = new JSObject();
        boolean installed = modelFile.exists() && modelFile.length() > 100000;
        res.put("installed", installed);
        res.put("sizeBytes", installed ? modelFile.length() : 0);
        res.put("downloading", AtelierDownloadService.IS_DOWNLOADING.get());
        res.put("downloaded", AtelierDownloadService.DOWNLOADED_BYTES);
        res.put("total", AtelierDownloadService.TOTAL_BYTES);
        res.put("progress", AtelierDownloadService.PERCENT);
        res.put("modelPath", installed ? modelFile.getAbsolutePath() : "");
        call.resolve(res);
    }

    @PluginMethod
    public void readModelChunk(PluginCall call) {
        long offset = call.getInt("offset", 0);
        int length = call.getInt("length", 524288);
        File modelFile = new File(getContext().getFilesDir(), MODEL_REL);
        if (!modelFile.exists()) {
            call.reject("Model file missing");
            return;
        }
        try (RandomAccessFile raf = new RandomAccessFile(modelFile, "r")) {
            long total = raf.length();
            if (offset >= total) {
                JSObject res = new JSObject();
                res.put("data", "");
                res.put("bytesRead", 0);
                res.put("total", total);
                res.put("eof", true);
                call.resolve(res);
                return;
            }
            int toRead = (int) Math.min(length, total - offset);
            byte[] buf = new byte[toRead];
            raf.seek(offset);
            raf.readFully(buf);
            String b64 = Base64.encodeToString(buf, Base64.NO_WRAP);
            JSObject res = new JSObject();
            res.put("data", b64);
            res.put("bytesRead", toRead);
            res.put("total", total);
            res.put("eof", (offset + toRead) >= total);
            call.resolve(res);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Chunk read error");
        }
    }

    @PluginMethod
    public void startDownload(PluginCall call) {
        String url = call.getString("url", "");
        if (url == null || url.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        Intent intent = new Intent(getContext(), AtelierDownloadService.class);
        intent.setAction(AtelierDownloadService.ACTION_START);
        intent.putExtra(AtelierDownloadService.EXTRA_URL, url);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getContext().startForegroundService(intent);
        } else {
            getContext().startService(intent);
        }
        call.resolve();
    }

    @PluginMethod
    public void cancelDownload(PluginCall call) {
        AtelierDownloadService.CANCEL_REQUESTED.set(true);
        Intent intent = new Intent(getContext(), AtelierDownloadService.class);
        intent.setAction(AtelierDownloadService.ACTION_CANCEL);
        getContext().startService(intent);
        call.resolve();
    }

    @PluginMethod
    public void deleteModel(PluginCall call) {
        AtelierDownloadService.CANCEL_REQUESTED.set(true);
        File modelFile = new File(getContext().getFilesDir(), MODEL_REL);
        File partFile = new File(getContext().getFilesDir(), PART_REL);
        if (modelFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            modelFile.delete();
        }
        if (partFile.exists()) {
            //noinspection ResultOfMethodCallIgnored
            partFile.delete();
        }
        call.resolve();
    }
}
