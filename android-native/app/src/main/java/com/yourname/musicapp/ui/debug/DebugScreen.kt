package com.yourname.musicapp.ui.debug

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.launch
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.koin.compose.koinInject

@Composable
fun DebugScreen() {
    val client: InnerTubeClient = koinInject()
    val scope = rememberCoroutineScope()
    val result = remember { mutableStateOf("") }
    Column(Modifier.padding(16.dp)) {
        Button(onClick = {
            scope.launch {
                try {
                    val res = client.post(
                        "browse",
                        buildJsonObject { put("browseId", "FEmusic_home") }
                    )
                    result.value = res.toString()
                } catch (e: Exception) {
                    result.value = "Error: ${e.message}"
                }
            }
        }) { Text("POST browse FEmusic_home") }
        Text(result.value, modifier = Modifier.padding(top = 12.dp))
    }
}
