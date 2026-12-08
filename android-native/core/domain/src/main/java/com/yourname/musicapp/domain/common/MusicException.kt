package com.yourname.musicapp.domain.common

class MusicException(
    message: String,
    cause: Throwable? = null,
) : Exception(message, cause)
