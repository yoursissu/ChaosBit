package com.chaosbit.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.widget.RemoteViews;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.media.app.NotificationCompat.MediaStyle;

import android.support.v4.media.MediaMetadataCompat;
import android.support.v4.media.session.MediaSessionCompat;
import android.support.v4.media.session.PlaybackStateCompat;

import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Foreground service of type mediaPlayback. Keeps the WebView process (and the
 * <audio> element) alive while music plays in the background, holds a partial
 * wake lock, shows a MediaStyle notification with the current track and
 * Play/Pause/Next controls, and manages audio focus for calls/other apps.
 *
 * Preferred route was @capacitor-community/background-mode, but that plugin does
 * not provide a media-style notification with track controls or audio focus, so
 * this small native service is implemented instead.
 */
public class PlaybackService extends android.app.Service {

    public static final String ACTION_START = "com.chaosbit.music.action.START";
    public static final String ACTION_STOP = "com.chaosbit.music.action.STOP";
    public static final String ACTION_UPDATE = "com.chaosbit.music.action.UPDATE";
    public static final String ACTION_PLAY = "com.chaosbit.music.action.PLAY";
    public static final String ACTION_PAUSE = "com.chaosbit.music.action.PAUSE";
    public static final String ACTION_NEXT = "com.chaosbit.music.action.NEXT";
    public static final String ACTION_PREV = "com.chaosbit.music.action.PREV";

    public static final String CHANNEL_ID = "chaosbit_playback";
    private static final int NOTIF_ID = 1001;

    private PowerManager.WakeLock wakeLock;
    private MediaSessionCompat mediaSession;
    private AudioFocusRequest audioFocusRequest;
    private AudioManager audioManager;

