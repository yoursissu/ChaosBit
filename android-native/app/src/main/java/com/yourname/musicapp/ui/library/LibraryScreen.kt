package com.yourname.musicapp.ui.library

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

@Composable
fun LibraryScreen() {
    LazyColumn {
        item { Text("Liked Songs") }
        item { Text("Downloads") }
        item { Text("Playlists") }
        item { Text("Artists") }
        item { Text("Albums") }
        item { Text("History") }
        item { Text("On this device") }
    }
}
