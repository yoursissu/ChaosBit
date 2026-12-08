package com.yourname.musicapp.ui.nowplaying

import android.graphics.Bitmap
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.graphics.drawable.toBitmap
import androidx.media3.common.Player
import androidx.media3.session.MediaController
import androidx.palette.graphics.Palette
import coil3.imageLoader
import coil3.request.ImageRequest
import coil3.asDrawable
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

@Composable
fun NowPlayingScreen(controller: MediaController?) {
    var title by remember { mutableStateOf("") }
    var artist by remember { mutableStateOf("") }
    var isPlaying by remember { mutableStateOf(false) }
    var position by remember { mutableStateOf(0L) }
    var duration by remember { mutableStateOf(0L) }
    var artworkUrl by remember { mutableStateOf<String?>(null) }
    var dominant by remember { mutableStateOf(Color(0xFF121212)) }

    val context = LocalContext.current

    DisposableEffect(controller) {
        val listener = object : Player.Listener {
            override fun onMediaMetadataChanged(mediaMetadata: androidx.media3.common.MediaMetadata) {
                title = mediaMetadata.title?.toString() ?: ""
                artist = mediaMetadata.artist?.toString() ?: ""
                artworkUrl = mediaMetadata.artworkUri?.toString()
                artworkUrl?.let { url ->
                    CoroutineScope(Dispatchers.IO).launch {
                        val req = ImageRequest.Builder(context).data(url).build()
                        val result = context.imageLoader.execute(req)
                        val drawable = (result as? coil3.request.SuccessResult)?.image?.asDrawable(context.resources)
                        val bmp = (drawable as? android.graphics.drawable.BitmapDrawable)?.bitmap
                        if (bmp != null) {
                            val palette = Palette.from(bmp).generate()
                            val color = palette.getDominantColor(0xFF121212.toInt())
                            dominant = Color(color)
                        }
                    }
                }
            }
            override fun onIsPlayingChanged(playing: Boolean) { isPlaying = playing }
        }
        controller?.addListener(listener)
        onDispose { controller?.removeListener(listener) }
    }

    val animColor by animateColorAsState(dominant)
    val brush = Brush.verticalGradient(listOf(animColor, Color.Black))

    Column(Modifier.fillMaxSize().background(brush).padding(16.dp)) {
        Text(title)
        Text(artist)
        Spacer(Modifier.height(12.dp))
        LinearProgressIndicator(
            progress = { if (duration > 0) (position.toFloat() / duration) else 0f },
            modifier = Modifier.fillMaxWidth(),
        )
        Row {
            Button(onClick = { controller?.seekToPreviousMediaItem() }) { Text("Prev") }
            Button(onClick = { if (isPlaying) controller?.pause() else controller?.play() }) { Text(if (isPlaying) "Pause" else "Play") }
            Button(onClick = { controller?.seekToNextMediaItem() }) { Text("Next") }
        }
    }
}
