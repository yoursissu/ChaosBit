package com.yourname.musicapp.domain.model

import kotlinx.serialization.Serializable

@Serializable
data class Song(
    val id: String,
    val title: String,
    val artists: List<String> = emptyList(),
    val album: String = "",
    val durationMs: Long = 0L,
    val thumbnailUrl: String = "",
    val isExplicit: Boolean = false,
) {
    val videoId: String get() = id
}

@Serializable
data class Album(
    val id: String,
    val title: String,
    val artists: List<String> = emptyList(),
    val year: Int = 0,
    val thumbnailUrl: String = "",
)

@Serializable
data class Artist(
    val id: String,
    val name: String,
    val thumbnailUrl: String = "",
    val subscriberCount: Long = 0L,
)

@Serializable
data class Playlist(
    val id: String,
    val title: String,
    val owner: String = "",
    val songCount: Int = 0,
    val thumbnailUrl: String = "",
)

@Serializable
data class QueueItem(
    val queueId: String,
    val song: Song,
    val source: String = "",
)

@Serializable
data class LyricsLine(
    val startMs: Long,
    val endMs: Long,
    val text: String,
)

@Serializable
data class SearchResult(
    val songs: List<Song> = emptyList(),
    val albums: List<Album> = emptyList(),
    val artists: List<Artist> = emptyList(),
    val playlists: List<Playlist> = emptyList(),
)
