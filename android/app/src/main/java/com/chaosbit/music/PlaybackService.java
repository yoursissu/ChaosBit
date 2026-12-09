package com.chaosbit.music;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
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

    private static final String CHANNEL_ID = "chaosbit_playback";
    private static final int NOTIF_ID = 1001;

    private PowerManager.WakeLock wakeLock;
    private MediaSessionCompat mediaSession;
    private AudioFocusRequest audioFocusRequest;
    private AudioManager audioManager;

    private String title = "";
    private String artist = "";
    private String album = "";
    private String artworkUrl = "";

    @Override
    public void onCreate() {
        super.onCreate();
        audioManager = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        createChannel();
        mediaSession = new MediaSessionCompat(this, "ChaosBit");
        mediaSession.setCallback(new MediaSessionCompat.Callback() {
            @Override
            public void onPlay() { notifyControl("play"); updatePlaybackState(true); }
            @Override
            public void onPause() { notifyControl("pause"); updatePlaybackState(false); }
            @Override
            public void onSkipToNext() { notifyControl("next"); }
            @Override
            public void onSkipToPrevious() { notifyControl("prev"); }
            @Override
            public void onSeekTo(long pos) { notifyControl("seek", pos / 1000.0); }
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
        if (ACTION_PLAY.equals(action)) { notifyControl("play"); updatePlaybackState(true); return START_STICKY; }
        if (ACTION_PAUSE.equals(action)) { notifyControl("pause"); updatePlaybackState(false); return START_STICKY; }
        if (ACTION_NEXT.equals(action)) { notifyControl("next"); return START_STICKY; }
        if (ACTION_STOP.equals(action)) {
            abandonFocus();
            stopForeground(STOP_FOREGROUND_REMOVE);
            if (wakeLock != null && wakeLock.isHeld()) wakeLock.release();
            mediaSession.setActive(false);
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
            if (ACTION_START.equals(action)) {
                requestFocus();
                if (wakeLock != null && !wakeLock.isHeld()) wakeLock.acquire();
            }
            // Post notification (foreground) on main thread not strictly needed; do here.
            Notification n = buildNotification();
            try {
                startForeground(NOTIF_ID, n);
            } catch (Exception e) {
                Log.w("ChaosBit", "startForeground failed: " + e.getMessage());
            }
            // Load artwork async and refresh.
            if (!artworkUrl.isEmpty()) {
                final String url = artworkUrl;
                new Thread(() -> {
                    Bitmap bmp = loadBitmap(url);
                    if (bmp != null) {
                        artworkBitmap = bmp;
                        try {
                            Notification n2 = buildNotification();
                            NotificationManagerCompat.from(this).notify(NOTIF_ID, n2);
                        } catch (Exception ignored) {}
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
                .setStyle(new MediaStyle()
                        .setMediaSession(mediaSession.getSessionToken())
                        .setShowActionsInCompactView(0, 1));

        if (artworkBitmap != null) b.setLargeIcon(artworkBitmap);

        if (playing) {
            b.addAction(android.R.drawable.ic_media_pause, "Pause", pausePI);
        } else {
            b.addAction(android.R.drawable.ic_media_play, "Play", playPI);
        }
        b.addAction(android.R.drawable.ic_media_next, "Next", nextPI);

        return b.build();
    }

    private void updatePlaybackState(boolean playing) {
        long actions = PlaybackStateCompat.ACTION_PLAY | PlaybackStateCompat.ACTION_PAUSE |
                PlaybackStateCompat.ACTION_SKIP_TO_NEXT | PlaybackStateCompat.ACTION_SKIP_TO_PREVIOUS |
                PlaybackStateCompat.ACTION_SEEK_TO;
        PlaybackStateCompat state = new PlaybackStateCompat.Builder()
                .setActions(actions)
                .setState(playing ? PlaybackStateCompat.STATE_PLAYING : PlaybackStateCompat.STATE_PAUSED, 0, 1.0f)
                .build();
        mediaSession.setPlaybackState(state);
        // Refresh notification to swap play/pause button.
        try {
            NotificationManagerCompat.from(this).notify(NOTIF_ID, buildNotification());
        } catch (Exception ignored) {}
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
        inst.notifyListeners("control", obj);
    }

    private void notifyFocus(String type) {
        BackgroundAudioPlugin inst = BackgroundAudioPlugin.getInstance();
        if (inst == null) return;
        com.getcapacitor.JSObject obj = new com.getcapacitor.JSObject();
        obj.put("type", type);
        inst.notifyListeners("audioFocus", obj);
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
