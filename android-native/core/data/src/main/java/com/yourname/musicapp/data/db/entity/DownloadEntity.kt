package com.yourname.musicapp.data.db.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "downloads")
data class DownloadEntity(
    @PrimaryKey val videoId: String,
    val filePath: String,
    val sizeBytes: Long,
    val downloadedMs: Long,
    val title: String = "",
    val artist: String = "",
)
