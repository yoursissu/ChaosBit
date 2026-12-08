package com.yourname.musicapp.data.db.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "queue")
data class QueueEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val tier: String,
    val position: Int,
    val videoId: String,
    val title: String,
    val artists: String,
    val durationMs: Long,
)
