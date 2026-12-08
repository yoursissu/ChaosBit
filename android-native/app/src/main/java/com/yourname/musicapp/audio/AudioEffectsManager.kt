package com.yourname.musicapp.audio

import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.media.audiofx.Virtualizer

class AudioEffectsManager(audioSessionId: Int) {
    val equalizer: Equalizer? = try { Equalizer(0, audioSessionId) } catch (e: Exception) { null }
    val bassBoost: BassBoost? = try { BassBoost(0, audioSessionId) } catch (e: Exception) { null }
    val virtualizer: Virtualizer? = try { Virtualizer(0, audioSessionId) } catch (e: Exception) { null }

    val bands: Int get() = equalizer?.numberOfBands?.toInt() ?: 0

    fun setBandGain(band: Short, millibels: Short) { equalizer?.setBandLevel(band, millibels) }
    fun setBassBoost(enabled: Boolean) { bassBoost?.enabled = enabled }
    fun setVirtualizer(enabled: Boolean) { virtualizer?.enabled = enabled }

    fun release() {
        equalizer?.release()
        bassBoost?.release()
        virtualizer?.release()
    }
}
