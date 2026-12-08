package com.yourname.musicapp.data.parser

import com.yourname.musicapp.domain.model.HomeItem
import com.yourname.musicapp.domain.model.HomeShelf
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject

object HomeParser {
    fun parse(response: JsonObject): Pair<List<HomeShelf>, String?> {
        val shelves = mutableListOf<HomeShelf>()
        val sectionList = findSectionList(response) ?: return shelves to null
        val contents = ParserUtils.asArray(sectionList["contents"]) ?: JsonArray(emptyList())
        for (c in contents) {
            val o = c as? JsonObject ?: continue
            val shelf = o["musicShelfRenderer"] as? JsonObject
            val carousel = o["musicCarouselShelfRenderer"] as? JsonObject
            val target = shelf ?: carousel
            if (target != null) {
                val title = ParserUtils.textOf(target["title"]).ifBlank { ParserUtils.textOf(o["title"]) }
                val itemsArr = ParserUtils.asArray(target["contents"]) ?: continue
                val items = itemsArr.mapNotNull { parseItem(it) }
                if (items.isNotEmpty()) shelves.add(HomeShelf(title = title.ifBlank { "Shelf" }, items = items))
            }
            // richSectionRenderer wrapper
            val rich = o["richSectionRenderer"] as? JsonObject
            val richContent = (rich?.get("content") as? JsonObject)?.get("musicShelfRenderer") as? JsonObject
            if (richContent != null) {
                val title = ParserUtils.textOf(richContent["title"])
                val itemsArr = ParserUtils.asArray(richContent["contents"]) ?: emptyList()
                val items = itemsArr.mapNotNull { parseItem(it) }
                if (items.isNotEmpty()) shelves.add(HomeShelf(title = title.ifBlank { "Shelf" }, items = items))
            }
        }
        val token = ParserUtils.continuationToken(sectionList["continuations"])
            ?: contents.flatMap { c ->
                val o = c as? JsonObject ?: return@flatMap emptyList()
                val s = o["musicShelfRenderer"] as? JsonObject
                listOfNotNull(ParserUtils.continuationToken(s?.get("continuations")))
            }.firstOrNull()
        return shelves to token
    }

    private fun findSectionList(root: JsonObject): JsonObject? {
        // response.contents.singleColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer
        val contents = root["contents"] as? JsonObject ?: return null
        val single = contents["singleColumnBrowseResultsRenderer"] as? JsonObject ?: return (contents["sectionListRenderer"] as? JsonObject)
        val tabs = ParserUtils.asArray(single["tabs"]) ?: return null
        val first = tabs.firstOrNull() as? JsonObject ?: return null
        val tab = first["tabRenderer"] as? JsonObject ?: return null
        val content = tab["content"] as? JsonObject ?: return null
        return content["sectionListRenderer"] as? JsonObject
    }

    private fun parseItem(el: JsonElement): HomeItem? {
        val o = el as? JsonObject ?: return null
        val item = when {
            o.containsKey("musicResponsiveListItemRenderer") -> o["musicResponsiveListItemRenderer"] as? JsonObject
            o.containsKey("musicTwoRowItemRenderer") -> o["musicTwoRowItemRenderer"] as? JsonObject
            else -> o
        } ?: return null
        val title = when {
            item.containsKey("title") -> ParserUtils.textOf(item["title"])
            else -> ParserUtils.textOf(item["flexColumns"]?.let { (it as? kotlinx.serialization.json.JsonArray)?.firstOrNull() })
        }
        val subtitle = when {
            item.containsKey("subtitle") -> ParserUtils.textOf(item["subtitle"])
            else -> ""
        }
        val thumb = ParserUtils.thumbnailUrl(item["thumbnail"]) ?: ParserUtils.thumbnailUrl(item["thumbnailRenderer"])
        val vid = ParserUtils.videoId(item["navigationEndpoint"]) ?: ParserUtils.videoId(item)
        val bid = ParserUtils.browseId(item["navigationEndpoint"]) ?: ParserUtils.browseId(item)
        if (title.isBlank() && thumb == null) return null
        return HomeItem(title = title, subtitle = subtitle, thumbnailUrl = thumb, videoId = vid, browseId = bid)
    }
}
