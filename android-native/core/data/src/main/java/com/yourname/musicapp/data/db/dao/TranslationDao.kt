package com.yourname.musicapp.data.db.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import com.yourname.musicapp.data.db.entity.TranslationEntity

@Dao
interface TranslationDao {
    @Query("SELECT * FROM translations WHERE videoId = :videoId AND language = :language")
    suspend fun get(videoId: String, language: String): TranslationEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(entity: TranslationEntity)
}
