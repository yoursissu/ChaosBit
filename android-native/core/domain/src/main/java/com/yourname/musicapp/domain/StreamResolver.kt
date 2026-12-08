package com.yourname.musicapp.domain

interface StreamResolver {
    suspend fun resolveStream(videoId: String): String?
}
