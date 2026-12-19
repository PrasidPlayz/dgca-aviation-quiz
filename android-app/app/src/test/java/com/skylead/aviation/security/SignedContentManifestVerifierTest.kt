package com.skylead.aviation.security

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test
import java.nio.charset.StandardCharsets
import java.security.KeyPairGenerator
import java.security.Signature
import java.util.Base64

class SignedContentManifestVerifierTest {
    private val pair = KeyPairGenerator.getInstance("Ed25519").generateKeyPair()
    private val keys = mapOf("test-key-1" to pair.public.encoded)
    private val now = 1_800_000_000L

    private fun envelope(payload: ByteArray, signingKey: java.security.PrivateKey = pair.private): ByteArray {
        val signer = Signature.getInstance("Ed25519")
        signer.initSign(signingKey)
        signer.update(payload)
        val encoder = Base64.getUrlEncoder().withoutPadding()
        return JSONObject()
            .put("keyId", "test-key-1")
            .put("payload", encoder.encodeToString(payload))
            .put("signature", encoder.encodeToString(signer.sign()))
            .toString().toByteArray(StandardCharsets.UTF_8)
    }

    private fun validPayload(): ByteArray {
        val ids = listOf(
            "cpl-general-navigation-question-bank",
            "cpl-aviation-meteorology-question-bank",
            "cpl-technical-general-question-bank",
            "atpl-air-navigation-question-bank",
            "atpl-aviation-meteorology-question-bank",
            "atpl-air-regulations-question-bank",
            "atpl-radio-aids-and-instruments-question-bank",
            "atpl-aircraft-and-engines-question-bank",
            "atpl-technical-performance-question-bank",
            "atpl-rtr-a-question-bank",
            "atpl-specific-a320",
            "atpl-specific-b737",
            "atpl-specific-atr72"
        )
        val assets = org.json.JSONArray()
        ids.forEach { id ->
            assets.put(
                JSONObject()
                    .put("id", id)
                    .put("version", 2)
                    .put("sizeBytes", 2048)
                    .put("sha256", "a".repeat(64))
                    .put("mimeType", "application/json")
            )
        }
        return JSONObject()
            .put("schemaVersion", 1)
            .put("contentVersion", 2)
            .put("issuedAt", now - 60)
            .put("expiresAt", now + 86400)
            .put("assets", assets)
            .toString().toByteArray(StandardCharsets.UTF_8)
    }

    @Test fun acceptsValidSignedManifest() {
        val result = SignedContentManifestVerifier.verify(envelope(validPayload()), keys, now)
        assertEquals(2L, result.contentVersion)
        assertEquals(13, result.assets.size)
    }

    @Test fun rejectsUnknownSigningKey() {
        assertThrows(SecurityException::class.java) {
            SignedContentManifestVerifier.verify(envelope(validPayload()), emptyMap(), now)
        }
    }

    @Test fun rejectsTamperedPayload() {
        val signedEnvelope = JSONObject(String(envelope(validPayload()), StandardCharsets.UTF_8))
        val decodedPayload = Base64.getUrlDecoder().decode(signedEnvelope.getString("payload"))
        decodedPayload[0] = (decodedPayload[0].toInt() xor 1).toByte()
        signedEnvelope.put(
            "payload",
            Base64.getUrlEncoder().withoutPadding().encodeToString(decodedPayload)
        )
        assertThrows(SecurityException::class.java) {
            SignedContentManifestVerifier.verify(
                signedEnvelope.toString().toByteArray(StandardCharsets.UTF_8), keys, now
            )
        }
    }

    @Test fun rejectsExpiredManifestEvenWithValidSignature() {
        val expired = JSONObject(String(validPayload(), StandardCharsets.UTF_8))
            .put("expiresAt", now - 1).toString().toByteArray(StandardCharsets.UTF_8)
        assertThrows(IllegalArgumentException::class.java) {
            SignedContentManifestVerifier.verify(envelope(expired), keys, now)
        }
    }

    @Test fun rejectsUnknownQuestionBankIds() {
        val invalid = JSONObject(String(validPayload(), StandardCharsets.UTF_8))
        val asset = invalid.getJSONArray("assets").getJSONObject(0)
        asset.put("id", "unapproved-bank")
        assertThrows(IllegalArgumentException::class.java) {
            SignedContentManifestVerifier.verify(envelope(invalid.toString().toByteArray()), keys, now)
        }
    }
}
