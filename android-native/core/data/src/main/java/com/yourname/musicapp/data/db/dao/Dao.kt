package com.yourname.musicapp.data.db.dao

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import com.yourname.musicapp.data.db.entity.LyricsEntity
import com.yourname.musicapp.data.db.entity.LocalPlaylistEntity
import com.yourname.musicapp.data.db.entity.PlaylistSongCrossRef
import com.yourname.musicapp.data.db.entity.QueueEntity
import com.yourname.musicapp.data.db.entity.SearchHistoryEntity
import com.yourname.musicapp.data.db.entity.SongEntity
import com.yourname.musicapp.data.db.entity.StreamFormatEntity
import kotlinx.coroutines.flow.Flow

@Dao
interface SongDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(song: SongEntity)

    @Update
    suspend fun update(song: SongEntity)

    @Query("SELECT * FROM songs WHERE videoId = :videoId")
    suspend fun getById(videoId: String): SongEntity?

    @Query("SELECT * FROM songs WHERE liked = 1 ORDER BY lastPlayedMs DESC")
    fun likedSongs(): Flow<List<SongEntity>>

    @Query("UPDATE songs SET liked = :liked WHERE videoId = :videoId")
    suspend fun setLiked(videoId: String, liked: Boolean)

    @Query("UPDATE songs SET lastPlayedMs = :time, playCount = playCount + 1 WHERE videoId = :videoId")
    suspend fun recordPlay(videoId: String, time: Long)
}

@Dao
interface LocalPlaylistDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(playlist: LocalPlaylistEntity)

    @Query("SELECT * FROM local_playlists ORDER BY createdMs DESC")
    fun all(): Flow<List<LocalPlaylistEntity>>

    @Query("DELETE FROM local_playlists WHERE id = :id")
    suspend fun delete(id: String)
}

@Dao
interface PlaylistSongDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(ref: PlaylistSongCrossRef)

    @Query("SELECT * FROM playlist_song_cross_ref WHERE playlistId = :playlistId ORDER BY position ASC")
    suspend fun songsFor(playlistId: String): List<PlaylistSongCrossRef>

    @Query("DELETE FROM playlist_song_cross_ref WHERE playlistId = :playlistId AND videoId = :videoId")
    suspend fun remove(playlistId: String, videoId: String)
}

@Dao
interface SearchHistoryDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(entry: SearchHistoryEntity)

    @Query("SELECT * FROM search_history ORDER BY timeMs DESC LIMIT :limit")
    suspend fun recent(limit: Int): List<SearchHistoryEntity>
}

@Dao
interface QueueDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(item: QueueEntity)

    @Query("SELECT * FROM queue ORDER BY position ASC")
    suspend fun all(): List<QueueEntity>

    @Query("DELETE FROM queue")
    suspend fun clear()
}

@Dao
interface StreamFormatDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(format: StreamFormatEntity)

    @Query("SELECT * FROM stream_formats WHERE videoId = :videoId")
    suspend fun get(videoId: String): StreamFormatEntity?
}

@Dao
interface LyricsDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(lyrics: LyricsEntity)

    @Query("SELECT * FROM lyrics WHERE videoId = :videoId")
    suspend fun get(videoId: String): LyricsEntity?
}
