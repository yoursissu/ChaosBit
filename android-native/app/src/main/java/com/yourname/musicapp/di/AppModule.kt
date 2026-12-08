package com.yourname.musicapp.di

import com.yourname.musicapp.network.innertube.InnerTubeClient
import com.yourname.musicapp.ui.viewmodel.AlbumViewModel
import com.yourname.musicapp.ui.viewmodel.ArtistViewModel
import com.yourname.musicapp.ui.viewmodel.HomeViewModel
import com.yourname.musicapp.ui.viewmodel.PlaylistViewModel
import com.yourname.musicapp.ui.viewmodel.SearchViewModel
import com.yourname.musicapp.domain.repository.AlbumRepository
import com.yourname.musicapp.domain.repository.ArtistRepository
import com.yourname.musicapp.domain.repository.PlaylistRepository
import com.yourname.musicapp.domain.repository.SearchRepository
import com.yourname.musicapp.data.db.dao.SearchHistoryDao
import org.koin.core.module.dsl.viewModel
import org.koin.dsl.module

val viewModelModule = module {
    viewModel { HomeViewModel(get<InnerTubeClient>()) }
    viewModel { SearchViewModel(get<SearchRepository>(), get<SearchHistoryDao>()) }
    viewModel { ArtistViewModel(get<ArtistRepository>()) }
    viewModel { AlbumViewModel(get<AlbumRepository>()) }
    viewModel { PlaylistViewModel(get<PlaylistRepository>()) }
}
EOF