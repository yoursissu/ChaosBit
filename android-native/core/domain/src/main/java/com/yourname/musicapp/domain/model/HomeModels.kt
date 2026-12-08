package com.yourname.musicapp.domain.model

data class HomeItem(
    val title: String,
    val subtitle: String = "",
    val thumbnailUrl: String? = null,
    val videoId: String? = null,
    val browseId: String? = null,
)

data class HomeShelf(
    val title: String,
    val items: List<HomeItem> = emptyList(),
)
