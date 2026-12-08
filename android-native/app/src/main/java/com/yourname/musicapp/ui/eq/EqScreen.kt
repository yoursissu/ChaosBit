package com.yourname.musicapp.ui.eq

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Column
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable

@Composable
fun EqScreen(gains: List<Float>, onGainChange: (Int, Float) -> Unit) {
    Column {
        gains.forEachIndexed { i, g ->
            Text("Band $i: ${g} dB")
            Slider(value = g, onValueChange = { onGainChange(i, it) }, valueRange = -15f..15f)
        }
        Canvas(modifier = androidx.compose.ui.Modifier) {
            // spectrum visualiser placeholder
        }
    }
}
