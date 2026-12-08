package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.parser.PlayerParser
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.PlayerData
import com.yourname.musicapp.domain.repository.PlayerRepository
import com.yourname.musicapp.network.innertube.InnerTubeClient
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import kotlinx.serialization.json.putJsonObject
import kotlin.random.Random

class PlayerRepositoryImpl(private val client: InnerTubeClient) : PlayerRepository {
    override fun getPlayer(videoId: String): Flow<Resource<PlayerData>> = flow {
        emit(Resource.Loading)
        try {
            val cpn = generateCpn()
            val signatureTimestamp = (System.currentTimeMillis() / 86400000L).toInt()
            val body = buildJsonObject {
                put("videoId", videoId)
                put("cpn", cpn)
                putJsonObject("playbackContext") {
                    putJsonObject("contentPlaybackContext") {
                        put("signatureTimestamp", signatureTimestamp)
                    }
                }
            }
            val res = client.post("player", body)
            emit(Resource.Success(PlayerParser.parse(res)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Player load failed", e))
        }
    }

    private fun generateCpn(): String {
        val chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
        return (1..16).map { chars[Random.nextInt(chars.length)] }.joinToString("")
    }
}
EOF
echo done