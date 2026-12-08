package com.yourname.musicapp.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.appSettings by preferencesDataStore("app_settings")
class AppSettings(private val context: Context) {
    private val wifiQuality = stringPreferencesKey("wifi_quality")
    private val mobileQuality = stringPreferencesKey("mobile_quality")
    private val downloadQuality = stringPreferencesKey("download_quality")
    private val cacheSizeMb = intPreferencesKey("cache_size_mb")
    private val crossfadeSec = intPreferencesKey("crossfade_sec")
    private val theme = stringPreferencesKey("theme")
    private val language = stringPreferencesKey("language")
    private val automix = androidx.datastore.preferences.core.booleanPreferencesKey("automix")

    val wifiQualityFlow: Flow<String> = context.appSettings.data.map { it[wifiQuality] ?: "High" }
    val mobileQualityFlow: Flow<String> = context.appSettings.data.map { it[mobileQuality] ?: "Medium" }
    val downloadQualityFlow: Flow<String> = context.appSettings.data.map { it[downloadQuality] ?: "High" }
    val cacheSizeMbFlow: Flow<Int> = context.appSettings.data.map { it[cacheSizeMb] ?: 500 }
    val crossfadeSecFlow: Flow<Int> = context.appSettings.data.map { it[crossfadeSec] ?: 5 }
    val themeFlow: Flow<String> = context.appSettings.data.map { it[theme] ?: "system" }
    val languageFlow: Flow<String> = context.appSettings.data.map { it[language] ?: "en" }
    val automixFlow: Flow<Boolean> = context.appSettings.data.map { it[automix] ?: false }

    suspend fun setWifiQuality(v: String) { context.appSettings.edit { it[wifiQuality] = v } }
    suspend fun setMobileQuality(v: String) { context.appSettings.edit { it[mobileQuality] = v } }
    suspend fun setDownloadQuality(v: String) { context.appSettings.edit { it[downloadQuality] = v } }
    suspend fun setCacheSizeMb(v: Int) { context.appSettings.edit { it[cacheSizeMb] = v } }
    suspend fun setCrossfadeSec(v: Int) { context.appSettings.edit { it[crossfadeSec] = v } }
    suspend fun setTheme(v: String) { context.appSettings.edit { it[theme] = v } }
    suspend fun setLanguage(v: String) { context.appSettings.edit { it[language] = v } }
    suspend fun setAutomix(v: Boolean) { context.appSettings.edit { it[automix] = v } }
}
