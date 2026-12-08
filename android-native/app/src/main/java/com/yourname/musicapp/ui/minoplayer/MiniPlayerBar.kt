package com.yourname.musicapp.ui.minoplayer

import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.media3.session.MediaController

@Composable
fun MiniPlayerBar(controller: MediaController?) {
    var title by remember { mutableStateOf("") }
    var isPlaying by remember { mutableStateOf(false) }
    DisposableEffect(controller) {
        val listener = object : androidx.media3.common.Player.Listener {
            override fun onMediaMetadataChanged(mediaMetadata: androidx.media3.common.MediaMetadata) {
                title = mediaMetadata.title?.toString() ?: ""
            }
            override fun onIsPlayingChanged(playing: Boolean) { isPlaying = playing }
        }
        controller?.addListener(listener)
        onDispose { controller?.removeListener(listener) }
    }
    Row(Modifier.fillMaxWidth().padding(8.dp)) {
        Text(title, modifier = Modifier.weight(1f))
        androidx.compose.material3.Button(onClick = { if (isPlaying) controller?.pause() else controller?.play() }) {
            Text(if (isPlaying) "Pause" else "Play")
        }
    }
    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
}
