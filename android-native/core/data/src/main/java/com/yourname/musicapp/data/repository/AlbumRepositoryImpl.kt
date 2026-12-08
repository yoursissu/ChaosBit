package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.parser.AlbumParser
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.AlbumDetail
import com.yourname.musicapp.domain.repository.AlbumRepository
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class AlbumRepositoryImpl(private val client: InnerTubeClient) : AlbumRepository {
    override fun getAlbum(id: String): Flow<Resource<AlbumDetail>> = flow {
        emit(Resource.Loading)
        try {
            val res = client.post("browse", buildJsonObject { put("browseId", id) })
            val album = AlbumParser.parseAlbum(res, id)
            val songs = AlbumParser.parseSongs(res)
            emit(Resource.Success(AlbumDetail(album = album, songs = songs)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Album load failed", e))
        }
    }
}
