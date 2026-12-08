package com.yourname.musicapp.common

data class AudioFormat(
    val itag: Int,
    val mimeType: String = "",
    val bitrate: Int = 0,
)

enum class AudioQuality(val itag: Int) {
    LOW(250),
    MEDIUM(251),
    HIGH_OPUS(774),
    HIGH_AAC(141),
}

enum class VideoQuality(val itag: Int) {
    P360(134),
    P720(136),
    P1080(137),
    MUXED(18),
}

object QualityConfig {
    val OPUS_ITAGS = listOf(774, 251, 250)
    val AAC_ITAGS = listOf(141, 140)

    fun isOpus(f: AudioFormat): Boolean = f.mimeType.contains("opus", ignoreCase = true) || f.itag in OPUS_ITAGS
    fun isAac(f: AudioFormat): Boolean = f.mimeType.contains("mp4a", ignoreCase = true) ||
        f.mimeType.contains("aac", ignoreCase = true) || f.itag in AAC_ITAGS

    fun selectAudio(formats: List<AudioFormat>, quality: AudioQuality): AudioFormat? {
        val preferred = quality.itag
        formats.firstOrNull { it.itag == preferred }?.let { return it }

        val opusFirst = quality in listOf(AudioQuality.LOW, AudioQuality.MEDIUM, AudioQuality.HIGH_OPUS)
        val familyOrder = if (opusFirst) OPUS_ITAGS + AAC_ITAGS else AAC_ITAGS + OPUS_ITAGS
        // try same family first, then the other
        for (itag in familyOrder) {
            formats.firstOrNull { it.itag == itag }?.let { return it }
        }
        // then any audio format
        return formats.firstOrNull()
    }

    fun selectVideo(formats: List<AudioFormat>, quality: VideoQuality): AudioFormat? {
        val preferred = quality.itag
        formats.firstOrNull { it.itag == preferred }?.let { return it }
        // fallback to any of the known video itags
        for (itag in listOf(137, 136, 134, 18)) {
            formats.firstOrNull { it.itag == itag }?.let { return it }
        }
        return formats.firstOrNull()
    }
}
