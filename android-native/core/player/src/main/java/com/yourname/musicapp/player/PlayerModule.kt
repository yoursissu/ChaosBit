package com.yourname.musicapp.player

import com.yourname.musicapp.domain.StreamResolver
import org.koin.android.ext.koin.androidContext
import org.koin.core.qualifier.named
import org.koin.androidx.viewmodel.dsl.viewModel
import org.koin.dsl.module

val playerModule = module {
    single<PlayerAdapter> {
        ExoPlayerAdapter(androidContext(), getOrNull<StreamResolver>())
    }

}
EOF
echo done
