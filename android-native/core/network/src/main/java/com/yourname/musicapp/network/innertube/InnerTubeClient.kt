package com.yourname.musicapp.network.innertube

import com.yourname.musicapp.domain.common.MusicException
import com.yourname.musicapp.network.CookieStore
import io.ktor.client.HttpClient
import io.ktor.client.plugins.ClientRequestException
import io.ktor.client.plugins.ServerResponseException
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.coroutines.delay
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject

class InnerTubeClient(
    private val client: HttpClient,
    private val sapisidProvider: () -> String? = { null },
    private val cookiesProvider: () -> String? = { null },
) {

    companion object {
        const val BASE_URL = "https://music.youtube.com/youtubei/v1/"
        const val CLIENT_NAME = "WEB_REMIX"
        const val CLIENT_VERSION = "1.20240101.00.00"
        const val CLIENT_NAME_HEADER = "67"
        const val ORIGIN = "https://music.youtube.com"
    }

    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    fun defaultContext(): JsonObject = buildJsonObject {
        putJsonObject("client") {
            put("clientName", CLIENT_NAME)
            put("clientVersion", CLIENT_VERSION)
            put("hl", "en")
            put("gl", "US")
        }
    }

    suspend fun post(endpoint: String, body: JsonObject): JsonObject {
        val url = BASE_URL + endpoint
        val payload = if (body.containsKey("context")) body else buildJsonObject {
            put("context", defaultContext())
            body.forEach { (k, v) -> put(k, v) }
        }

        var attempt = 0
        var lastError: Throwable? = null
        while (attempt < 3) {
            attempt++
            try {
                val response = client.post(url) {
                    contentType(ContentType.Application.Json)
                    header("X-YouTube-Client-Name", CLIENT_NAME_HEADER)
                    header("X-YouTube-Client-Version", CLIENT_VERSION)
                    header("X-Goog-Api-Format-Version", "1")
                    header("Origin", ORIGIN)
                    header("Referer", "$ORIGIN/")
                    // optional cookie auth
                    val sapisid = sapisidProvider()
                    val cookies = cookiesProvider()
                    if (sapisid != null) {
                        header("Authorization", CookieStore.computeSapisidHash(sapisid, ORIGIN))
                    }
                    if (cookies != null) {
                        header("Cookie", cookies)
                    }
                    setBody(payload)
                }
                if (response.status.value == 429) {
                    val retryAfter = response.headers["Retry-After"]?.toLongOrNull()?.times(1000L) ?: 30000L
                    delay(retryAfter)
                    throw MusicException("HTTP 429 Too Many Requests")
                }
                if (response.status == HttpStatusCode.Forbidden) {
                    throw MusicException("HTTP 403 Forbidden from InnerTube")
                }
                if (response.status.value !in 200..299) {
                    throw MusicException("HTTP ${response.status.value} from InnerTube")
                }
                val text = response.bodyAsText()
                return try {
                    json.parseToJsonElement(text).let { it as? JsonObject
                        ?: throw MusicException("Invalid JSON response") }
                } catch (e: Exception) {
                    throw MusicException("Invalid JSON response", e)
                }
            } catch (e: MusicException) {
                lastError = e
                if (e.message?.contains("403") == true) throw e
            } catch (e: ClientRequestException) {
                lastError = e
                if (e.response.status == HttpStatusCode.Forbidden) {
                    throw MusicException("HTTP 403 Forbidden from InnerTube", e)
                }
            } catch (e: ServerResponseException) {
                lastError = e
            } catch (e: Exception) {
                lastError = e
            }
            if (attempt < 3) {
                delay((1000L * (1 shl (attempt - 1))))
            }
        }
        throw MusicException("Network error after 3 attempts: ${lastError?.message}", lastError)
    }
}
EOF
echo done