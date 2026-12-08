package com.yourname.musicapp.network

import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.isSuccess
import kotlinx.coroutines.delay

object NetworkRetry {
    suspend fun <T> withRetry(block: suspend () -> T): T {
        var attempt = 0
        var last: Throwable? = null
        while (attempt < 3) {
            attempt++
            try {
                return block()
            } catch (e: Exception) {
                last = e
                val isRetryable = e is java.io.IOException || e.message?.contains("5") == true
                if (!isRetryable || attempt >= 3) throw e
                delay(1000L * (1 shl (attempt - 1)))
            }
        }
        throw last ?: IllegalStateException("request failed")
    }

    fun retryAfterSeconds(response: HttpResponse): Long? {
        val header = response.headers["Retry-After"] ?: return null
        return header.toLongOrNull()?.times(1000L)
    }
}
