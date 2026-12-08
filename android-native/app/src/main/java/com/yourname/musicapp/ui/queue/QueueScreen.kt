package com.yourname.musicapp.ui.queue

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.yourname.musicapp.queue.QueueTier

@Composable
fun QueueScreen(
    contextItems: List<String>,
    userItems: List<String>,
    autoplayItems: List<String>,
    onMoveUp: (Int) -> Unit,
    onMoveDown: (Int) -> Unit,
) {
    Column(Modifier.padding(16.dp)) {
        Text("Queue")
        Text("Context", modifier = Modifier.padding(top = 12.dp))
        contextItems.forEach { Text(it) }
        Text("User queue", modifier = Modifier.padding(top = 12.dp))
        userItems.forEachIndexed { idx, t ->
            Row { Text(t); /* drag handle placeholder */ }
        }
        Text("Autoplay", modifier = Modifier.padding(top = 12.dp))
        autoplayItems.forEach { Text(it) }
    }
}
