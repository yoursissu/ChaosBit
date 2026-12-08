package com.yourname.musicapp.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import com.yourname.musicapp.common.AudioQuality
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.qualityDataStore by preferencesDataStore(name = "quality_prefs")

class QualityPreferences(private val context: Context) {
    private val wifiKey = stringPreferencesKey("wifi_audio_quality")
    private val mobileKey = stringPreferencesKey("mobile_audio_quality")

    val wifiQuality: Flow<AudioQuality> = context.qualityDataStore.data.map { prefs ->
        AudioQuality.valueOf(prefs[wifiKey] ?: AudioQuality.MEDIUM.name)
    }
    val mobileQuality: Flow<AudioQuality> = context.qualityDataStore.data.map { prefs ->
        AudioQuality.valueOf(prefs[mobileKey] ?: AudioQuality.LOW.name)
    }

    suspend fun setWifiQuality(q: AudioQuality) {
        context.qualityDataStore.edit { it[wifiKey] = q.name }
    }
    suspend fun setMobileQuality(q: AudioQuality) {
        context.qualityDataStore.edit { it[mobileKey] = q.name }
    }
}
