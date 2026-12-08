package com.yourname.musicapp.common

import org.junit.Assert.assertEquals
import org.junit.Test

class QualitySelectorTest {
    private val formats = listOf(
        AudioFormat(250, "audio/webm; codecs=opus"),
        AudioFormat(251, "audio/webm; codecs=opus"),
        AudioFormat(140, "audio/mp4; codecs=mp4a.40.2"),
        AudioFormat(141, "audio/mp4; codecs=mp4a.40.2"),
    )

    @Test
    fun low_returns250() {
        assertEquals(250, QualityConfig.selectAudio(formats, AudioQuality.LOW)?.itag)
    }

    @Test
    fun medium_returns251() {
        assertEquals(251, QualityConfig.selectAudio(formats, AudioQuality.MEDIUM)?.itag)
    }

    @Test
    fun highAac_returns141() {
        assertEquals(141, QualityConfig.selectAudio(formats, AudioQuality.HIGH_AAC)?.itag)
    }

    @Test
    fun highOpus_fallsBackToAacWhenOpusMissing() {
        val onlyAac = formats.filter { it.itag in listOf(140, 141) }
        assertEquals(141, QualityConfig.selectAudio(onlyAac, AudioQuality.HIGH_OPUS)?.itag)
    }

    @Test
    fun opus_fallsBackToAacWhenOpusMissing_medium() {
        val onlyAac = formats.filter { it.itag in listOf(140, 141) }
        assertEquals(141, QualityConfig.selectAudio(onlyAac, AudioQuality.MEDIUM)?.itag)
    }

    @Test
    fun fallsBackToAnyWhenEmptyFamily() {
        val only250 = listOf(AudioFormat(250, "audio/webm; codecs=opus"))
        assertEquals(250, QualityConfig.selectAudio(only250, AudioQuality.HIGH_AAC)?.itag)
    }
}
EOF
echo done