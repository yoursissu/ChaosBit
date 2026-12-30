package com.yourname.musicapp

import android.app.Application
import com.yourname.musicapp.data.dataModule
import com.yourname.musicapp.di.viewModelModule
import com.yourname.musicapp.network.networkModule
import com.yourname.musicapp.player.playerModule
import org.koin.android.ext.koin.androidContext
import org.koin.core.context.startKoin

class MusicApp : Application() {
    override fun onCreate() {
        super.onCreate()
        startKoin {
            androidContext(this@MusicApp)
            modules(networkModule, dataModule, playerModule, viewModelModule)
        }
    }
}