    private String title = "";
    private String artist = "";
    private String album = "";
    private String artworkUrl = "";
    private boolean isPlaying = false;
    private long durationMs = 0;
    private long positionMs = 0;

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        createChannel();
        mediaSession = new MediaSessionCompat(this, "ChaosBit");
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() { isPlaying = true; notifyControl("play"); updatePlaybackState(true); saveWidgetState(); updateWidgets(); }
            @Override
            public void onPause() { isPlaying = false; notifyControl("pause"); updatePlaybackState(false); saveWidgetState(); updateWidgets(); }
            @Override
            public void onSkipToNext() { notifyControl("next"); }
            @Override
            public void onSkipToPrevious() { notifyControl("prev"); }
            @Override
            public void onSeekTo(long pos) { positionMs = pos; notifyControl("seek", pos / 1000.0); updatePlaybackState(); saveWidgetState(); updateWidgets(); }
        });
        mediaSession.setActive(true);
        PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (pm != null) {
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "ChaosBit:Playback");
            wakeLock.setReferenceCounted(false);
        }
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent == null) return START_STICKY;
        String action = intent.getAction();
        if (ACTION_PLAY.equals(action)) { isPlaying = true; notifyControl("play"); updatePlaybackState(true); saveWidgetState(); updateWidgets(); return START_STICKY; }
        if (ACTION_PAUSE.equals(action)) { isPlaying = false; notifyControl("pause"); updatePlaybackState(false); saveWidgetState(); updateWidgets(); return START_STICKY; }
        if (ACTION_NEXT.equals(action)) { notifyControl("next"); return START_STICKY; }
        if (ACTION_PREV.equals(action)) { notifyControl("prev"); return START_STICKY; }
        if (ACTION_STOP.equals(action)) {
            isPlaying = false;
            abandonFocus();
            stopForeground(STOP_FOREGROUND_REMOVE);
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
            mediaSession.setActive(false);
            saveWidgetState();
            setServiceRunning(false);
            updateWidgets();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (ACTION_START.equals(action) || ACTION_UPDATE.equals(action)) {
            title = intent.getStringExtra("title");
            if (title == null) title = "";
            artist = intent.getStringExtra("artist");
            if (artist == null) artist = "";
            album = intent.getStringExtra("album");
            if (album == null) album = "";
            artworkUrl = intent.getStringExtra("artwork");
            if (artworkUrl == null) artworkUrl = "";
            if (intent.hasExtra("duration")) {
                durationMs = (long) (intent.getDoubleExtra("duration", 0.0) * 1000.0);
            }
            if (intent.hasExtra("position")) {
                positionMs = (long) (intent.getDoubleExtra("position", 0.0) * 1000.0);
            }
            if (ACTION_START.equals(action)) {
                if (intent.hasExtra("playing")) {
                    isPlaying = intent.getBooleanExtra("playing", true);
                } else {
                    isPlaying = true;
                }
                requestFocus();
                if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
                setServiceRunning(true);
            } else if (intent.hasExtra("playing")) {
                isPlaying = intent.getBooleanExtra("playing", isPlaying);
            }
            updateMediaMetadata();
            // Post notification (foreground) on main thread not strictly needed; do here.
            Notification n = buildNotification();
            try {
                startForeground(NOTIF_ID, n);
            } catch (Exception e) {
                Log.w("ChaosBit", "startForeground failed: " + e.getMessage());
            }
            updatePlaybackState();
            saveWidgetState();
            updateWidgets();
            // Load artwork async and refresh.
            if (!artworkUrl.isEmpty()) {
                final String url = artworkUrl;
                new Thread(() -> {
                    Bitmap bmp = loadBitmap(url);
                    if (bmp != null) {
                        artworkBitmap = bmp;
                        saveArtworkBitmap(bmp);
                        updateMediaMetadata();
                        try {
                            Notification n2 = buildNotification();
                            NotificationManagerCompat.from(this).notify(NOTIF_ID, n2);
                        } catch (Exception ignored) {}
                        updateWidgets();
                    }
                }).start();
            }
        }
        return START_STICKY;
    }

    private Bitmap artworkBitmap = null;

    private PendingIntent servicePendingIntent(String action, int reqCode) {
        Intent i = new Intent(this, PlaybackService.class);
        i.setAction(action);
        return PendingIntent.getService(this, reqCode, i,
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
    }

    private Notification buildNotification() {
        Intent open = new Intent(this, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent openPI = PendingIntent.getActivity(this, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));

        PendingIntent playPI = servicePendingIntent(ACTION_PLAY, 1);
        PendingIntent pausePI = servicePendingIntent(ACTION_PAUSE, 2);
        PendingIntent nextPI = servicePendingIntent(ACTION_NEXT, 3);
        PendingIntent prevPI = servicePendingIntent(ACTION_PREV, 4);

        // Choose play vs pause button based on current state (default play).
        boolean playing = mediaSession.getController() != null &&
                mediaSession.getController().getPlaybackState() != null &&
                mediaSession.getController().getPlaybackState().getState() == PlaybackStateCompat.STATE_PLAYING;

        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ID)
                .setContentTitle(title)
                .setContentText(artist)
                .setSubText(album)
                .setSmallIcon(android.R.drawable.ic_media_play)
                .setContentIntent(openPI)
                .setOngoing(true)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setOnlyAlertOnce(true)
                .setStyle(new MediaStyle()
                        .setMediaSession(mediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1, 2));

        if (artworkBitmap != null) b.setLargeIcon(artworkBitmap);

        // A live progress bar under the title, like a media player notification.
        if (durationMs > 0) {
            int total = (int) (durationMs / 1000);
            int done = (int) (Math.max(0, Math.min(positionMs, durationMs)) / 1000);
            b.setProgress(total, done, false);
        }

        b.addAction(android.R.drawable.ic_media_previous, "Previous", prevPI);
        if (playing) {
            b.addAction(android.R.drawable.ic_media_pause, "Pause", pausePI);
        } else {
            b.addAction(android.R.drawable.ic_media_play, "Play", playPI);
        }
        b.addAction(android.R.drawable.ic_media_next, "Next", nextPI);

        return b.build();
    }

    private void updateMediaMetadata() {
        MediaMetadataCompat.Builder mb = new MediaMetadataCompat.Builder()
                .putString(MediaMetadataCompat.METADATA_KEY_TITLE, title)
                .putString(MediaMetadataCompat.METADATA_KEY_ARTIST, artist)
                .putString(MediaMetadataCompat.METADATA_KEY_ALBUM, album);
        if (durationMs > 0) {
            mb.putLong(MediaMetadataCompat.METADATA_KEY_DURATION, durationMs);
        }
        if (artworkBitmap != null) {
            mb.putBitmap(MediaMetadataCompat.METADATA_KEY_ALBUM_ART, artworkBitmap);
        }
        try {
            mediaSession.setMetadata(mb.build());
        } catch (Exception ignored) {}
    }

    private void updatePlaybackState() {
        long actions = PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE |
                PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS |
                PlaybackStateCompat.ACTION_SEEK_TO;
        PlaybackStateCompat state = new PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(isPlaying ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED,
                        positionMs, isPlaying ? 1.0f : 0.0f)
                .build();
        mediaSession.setPlaybackState(state);
        // Refresh notification to swap play/pause button.
        try {
            NotificationManagerCompat.from(this).notify(NOTIF_ID, buildNotification());
        } catch (Exception ignored) {}
        saveWidgetState();
        updateWidgets();
    }

    private void updatePlaybackState(boolean playing) {
        isPlaying = playing;
        updatePlaybackState();
    }

    private void requestFocus() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA)
                    .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                    .build();
            audioFocusRequest = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
                    .setAudioAttributes(attrs)
                    .setOnAudioFocusChangeListener(focusChange -> handleFocusChange(focusChange))
                    .build();
            audioManager.requestAudioFocus(audioFocusRequest);
        } else {
            audioManager.requestAudioFocus(focusChange -> handleFocusChange(focusChange),
                    AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN);
        }
    }

    private void abandonFocus() {
        if (audioManager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && audioFocusRequest != null) {
            audioManager.abandonAudioFocusRequest(audioFocusRequest);
        } else {
            audioManager.abandonAudioFocus(null);
        }
    }

    private void handleFocusChange(int focusChange) {
        switch (focusChange) {
            case AudioManager.AUDIOFOCUS_LOSS:
                notifyFocus("loss");
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT:
                notifyFocus("transient");
                break;
            case AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK:
                notifyFocus("duck");
                break;
            case AudioManager.AUDIOFOCUS_GAIN:
                notifyFocus("gain");
                break;
            default:
                break;
        }
    }

    private void notifyControl(String action) {
        notifyControl(action, 0);
    }
    private void notifyControl(String action, double position) {
        BackgroundAudioPlugin inst = BackgroundAudioPlugin.getInstance();
        if (inst == null) return;
        org.json.JSONObject data = new org.json.JSONObject();
        try { data.put("action", action); if (position != 0) data.put("position", position); } catch (Exception ignored) {}
        com.getcapacitor.JSObject obj = new com.getcapacitor.JSObject();
        obj.put("action", action);
        if (position != 0) obj.put("position", position);
        inst.emitControl(obj);
    }

    private void notifyFocus(String type) {
        BackgroundAudioPlugin inst = BackgroundAudioPlugin.getInstance();
        if (inst == null) return;
        com.getcapacitor.JSObject obj = new com.getcapacitor.JSObject();
        obj.put("type", type);
        inst.emitAudioFocus(obj);
    }

    private void createChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "ChaosBit playback", NotificationManager.IMPORTANCE_LOW);
            ch.setDescription("Music playback controls");
            NotificationManager nm = getSystemService(NotificationManager.class);
            if (nm != null) nm.createNotificationChannel(ch);
        }
    }

    private Bitmap loadBitmap(String urlStr) {
        try {
            URL url = new URL(urlStr);
            HttpURLConnection conn = (HttpURLConnection) url.openConnection();
            conn.setDoInput(true);
            conn.connect();
            InputStream is = conn.getInputStream();
            Bitmap bmp = BitmapFactory.decodeStream(is);
            is.close();
            return bmp;
        } catch (Exception e) {
            return null;
        }
    }

    private SharedPreferences widgetPrefs() {
        return getSharedPreferences("chaosbit_widget", Context.MODE_PRIVATE);
    }

    private void saveWidgetState() {
        SharedPreferences sp = widgetPrefs();
        sp.edit()
            .putString("title", title)
            .putString("artist", artist)
            .putString("artwork", artworkUrl)
            .putBoolean("playing", isPlaying)
            .apply();
    }

    private void setServiceRunning(boolean running) {
        widgetPrefs().edit().putBoolean("service_running", running).apply();
    }

    private void saveArtworkBitmap(Bitmap bmp) {
        try {
            java.io.File f = new java.io.File(getCacheDir(), "chaosbit_widget_art.png");
            java.io.FileOutputStream os = new java.io.FileOutputStream(f);
            bmp.compress(Bitmap.CompressFormat.PNG, 100, os);
            os.close();
        } catch (Exception ignored) {}
    }

    private void updateWidgets() {
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(this);
            ComponentName cn = new ComponentName(this, ChaosBitWidgetProvider.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            if (ids == null || ids.length == 0) return;
            for (int id : ids) {
                RemoteViews rv = buildWidgetRemoteViews();
                mgr.updateAppWidget(id, rv);
            }
        } catch (Exception e) {
            Log.w("ChaosBit", "updateWidgets failed: " + e.getMessage());
        }
    }

    private RemoteViews buildWidgetRemoteViews() {
        RemoteViews rv = new RemoteViews(getPackageName(), com.chaosbit.music.R.layout.chaosbit_widget);
        rv.setTextViewText(com.chaosbit.music.R.id.widget_title, title.isEmpty() ? "ChaosBit" : title);
        rv.setTextViewText(com.chaosbit.music.R.id.widget_artist, artist == null ? "" : artist);
        int playIcon = isPlaying ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play;
        rv.setImageViewResource(com.chaosbit.music.R.id.widget_play, playIcon);
        if (artworkBitmap != null) {
            rv.setImageViewBitmap(com.chaosbit.music.R.id.widget_art, artworkBitmap);
        } else {
            try {
                java.io.File f = new java.io.File(getCacheDir(), "chaosbit_widget_art.png");
                if (f.exists()) {
                    Bitmap bmp = BitmapFactory.decodeFile(f.getAbsolutePath());
                    if (bmp != null) rv.setImageViewBitmap(com.chaosbit.music.R.id.widget_art, bmp);
                    else rv.setImageViewResource(com.chaosbit.music.R.id.widget_art, com.chaosbit.music.R.mipmap.ic_launcher);
                } else {
                    rv.setImageViewResource(com.chaosbit.music.R.id.widget_art, com.chaosbit.music.R.mipmap.ic_launcher);
                }
            } catch (Exception ignored) {
                rv.setImageViewResource(com.chaosbit.music.R.id.widget_art, com.chaosbit.music.R.mipmap.ic_launcher);
            }
        }
        android.content.Intent open = new android.content.Intent(this, MainActivity.class);
        open.setFlags(android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP | android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP);
        android.app.PendingIntent openPI = android.app.PendingIntent.getActivity(this, 0, open,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? android.app.PendingIntent.FLAG_IMMUTABLE : 0));
        rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_root, openPI);

        boolean running = widgetPrefs().getBoolean("service_running", false);
        android.app.PendingIntent playPI;
        if (running) {
            android.content.Intent i = new android.content.Intent(this, PlaybackService.class);
            i.setAction(isPlaying ? ACTION_PAUSE : ACTION_PLAY);
            playPI = android.app.PendingIntent.getService(this, 10, i,
                    android.app.PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? android.app.PendingIntent.FLAG_IMMUTABLE : 0));
        } else {
            android.content.Intent i = new android.content.Intent(this, MainActivity.class);
            i.setFlags(android.content.Intent.FLAG_ACTIVITY_SINGLE_TOP | android.content.Intent.FLAG_ACTIVITY_CLEAR_TOP);
            i.putExtra("chaosbit:autoplay", true);
            playPI = android.app.PendingIntent.getActivity(this, 10, i,
                    android.app.PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? android.app.PendingIntent.FLAG_IMMUTABLE : 0));
        }
        rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_play, playPI);

        android.content.Intent nextI = new android.content.Intent(this, PlaybackService.class);
        nextI.setAction(ACTION_NEXT);
        android.app.PendingIntent nextPI = android.app.PendingIntent.getService(this, 11, nextI,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? android.app.PendingIntent.FLAG_IMMUTABLE : 0));
        rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_next, nextPI);

        android.content.Intent prevI = new android.content.Intent(this, PlaybackService.class);
        prevI.setAction(ACTION_PREV);
        android.app.PendingIntent prevPI = android.app.PendingIntent.getService(this, 12, prevI,
                android.app.PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? android.app.PendingIntent.FLAG_IMMUTABLE : 0));
        rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_prev, prevPI);

        return rv;
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    @Override
    public void onDestroy() {
        abandonFocus();
        if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
        if (mediaSession != null) mediaSession.release();
        super.onDestroy();
    }
}
