package com.yourname.musicapp.ui.liked

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import com.yourname.musicapp.data.db.dao.SongDao

@Composable
fun LikedSongsScreen(songDao: SongDao) {
    val songs by songDao.likedSongs().collectAsState(initial = emptyList())
    LazyColumn {
        items(songs) { s -> Text(s.title) }
    }
}
