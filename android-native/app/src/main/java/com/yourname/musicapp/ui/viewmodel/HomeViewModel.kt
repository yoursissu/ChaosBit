package com.yourname.musicapp.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.yourname.musicapp.domain.model.HomeShelf
import com.yourname.musicapp.data.parser.HomeParser
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class HomeViewModel(private val client: InnerTubeClient) : ViewModel() {
    private val _shelves = MutableStateFlow<List<HomeShelf>>(emptyList())
    val shelves: StateFlow<List<HomeShelf>> = _shelves

    private val _loading = MutableStateFlow(false)
    val loading: StateFlow<Boolean> = _loading
    private val _error = MutableStateFlow<String?>(null)
    val error: StateFlow<String?> = _error

    init { load() }

    fun load() {
        viewModelScope.launch {
            _loading.value = true
            _error.value = null
            try {
                val res = client.post("browse", buildJsonObject { put("browseId", "FEmusic_home") })
                val (shelves, _) = HomeParser.parse(res)
                _shelves.value = shelves
            } catch (e: Exception) {
                _shelves.value = emptyList()
                _error.value = e.message ?: "Could not load"
                com.yourname.musicapp.common.Diagnostics.record("catalogue", _error.value!!)
            } finally {
                _loading.value = false
            }
        }
    }
}
