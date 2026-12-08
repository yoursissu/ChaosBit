package com.yourname.musicapp.download

import android.app.Notification
import androidx.media3.exoplayer.offline.Download
import androidx.media3.exoplayer.offline.DownloadManager
import androidx.media3.exoplayer.offline.DownloadService
import com.yourname.musicapp.R

class DownloadService : DownloadService(
    0,
    DownloadService.DEFAULT_FOREGROUND_NOTIFICATION_ID,
    "downloads",
    R.string.app_name,
    0,
) {
    override fun getDownloadManager(): DownloadManager {
        // Placeholder: real DownloadManager with CacheDataSource and 2MB ranges
        throw UnsupportedOperationException("Configure DownloadManager")
    }

    override fun getScheduler(): androidx.media3.exoplayer.scheduler.Scheduler? = null

    override fun getForegroundNotification(
        downloads: MutableList<Download>,
        notMetRequirements: Int,
    ): Notification {
        return androidx.core.app.NotificationCompat.Builder(this, "downloads")
            .setContentTitle("Downloading")
            .setSmallIcon(android.R.drawable.stat_sys_download)
            .build()
    }
}
