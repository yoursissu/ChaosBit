package com.yourname.musicapp.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.PlaylistDetail
import com.yourname.musicapp.domain.repository.PlaylistRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class PlaylistViewModel(private val repo: PlaylistRepository) : ViewModel() {
    private val _detail = MutableStateFlow<PlaylistDetail?>(null)
    val detail: StateFlow<PlaylistDetail?> = _detail
    fun load(id: String) = viewModelScope.launch {
        var v: Resource<PlaylistDetail>? = null
        repo.getPlaylist(id).collect { v = it }
        if (v is Resource.Success) _detail.value = (v as Resource.Success).data
    }
}
