package com.yourname.musicapp.ui.player

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.yourname.musicapp.data.QueueStore
import com.yourname.musicapp.domain.model.QueueItem
import com.yourname.musicapp.player.GenericMediaItem
import com.yourname.musicapp.player.PlayerAdapter
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class PlayerViewModel(
    private val adapter: PlayerAdapter,
    private val queueStore: QueueStore,
) : ViewModel() {
    val queue = queueStore.queue.stateIn(viewModelScope, SharingStarted.Eagerly, emptyList())

    fun restoreQueue(items: List<QueueItem>) {
        items.forEach { qi ->
            adapter.addMediaItem(
                GenericMediaItem(mediaId = qi.song.videoId, title = qi.song.title, artists = qi.song.artists.joinToString()),
                "",
            )
        }
    }

    fun persistQueue(items: List<QueueItem>) {
        viewModelScope.launch { queueStore.save(items) }
    }
}
