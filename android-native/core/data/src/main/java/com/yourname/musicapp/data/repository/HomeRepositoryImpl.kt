package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.parser.HomeParser
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.HomeData
import com.yourname.musicapp.domain.repository.HomeRepository
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class HomeRepositoryImpl(private val client: InnerTubeClient) : HomeRepository {
    private data class Cache(val data: HomeData, val time: Long)
    private var cache: Cache? = null

    override fun getHomeData(continuation: String?): Flow<Resource<HomeData>> = flow {
        emit(Resource.Loading)
        try {
            if (continuation == null) {
                val c = cache
                if (c != null && System.currentTimeMillis() - c.time < 5 * 60 * 1000) {
                    emit(Resource.Success(c.data))
                    return@flow
                }
            }
            val body = if (continuation != null) {
                buildJsonObject { put("continuation", continuation) }
            } else {
                buildJsonObject { put("browseId", "FEmusic_home") }
            }
            val endpoint = if (continuation != null) "browse" else "browse"
            val res = client.post(endpoint, body)
            val (shelves, token) = HomeParser.parse(res)
            val data = HomeData(shelves = shelves, continuationToken = token)
            if (continuation == null) cache = Cache(data, System.currentTimeMillis())
            emit(Resource.Success(data))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Home load failed", e))
        }
    }
}
