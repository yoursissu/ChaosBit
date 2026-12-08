package com.yourname.musicapp.ui.playlist

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

@Composable
fun PlaylistDetailScreen(songs: List<String>) {
    LazyColumn { items(songs) { s -> Text(s) } }
}
