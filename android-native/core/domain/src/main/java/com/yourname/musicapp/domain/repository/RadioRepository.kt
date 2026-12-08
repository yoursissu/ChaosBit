package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.RadioResult
import com.yourname.musicapp.domain.model.Song
import kotlinx.coroutines.flow.Flow

interface RadioRepository {
    fun getUpNext(videoId: String, playlistId: String? = null): Flow<Resource<RadioResult>>
    fun buildRadio(seedVideoId: String): Flow<Resource<RadioResult>>
    fun getRelated(videoId: String): Flow<Resource<List<Song>>>
    fun loadMore(continuationToken: String): Flow<Resource<RadioResult>>
}
