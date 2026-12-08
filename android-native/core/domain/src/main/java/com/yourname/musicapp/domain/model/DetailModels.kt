package com.yourname.musicapp.domain.model

data class ArtistDetail(
    val artist: Artist,
    val songs: List<Song> = emptyList(),
    val albums: List<Album> = emptyList(),
)

data class AlbumDetail(
    val album: Album,
    val songs: List<Song> = emptyList(),
)

data class PlaylistDetail(
    val playlist: Playlist,
    val songs: List<Song> = emptyList(),
)

data class HomeData(
    val shelves: List<HomeShelf> = emptyList(),
    val continuationToken: String? = null,
)

data class RadioResult(
    val songs: List<Song> = emptyList(),
    val playlistId: String? = null,
    val continuationToken: String? = null,
)

data class AudioFormat(
    val itag: Int,
    val mimeType: String,
    val bitrate: Int = 0,
    val contentLength: Long = 0L,
    val url: String? = null,
    val signatureCipher: String? = null,
)

data class PlayerData(
    val title: String = "",
    val lengthSeconds: Int = 0,
    val isLive: Boolean = false,
    val formats: List<AudioFormat> = emptyList(),
    val adaptiveFormats: List<AudioFormat> = emptyList(),
    val expiresInSeconds: Int = 0,
    val playbackTrackingUrls: List<String> = emptyList(),
)
