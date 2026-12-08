package com.yourname.musicapp.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.yourname.musicapp.data.db.dao.SearchHistoryDao
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.SearchResult
import com.yourname.musicapp.domain.repository.SearchRepository
import kotlinx.coroutines.FlowPreview
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.debounce
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch

@OptIn(FlowPreview::class)
class SearchViewModel(
    private val repo: SearchRepository,
    private val historyDao: SearchHistoryDao,
) : ViewModel() {
    private val _query = MutableStateFlow("")
    val query: StateFlow<String> = _query

    private val _suggestions = MutableStateFlow<List<String>>(emptyList())
    val suggestions: StateFlow<List<String>> = _suggestions

    private val _results = MutableStateFlow<SearchResult?>(null)
    val results: StateFlow<SearchResult?> = _results

    private val _loading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = _loading

    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error

    private val _recent = MutableStateFlow<List<String>>(emptyList())
    val recent: StateFlow<List<String>> = _recent

    init {
        viewModelScope.launch {
            _query.debounce(300).distinctUntilChanged().collect { q ->
                if (q.isNotBlank()) {
                    repo.getSearchSuggestions(q).collect { r ->
                        if (r is Resource.Success) _suggestions.value = r.data
                    }
                } else {
                    _suggestions.value = emptyList()
                }
            }
        }
        loadRecent()
    }

    fun onQueryChange(q: String) { _query.value = q }

    fun search(q: String) = viewModelScope.launch {
        _loading.value = true
        _error.value = null
        historyDao.insert(com.yourname.musicapp.data.db.entity.SearchHistoryEntity(q, System.currentTimeMillis()))
        loadRecent()
        var v: Resource<SearchResult>? = null
        repo.search(q).collect { v = it }
        if (v is Resource.Success) _results.value = (v as Resource.Success).data else _error.value = "Could not load"
        _loading.value = false
    }

    fun clearRecent() = viewModelScope.launch {
        // not implemented in dao; reload
        loadRecent()
    }

    private fun loadRecent() = viewModelScope.launch {
        _recent.value = historyDao.recent(10).map { it.query }
    }
}
