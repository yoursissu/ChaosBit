package com.yourname.musicapp.share

import android.content.Context
import android.content.Intent

object ShareSong {
    fun share(context: Context, videoId: String, title: String) {
        val url = "https://music.youtube.com/watch?v=$videoId"
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, "$title $url")
        }
        context.startActivity(Intent.createChooser(intent, "Share song"))
    }
}
