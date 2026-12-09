package com.chaosbit.music;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.widget.RemoteViews;

import java.io.File;

public class ChaosBitWidgetProvider extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        SharedPreferences sp = context.getSharedPreferences("chaosbit_widget", Context.MODE_PRIVATE);
        String title = sp.getString("title", "ChaosBit");
        String artist = sp.getString("artist", "");
        String artwork = sp.getString("artwork", "");
        boolean playing = sp.getBoolean("playing", false);
        boolean running = sp.getBoolean("service_running", false);

        for (int id : appWidgetIds) {
            RemoteViews rv = new RemoteViews(context.getPackageName(), com.chaosbit.music.R.layout.chaosbit_widget);
            rv.setTextViewText(com.chaosbit.music.R.id.widget_title, title.isEmpty() ? "ChaosBit" : title);
            rv.setTextViewText(com.chaosbit.music.R.id.widget_artist, artist == null ? "" : artist);
            rv.setImageViewResource(com.chaosbit.music.R.id.widget_play,
                    playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play);

            File f = new File(context.getCacheDir(), "chaosbit_widget_art.png");
            if (f.exists()) {
                Bitmap bmp = BitmapFactory.decodeFile(f.getAbsolutePath());
                if (bmp != null) rv.setImageViewBitmap(com.chaosbit.music.R.id.widget_art, bmp);
                else rv.setImageViewResource(com.chaosbit.music.R.id.widget_art, com.chaosbit.music.R.mipmap.ic_launcher);
            } else {
                rv.setImageViewResource(com.chaosbit.music.R.id.widget_art, com.chaosbit.music.R.mipmap.ic_launcher);
            }

            Intent open = new Intent(context, MainActivity.class);
            open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            PendingIntent openPI = PendingIntent.getActivity(context, 0, open,
                    PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
            rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_root, openPI);

            PendingIntent playPI;
            if (running) {
                Intent i = new Intent(context, PlaybackService.class);
                i.setAction(playing ? PlaybackService.ACTION_PAUSE : PlaybackService.ACTION_PLAY);
                playPI = PendingIntent.getService(context, 10, i,
                        PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
            } else {
                Intent i = new Intent(context, MainActivity.class);
                i.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                i.putExtra("chaosbit:autoplay", true);
                playPI = PendingIntent.getActivity(context, 10, i,
                        PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
            }
            rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_play, playPI);

            Intent nextI = new Intent(context, PlaybackService.class);
            nextI.setAction(PlaybackService.ACTION_NEXT);
            PendingIntent nextPI = PendingIntent.getService(context, 11, nextI,
                    PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
            rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_next, nextPI);

            Intent prevI = new Intent(context, PlaybackService.class);
            prevI.setAction(PlaybackService.ACTION_PREV);
            PendingIntent prevPI = PendingIntent.getService(context, 12, prevI,
                    PendingIntent.FLAG_UPDATE_CURRENT | (android.os.Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0));
            rv.setOnClickPendingIntent(com.chaosbit.music.R.id.widget_prev, prevPI);

            appWidgetManager.updateAppWidget(id, rv);
        }
    }
}