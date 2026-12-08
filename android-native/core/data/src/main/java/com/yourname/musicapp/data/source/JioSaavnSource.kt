package com.yourname.musicapp.data.source

import com.yourname.musicapp.domain.source.MusicSource

class JioSaavnSource : MusicSource {
    override val id = "jiosaavn"
    override suspend fun search(query: String) = emptyList<com.yourname.musicapp.domain.model.Song>()
    override suspend fun streamUrl(videoId: String): String? = null
}
