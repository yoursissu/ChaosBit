package com.yourname.musicapp.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.pipedDataStore by preferencesDataStore(name = "piped_prefs")

class PipedInstancePreferences(private val context: Context) {
    private val key = stringPreferencesKey("piped_instance")

    val instance: Flow<String> = context.pipedDataStore.data.map { prefs ->
        prefs[key] ?: com.yourname.musicapp.network.piped.PipedApiClient.DEFAULT_INSTANCES.first()
    }

    suspend fun setInstance(url: String) {
        context.pipedDataStore.edit { it[key] = url }
    }
}
