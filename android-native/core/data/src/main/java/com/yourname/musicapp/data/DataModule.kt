package com.yourname.musicapp.data

import android.content.Context
import androidx.room.Room
import com.yourname.musicapp.data.db.MusicDatabase
import com.yourname.musicapp.data.datasource.LocalDataSource
import com.yourname.musicapp.data.repository.AlbumRepositoryImpl
import com.yourname.musicapp.data.repository.ArtistRepositoryImpl
import com.yourname.musicapp.data.repository.HomeRepositoryImpl
import com.yourname.musicapp.data.repository.PlayerRepositoryImpl
import com.yourname.musicapp.data.repository.PlaylistRepositoryImpl
import com.yourname.musicapp.data.repository.RadioRepositoryImpl
import com.yourname.musicapp.data.repository.SearchRepositoryImpl
import com.yourname.musicapp.data.repository.StreamRepositoryImpl
import com.yourname.musicapp.domain.repository.AlbumRepository
import com.yourname.musicapp.domain.repository.ArtistRepository
import com.yourname.musicapp.domain.repository.HomeRepository
import com.yourname.musicapp.domain.repository.PlayerRepository
import com.yourname.musicapp.domain.repository.PlaylistRepository
import com.yourname.musicapp.domain.repository.RadioRepository
import com.yourname.musicapp.domain.repository.SearchRepository
import com.yourname.musicapp.domain.StreamResolver
import com.yourname.musicapp.domain.repository.StreamRepository
import com.yourname.musicapp.network.piped.PipedApiClient
import com.yourname.musicapp.network.innertube.InnerTubeClient
import io.ktor.client.HttpClient
import org.koin.android.ext.koin.androidContext
import org.koin.dsl.module

val dataModule = module {
    single {
        Room.databaseBuilder(
            androidContext(),
            MusicDatabase::class.java,
            "musicapp.db"
        ).build()
    }
    single { LocalDataSource(get()) }
    single { QualityPreferences(androidContext()) }
    single { QueueStore(androidContext()) }
    single { PipedInstancePreferences(androidContext()) }
    single { PipedApiClient(get()) }

    single<HomeRepository> { HomeRepositoryImpl(get()) }
    single<SearchRepository> { SearchRepositoryImpl(get(), get<HttpClient>()) }
    single<ArtistRepository> { ArtistRepositoryImpl(get()) }
    single<AlbumRepository> { AlbumRepositoryImpl(get()) }
    single<PlaylistRepository> { PlaylistRepositoryImpl(get()) }
    single<RadioRepository> { RadioRepositoryImpl(get()) }
    single<PlayerRepository> { PlayerRepositoryImpl(get()) }
    single<StreamRepository> { StreamRepositoryImpl(get(), get(), get(), get()) }
    single<StreamResolver> { get<StreamRepository>() }
}
EOF
echo done