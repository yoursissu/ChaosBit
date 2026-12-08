package com.yourname.musicapp.ui.history

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import com.yourname.musicapp.data.db.dao.PlayHistoryDao

@Composable
fun HistoryScreen(dao: PlayHistoryDao) {
    val entries by dao.all().collectAsState(initial = emptyList())
    LazyColumn { items(entries) { e -> Text("${e.videoId} - ${e.playedMs}ms @ ${e.timestampMs}") } }
}
