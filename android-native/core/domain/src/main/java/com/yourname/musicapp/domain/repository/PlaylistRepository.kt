package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.Playlist
import com.yourname.musicapp.domain.model.PlaylistDetail
import kotlinx.coroutines.flow.Flow

interface PlaylistRepository {
    fun getPlaylist(id: String): Flow<Resource<PlaylistDetail>>
    fun getUserPlaylists(): Flow<Resource<List<Playlist>>>
}
