package com.yourname.musicapp.library

import android.content.ContentUris
import android.content.Context
import android.provider.MediaStore
import com.yourname.musicapp.domain.model.Song

class DeviceScanner(private val context: Context) {
    fun scan(): List<Song> {
        val result = mutableListOf<Song>()
        val collection = MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        val projection = arrayOf(
            MediaStore.Audio.Media._ID,
            MediaStore.Audio.Media.TITLE,
            MediaStore.Audio.Media.ARTIST,
            MediaStore.Audio.Media.ALBUM,
            MediaStore.Audio.Media.DURATION,
            MediaStore.Audio.Media.IS_RINGTONE,
            MediaStore.Audio.Media.IS_ALARM,
            MediaStore.Audio.Media.IS_NOTIFICATION,
        )
        val selection = "${MediaStore.Audio.Media.DURATION} >= 30000"
        context.contentResolver.query(collection, projection, selection, null, null)?.use { c ->
            val idCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media._ID)
            val titleCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.TITLE)
            val artistCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ARTIST)
            val albumCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.ALBUM)
            val durCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.DURATION)
            val ringCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.IS_RINGTONE)
            val alarmCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.IS_ALARM)
            val notifCol = c.getColumnIndexOrThrow(MediaStore.Audio.Media.IS_NOTIFICATION)
            while (c.moveToNext()) {
                if (c.getInt(ringCol) != 0 || c.getInt(alarmCol) != 0 || c.getInt(notifCol) != 0) continue
                val id = c.getLong(idCol)
                val uri = ContentUris.withAppendedId(collection, id)
                result += Song(
                    id = "local:$id",
                    title = c.getString(titleCol) ?: "Unknown",
                    artists = listOf(c.getString(artistCol) ?: "Unknown"),
                    album = c.getString(albumCol) ?: "",
                    durationMs = c.getLong(durCol),
                    thumbnailUrl = uri.toString(),
                )
            }
        }
        return result
    }
}
