package com.yourname.musicapp.data.parser

import com.yourname.musicapp.domain.model.Playlist
import com.yourname.musicapp.domain.model.Song
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject

object PlaylistParser {
    fun parseSongs(response: JsonObject): List<Song> {
        val songs = mutableListOf<Song>()
        val sectionList = findSectionList(response)
        val sections = ParserUtils.asArray(sectionList?.get("contents")) ?: JsonArray(emptyList())
        for (s in sections) {
            val o = s as? JsonObject ?: continue
            val shelf = (o["musicShelfRenderer"] as? JsonObject) ?: (o["musicPlaylistShelfRenderer"] as? JsonObject) ?: continue
            val items = ParserUtils.asArray(shelf["contents"]) ?: continue
            for (it in items) {
                val renderer = ((it as? JsonObject)?.get("musicResponsiveListItemRenderer") as? JsonObject) ?: (it as? JsonObject) ?: continue
                val title = ParserUtils.textOf(renderer["title"]).ifBlank { ParserUtils.textOf((renderer["flexColumns"] as? JsonArray)?.firstOrNull()) }
                val vid = ParserUtils.videoId(renderer["navigationEndpoint"]) ?: ParserUtils.videoId(renderer)
                if (vid != null) songs += Song(id = vid, title = title, thumbnailUrl = ParserUtils.thumbnailUrl(renderer["thumbnail"]) ?: "")
            }
        }
        return songs
    }

    fun parseTitle(response: JsonObject): String {
        val header = response["header"] as? JsonObject
        val title = header?.get("musicDetailHeaderRenderer") as? JsonObject
        return ParserUtils.textOf(title?.get("title")).ifBlank { "Playlist" }
    }

    private fun findSectionList(root: JsonObject): JsonObject? {
        val contents = root["contents"] as? JsonObject ?: return null
        val single = contents["singleColumnBrowseResultsRenderer"] as? JsonObject ?: return (contents["sectionListRenderer"] as? JsonObject)
        val tabs = ParserUtils.asArray(single["tabs"]) ?: return null
        val first = tabs.firstOrNull() as? JsonObject ?: return null
        val tab = first["tabRenderer"] as? JsonObject ?: return null
        val content = tab["content"] as? JsonObject ?: return null
        return content["sectionListRenderer"] as? JsonObject
    }
}
