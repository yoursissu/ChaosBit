package com.yourname.musicapp.network

import com.yourname.musicapp.network.innertube.InnerTubeClient
import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.compression.ContentEncoding
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.defaultRequest
import io.ktor.client.request.header
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import kotlinx.serialization.json.Json
import org.koin.android.ext.koin.androidContext
import org.koin.dsl.module

val networkModule = module {
    single { CookieStore(androidContext()) }
    single {
        HttpClient(OkHttp) {
            install(ContentNegotiation) {
                json(Json { ignoreUnknownKeys = true; isLenient = true })
            }
            install(ContentEncoding) {
                gzip()
                deflate()
            }
            defaultRequest {
                contentType(ContentType.Application.Json)
                header("X-YouTube-Client-Name", "67")
                header("X-YouTube-Client-Version", InnerTubeClient.CLIENT_VERSION)
                header("X-Goog-Api-Format-Version", "1")
                header("Origin", "https://music.youtube.com")
                header("Referer", "https://music.youtube.com/")
            }
        }
    }
    single {
        val store = get<CookieStore>()
        InnerTubeClient(
            client = get(),
            sapisidProvider = { store.getSapisid() },
            cookiesProvider = { store.getCookies() },
        )
    }
}
