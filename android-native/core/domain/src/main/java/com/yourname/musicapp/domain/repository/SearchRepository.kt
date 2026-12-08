package com.yourname.musicapp.domain.repository

import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.SearchResult
import kotlinx.coroutines.flow.Flow

interface SearchRepository {
    fun search(query: String): Flow<Resource<SearchResult>>
    fun getSearchSuggestions(query: String): Flow<Resource<List<String>>>
}
