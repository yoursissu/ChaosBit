package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.db.dao.LyricsDao
import com.yourname.musicapp.data.db.entity.LyricsEntity
import com.yourname.musicapp.domain.model.LyricsLine
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.statement.bodyAsText
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class LyricsRepositoryImpl(
    private val client: HttpClient,
    private val dao: LyricsDao,
) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    suspend fun getLyrics(videoId: String, title: String, artist: String, durationMs: Long): List<LyricsLine>? {
        dao.get(videoId)?.let { cached ->
            return json.decodeFromString(cached.lyricsJson)
        }
        val result = coroutineScope {
            val lrclib = async { fetchLrclib(title, artist, durationMs) }
            val ovh = async { fetchOvh(title, artist) }
            lrclib.await() ?: ovh.await()
        }
        if (result != null) {
            dao.insert(LyricsEntity(videoId, json.encodeToString(kotlinx.serialization.builtins.ListSerializer(LyricsLine.serializer()), result), "multi"))
        }
        return result
    }

    private suspend fun fetchLrclib(title: String, artist: String, durationMs: Long): List<LyricsLine>? {
        return try {
            val resp = client.get("https://lrclib.net/api/get") {
                parameter("track_name", title)
                parameter("artist_name", artist)
                parameter("duration", durationMs / 1000)
            }
            val text = resp.bodyAsTextSafe()
            val obj = json.parseToJsonElement(text).jsonObject
            val dur = obj["duration"]?.jsonPrimitive?.content?.toDoubleOrNull()?.times(1000)?.toLong() ?: 0L
            if (kotlin.math.abs(dur - durationMs) > 2000) return null
            val synced = obj["syncedLyrics"]?.jsonPrimitive?.content
            if (synced.isNullOrBlank()) return null
            parseLrc(synced)
        } catch (e: Exception) { null }
    }

    private suspend fun fetchOvh(title: String, artist: String): List<LyricsLine>? {
        return try {
            val resp = client.get("https://api.lyrics.ovh/v1/$artist/$title")
            val text = resp.bodyAsTextSafe()
            val obj = json.parseToJsonElement(text).jsonObject
            val lyrics = obj["lyrics"]?.jsonPrimitive?.content ?: return null
            lyrics.split("\n").mapIndexed { i, line ->
                LyricsLine(i * 3000L, (i + 1) * 3000L, line.trim())
            }
        } catch (e: Exception) { null }
    }

    private fun parseLrc(lrc: String): List<LyricsLine> {
        val lines = mutableListOf<Pair<Long, String>>()
        val regex = Regex("""\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)""")
        for (raw in lrc.lines()) {
            val m = regex.find(raw) ?: continue
            val min = m.groupValues[1].toLong()
            val sec = m.groupValues[2].toLong()
            val frac = m.groupValues[3]
            val ms = min * 60000 + sec * 1000 + (if (frac.length == 2) frac.toLong() * 10 else frac.toLong())
            lines += ms to m.groupValues[4].trim()
        }
        val result = mutableListOf<LyricsLine>()
        for (i in lines.indices) {
            val (start, text) = lines[i]
            val end = if (i + 1 < lines.size) lines[i + 1].first else start + 3000
            if (text.isNotBlank()) result += LyricsLine(start, end, text)
        }
        return result
    }
}

private suspend fun io.ktor.client.statement.HttpResponse.bodyAsTextSafe(): String =
    try { this.bodyAsText() } catch (e: Exception) { "" }
