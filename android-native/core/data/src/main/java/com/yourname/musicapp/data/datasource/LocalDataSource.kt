package com.yourname.musicapp.data.datasource

import com.yourname.musicapp.data.db.MusicDatabase
import com.yourname.musicapp.data.db.entity.LocalPlaylistEntity
import com.yourname.musicapp.data.db.entity.PlaylistSongCrossRef
import com.yourname.musicapp.data.db.entity.QueueEntity
import com.yourname.musicapp.data.db.entity.SearchHistoryEntity
import com.yourname.musicapp.data.db.entity.SongEntity
import com.yourname.musicapp.data.db.entity.StreamFormatEntity
import com.yourname.musicapp.data.db.entity.LyricsEntity

class LocalDataSource(private val db: MusicDatabase) {
    val songs = db.songDao()
    val playlists = db.localPlaylistDao()
    val playlistSongs = db.playlistSongDao()
    val searchHistory = db.searchHistoryDao()
    val queue = db.queueDao()
    val streamFormats = db.streamFormatDao()
    val lyrics = db.lyricsDao()

    suspend fun insertSong(song: SongEntity) = songs.insert(song)
    suspend fun setLiked(videoId: String, liked: Boolean) = songs.setLiked(videoId, liked)
    suspend fun getSong(videoId: String): SongEntity? = songs.getById(videoId)

    suspend fun createPlaylist(playlist: LocalPlaylistEntity) = playlists.insert(playlist)
    suspend fun addToPlaylist(ref: PlaylistSongCrossRef) = playlistSongs.insert(ref)
    suspend fun songsInPlaylist(playlistId: String) = playlistSongs.songsFor(playlistId)
}
