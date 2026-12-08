package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.parser.PlaylistParser
import com.yourname.musicapp.data.parser.ParserUtils
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.Playlist
import com.yourname.musicapp.domain.model.PlaylistDetail
import com.yourname.musicapp.domain.repository.PlaylistRepository
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class PlaylistRepositoryImpl(private val client: InnerTubeClient) : PlaylistRepository {
    override fun getPlaylist(id: String): Flow<Resource<PlaylistDetail>> = flow {
        emit(Resource.Loading)
        try {
            val res = client.post("browse", buildJsonObject { put("browseId", id) })
            val title = PlaylistParser.parseTitle(res)
            val playlist = Playlist(id = id, title = title)
            val songs = PlaylistParser.parseSongs(res)
            emit(Resource.Success(PlaylistDetail(playlist = playlist, songs = songs)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Playlist load failed", e))
        }
    }

    override fun getUserPlaylists(): Flow<Resource<List<Playlist>>> = flow {
        emit(Resource.Loading)
        try {
            val res = client.post("browse", buildJsonObject { put("browseId", "FEmusic_library_playlists") })
            val playlists = mutableListOf<Playlist>()
            val contents = (res["contents"] as? JsonObject)
            val single = contents?.get("singleColumnBrowseResultsRenderer") as? JsonObject
            val tabs = ParserUtils.asArray(single?.get("tabs"))
            val first = tabs?.firstOrNull() as? JsonObject
            val tab = first?.get("tabRenderer") as? JsonObject
            val content = tab?.get("content") as? JsonObject
            val sectionList = content?.get("sectionListRenderer") as? JsonObject
            val sections = ParserUtils.asArray(sectionList?.get("contents")) ?: JsonArray(emptyList())
            for (s in sections) {
                val o = s as? JsonObject ?: continue
                val shelf = (o["musicShelfRenderer"] as? JsonObject) ?: continue
                val items = ParserUtils.asArray(shelf["contents"]) ?: continue
                for (it in items) {
                    val renderer = ((it as? JsonObject)?.get("musicTwoRowItemRenderer") as? JsonObject) ?: (it as? JsonObject) ?: continue
                    val title = ParserUtils.textOf(renderer["title"]).ifBlank { "Playlist" }
                    val bid = ParserUtils.browseId(renderer["navigationEndpoint"]) ?: ParserUtils.browseId(renderer)
                    if (bid != null) playlists += Playlist(id = bid, title = title, thumbnailUrl = ParserUtils.thumbnailUrl(renderer["thumbnail"]) ?: "")
                }
            }
            emit(Resource.Success(playlists))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "User playlists load failed", e))
        }
    }
}
