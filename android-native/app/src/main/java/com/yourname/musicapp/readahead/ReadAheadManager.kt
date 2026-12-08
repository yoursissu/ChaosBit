package com.yourname.musicapp.readahead

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.yourname.musicapp.domain.StreamResolver
import com.yourname.musicapp.player.MediaCache
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.cache.CacheDataSource

class ReadAheadManager(
    private val context: Context,
    private val streamResolver: StreamResolver,
    private val wifiOnly: () -> Boolean = { true },
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    fun prefetch(videoId: String) {
        if (wifiOnly() && !isWifi()) return
        scope.launch {
            try {
                val url = streamResolver.resolveStream(videoId) ?: return@launch
                val cache = MediaCache.get(context)
                val upstream = androidx.media3.datasource.okhttp.OkHttpDataSource.Factory(okhttp3.OkHttpClient()).createDataSource()
                val cacheDs = CacheDataSource(cache, upstream)
                val spec = DataSpec.Builder()
                    .setUri(android.net.Uri.parse(url))
                    .setKey(videoId)
                    .setPosition(0)
                    .setLength(2 * 1024 * 1024)
                    .build()
                cacheDs.open(spec)
                val buf = ByteArray(64 * 1024)
                while (cacheDs.read(buf, 0, buf.size) != -1) { /* warm cache */ }
                cacheDs.close()
            } catch (e: Exception) {
                // ignore
            }
        }
    }

    private fun isWifi(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
        val net = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(net) ?: return false
        return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
    }
}
