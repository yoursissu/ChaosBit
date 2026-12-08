package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.PlayerData
import kotlinx.coroutines.flow.Flow

interface PlayerRepository {
    fun getPlayer(videoId: String): Flow<Resource<PlayerData>>
}
