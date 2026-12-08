package com.yourname.musicapp.stats

import com.yourname.musicapp.data.db.dao.PlayHistoryDao
import com.yourname.musicapp.data.db.dao.SongDao

data class Stats(val totalMinutes: Long, val topSongs: List<String>, val topArtists: List<String>)

class StatsModule(private val history: PlayHistoryDao, private val songs: SongDao) {
    suspend fun compute(): Stats {
        val top = history.topSongs(10)
        val totalMs = top.sumOf { it.total }
        return Stats(totalMs / 60000, top.map { it.videoId }, emptyList())
    }
}
