package com.yourname.musicapp.data.db.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.Query
import com.yourname.musicapp.data.db.entity.PlayHistoryEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface PlayHistoryDao {
    @Insert
    suspend fun insert(entry: PlayHistoryEntity)

    @Query("SELECT * FROM play_history ORDER BY timestampMs DESC")
    fun all(): Flow<List<PlayHistoryEntity>>

    @Query("SELECT videoId, COUNT(*) as c, SUM(playedMs) as total FROM play_history GROUP BY videoId ORDER BY c DESC LIMIT :limit")
    suspend fun topSongs(limit: Int): List<TopSongRow>
}

data class TopSongRow(val videoId: String, val c: Int, val total: Long)
