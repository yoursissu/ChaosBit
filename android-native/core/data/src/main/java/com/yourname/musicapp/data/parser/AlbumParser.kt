package com.yourname.musicapp.data.parser

import com.yourname.musicapp.domain.model.Album
import com.yourname.musicapp.domain.model.Song
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject

object AlbumParser {
    fun parseSongs(response: JsonObject): List<Song> = PlaylistParser.parseSongs(response)

    fun parseAlbum(response: JsonObject, id: String): Album {
        val header = (response["header"] as? JsonObject)?.get("musicDetailHeaderRenderer") as? JsonObject
        val title = ParserUtils.textOf(header?.get("title")).ifBlank { "Album" }
        val subtitle = ParserUtils.textOf(header?.get("subtitle"))
        val thumb = ParserUtils.thumbnailUrl(header?.get("thumbnail")) ?: ParserUtils.thumbnailUrl(header?.get("thumbnailRenderer"))
        return Album(id = id, title = title, thumbnailUrl = thumb ?: "")
    }
}
