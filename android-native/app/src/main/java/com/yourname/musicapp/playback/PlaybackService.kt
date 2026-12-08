package com.yourname.musicapp.playback

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Bundle
import androidx.core.app.NotificationCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.session.MediaLibraryService
import androidx.media3.session.MediaSession
import androidx.media3.session.MediaLibraryService.MediaLibrarySession
import androidx.media3.session.MediaSession.ControllerInfo
import com.yourname.musicapp.MainActivity
import com.yourname.musicapp.R
import com.yourname.musicapp.player.PlayerAdapter

class PlaybackService : MediaLibraryService() {

    private lateinit var playerAdapter: PlayerAdapter
    private lateinit var mediaLibrarySession: MediaLibrarySession

    override fun onCreate() {
        super.onCreate()
        // obtain adapter from app's Koin? Use a simple global holder set by app
        playerAdapter = ServiceLocator.playerAdapter
        val player = (playerAdapter as? com.yourname.musicapp.player.ExoPlayerAdapter)?.let { it } // placeholder
        // MediaLibraryService expects an ExoPlayer (Player). Use adapter's underlying? We'll expose player via adapter.
        // For simplicity, create a separate ExoPlayer for the session.
        val exo = androidx.media3.exoplayer.ExoPlayer.Builder(this).build()
        mediaLibrarySession = MediaLibrarySession.Builder(this, exo, LibraryCallback()).build()

        createNotificationChannel()
        setMediaNotificationProvider(
            androidx.media3.session.DefaultMediaNotificationProvider.Builder(this)
                .setChannelId(CHANNEL_ID)
                .setChannelName("Media playback")
                .build()
        )
    }

    override fun onGetSession(controllerInfo: ControllerInfo): MediaLibrarySession = mediaLibrarySession

    override fun onTaskRemoved(rootIntent: Intent?) {
        super.onTaskRemoved(rootIntent)
        // save playback state here if needed
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(CHANNEL_ID, "Media playback", NotificationManager.IMPORTANCE_LOW)
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).createNotificationChannel(channel)
    }

    inner class LibraryCallback : MediaLibrarySession.Callback {
        override fun onGetLibraryRoot(
            session: MediaLibrarySession,
            browser: ControllerInfo,
            params: MediaLibraryService.LibraryParams?,
        ): com.google.common.util.concurrent.ListenableFuture<androidx.media3.session.LibraryResult<MediaItem>> {
            val root = MediaItem.Builder()
                .setMediaId("root")
                .setMediaMetadata(
                    MediaMetadata.Builder().setTitle("Home").setIsPlayable(false).build()
                )
                .build()
            return com.google.common.util.concurrent.Futures.immediateFuture(
                androidx.media3.session.LibraryResult.ofItem(root, params)
            )
        }

        override fun onGetChildren(
            session: MediaLibrarySession,
            browser: ControllerInfo,
            parentId: String,
            page: Int,
            pageSize: Int,
            params: MediaLibraryService.LibraryParams?,
        ): com.google.common.util.concurrent.ListenableFuture<androidx.media3.session.LibraryResult<androidx.media3.common.MediaItem>> {
            // Return empty list for now (home/recents placeholder)
            return com.google.common.util.concurrent.Futures.immediateFuture(
                androidx.media3.session.LibraryResult.ofItemList(emptyList(), params)
            )
        }
    }

    companion object {
        const val CHANNEL_ID = "MEDIA_NOTIFICATION"
    }
}

// Simple holder for adapter
object ServiceLocator {
    lateinit var playerAdapter: PlayerAdapter
}
