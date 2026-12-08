package com.yourname.musicapp.data.parser

import android.util.Log
import com.yourname.musicapp.domain.model.AudioFormat
import com.yourname.musicapp.domain.model.PlayerData
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

object PlayerParser {
    private const val TAG = "PlayerParser"

    fun parse(response: JsonObject): PlayerData {
        val videoDetails = response["videoDetails"] as? JsonObject
        val title = (videoDetails?.get("title") as? JsonPrimitive)?.contentOrNull ?: ""
        val lengthSeconds = (videoDetails?.get("lengthSeconds") as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: 0
        val isLive = (videoDetails?.get("isLive") as? JsonPrimitive)?.contentOrNull?.toBooleanStrictOrNull() ?: false

        val streamingData = response["streamingData"] as? JsonObject
        val expiresInSeconds = (streamingData?.get("expiresInSeconds") as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: 0

        val formats = parseFormats(streamingData?.get("formats") as? JsonArray)
        val adaptiveFormats = parseFormats(streamingData?.get("adaptiveFormats") as? JsonArray)

        (formats + adaptiveFormats).forEach { f ->
            Log.d(TAG, "format: itag=${f.itag}, mimeType=${f.mimeType}, bitrate=${f.bitrate}")
        }

        val playbackTracking = response["playbackTracking"] as? JsonObject
        val trackingUrls = mutableListOf<String>()
        val videostats = playbackTracking?.get("videostatsPlaybackUrl") as? JsonObject
        val baseUrl = (videostats?.get("baseUrl") as? JsonPrimitive)?.contentOrNull
        if (baseUrl != null) trackingUrls += baseUrl

        return PlayerData(
            title = title,
            lengthSeconds = lengthSeconds,
            isLive = isLive,
            formats = formats,
            adaptiveFormats = adaptiveFormats,
            expiresInSeconds = expiresInSeconds,
            playbackTrackingUrls = trackingUrls,
        )
    }

    private fun parseFormats(arr: JsonArray?): List<AudioFormat> {
        if (arr == null) return emptyList()
        return arr.mapNotNull { el ->
            val o = el as? JsonObject ?: return@mapNotNull null
            val itag = (o["itag"] as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: return@mapNotNull null
            val mimeType = (o["mimeType"] as? JsonPrimitive)?.contentOrNull ?: ""
            val bitrate = (o["bitrate"] as? JsonPrimitive)?.contentOrNull?.toIntOrNull() ?: 0
            val contentLength = (o["contentLength"] as? JsonPrimitive)?.contentOrNull?.toLongOrNull() ?: 0L
            val url = (o["url"] as? JsonPrimitive)?.contentOrNull
            val signatureCipher = (o["signatureCipher"] as? JsonPrimitive)?.contentOrNull
                ?: (o["cipher"] as? JsonPrimitive)?.contentOrNull
            AudioFormat(itag = itag, mimeType = mimeType, bitrate = bitrate, contentLength = contentLength, url = url, signatureCipher = signatureCipher)
        }
    }
}
EOF
echo done