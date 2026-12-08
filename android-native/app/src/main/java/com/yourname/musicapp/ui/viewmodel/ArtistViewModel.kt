package com.yourname.musicapp.ui.viewmodel

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.ArtistDetail
import com.yourname.musicapp.domain.repository.ArtistRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.launch

class ArtistViewModel(private val repo: ArtistRepository) : ViewModel() {
    private val _detail = MutableStateFlow<ArtistDetail?>(null)
    val detail: StateFlow<ArtistDetail?> = _detail
    fun load(id: String) = viewModelScope.launch {
        var v: Resource<ArtistDetail>? = null
        repo.getArtist(id).collect { v = it }
        if (v is Resource.Success) _detail.value = (v as Resource.Success).data
    }
}
EOF