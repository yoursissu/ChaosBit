package com.yourname.musicapp.network.innertube

import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

class InnerTubeActions(private val client: InnerTubeClient) {
    suspend fun like(videoId: String): JsonObject = client.post("like/like", buildJsonObject {
        putJsonObject("target") { put("videoId", videoId) }
    })

    suspend fun dislike(videoId: String): JsonObject = client.post("like/dislike", buildJsonObject {
        putJsonObject("target") { put("videoId", videoId) }
    })

    suspend fun removeLike(videoId: String): JsonObject = client.post("like/removelike", buildJsonObject {
        putJsonObject("target") { put("videoId", videoId) }
    })

    suspend fun createPlaylist(title: String): JsonObject = client.post("playlist/create", buildJsonObject {
        put("title", title)
    })

    suspend fun addToPlaylist(playlistId: String, videoId: String): JsonObject = client.post("playlist/edit", buildJsonObject {
        put("playlistId", playlistId)
        putJsonObject("actions") {
            // simplified
        }
        put("videoId", videoId)
    })

    suspend fun browsePlaylist(playlistId: String): JsonObject = client.post("browse", buildJsonObject {
        put("browseId", "VL$playlistId")
    })
}
