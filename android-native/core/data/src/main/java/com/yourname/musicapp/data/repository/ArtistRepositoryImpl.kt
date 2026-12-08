package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.parser.ArtistParser
import com.yourname.musicapp.data.parser.ParserUtils
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.ArtistDetail
import com.yourname.musicapp.domain.repository.ArtistRepository
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class ArtistRepositoryImpl(private val client: InnerTubeClient) : ArtistRepository {
    override fun getArtist(id: String): Flow<Resource<ArtistDetail>> = flow {
        emit(Resource.Loading)
        try {
            val res = client.post("browse", buildJsonObject { put("browseId", id) })
            val artist = ArtistParser.parseArtist(res, id)
            val songs = ArtistParser.parseSongs(res)
            val albums = emptyList<com.yourname.musicapp.domain.model.Album>()
            emit(Resource.Success(ArtistDetail(artist = artist, songs = songs, albums = albums)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Artist load failed", e))
        }
    }
}
