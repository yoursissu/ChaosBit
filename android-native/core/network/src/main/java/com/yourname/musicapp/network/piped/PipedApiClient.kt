package com.yourname.musicapp.network.piped

import com.yourname.musicapp.network.NetworkRetry
import io.ktor.client.HttpClient
import io.ktor.client.call.body
import io.ktor.client.request.get

class PipedApiClient(private val client: HttpClient) {
    companion object {
        val DEFAULT_INSTANCES = listOf(
            "https://pipedapi.kavin.rocks",
            "https://pipedapi.adminforge.de",
            "https://pipedapi.ducks.party",
        )
    }

    suspend fun fetchStreams(instance: String, videoId: String): PipedResponse {
        return NetworkRetry.withRetry {
            val url = "${instance.trimEnd('/')}/streams/$videoId"
            client.get(url).body()
        }
    }
}
EOF
echo done