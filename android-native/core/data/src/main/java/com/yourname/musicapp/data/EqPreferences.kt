package com.yourname.musicapp.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.floatPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.eqStore by preferencesDataStore("eq")
class EqPreferences(private val context: Context) {
    private val presetKey = stringPreferencesKey("preset")
    fun bandKey(i: Int) = floatPreferencesKey("band_$i")
    val preset: Flow<String> = context.eqStore.data.map { it[presetKey] ?: "Flat" }
    fun band(i: Int): Flow<Float> = context.eqStore.data.map { it[bandKey(i)] ?: 0f }
    suspend fun setPreset(name: String) { context.eqStore.edit { it[presetKey] = name } }
    suspend fun setBand(i: Int, gainDb: Float) { context.eqStore.edit { it[bandKey(i)] = gainDb } }
}
