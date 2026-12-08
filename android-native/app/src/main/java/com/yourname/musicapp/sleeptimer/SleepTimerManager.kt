package com.yourname.musicapp.sleeptimer

import com.yourname.musicapp.player.PlayerAdapter
import kotlinx.coroutines.*

class SleepTimerManager(private val player: PlayerAdapter) {
    private var job: Job? = null

    fun start(durationMs: Long, onDone: () -> Unit) {
        cancel()
        job = CoroutineScope(Dispatchers.Main).launch {
            delay(durationMs)
            // fade over 5s equal-power
            val fadeMs = 5000L
            val steps = 50
            val stepMs = fadeMs / steps
            for (i in steps downTo 0) {
                val t = i / steps.toFloat()
                val vol = kotlin.math.sqrt(t.toDouble()).toFloat() // equal-power approx
                player.setVolume(vol)
                delay(stepMs)
            }
            player.pause()
            onDone()
        }
    }

    fun untilEndOfSong(onDone: () -> Unit) { /* hook player completion */ }
    fun untilEndOfQueue(onDone: () -> Unit) { /* hook queue */ }

    fun cancel() { job?.cancel(); job = null; player.setVolume(1f) }
}
