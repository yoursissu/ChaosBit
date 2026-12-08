package com.yourname.musicapp.player

import kotlinx.coroutines.flow.StateFlow

data class GenericMediaItem(
    val mediaId: String,
    val title: String = "",
    val artists: String = "",
    val artworkUri: String? = null,
    val durationMs: Long = 0L,
)

enum class PlayerState { IDLE, BUFFERING, READY, ENDED, ERROR }

interface PlayerAdapter {
    val state: StateFlow<PlayerState>
    val currentPositionMs: Long
    val durationMs: Long

    fun setMediaItem(item: GenericMediaItem, url: String)
    fun addMediaItem(item: GenericMediaItem, url: String)
    fun play()
    fun pause()
    fun seekTo(positionMs: Long)
    fun setShuffle(enabled: Boolean)
    fun setRepeatMode(mode: Int)
    fun setSpeed(speed: Float)
    fun setSkipSilenceEnabled(enabled: Boolean)
    fun setVolume(volume: Float)
    fun release()
}
