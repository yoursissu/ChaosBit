package com.yourname.musicapp.data.parser

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull

object ParserUtils {
    fun asObj(el: JsonElement?): JsonObject? = el as? JsonObject
    fun asArray(el: JsonElement?): JsonArray? = el as? JsonArray
    fun str(el: JsonElement?, key: String): String? {
        val o = asObj(el) ?: return null
        val v = o[key]
        return when (v) {
            is JsonPrimitive -> v.contentOrNull
            else -> null
        }
    }
    fun textOf(el: JsonElement?): String {
        val o = asObj(el) ?: return ""
        o["simpleText"]?.let { (it as? JsonPrimitive)?.contentOrNull }?.let { return it }
        val runs = asArray(o["runs"]) ?: return ""
        return runs.mapNotNull { (it as? JsonObject)?.get("text")?.let { (it as? JsonPrimitive)?.contentOrNull } }.joinToString("")
    }
    fun thumbnailUrl(el: JsonElement?): String? {
        val o = asObj(el) ?: return null
        val thumbs = asArray(o["thumbnails"]) ?: asArray(asObj(o["thumbnail"])?.get("thumbnails")) ?: return null
        val last = thumbs.lastOrNull() as? JsonObject
        return (last?.get("url") as? JsonPrimitive)?.contentOrNull
    }
    fun browseId(el: JsonElement?): String? {
        val o = asObj(el) ?: return null
        val be = asObj(o["browseEndpoint"])
        return (be?.get("browseId") as? JsonPrimitive)?.contentOrNull
    }
    fun videoId(el: JsonElement?): String? {
        val o = asObj(el) ?: return null
        val we = asObj(o["watchEndpoint"])
        return (we?.get("videoId") as? JsonPrimitive)?.contentOrNull
    }
    fun continuationToken(el: JsonElement?): String? {
        // search continuations array
        val arr = asArray(el) ?: return null
        for (item in arr) {
            val o = asObj(item) ?: continue
            val cir = asObj(o["continuationItemRenderer"]) ?: continue
            val ce = asObj(cir["continuationEndpoint"]) ?: continue
            val cc = asObj(ce["continuationCommand"])
            val tok = (cc?.get("token") as? JsonPrimitive)?.contentOrNull
            if (tok != null) return tok
        }
        return null
    }
}
