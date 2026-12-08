package com.yourname.musicapp.data.parser

import org.junit.Test
import org.junit.Assert.assertTrue
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject

class ParserGracefulTest {
    @Test
    fun homeParserHandlesMissingFields() {
        val empty = buildJsonObject { }
        val (shelves, _) = HomeParser.parse(empty)
        assertTrue(shelves.isEmpty())
    }
}
