package com.yourname.musicapp.network.innertube.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement

@Serializable
data class TextRun(
    val text: String? = null,
    val navigationEndpoint: NavigationEndpoint? = null,
)

@Serializable
data class SimpleText(
    val simpleText: String? = null,
    val runs: List<TextRun> = emptyList(),
)

@Serializable
data class NavigationEndpoint(
    val browseEndpoint: BrowseEndpoint? = null,
    val watchEndpoint: WatchEndpoint? = null,
    val searchEndpoint: SearchEndpoint? = null,
    @SerialName("continuationCommand") val continuationCommand: ContinuationCommand? = null,
)

@Serializable
data class BrowseEndpoint(
    val browseId: String? = null,
    val params: String? = null,
)

@Serializable
data class WatchEndpoint(
    val videoId: String? = null,
    val playlistId: String? = null,
    val params: String? = null,
)

@Serializable
data class SearchEndpoint(
    val query: String? = null,
)

@Serializable
data class ContinuationCommand(
    val token: String? = null,
    val request: String? = null,
)

@Serializable
data class Thumbnail(
    val url: String? = null,
    val width: Int? = null,
    val height: Int? = null,
)

@Serializable
data class Thumbnails(
    val thumbnails: List<Thumbnail> = emptyList(),
)

@Serializable
data class MusicShelfRenderer(
    val title: SimpleText? = null,
    val contents: List<JsonElement> = emptyList(),
    val continuations: List<JsonElement> = emptyList(),
    val bottomEndpoint: NavigationEndpoint? = null,
)

@Serializable
data class MusicCarouselShelfRenderer(
    val header: JsonElement? = null,
    val contents: List<JsonElement> = emptyList(),
    val continuations: List<JsonElement> = emptyList(),
)

@Serializable
data class MusicResponsiveListItemRenderer(
    val thumbnail: Thumbnails? = null,
    val flexColumns: List<JsonElement> = emptyList(),
    val navigationEndpoint: NavigationEndpoint? = null,
    val playlistItemData: JsonElement? = null,
    val overlay: JsonElement? = null,
)

@Serializable
data class MusicTwoRowItemRenderer(
    val thumbnailRenderer: JsonElement? = null,
    val title: SimpleText? = null,
    val subtitle: SimpleText? = null,
    val navigationEndpoint: NavigationEndpoint? = null,
    val thumbnailOverlay: JsonElement? = null,
)

@Serializable
data class SectionListRenderer(
    val contents: List<JsonElement> = emptyList(),
    val continuations: List<JsonElement> = emptyList(),
)

@Serializable
data class PlaylistPanelRenderer(
    val contents: List<JsonElement> = emptyList(),
    val continuations: List<JsonElement> = emptyList(),
    val title: SimpleText? = null,
)

@Serializable
data class ContinuationItemRenderer(
    val continuationEndpoint: NavigationEndpoint? = null,
    val trigger: String? = null,
)
