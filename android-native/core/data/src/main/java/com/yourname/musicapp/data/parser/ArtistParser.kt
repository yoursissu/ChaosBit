package com.yourname.musicapp.data.parser

import com.yourname.musicapp.domain.model.Artist
import com.yourname.musicapp.domain.model.Song
import kotlinx.serialization.json.JsonObject

object ArtistParser {
    fun parseSongs(response: JsonObject): List<Song> = PlaylistParser.parseSongs(response)

    fun parseArtist(response: JsonObject, id: String): Artist {
        val header = (response["header"] as? JsonObject)?.get("musicImmersiveHeaderRenderer") as? JsonObject
            ?: (response["header"] as? JsonObject)?.get("musicDetailHeaderRenderer") as? JsonObject
        val title = ParserUtils.textOf(header?.get("title")).ifBlank { "Artist" }
        val thumb = ParserUtils.thumbnailUrl(header?.get("thumbnail")) ?: ParserUtils.thumbnailUrl(header?.get("thumbnailRenderer"))
        val subs = ParserUtils.textOf(header?.get("subscriptionButton")) // best-effort
        return Artist(id = id, name = title, thumbnailUrl = thumb ?: "")
    }
}
