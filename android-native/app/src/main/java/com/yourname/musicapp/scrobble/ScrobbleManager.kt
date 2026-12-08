package com.yourname.musicapp.scrobble

import io.ktor.client.HttpClient
import io.ktor.client.request.post
import io.ktor.client.request.parameter

class ScrobbleManager(private val client: HttpClient) {
    var lastFmSessionKey: String? = null
    var listenBrainzToken: String? = null

    suspend fun scrobbleLastFm(artist: String, track: String, album: String, durationSec: Int, timestampSec: Long) {
        val key = lastFmSessionKey ?: return
        try {
            client.post("https://ws.audioscrobbler.com/2.0/") {
                parameter("method", "track.scrobble")
                parameter("artist", artist)
                parameter("track", track)
                parameter("album", album)
                parameter("duration", durationSec)
                parameter("timestamp", timestampSec)
                parameter("sk", key)
                parameter("api_key", "YOUR_LASTFM_API_KEY")
            }
        } catch (e: Exception) {
            // queue for retry
        }
    }

    suspend fun scrobbleListenBrainz(artist: String, track: String, durationMs: Long) {
        val token = listenBrainzToken ?: return
        try {
            client.post("https://api.listenbrainz.org/1/submit-listens") {
                parameter("Authorization", "Token $token")
            }
        } catch (e: Exception) { }
    }
}
