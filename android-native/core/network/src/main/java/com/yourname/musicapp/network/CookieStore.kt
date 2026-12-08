package com.yourname.musicapp.network

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import java.security.MessageDigest

class CookieStore(context: Context) {
    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs = EncryptedSharedPreferences.create(
        context,
        "yt_cookies",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM,
    )

    fun saveCookies(raw: String) {
        prefs.edit().putString("cookies", raw).apply()
    }

    fun getCookies(): String? = prefs.getString("cookies", null)

    fun clear() {
        prefs.edit().remove("cookies").apply()
    }

    fun getSapisid(): String? {
        val cookies = getCookies() ?: return null
        return cookies.split(";").map { it.trim() }
            .firstOrNull { it.startsWith("SAPISID=", ignoreCase = true) }
            ?.substringAfter("=")
            ?.trim()
    }

    companion object {
        fun computeSapisidHash(sapisid: String, origin: String = "https://music.youtube.com"): String {
            val timestamp = System.currentTimeMillis() / 1000
            val input = "$timestamp $sapisid $origin"
            val digest = MessageDigest.getInstance("SHA-1").digest(input.toByteArray())
            val hex = digest.joinToString("") { "%02x".format(it) }
            return "SAPISIDHASH $timestamp" + "_" + hex
        }
    }
}
EOF
echo done