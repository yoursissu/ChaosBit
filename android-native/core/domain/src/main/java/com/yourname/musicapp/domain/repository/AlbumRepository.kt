package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.AlbumDetail
import kotlinx.coroutines.flow.Flow

interface AlbumRepository {
    fun getAlbum(id: String): Flow<Resource<AlbumDetail>>
}
