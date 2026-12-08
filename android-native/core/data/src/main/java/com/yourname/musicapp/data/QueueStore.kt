package com.yourname.musicapp.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.yourname.musicapp.domain.model.QueueItem
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

private val Context.queueDataStore by preferencesDataStore(name = "queue_prefs")

class QueueStore(private val context: Context) {
    private val key = stringPreferencesKey("queue_json")

    val queue: Flow<List<QueueItem>> = context.queueDataStore.data.map { prefs ->
        prefs[key]?.let { runCatching { Json.decodeFromString<List<QueueItem>>(it) }.getOrNull() } ?: emptyList()
    }

    suspend fun save(queue: List<QueueItem>) {
        context.queueDataStore.edit { it[key] = Json.encodeToString(queue) }
    }

    suspend fun clear() {
        context.queueDataStore.edit { it.remove(key) }
    }
}
