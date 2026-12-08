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
import com.yourname.musicapp.domain.repository.PlayerRepository
import kotlinx.coroutines.launch
import org.koin.androidx.compose.koinInject

@Composable
fun PlayerDebugScreen() {
    val repo: PlayerRepository = koinInject()
    val scope = rememberCoroutineScope()
    val result = remember { mutableStateOf("") }
    Column(Modifier.padding(16.dp)) {
        Button(onClick = {
            scope.launch {
                val r = repo.getPlayer("dQw4w9WgXcQ")
                result.value = r.toString()
            }
        }) { Text("Load player") }
        Text(result.value, modifier = Modifier.padding(top = 12.dp))
    }
}
