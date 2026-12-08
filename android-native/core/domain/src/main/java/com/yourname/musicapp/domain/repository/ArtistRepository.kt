package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.ArtistDetail
import kotlinx.coroutines.flow.Flow

interface ArtistRepository {
    fun getArtist(id: String): Flow<Resource<ArtistDetail>>
}
