package com.yourname.musicapp.data.db.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.yourname.musicapp.data.db.entity.QueueEntity

@Dao
interface QueueDao {
    @Query("SELECT * FROM queue ORDER BY tier, position")
    suspend fun getAll(): List<QueueEntity>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(items: List<QueueEntity>)

    @Query("DELETE FROM queue")
    suspend fun clear()

    @Query("DELETE FROM queue WHERE tier = :tier")
    suspend fun clearTier(tier: String)
}
