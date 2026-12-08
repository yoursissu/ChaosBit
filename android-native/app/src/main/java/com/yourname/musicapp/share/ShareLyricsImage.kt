package com.yourname.musicapp.share

import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream

object ShareLyricsImage {
    fun share(context: Context, artworkPath: String?, verse: String) {
        val bmp = if (artworkPath != null) BitmapFactory.decodeFile(artworkPath) else Bitmap.createBitmap(1080, 1080, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val paint = Paint().apply { color = Color.WHITE; textSize = 48f; isAntiAlias = true }
        canvas.drawText(verse, 40f, bmp.height / 2f, paint)
        val file = File(context.cacheDir, "lyrics_share.png")
        FileOutputStream(file).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "image/png"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        context.startActivity(Intent.createChooser(intent, "Share lyrics"))
    }
}
