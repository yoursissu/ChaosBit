package com.yourname.musicapp.data

import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.yourname.musicapp.data.db.MusicDatabase
import com.yourname.musicapp.data.db.entity.LocalPlaylistEntity
import com.yourname.musicapp.data.db.entity.PlaylistSongCrossRef
import com.yourname.musicapp.data.db.entity.SongEntity
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MusicDatabaseTest {

    private lateinit var db: MusicDatabase

    @Before
    fun setup() {
        db = Room.inMemoryDatabaseBuilder(
            ApplicationProvider.getApplicationContext(),
            MusicDatabase::class.java
        ).allowMainThreadQueries().build()
    }

    @After
    fun teardown() {
        db.close()
    }

    @Test
    fun insertLikeAndPlaylist_roundTrip() = runBlocking {
        val song = SongEntity(
            videoId = "vid1",
            title = "Song One",
            artistsJson = "[\"Artist A\"]",
            album = "Album X",
            durationMs = 200000L,
            thumbnailUrl = "https://img/1.jpg",
        )
        db.songDao().insert(song)
        db.songDao().setLiked("vid1", true)

        val playlist = LocalPlaylistEntity(id = "pl1", title = "My Playlist", createdMs = 1L)
        db.localPlaylistDao().insert(playlist)
        db.playlistSongDao().insert(PlaylistSongCrossRef(playlistId = "pl1", videoId = "vid1", position = 0))

        val liked = db.songDao().getById("vid1")
        assertTrue(liked?.liked == true)

        val refs = db.playlistSongDao().songsFor("pl1")
        assertEquals(1, refs.size)
        assertEquals("vid1", refs.first().videoId)

        val readBack = db.songDao().getById(refs.first().videoId)
        assertEquals("Song One", readBack?.title)
    }
}
