package com.yourname.musicapp

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.BottomAppBar
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.IconButton
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.foundation.clickable
import androidx.compose.foundation.background
import com.yourname.musicapp.ui.viewmodel.SearchViewModel
import androidx.compose.runtime.Composable
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.runtime.getValue
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.navigation.NavHostController
import androidx.navigation.NavType
import androidx.navigation.navArgument
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.yourname.musicapp.ui.debug.DebugScreen
import com.yourname.musicapp.ui.settings.SettingsScreen
import com.yourname.musicapp.ui.detail.AlbumDetailScreen
import com.yourname.musicapp.ui.detail.ArtistDetailScreen
import com.yourname.musicapp.ui.detail.PlaylistDetailScreen
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.Image
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImage
import org.koin.androidx.compose.koinViewModel
import com.yourname.musicapp.ui.viewmodel.HomeViewModel

import com.yourname.musicapp.ui.navigation.Routes
import com.yourname.musicapp.ui.theme.MusicAppTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MusicAppTheme {
                AppRoot()
            }
        }
    }
}

@Composable
fun AppRoot() {
    val navController = rememberNavController()
    Scaffold(
        bottomBar = {
            Column {
                MiniPlayerBar()
                BottomNavBar(navController)
            }
        }
    ) { padding ->
        NavHost(
            navController = navController,
            startDestination = Routes.Home.route,
            modifier = Modifier.padding(padding)
        ) {
            composable(Routes.Home.route) { HomeScreen() }
            composable(Routes.Search.route) { SearchScreen(navController) }
            composable(Routes.Explore.route) { ExploreScreen() }
            composable(Routes.Library.route) { LibraryScreen() }
            composable(Routes.NowPlaying.route) { NowPlayingScreen() }
            composable(Routes.Debug.route) { DebugScreen() }
            composable(Routes.Settings.route) { SettingsScreen() }
            composable(
                Routes.PlaylistDetail.route,
                arguments = listOf(navArgument("playlistId") { type = NavType.StringType })
            ) { e -> PlaylistDetailScreen(e) }
            composable(
                Routes.ArtistDetail.route,
                arguments = listOf(navArgument("artistId") { type = NavType.StringType })
            ) { e -> ArtistDetailScreen(e) }
            composable(
                Routes.AlbumDetail.route,
                arguments = listOf(navArgument("albumId") { type = NavType.StringType })
            ) { e -> AlbumDetailScreen(e) }
        }
    }
}

@Composable
fun BottomNavBar(navController: NavHostController) {
    val items = listOf(
        Triple(Routes.Home.route, "Home", Icons.Filled.Home),
        Triple(Routes.Search.route, "Search", Icons.Filled.Search),
        Triple(Routes.Explore.route, "Explore", Icons.Filled.Star),
        Triple(Routes.Library.route, "Library", Icons.Filled.Star),
    )
    val backStack by navController.currentBackStackEntryAsState()
    val current = backStack?.destination?.route
    NavigationBar {
        items.forEach { (route, label, icon) ->
            NavigationBarItem(
                selected = current == route,
                onClick = {
                    navController.navigate(route) {
                        popUpTo(Routes.Home.route) { saveState = true }
                        launchSingleTop = true
                        restoreState = true
                    }
                },
                icon = { Icon(icon, contentDescription = label) },
                label = { Text(label) }
            )
        }
    }
}

@Composable
fun MiniPlayerBar() {
    BottomAppBar(modifier = Modifier.fillMaxWidth().height(56.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(horizontal = 12.dp)) {
            Text("Mini player")
            Spacer(Modifier.weight(1f))
            Text("Play")
        }
    }
}

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
@Composable
fun HomeScreen(viewModel: HomeViewModel = koinViewModel()) {
    val shelves by viewModel.shelves.collectAsState()
    val loading by viewModel.loading.collectAsState()
    val error by viewModel.error.collectAsState()
    val refreshState = rememberPullToRefreshState()
    PullToRefreshBox(isRefreshing = loading, onRefresh = { viewModel.load() }, state = refreshState) {
        LazyColumn(Modifier.fillMaxSize().padding(8.dp)) {
            if (loading && shelves.isEmpty()) {
                items(4) { SkeletonShelf() }
            }
            if (!loading && shelves.isEmpty() && error != null) {
                item {
                    Column {
                        Text("Could not load — check your connection")
                        Button(onClick = { viewModel.load() }) { Text("Retry") }
                    }
                }
            }
            shelves.forEach { shelf ->
                item { Text(shelf.title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(vertical = 8.dp)) }
                item {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(shelf.items) { item ->
                            Column(Modifier.width(120.dp)) {
                                AsyncImage(model = item.thumbnailUrl, contentDescription = item.title, modifier = Modifier.size(120.dp), contentScale = ContentScale.Crop)
                                Text(item.title, maxLines = 1, style = MaterialTheme.typography.bodySmall)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun SkeletonShelf() {
    Column(Modifier.padding(8.dp)) {
        Box(Modifier.fillMaxWidth().height(16.dp).background(Color.LightGray))
        Spacer(Modifier.height(8.dp))
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(4) { Box(Modifier.size(120.dp).background(Color.LightGray)) }
        }
    }
}

@Composable
fun MoodsScreen() {
    Text("Moods & Genres")
}

@Composable
fun ChartsScreen() {
    Text("Charts")
}

@Composable
fun SearchScreen(navController: NavHostController, viewModel: SearchViewModel = koinViewModel()) {
    val query by viewModel.query.collectAsState()
    val suggestions by viewModel.suggestions.collectAsState()
    val results by viewModel.results.collectAsState()
    val loading by viewModel.loading.collectAsState()
    val recent by viewModel.recent.collectAsState()
    Column(Modifier.fillMaxSize().padding(8.dp)) {
        OutlinedTextField(
            value = query,
            onValueChange = { viewModel.onQueryChange(it) },
            label = { Text("Search") },
            trailingIcon = {
                IconButton(onClick = { viewModel.search(query) }) { Icon(Icons.Filled.Search, null) }
            }
        )
        if (suggestions.isNotEmpty()) {
            suggestions.forEach { s -> Text(s, modifier = Modifier.clickable { viewModel.search(s) }) }
        }
        if (query.isBlank() && recent.isNotEmpty()) {
            Text("Recent", style = MaterialTheme.typography.titleSmall)
            recent.forEach { r -> Text(r, modifier = Modifier.clickable { viewModel.search(r) }) }
        }
        if (loading) Text("Loading...")
        results?.let { r ->
            r.songs.forEach { s -> Text(s.title, modifier = Modifier.clickable { /* play */ }) }
            r.albums.forEach { a -> Text(a.title, modifier = Modifier.clickable { navController.navigate(Routes.AlbumDetail.create(a.id)) }) }
            r.artists.forEach { a -> Text(a.name, modifier = Modifier.clickable { navController.navigate(Routes.ArtistDetail.create(a.id)) }) }
            r.playlists.forEach { p -> Text(p.title, modifier = Modifier.clickable { navController.navigate(Routes.PlaylistDetail.create(p.id)) }) }
        }
    }
}

@Composable
fun ExploreScreen() { Text("Explore") }

@Composable
fun LibraryScreen() { Text("Library") }

@Composable
fun NowPlayingScreen() { Text("Now Playing") }
