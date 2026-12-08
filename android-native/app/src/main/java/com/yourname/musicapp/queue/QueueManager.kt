package com.yourname.musicapp.queue

import com.yourname.musicapp.data.db.dao.QueueDao
import com.yourname.musicapp.data.db.entity.QueueEntity
import com.yourname.musicapp.domain.model.QueueItem
import com.yourname.musicapp.domain.model.Song
import com.yourname.musicapp.domain.repository.RadioRepository
import com.yourname.musicapp.player.GenericMediaItem
import com.yourname.musicapp.player.PlayerAdapter
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.firstOrNull
import kotlinx.coroutines.launch

enum class QueueTier { USER_QUEUE, CONTEXT, AUTOPLAY }
enum class RepeatMode { OFF, ALL, ONE }

class QueueManager(
    private val queueDao: QueueDao,
    private val radioRepository: RadioRepository,
    private val playerAdapter: PlayerAdapter,
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val tiers: MutableMap<QueueTier, MutableList<QueueItem>> = mutableMapOf(
        QueueTier.USER_QUEUE to mutableListOf(),
        QueueTier.CONTEXT to mutableListOf(),
        QueueTier.AUTOPLAY to mutableListOf(),
    )

    var repeatModeState: RepeatMode = RepeatMode.OFF
    var shuffleState: Boolean = false

    fun playSong(song: Song, contextSongs: List<Song> = emptyList()) {
        tiers[QueueTier.CONTEXT]?.clear()
        tiers[QueueTier.CONTEXT]?.addAll(contextSongs.map { QueueItem(queueId = it.id, song = it, source = "context") })
        tiers[QueueTier.USER_QUEUE]?.clear()
        tiers[QueueTier.AUTOPLAY]?.clear()
        persist()
        syncAdapter()
    }

    fun playNext(song: Song) {
        tiers[QueueTier.USER_QUEUE]?.add(0, QueueItem(queueId = song.id, song = song, source = "user"))
        persist()
        syncAdapter()
    }

    fun addToQueue(song: Song) {
        tiers[QueueTier.USER_QUEUE]?.add(QueueItem(queueId = song.id, song = song, source = "user"))
        persist()
        syncAdapter()
    }

    fun moveItem(tier: QueueTier, from: Int, to: Int) {
        val list = tiers[tier] ?: return
        if (from !in list.indices || to !in list.indices) return
        val item = list.removeAt(from)
        list.add(to, item)
        persist()
        syncAdapter()
    }

    fun removeItem(tier: QueueTier, index: Int) {
        val list = tiers[tier] ?: return
        if (index !in list.indices) return
        list.removeAt(index)
        persist()
        syncAdapter()
    }

    fun setShuffle(enabled: Boolean) {
        shuffleState = enabled
        playerAdapter.setShuffle(enabled)
        if (enabled) {
            tiers[QueueTier.USER_QUEUE]?.shuffle()
            persist()
            syncAdapter()
        }
    }

    fun setRepeatMode(mode: RepeatMode) {
        repeatModeState = mode
        val exoMode = when (mode) {
            RepeatMode.OFF -> 0
            RepeatMode.ALL -> 1
            RepeatMode.ONE -> 2
        }
        playerAdapter.setRepeatMode(exoMode)
    }

    fun clearQueue() {
        tiers.values.forEach { it.clear() }
        persist()
        syncAdapter()
    }

    fun restore() {
        scope.launch {
            val entities = queueDao.getAll()
            tiers.values.forEach { it.clear() }
            entities.forEach { e ->
                val tier = runCatching { QueueTier.valueOf(e.tier) }.getOrNull() ?: return@forEach
                tiers[tier]?.add(
                    QueueItem(queueId = e.videoId, song = Song(id = e.videoId, title = e.title, artists = listOf(e.artists), durationMs = e.durationMs), source = tier.name.lowercase())
                )
            }
            syncAdapter()
        }
    }

    fun onQueueExhausted() {
        scope.launch {
            // fetch autoplay recommendations from first context song
            val seed = tiers[QueueTier.CONTEXT]?.firstOrNull()?.song?.id ?: return@launch
            val res = radioRepository.getRelated(seed).firstOrNull()
            val tracks = (res as? com.yourname.musicapp.domain.common.Resource.Success)?.data?.take(10) ?: emptyList()
            tiers[QueueTier.AUTOPLAY]?.addAll(tracks.map { QueueItem(queueId = it.id, song = it, source = "autoplay") })
            persist()
            syncAdapter()
        }
    }

    private fun persist() {
        scope.launch {
            queueDao.clear()
            val entities = mutableListOf<QueueEntity>()
            tiers.forEach { (tier, list) ->
                list.forEachIndexed { idx, qi ->
                    entities.add(
                        QueueEntity(
                            tier = tier.name,
                            position = idx,
                            videoId = qi.song.id,
                            title = qi.song.title,
                            artists = qi.song.artists.joinToString(),
                            durationMs = qi.song.durationMs,
                        )
                    )
                }
            }
            queueDao.insertAll(entities)
        }
    }

    private fun syncAdapter() {
        // Build flat list in tier order
        val flat = (tiers[QueueTier.CONTEXT] ?: emptyList()) +
            (tiers[QueueTier.USER_QUEUE] ?: emptyList()) +
            (tiers[QueueTier.AUTOPLAY] ?: emptyList())
        // Replace adapter queue
        // (Adapter has no clearQueue; re-add by clearing via ExoPlayer not exposed; skip for now)
        flat.forEach { qi ->
            playerAdapter.addMediaItem(
                GenericMediaItem(mediaId = qi.song.id, title = qi.song.title, artists = qi.song.artists.joinToString(), durationMs = qi.song.durationMs),
                "",
            )
        }
    }
}
