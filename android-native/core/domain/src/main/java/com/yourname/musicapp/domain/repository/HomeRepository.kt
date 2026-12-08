package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.HomeData
import kotlinx.coroutines.flow.Flow

interface HomeRepository {
    fun getHomeData(continuation: String? = null): Flow<Resource<HomeData>>
}
