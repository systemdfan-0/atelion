package app.atelion.studio;

import android.content.Intent;
import android.os.Build;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;

@CapacitorPlugin(name = "AtelierDownload")
public class AtelierDownloadPlugin extends Plugin {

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
        File modelFile = new File(getContext().getFilesDir(), "models/atelier-v1.bin");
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
        File modelFile = new File(getContext().getFilesDir(), "models/atelier-v1.bin");
        File partFile = new File(getContext().getFilesDir(), "models/atelier-v1.bin.part");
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
