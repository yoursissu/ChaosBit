package com.yourname.musicapp.ui.lyrics

import androidx.compose.foundation.clickable
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.yourname.musicapp.domain.model.LyricsLine
import androidx.compose.ui.Modifier

@Composable
fun LyricsScreen(
    lines: List<LyricsLine>,
    positionMs: Long,
    onSeek: (Long) -> Unit,
) {
    var offsetMs by remember { mutableStateOf(0L) }
    val state = rememberLazyListState()
    val adjusted = positionMs + offsetMs
    val current = lines.indexOfLast { it.startMs <= adjusted }
    LaunchedEffect(current) {
        if (current >= 0) state.animateScrollToItem(current)
    }
    LazyColumn(state = state) {
        itemsIndexed(lines) { idx, line ->
            Text(
                text = line.text,
                modifier = Modifier.clickable { onSeek(line.startMs - offsetMs) },
                color = if (idx == current) androidx.compose.ui.graphics.Color.White else androidx.compose.ui.graphics.Color.Gray,
            )
        }
    }
    // offset controls
    Text("+0.5s", modifier = Modifier.clickable { offsetMs += 500 })
    Text("-0.5s", modifier = Modifier.clickable { offsetMs -= 500 })
}
