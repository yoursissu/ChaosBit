package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.db.dao.TranslationDao
import com.yourname.musicapp.data.db.entity.TranslationEntity
import com.yourname.musicapp.domain.model.LyricsLine
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.statement.bodyAsText
import kotlinx.serialization.json.Json
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

class TranslationRepository(
    private val client: HttpClient,
    private val dao: TranslationDao,
) {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    suspend fun translate(videoId: String, lines: List<LyricsLine>, targetLang: String): List<LyricsLine>? {
        dao.get(videoId, targetLang)?.let {
            return json.decodeFromString(ListSerializer(LyricsLine.serializer()), it.lyricsJson)
        }
        val translated = lines.map { line ->
            val t = translateText(line.text, targetLang)
            line.copy(text = t ?: line.text)
        }
        dao.insert(TranslationEntity(0, videoId, targetLang, json.encodeToString(ListSerializer(LyricsLine.serializer()), translated)))
        return translated
    }

    private suspend fun translateText(text: String, target: String): String? {
        return try {
            val resp = client.get("https://api.mymemory.translated.net/get") {
                parameter("q", text)
                parameter("langpair", "en|$target")
            }
            val body = resp.bodyAsTextSafe()
            val obj = json.parseToJsonElement(body).jsonObject
            obj["responseData"]?.jsonObject?.get("translatedText")?.jsonPrimitive?.content
        } catch (e: Exception) { null }
    }
}

private suspend fun io.ktor.client.statement.HttpResponse.bodyAsTextSafe(): String =
    try { this.bodyAsText() } catch (e: Exception) { "" }
