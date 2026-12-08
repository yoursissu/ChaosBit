package com.yourname.musicapp.data.db.entity

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "songs")
data class SongEntity(
    @PrimaryKey val videoId: String,
    val title: String,
    val artistsJson: String = "[]",
    val album: String = "",
    val durationMs: Long = 0L,
    val thumbnailUrl: String = "",
    val liked: Boolean = false,
    val lastPlayedMs: Long = 0L,
    val playCount: Int = 0,
)

@Entity(tableName = "local_playlists")
data class LocalPlaylistEntity(
    @PrimaryKey val id: String,
    val title: String,
    val createdMs: Long = 0L,
)

@Entity(tableName = "playlist_song_cross_ref", primaryKeys = ["playlistId", "videoId"])
data class PlaylistSongCrossRef(
    val playlistId: String,
    val videoId: String,
    val position: Int = 0,
)

@Entity(tableName = "search_history")
data class SearchHistoryEntity(
    @PrimaryKey val query: String,
    val timeMs: Long = 0L,
)

@Entity(tableName = "queue")
data class QueueEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val position: Int,
    val videoId: String,
    val queueId: String,
)

@Entity(tableName = "stream_formats")
data class StreamFormatEntity(
    @PrimaryKey val videoId: String,
    val itag: Int = 0,
    val audioUrl: String = "",
    val videoUrl: String = "",
    val expiresAtMs: Long = 0L,
    val bitrate: Int = 0,
)

@Entity(tableName = "lyrics")
data class LyricsEntity(
    @PrimaryKey val videoId: String,
    val lyricsJson: String = "[]",
    val source: String = "",
)
