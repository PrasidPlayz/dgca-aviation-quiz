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
        val asset = JSONObject()
            .put("id", "cpl-navigation")
            .put("version", 2)
            .put("url", "https://raw.githubusercontent.com/PrasidPlayz/dgca-aviation-quiz/android-content/banks/cpl-navigation.json")
            .put("sizeBytes", 2048)
            .put("sha256", "a".repeat(64))
            .put("mimeType", "application/json")
        return JSONObject()
            .put("schemaVersion", 1)
            .put("contentVersion", 2)
            .put("issuedAt", now - 60)
            .put("expiresAt", now + 86400)
            .put("assets", org.json.JSONArray().put(asset))
            .toString().toByteArray(StandardCharsets.UTF_8)
    }

    @Test fun acceptsValidSignedManifest() {
        val result = SignedContentManifestVerifier.verify(envelope(validPayload()), keys, now)
        assertEquals(2L, result.contentVersion)
        assertEquals("cpl-navigation", result.assets.single().id)
    }

    @Test fun rejectsUnknownSigningKey() {
        assertThrows(SecurityException::class.java) {
            SignedContentManifestVerifier.verify(envelope(validPayload()), emptyMap(), now)
        }
    }

    @Test fun rejectsTamperedPayload() {
        val signed = envelope(validPayload())
        val altered = String(signed, StandardCharsets.UTF_8).replace("\"payload\":\"", "\"payload\":\"A")
        assertThrows(SecurityException::class.java) {
            SignedContentManifestVerifier.verify(altered.toByteArray(), keys, now)
        }
    }

    @Test fun rejectsExpiredManifestEvenWithValidSignature() {
        val expired = JSONObject(String(validPayload(), StandardCharsets.UTF_8))
            .put("expiresAt", now - 1).toString().toByteArray(StandardCharsets.UTF_8)
        assertThrows(IllegalArgumentException::class.java) {
            SignedContentManifestVerifier.verify(envelope(expired), keys, now)
        }
    }

    @Test fun rejectsExecutableAndOffRepositoryUrls() {
        val invalid = JSONObject(String(validPayload(), StandardCharsets.UTF_8))
        val asset = invalid.getJSONArray("assets").getJSONObject(0)
        asset.put("url", "https://evil.example/payload.json")
        assertThrows(IllegalArgumentException::class.java) {
            SignedContentManifestVerifier.verify(envelope(invalid.toString().toByteArray()), keys, now)
        }
    }
}
