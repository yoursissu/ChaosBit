package com.yourname.musicapp.player

import android.content.Context
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import java.io.File

object MediaCache {
    private var cache: SimpleCache? = null

    fun get(context: Context, maxBytes: Long = 500L * 1024 * 1024): SimpleCache {
        if (cache == null) {
            val dir = File(context.cacheDir, "media")
            dir.mkdirs()
            cache = SimpleCache(dir, LeastRecentlyUsedCacheEvictor(maxBytes))
        }
        return cache!!
    }

    fun clear(context: Context) {
        get(context).release()
        cache = null
        File(context.cacheDir, "media").deleteRecursively()
    }

    fun remove(context: Context, key: String) {
        get(context).removeResource(key)
    }

    fun sizeBytes(context: Context): Long {
        val cache = get(context)
        return cache.cacheSpace
    }
}
EOF
echo done