package com.yourname.musicapp.ui.navigation

sealed class Routes(val route: String) {
    data object Home : Routes("home")
    data object Search : Routes("search")
    data object Explore : Routes("explore")
    data object Library : Routes("library")
    data object PlaylistDetail : Routes("playlist/{playlistId}") {
        fun create(playlistId: String) = "playlist/$playlistId"
    }
    data object ArtistDetail : Routes("artist/{artistId}") {
        fun create(artistId: String) = "artist/$artistId"
    }
    data object AlbumDetail : Routes("album/{albumId}") {
        fun create(albumId: String) = "album/$albumId"
    }
    data object NowPlaying : Routes("nowplaying")
    data object Debug : Routes("debug")
    data object Settings : Routes("settings")
}
