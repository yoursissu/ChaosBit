package com.yourname.musicapp.ui.detail

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.navigation.NavBackStackEntry
import com.yourname.musicapp.ui.viewmodel.AlbumViewModel
import com.yourname.musicapp.ui.viewmodel.ArtistViewModel
import com.yourname.musicapp.ui.viewmodel.PlaylistViewModel
import org.koin.androidx.compose.koinViewModel

@Composable
fun ArtistDetailScreen(entry: NavBackStackEntry) {
    val id = entry.arguments?.getString("artistId") ?: return
    val vm: ArtistViewModel = koinViewModel()
    LaunchedEffect(id) { vm.load(id) }
    val d by vm.detail.collectAsState()
    Column(Modifier.padding(16.dp)) {
        Text(d?.artist?.name ?: "Loading...")
        d?.songs?.forEach { Text(it.title) }
    }
}

@Composable
fun AlbumDetailScreen(entry: NavBackStackEntry) {
    val id = entry.arguments?.getString("albumId") ?: return
    val vm: AlbumViewModel = koinViewModel()
    LaunchedEffect(id) { vm.load(id) }
    val d by vm.detail.collectAsState()
    Column(Modifier.padding(16.dp)) {
        Text(d?.album?.title ?: "Loading...")
        d?.songs?.forEach { Text(it.title) }
    }
}

@Composable
fun PlaylistDetailScreen(entry: NavBackStackEntry) {
    val id = entry.arguments?.getString("playlistId") ?: return
    val vm: PlaylistViewModel = koinViewModel()
    LaunchedEffect(id) { vm.load(id) }
    val d by vm.detail.collectAsState()
    Column(Modifier.padding(16.dp)) {
        Text(d?.playlist?.title ?: "Loading...")
        d?.songs?.forEach { Text(it.title) }
    }
}
