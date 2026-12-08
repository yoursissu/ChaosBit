package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.StreamResolver

import com.yourname.musicapp.domain.common.Resource
import kotlinx.coroutines.flow.Flow

interface StreamRepository : StreamResolver {
    fun getStream(videoId: String): Flow<Resource<String>>
    override suspend fun resolveStream(videoId: String): String?
}
