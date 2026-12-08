package com.yourname.musicapp.ui.auth

import android.webkit.CookieManager
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.compose.runtime.Composable
import androidx.compose.ui.viewinterop.AndroidView
import com.yourname.musicapp.network.CookieStore

@Composable
fun SignInWebViewScreen(cookieStore: CookieStore, onDone: () -> Unit) {
    AndroidView(factory = { ctx ->
        WebView(ctx).apply {
            webViewClient = object : WebViewClient() {
                override fun onPageFinished(view: WebView?, url: String?) {
                    val cookies = CookieManager.getInstance().getCookie("https://music.youtube.com")
                    if (cookies != null && cookies.contains("SAPISID")) {
                        cookieStore.saveCookies(cookies)
                        onDone()
                    }
                }
            }
            loadUrl("https://music.youtube.com")
        }
    })
}
