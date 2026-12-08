package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.parser.NextParser
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.RadioResult
import com.yourname.musicapp.domain.model.Song
import com.yourname.musicapp.domain.repository.RadioRepository
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class RadioRepositoryImpl(private val client: InnerTubeClient) : RadioRepository {
    override fun getUpNext(videoId: String, playlistId: String?): Flow<Resource<RadioResult>> = flow {
        emit(Resource.Loading)
        try {
            val body = buildJsonObject {
                put("videoId", videoId)
                if (playlistId != null) put("playlistId", playlistId)
            }
            val res = client.post("next", body)
            val (songs, ids) = NextParser.parseUpNext(res)
            emit(Resource.Success(RadioResult(songs = songs, playlistId = ids.first, continuationToken = ids.second)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Up next failed", e))
        }
    }

    override fun buildRadio(seedVideoId: String): Flow<Resource<RadioResult>> = getUpNext(seedVideoId, null)

    override fun getRelated(videoId: String): Flow<Resource<List<Song>>> = flow {
        emit(Resource.Loading)
        try {
            val res = client.post("next", buildJsonObject { put("videoId", videoId) })
            emit(Resource.Success(NextParser.parseRelated(res)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Related failed", e))
        }
    }

    override fun loadMore(continuationToken: String): Flow<Resource<RadioResult>> = flow {
        emit(Resource.Loading)
        try {
            val res = client.post("next", buildJsonObject { put("continuation", continuationToken) })
            val (songs, ids) = NextParser.parseUpNext(res)
            emit(Resource.Success(RadioResult(songs = songs, playlistId = ids.first, continuationToken = ids.second)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Load more failed", e))
        }
    }
}
