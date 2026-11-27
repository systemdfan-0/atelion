package app.atelion.studio;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/**
 * «Сохранить как…» через системный диалог (ACTION_CREATE_DOCUMENT).
 * Пользователь сам выбирает папку (Загрузки, Диск и т.д.), файл пишется туда напрямую.
 */
@CapacitorPlugin(name = "AtelierFiles")
public class AtelierFilesPlugin extends Plugin {

    @PluginMethod
    public void saveTextFile(PluginCall call) {
        String filename = call.getString("filename", "atelion.txt");
        String mimeType = call.getString("mimeType", "application/octet-stream");
        if (call.getString("data") == null) {
            call.reject("Missing data");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType(mimeType);
        intent.putExtra(Intent.EXTRA_TITLE, filename);
        try {
            startActivityForResult(call, intent, "onSaveResult");
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "No document picker");
        }
    }

    @ActivityCallback
    private void onSaveResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject res = new JSObject();
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null
                || result.getData().getData() == null) {
            res.put("saved", false);
            call.resolve(res);
            return;
        }
        Uri uri = result.getData().getData();
        String data = call.getString("data", "");
        byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
        OutputStream out = null;
        try {
            try {
                out = getContext().getContentResolver().openOutputStream(uri, "wt");
            } catch (Exception ignored) {
                out = getContext().getContentResolver().openOutputStream(uri, "w");
            }
            if (out == null) throw new Exception("Cannot open file for writing");
            out.write(bytes);
            out.flush();
            res.put("saved", true);
            res.put("uri", uri.toString());
            call.resolve(res);
        } catch (Exception e) {
            call.reject(e.getMessage() != null ? e.getMessage() : "Write error");
        } finally {
            if (out != null) {
                try { out.close(); } catch (Exception ignored) { }
            }
        }
    }
}
