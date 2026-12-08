package com.yourname.musicapp.player

import android.content.Context
import androidx.media3.common.MediaItem as ExoMediaItem
import androidx.media3.common.Player
import androidx.media3.datasource.ResolvingDataSource
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.DefaultLoadControl
import androidx.media3.exoplayer.DefaultRenderersFactory
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import com.yourname.musicapp.domain.StreamResolver
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.runBlocking
import okhttp3.OkHttpClient
import java.io.IOException

class ExoPlayerAdapter(
    context: Context,
    private val streamResolver: StreamResolver? = null,
) : PlayerAdapter {

    private val loadControl = DefaultLoadControl.Builder().build()
    private val renderersFactory = DefaultRenderersFactory(context)

    private val upstreamFactory = androidx.media3.datasource.cache.CacheDataSource.Factory()
        .setCache(MediaCache.get(context))
        .setUpstreamDataSourceFactory(OkHttpDataSource.Factory(OkHttpClient.Builder().build()))
        .setFlags(androidx.media3.datasource.cache.CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)

    private val resolver = ResolvingDataSource.Resolver { dataSpec ->
        val uri = dataSpec.uri
        if (uri.scheme != "app" || uri.host != "watch") {
            return@Resolver ResolvingDataSource.ResolvedResult(dataSpec)
        }
        val videoId = uri.getQueryParameter("v") ?: throw IOException("missing videoId")
        // pin cache (in-memory) with TTL
        val cached = pinned[videoId]
        val now = System.currentTimeMillis()
        val resolvedUrl = if (cached != null && cached.expiry > now) {
            cached.url
        } else {
            val url = runBlocking { streamResolver?.resolveStream(videoId) }
                ?: throw IOException("could not resolve stream")
            pinned[videoId] = Pinned(url, now + TTL_MS)
            url
        }
        ResolvingDataSource.ResolvedResult(
            dataSpec.buildUpon().setUri(android.net.Uri.parse(resolvedUrl)).setKey(videoId).build(),
            /* expiryTimeMs */ System.currentTimeMillis() + TTL_MS,
        )
    }

    private val resolvingFactory = ResolvingDataSource.Factory(resolver, upstreamFactory)

    private val player: ExoPlayer = ExoPlayer.Builder(context, renderersFactory)
        .setLoadControl(loadControl)
        .setMediaSourceFactory(DefaultMediaSourceFactory(resolvingFactory))
        .setAudioAttributes(
            androidx.media3.common.AudioAttributes.Builder()
                .setUsage(androidx.media3.common.C.USAGE_MEDIA)
                .setContentType(androidx.media3.common.C.AUDIO_CONTENT_TYPE_MUSIC)
                .build(),
            /* handleAudioFocus */ true,
        )
        .setHandleAudioBecomingNoisy(true)
        .build()

    private val _state = MutableStateFlow(PlayerState.IDLE)
    override val state: StateFlow<PlayerState> = _state

    init {
        player.addListener(object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                _state.value = when (playbackState) {
                    Player.STATE_IDLE -> PlayerState.IDLE
                    Player.STATE_BUFFERING -> PlayerState.BUFFERING
                    Player.STATE_READY -> PlayerState.READY
                    Player.STATE_ENDED -> PlayerState.ENDED
                    else -> PlayerState.IDLE
                }
            }

            override fun onPlayerError(error: androidx.media3.common.PlaybackException) {
                _state.value = PlayerState.ERROR
                // skip to next on resolution failure
                if (player.hasNextMediaItem()) player.seekToNextMediaItem()
            }
        })
    }

    override val currentPositionMs: Long get() = player.currentPosition
    override val durationMs: Long get() = player.duration.takeIf { it >= 0 } ?: 0L

    private fun toExoItem(item: GenericMediaItem): ExoMediaItem {
        val meta = androidx.media3.common.MediaMetadata.Builder()
            .setTitle(item.title)
            .setArtist(item.artists)
            .build()
        // placeholder URI app://watch?v=<videoId>
        val placeholder = android.net.Uri.Builder()
            .scheme("app")
            .authority("watch")
            .appendQueryParameter("v", item.mediaId)
            .build()
        return ExoMediaItem.Builder()
            .setMediaId(item.mediaId)
            .setUri(placeholder)
            .setMediaMetadata(meta)
            .build()
    }

    override fun setMediaItem(item: GenericMediaItem, url: String) {
        // ignore provided url; resolve via placeholder
        player.setMediaItem(toExoItem(item))
        player.prepare()
    }

    override fun addMediaItem(item: GenericMediaItem, url: String) {
        player.addMediaItem(toExoItem(item))
    }

    override fun play() { player.play() }
    override fun pause() { player.pause() }
    override fun seekTo(positionMs: Long) { player.seekTo(positionMs) }
    override fun setShuffle(enabled: Boolean) { player.shuffleModeEnabled = enabled }
    override fun setRepeatMode(mode: Int) { player.repeatMode = mode }
    override fun setSpeed(speed: Float) { player.setPlaybackSpeed(speed) }
    override fun setSkipSilenceEnabled(enabled: Boolean) { player.skipSilenceEnabled = enabled }
    override fun setVolume(volume: Float) { player.volume = volume }
    override fun release() { player.release() }

    private data class Pinned(val url: String, val expiry: Long)
    private val pinned = mutableMapOf<String, Pinned>()
    companion object {
        private const val TTL_MS = 6 * 60 * 60 * 1000L
    }
}
EOF
echo done