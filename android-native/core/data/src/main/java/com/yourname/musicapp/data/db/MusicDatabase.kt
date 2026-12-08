package com.yourname.musicapp.data.db

import androidx.room.AutoMigration
import androidx.room.Database
import androidx.room.RoomDatabase
import com.yourname.musicapp.data.db.dao.LyricsDao
import com.yourname.musicapp.data.db.dao.LocalPlaylistDao
import com.yourname.musicapp.data.db.dao.PlaylistSongDao
import com.yourname.musicapp.data.db.dao.QueueDao
import com.yourname.musicapp.data.db.dao.DownloadDao
import com.yourname.musicapp.data.db.dao.PlayHistoryDao
import com.yourname.musicapp.data.db.dao.TranslationDao
import com.yourname.musicapp.data.db.dao.SearchHistoryDao
import com.yourname.musicapp.data.db.dao.SongDao
import com.yourname.musicapp.data.db.dao.StreamFormatDao
import com.yourname.musicapp.data.db.entity.LyricsEntity
import com.yourname.musicapp.data.db.entity.LocalPlaylistEntity
import com.yourname.musicapp.data.db.entity.PlaylistSongCrossRef
import com.yourname.musicapp.data.db.entity.QueueEntity
import com.yourname.musicapp.data.db.entity.DownloadEntity
import com.yourname.musicapp.data.db.entity.PlayHistoryEntity
import com.yourname.musicapp.data.db.entity.TranslationEntity
import com.yourname.musicapp.data.db.entity.SearchHistoryEntity
import com.yourname.musicapp.data.db.entity.SongEntity
import com.yourname.musicapp.data.db.entity.StreamFormatEntity

@Database(
    entities = [
        SongEntity::class,
        LocalPlaylistEntity::class,
        PlaylistSongCrossRef::class,
        SearchHistoryEntity::class,
        QueueEntity::class,
        StreamFormatEntity::class,
        LyricsEntity::class,
        DownloadEntity::class,
        PlayHistoryEntity::class,
        TranslationEntity::class,
    ],
    version = 1,
    exportSchema = false,
    autoMigrations = [],
)
abstract class MusicDatabase : RoomDatabase() {
    abstract fun songDao(): SongDao
    abstract fun localPlaylistDao(): LocalPlaylistDao
    abstract fun playlistSongDao(): PlaylistSongDao
    abstract fun searchHistoryDao(): SearchHistoryDao
    abstract fun queueDao(): QueueDao
    abstract fun streamFormatDao(): StreamFormatDao
    abstract fun lyricsDao(): LyricsDao
    abstract fun downloadDao(): DownloadDao
    abstract fun playHistoryDao(): PlayHistoryDao
    abstract fun translationDao(): TranslationDao
}
