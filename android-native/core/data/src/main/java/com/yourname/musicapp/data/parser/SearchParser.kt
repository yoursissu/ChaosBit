package com.yourname.musicapp.data.parser

import com.yourname.musicapp.domain.model.Album
import com.yourname.musicapp.domain.model.Artist
import com.yourname.musicapp.domain.model.Playlist
import com.yourname.musicapp.domain.model.SearchResult
import com.yourname.musicapp.domain.model.Song
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject

object SearchParser {
    fun parse(response: JsonObject): SearchResult {
        val songs = mutableListOf<Song>()
        val albums = mutableListOf<Album>()
        val artists = mutableListOf<Artist>()
        val playlists = mutableListOf<Playlist>()

        val sectionList = findSectionList(response)
        val sections = ParserUtils.asArray(sectionList?.get("contents")) ?: JsonArray(emptyList())
        for (s in sections) {
            val o = s as? JsonObject ?: continue
            val shelf = (o["musicShelfRenderer"] as? JsonObject) ?: (o["musicCardShelfRenderer"] as? JsonObject) ?: continue
            val items = ParserUtils.asArray(shelf["contents"]) ?: continue
            for (it in items) {
                val itemObj = (it as? JsonObject) ?: continue
                val renderer = (itemObj["musicResponsiveListItemRenderer"] as? JsonObject) ?: (itemObj["musicTwoRowItemRenderer"] as? JsonObject) ?: itemObj
                val title = ParserUtils.textOf(renderer["title"]).ifBlank { ParserUtils.textOf((renderer["flexColumns"] as? JsonArray)?.firstOrNull()) }
                val subtitle = ParserUtils.textOf(renderer["subtitle"]).ifBlank { "" }
                val thumb = ParserUtils.thumbnailUrl(renderer["thumbnail"]) ?: ParserUtils.thumbnailUrl(renderer["thumbnailRenderer"])
                val vid = ParserUtils.videoId(renderer["navigationEndpoint"]) ?: ParserUtils.videoId(renderer)
                val bid = ParserUtils.browseId(renderer["navigationEndpoint"]) ?: ParserUtils.browseId(renderer)
                when {
                    vid != null -> songs += Song(id = vid, title = title, artists = listOfNotNull(subtitle.takeIf { it.isNotBlank() }), thumbnailUrl = thumb ?: "")
                    bid != null && bid.startsWith("UC") -> artists += Artist(id = bid, name = title, thumbnailUrl = thumb ?: "")
                    bid != null && (bid.startsWith("MPREb") || bid.startsWith("MPRD")) -> albums += Album(id = bid, title = title, thumbnailUrl = thumb ?: "")
                    bid != null -> playlists += Playlist(id = bid, title = title, thumbnailUrl = thumb ?: "")
                }
            }
        }
        return SearchResult(songs = songs, albums = albums, artists = artists, playlists = playlists)
    }

    private fun findSectionList(root: JsonObject): JsonObject? {
        val contents = root["contents"] as? JsonObject ?: return null
        val tabbed = contents["tabbedSearchResultsRenderer"] as? JsonObject
        val tabs = ParserUtils.asArray(tabbed?.get("tabs")) ?: return (contents["sectionListRenderer"] as? JsonObject)
        val first = tabs.firstOrNull() as? JsonObject ?: return null
        val tab = first["tabRenderer"] as? JsonObject ?: return null
        val content = tab["content"] as? JsonObject ?: return null
        return content["sectionListRenderer"] as? JsonObject
    }
}
