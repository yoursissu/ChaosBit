package com.yourname.musicapp.crossfade

import android.media.MediaPlayer
import kotlinx.coroutines.*

class CrossfadeManager(private val fadeMs: Long = 5000) {
    private var playerA: MediaPlayer? = null
    private var playerB: MediaPlayer? = null
    private var activeIsA = true

    fun shouldCrossfade(trackDurationMs: Long, isVideo: Boolean, repeatOne: Boolean, isLast: Boolean): Boolean {
        if (isVideo || repeatOne || isLast) return false
        if (trackDurationMs < fadeMs * 3) return false
        return true
    }

    fun fadeOut(player: MediaPlayer, durationMs: Long, onDone: () -> Unit) {
        val steps = 20
        val stepMs = durationMs / steps
        CoroutineScope(Dispatchers.Main).launch {
            for (i in steps downTo 0) {
                player.setVolume(i / steps.toFloat(), i / steps.toFloat())
                delay(stepMs)
            }
            player.pause()
            onDone()
        }
    }

    fun fadeIn(player: MediaPlayer, durationMs: Long) {
        player.setVolume(0f, 0f)
        player.start()
        val steps = 20
        val stepMs = durationMs / steps
        CoroutineScope(Dispatchers.Main).launch {
            for (i in 0..steps) {
                player.setVolume(i / steps.toFloat(), i / steps.toFloat())
                delay(stepMs)
            }
        }
    }
}
