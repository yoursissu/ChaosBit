package com.chaosbit.music;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import android.Manifest;
import android.content.Intent;
import android.content.Context;

@CapacitorPlugin(
        name = "BackgroundAudio",
        permissions = {
                @Permission(strings = { Manifest.permission.POST_NOTIFICATIONS }, alias = "notifications")
        }
)
public class BackgroundAudioPlugin extends Plugin {
    public static boolean autoplayRequested = false;
    private static BackgroundAudioPlugin instance;

    @Override
    public void load() {
        super.load();
        instance = this;
    }

    public static BackgroundAudioPlugin getInstance() {
        return instance;
    }

    /**
     * Called by PlaybackService (which is not a Plugin subclass) to forward
     * control events (play/pause/next/prev/seek) to the web app.
     * Plugin.notifyListeners is protected, so it cannot be called from the
     * service directly; this public wrapper runs it from inside the plugin.
     */
    public void emitControl(com.getcapacitor.JSObject data) {
        notifyListeners("control", data);
    }

    /**
     * Called by PlaybackService to forward audio-focus events
     * (loss/transient/duck/gain) to the web app.
     */
    public void emitAudioFocus(com.getcapacitor.JSObject data) {
        notifyListeners("audioFocus", data);
    }

    @PluginMethod
    public void start(PluginCall call) {
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        String artworkUrl = call.getString("artworkUrl", "");
        double duration = 0;
        try { duration = call.getDouble("duration", 0.0); } catch (Exception ignored) {}
        double position = 0;
        try { position = call.getDouble("position", 0.0); } catch (Exception ignored) {}
        boolean playing = call.getBoolean("playing", true);
        Intent i = new Intent(getContext(), PlaybackService.class);
        i.setAction(PlaybackService.ACTION_START);
        i.putExtra("title", title);
        i.putExtra("artist", artist);
        i.putExtra("album", album);
        i.putExtra("artwork", artworkUrl);
        i.putExtra("duration", duration);
        i.putExtra("position", position);
        i.putExtra("playing", playing);
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            getContext().startForegroundService(i);
        } else {
            getContext().startService(i);
        }
        call.resolve();
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Intent i = new Intent(getContext(), PlaybackService.class);
        i.setAction(PlaybackService.ACTION_STOP);
        getContext().startService(i);
        call.resolve();
    }

    @PluginMethod
    public void getAutoplay(PluginCall call) {
        boolean v = autoplayRequested;
        autoplayRequested = false;
        com.getcapacitor.JSObject ret = new com.getcapacitor.JSObject();
        ret.put("autoplay", v);
        call.resolve(ret);
    }

    @PluginMethod
    public void update(PluginCall call) {
        String title = call.getString("title", "");
        String artist = call.getString("artist", "");
        String album = call.getString("album", "");
        String artworkUrl = call.getString("artworkUrl", "");
        double duration = 0;
        try { duration = call.getDouble("duration", 0.0); } catch (Exception ignored) {}
        double position = 0;
        try { position = call.getDouble("position", 0.0); } catch (Exception ignored) {}
        boolean hasPlaying = call.getData() != null && call.getData().has("playing");
        boolean playing = call.getBoolean("playing", true);
        Intent i = new Intent(getContext(), PlaybackService.class);
        i.setAction(PlaybackService.ACTION_UPDATE);
        i.putExtra("title", title);
        i.putExtra("artist", artist);
        i.putExtra("album", album);
        i.putExtra("artwork", artworkUrl);
        i.putExtra("duration", duration);
        i.putExtra("position", position);
        if (hasPlaying) i.putExtra("playing", playing);
        getContext().startService(i);
        call.resolve();
    }
}
