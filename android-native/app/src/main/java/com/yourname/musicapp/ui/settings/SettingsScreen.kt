package com.yourname.musicapp.ui.settings

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Button
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.yourname.musicapp.common.Diagnostics
import com.yourname.musicapp.network.CookieStore
import com.yourname.musicapp.player.MediaCache
import org.koin.compose.koinInject

@Composable
fun SettingsScreen() {
    val store: CookieStore = koinInject()
    val cookies = remember { mutableStateOf(store.getCookies() ?: "") }
    val errors = Diagnostics.errors.collectAsState().value
    Column(Modifier.padding(16.dp)) {
        Text("Settings")
        Text("YouTube cookies (optional)", modifier = Modifier.padding(top = 12.dp))
        OutlinedTextField(value = cookies.value, onValueChange = { cookies.value = it }, label = { Text("Paste Cookie header") })
        Button(onClick = { store.saveCookies(cookies.value) }, modifier = Modifier.padding(top = 8.dp)) { Text("Save cookies") }
        Button(onClick = { store.clear(); cookies.value = "" }, modifier = Modifier.padding(top = 4.dp)) { Text("Clear cookies") }

        val ctx = androidx.compose.ui.platform.LocalContext.current
        Text("Cache", modifier = Modifier.padding(top = 12.dp))
        Text("Size: ${MediaCache.sizeBytes(ctx)} bytes")
        Button(onClick = { MediaCache.clear(androidx.compose.ui.platform.LocalContext.current) }) { Text("Clear cache") }

        Text("Diagnostics", modifier = Modifier.padding(top = 12.dp))
        if (errors.isEmpty()) Text("No errors recorded.") else errors.forEach { (f, m) -> Text("$f: $m") }
    }
}
