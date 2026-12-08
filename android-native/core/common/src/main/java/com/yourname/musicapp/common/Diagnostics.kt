package com.yourname.musicapp.common

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

object Diagnostics {
    private val _errors = MutableStateFlow<Map<String, String>>(emptyMap())
    val errors: StateFlow<Map<String, String>> = _errors.asStateFlow()

    fun record(feature: String, error: String) {
        _errors.value = _errors.value + (feature to error)
    }

    fun clear(feature: String) {
        _errors.value = _errors.value - feature
    }
}
