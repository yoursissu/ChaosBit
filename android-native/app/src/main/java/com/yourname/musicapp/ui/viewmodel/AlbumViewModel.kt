package com.yourname.musicapp.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.AlbumDetail
import com.yourname.musicapp.domain.repository.AlbumRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class AlbumViewModel(private val repo: AlbumRepository) : ViewModel() {
    private val _detail = MutableStateFlow<AlbumDetail?>(null)
    val detail: StateFlow<AlbumDetail?> = _detail
    fun load(id: String) = viewModelScope.launch {
        var v: Resource<AlbumDetail>? = null
        repo.getAlbum(id).collect { v = it }
        if (v is Resource.Success) _detail.value = (v as Resource.Success).data
    }
}
