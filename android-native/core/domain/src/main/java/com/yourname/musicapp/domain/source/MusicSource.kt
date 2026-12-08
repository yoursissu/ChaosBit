package com.yourname.musicapp.domain.source

interface MusicSource {
    val id: String
    suspend fun search(query: String): List<com.yourname.musicapp.domain.model.Song>
    suspend fun streamUrl(videoId: String): String?
}
