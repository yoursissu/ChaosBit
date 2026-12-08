package com.yourname.musicapp.data.parser

import com.yourname.musicapp.domain.model.Song
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.contentOrNull

object NextParser {
    fun parseUpNext(response: JsonObject): Pair<List<Song>, Pair<String?, String?>> {
        val songs = mutableListOf<Song>()
        val panel = findPlaylistPanel(response)
        val contents = ParserUtils.asArray(panel?.get("contents")) ?: JsonArray(emptyList())
        for (c in contents) {
            val o = c as? JsonObject ?: continue
            val renderer = (o["playlistPanelVideoRenderer"] as? JsonObject) ?: continue
            val videoId = (renderer["videoId"] as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
                ?: ParserUtils.videoId(renderer["navigationEndpoint"])
            val title = ParserUtils.textOf(renderer["title"]).ifBlank { "Track" }
            val thumb = ParserUtils.thumbnailUrl(renderer["thumbnail"]) ?: ParserUtils.thumbnailUrl(renderer["thumbnailRenderer"])
            if (videoId != null) songs += Song(id = videoId, title = title, thumbnailUrl = thumb ?: "")
        }
        val playlistId = (panel?.get("playlistId") as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
            ?: (panel?.get("targetId") as? kotlinx.serialization.json.JsonPrimitive)?.contentOrNull
        val token = ParserUtils.continuationToken(panel?.get("continuations"))
        return songs to (playlistId to token)
    }

    fun parseRelated(response: JsonObject): List<Song> {
        val songs = mutableListOf<Song>()
        // secondaryResults.secondaryResults.results -> musicShelfRenderer contents
        val secondary = (response["secondaryResults"] as? JsonObject)?.get("secondaryResults") as? JsonObject
        val results = ParserUtils.asArray(secondary?.get("results")) ?: return songs
        for (r in results) {
            val o = r as? JsonObject ?: continue
            val shelf = o["musicShelfRenderer"] as? JsonObject ?: continue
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

    private fun findPlaylistPanel(root: JsonObject): JsonObject? {
        // Try direct
        (root["playlistPanelRenderer"] as? JsonObject)?.let { return it }
        val contents = root["contents"] as? JsonObject ?: return null
        // singleColumnMusicWatchNextResultsRenderer
        val single = contents["singleColumnMusicWatchNextResultsRenderer"] as? JsonObject
        val tabbed = single?.get("tabbedRenderer") as? JsonObject ?: single?.get("musicQueueRenderer") as? JsonObject
        // traverse tabs
        val tabs = ParserUtils.asArray(tabbed?.get("tabs"))
        if (tabs != null) {
            for (t in tabs) {
                val to = t as? JsonObject ?: continue
                val tab = to["tabRenderer"] as? JsonObject ?: continue
                val content = tab["content"] as? JsonObject ?: continue
                val panel = findPanelInContent(content)
                if (panel != null) return panel
            }
        }
        // direct musicQueueRenderer
        val queue = (contents["musicQueueRenderer"] as? JsonObject) ?: (single?.get("musicQueueRenderer") as? JsonObject)
        val panel2 = queue?.get("content") as? JsonObject
        return panel2?.get("playlistPanelRenderer") as? JsonObject
    }

    private fun findPanelInContent(content: JsonObject): JsonObject? {
        (content["playlistPanelRenderer"] as? JsonObject)?.let { return it }
        val queue = content["musicQueueRenderer"] as? JsonObject
        val panel = (queue?.get("content") as? JsonObject)?.get("playlistPanelRenderer") as? JsonObject
        return panel
    }
}
