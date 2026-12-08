package com.yourname.musicapp.network.piped

import kotlinx.serialization.Serializable

@Serializable
data class PipedAudioStream(
    val url: String = "",
    val format: String? = null,
    val mimeType: String? = null,
    val bitrate: Int = 0,
    val contentLength: Long = 0L,
    val quality: String? = null,
)

@Serializable
data class PipedResponse(
    val title: String? = null,
    val duration: Int = 0,
    val thumbnailUrl: String? = null,
    val audioStreams: List<PipedAudioStream> = emptyList(),
)
