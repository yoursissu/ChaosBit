package com.yourname.musicapp.data.repository

import com.yourname.musicapp.common.AudioQuality
import com.yourname.musicapp.data.PipedInstancePreferences
import com.yourname.musicapp.data.QualityPreferences
import com.yourname.musicapp.data.db.MusicDatabase
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.repository.StreamRepository
import com.yourname.musicapp.network.piped.PipedApiClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.firstOrNull

class StreamRepositoryImpl(
    private val piped: PipedApiClient,
    private val instancePrefs: PipedInstancePreferences,
    private val qualityPrefs: QualityPreferences,
    private val db: MusicDatabase,
) : StreamRepository {

    private val expiryMs = 6 * 60 * 60 * 1000L

    override fun getStream(videoId: String): Flow<Resource<String>> = flow {
        emit(Resource.Loading)
        // cache check
        val cached = db.streamFormatDao().get(videoId)
        if (cached != null && cached.expiresAtMs > System.currentTimeMillis() && cached.audioUrl.isNotBlank()) {
            emit(Resource.Success(cached.audioUrl))
            return@flow
        }

        val quality = try { qualityPrefs.wifiQuality.map { it }.first() } catch (e: Exception) { AudioQuality.MEDIUM }
        val instances = (listOf(instancePrefs.instance.map { it }.first()) + PipedApiClient.DEFAULT_INSTANCES).distinct()

        var lastError: Throwable? = null
        for (instance in instances) {
            try {
                val resp = piped.fetchStreams(instance, videoId)
                val streams = resp.audioStreams
                if (streams.isEmpty()) {
                    lastError = IllegalStateException("no audio streams")
                    continue
                }
                val chosen = selectStream(streams, quality) ?: streams.maxByOrNull { it.bitrate } ?: streams.first()
                if (chosen.url.isBlank()) {
                    lastError = IllegalStateException("empty url")
                    continue
                }
                // cache
                db.streamFormatDao().insert(
                    com.yourname.musicapp.data.db.entity.StreamFormatEntity(
                        videoId = videoId,
                        audioUrl = chosen.url,
                        bitrate = chosen.bitrate,
                        expiresAtMs = System.currentTimeMillis() + expiryMs,
                    )
                )
                emit(Resource.Success(chosen.url))
                return@flow
            } catch (e: Exception) {
                lastError = e
            }
        }
        emit(Resource.Error("Could not load this song, try again", lastError))
    }

    override suspend fun resolveStream(videoId: String): String? {
        return try {
            getStream(videoId).firstOrNull()?.let { r ->
                (r as? com.yourname.musicapp.domain.common.Resource.Success)?.data
            }
        } catch (e: Exception) {
            com.yourname.musicapp.common.Diagnostics.record("streams", e.message ?: "resolve failed")
            null
        }
    }

    private fun selectStream(streams: List<com.yourname.musicapp.network.piped.PipedAudioStream>, quality: AudioQuality): com.yourname.musicapp.network.piped.PipedAudioStream? {
        return when (quality) {
            AudioQuality.HIGH_OPUS, AudioQuality.HIGH_AAC -> streams.maxByOrNull { it.bitrate }
            AudioQuality.LOW -> streams.minByOrNull { kotlin.math.abs(it.bitrate - 65000) }
            AudioQuality.MEDIUM -> streams.minByOrNull { kotlin.math.abs(it.bitrate - 128000) }
        }
    }
}
EOF
echo done