package com.yourname.musicapp.data.repository

import com.yourname.musicapp.data.parser.SearchParser
import com.yourname.musicapp.domain.common.Resource
import com.yourname.musicapp.domain.model.SearchResult
import com.yourname.musicapp.domain.repository.SearchRepository
import com.yourname.musicapp.network.innertube.InnerTubeClient
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

class SearchRepositoryImpl(
    private val client: InnerTubeClient,
    private val httpClient: HttpClient,
) : SearchRepository {
    private val json = Json { ignoreUnknownKeys = true; isLenient = true }

    override fun search(query: String): Flow<Resource<SearchResult>> = flow {
        emit(Resource.Loading)
        try {
            val res = client.post("search", buildJsonObject { put("query", query) })
            emit(Resource.Success(SearchParser.parse(res)))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Search failed", e))
        }
    }

    override fun getSearchSuggestions(query: String): Flow<Resource<List<String>>> = flow {
        emit(Resource.Loading)
        try {
            val url = "https://suggestqueries.google.com/complete/search?client=firefox&ds=yt&q=$query"
            val text = httpClient.get(url).bodyAsText()
            val arr = json.parseToJsonElement(text).jsonArray
            val suggestions = (arr.getOrNull(1) as? JsonArray)?.mapNotNull { it.jsonArray?.getOrNull(0)?.jsonPrimitive?.contentOrNull } ?: emptyList()
            emit(Resource.Success(suggestions))
        } catch (e: Exception) {
            emit(Resource.Error(e.message ?: "Suggestions failed", e))
        }
    }
}
