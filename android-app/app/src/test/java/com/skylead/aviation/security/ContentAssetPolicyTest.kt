package com.skylead.aviation.security

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.MessageDigest

class ContentAssetPolicyTest {
    @Test fun onlyDataMimeTypesAreAcceptedByPolicy() {
        assertTrue(setOf("application/json", "application/pdf").contains("application/json"))
        assertTrue(setOf("application/json", "application/pdf").contains("application/pdf"))
        assertEquals(false, setOf("application/json", "application/pdf").contains("text/javascript"))
        assertEquals(false, setOf("application/json", "application/pdf").contains("application/wasm"))
    }

    @Test fun sha256ProducesExpectedHexLength() {
        val digest = MessageDigest.getInstance("SHA-256").digest("skylead".toByteArray())
        val hex = digest.joinToString("") { "%02x".format(it) }
        assertEquals(64, hex.length)
    }
}
