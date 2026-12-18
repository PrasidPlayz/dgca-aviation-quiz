package com.skylead.aviation.security

import org.json.JSONArray
import org.json.JSONObject
import java.net.URI
import java.nio.charset.StandardCharsets
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters
import org.bouncycastle.crypto.signers.Ed25519Signer

/**
 * Verifies a detached Ed25519 signature before parsing or trusting manifest payload JSON.
 *
 * The application must provide an owner-controlled map of key IDs to X.509 SubjectPublicKeyInfo
 * DER bytes. An empty map intentionally fails closed until the owner provisions a public key.
 * This class does not fetch files, execute content, or mutate active content.
 */
object SignedContentManifestVerifier {
    private const val MAX_ENVELOPE_BYTES = 256 * 1024
    private const val MAX_PAYLOAD_BYTES = 128 * 1024
    private const val MAX_ASSETS = 100
    private const val MAX_JSON_BYTES = 10L * 1024 * 1024
    private const val MAX_PDF_BYTES = 25L * 1024 * 1024
    private const val RAW_REPOSITORY_PREFIX =
        "/PrasidPlayz/dgca-aviation-quiz/"

    data class ContentAsset(
        val id: String,
        val version: Long,
        val url: String,
        val sizeBytes: Long,
        val sha256: String,
        val mimeType: String
    )

    data class VerifiedManifest(
        val keyId: String,
        val contentVersion: Long,
        val issuedAtEpochSeconds: Long,
        val expiresAtEpochSeconds: Long,
        val assets: List<ContentAsset>
    )

    fun verify(
        envelopeBytes: ByteArray,
        trustedKeys: Map<String, ByteArray>,
        nowEpochSeconds: Long
    ): VerifiedManifest {
        require(envelopeBytes.isNotEmpty() && envelopeBytes.size <= MAX_ENVELOPE_BYTES) {
            "Manifest envelope size is invalid"
        }
        val envelope = JSONObject(String(envelopeBytes, StandardCharsets.UTF_8))
        requireExactKeys(envelope, setOf("keyId", "payload", "signature"))

        val keyId = envelope.getString("keyId")
        require(keyId.matches(Regex("[A-Za-z0-9._-]{1,64}"))) { "Invalid key ID" }
        val publicKeyBytes = trustedKeys[keyId]
            ?: throw SecurityException("Manifest signing key is not trusted")

        val payloadBytes = decodeBase64Url(envelope.getString("payload"), MAX_PAYLOAD_BYTES)
        val signatureBytes = decodeBase64Url(envelope.getString("signature"), 128)
        require(signatureBytes.size == 64) { "Invalid Ed25519 signature length" }

        // Android's built-in Ed25519 JCA provider exists only from API 33. Use the
        // lightweight Bouncy Castle verifier so the app's API 24+ devices are supported.
        val spkiPrefix = byteArrayOf(
            0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00
        )
        require(publicKeyBytes.size == 44 &&
            spkiPrefix.contentEquals(publicKeyBytes.copyOfRange(0, spkiPrefix.size))) {
            "Invalid Ed25519 public key encoding"
        }
        val publicKey = Ed25519PublicKeyParameters(
            publicKeyBytes.copyOfRange(spkiPrefix.size, publicKeyBytes.size), 0
        )
        val verifier = Ed25519Signer()
        verifier.init(false, publicKey)
        verifier.update(payloadBytes, 0, payloadBytes.size)
        if (!verifier.verifySignature(signatureBytes)) {
            throw SecurityException("Manifest signature verification failed")
        }

        // Parse only after signature verification succeeds.
        val payload = JSONObject(String(payloadBytes, StandardCharsets.UTF_8))
        requireExactKeys(
            payload,
            setOf("schemaVersion", "contentVersion", "issuedAt", "expiresAt", "assets")
        )
        require(payload.getInt("schemaVersion") == 1) { "Unsupported manifest schema" }
        val contentVersion = payload.getLong("contentVersion")
        val issuedAt = payload.getLong("issuedAt")
        val expiresAt = payload.getLong("expiresAt")
        require(contentVersion > 0) { "Invalid content version" }
        require(issuedAt > 0 && expiresAt > issuedAt) { "Invalid manifest validity period" }
        require(issuedAt <= nowEpochSeconds + 300) { "Manifest is not yet valid" }
        require(expiresAt > nowEpochSeconds) { "Manifest has expired" }

        val array = payload.getJSONArray("assets")
        require(array.length() in 1..MAX_ASSETS) { "Invalid asset count" }
        val seenIds = mutableSetOf<String>()
        val assets = (0 until array.length()).map { index ->
            parseAsset(array.getJSONObject(index)).also {
                require(seenIds.add(it.id)) { "Duplicate asset ID" }
            }
        }
        return VerifiedManifest(keyId, contentVersion, issuedAt, expiresAt, assets)
    }

    private fun parseAsset(json: JSONObject): ContentAsset {
        requireExactKeys(json, setOf("id", "version", "url", "sizeBytes", "sha256", "mimeType"))
        val id = json.getString("id")
        require(id.matches(Regex("[a-z0-9][a-z0-9._-]{0,63}"))) { "Invalid asset ID" }
        val version = json.getLong("version")
        require(version > 0) { "Invalid asset version" }
        val url = json.getString("url")
        validateAssetUrl(url)
        val size = json.getLong("sizeBytes")
        val mime = json.getString("mimeType")
        val maxSize = when (mime) {
            "application/json" -> MAX_JSON_BYTES
            "application/pdf" -> MAX_PDF_BYTES
            else -> throw SecurityException("Asset MIME type is not permitted")
        }
        require(size in 1..maxSize) { "Asset size is outside permitted limits" }
        val hash = json.getString("sha256")
        require(hash.matches(Regex("[a-f0-9]{64}"))) { "Invalid SHA-256 digest" }
        return ContentAsset(id, version, url, size, hash, mime)
    }

    private fun validateAssetUrl(value: String) {
        val uri = URI(value)
        require(uri.scheme == "https" && uri.host == "raw.githubusercontent.com") {
            "Asset URL origin is not permitted"
        }
        require(uri.userInfo == null && uri.port == -1 && uri.query == null && uri.fragment == null) {
            "Asset URL contains forbidden components"
        }
        val path = uri.rawPath ?: throw SecurityException("Asset URL path is missing")
        require(path.startsWith(RAW_REPOSITORY_PREFIX)) { "Asset URL is outside the SkyLead repository" }
        require(!path.contains("%") && path.split('/').none { it == "." || it == ".." }) {
            "Asset URL path traversal is not permitted"
        }
        require(path.endsWith(".json") || path.endsWith(".pdf")) {
            "Only JSON and PDF data assets are permitted"
        }
    }

    private fun decodeBase64Url(value: String, maxBytes: Int): ByteArray {
        require(value.isNotEmpty() && value.matches(Regex("[A-Za-z0-9_-]+"))) {
            "Invalid base64url value"
        }
        // Small URL-safe Base64 decoder avoids java.util.Base64's API 26 minimum.
        val alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
        val output = ByteArray((value.length * 3) / 4 + 3)
        var accumulator = 0
        var bitCount = 0
        var outputSize = 0
        for (character in value) {
            val digit = alphabet.indexOf(character)
            require(digit >= 0) { "Invalid base64url character" }
            accumulator = (accumulator shl 6) or digit
            bitCount += 6
            if (bitCount >= 8) {
                bitCount -= 8
                output[outputSize++] = (accumulator shr bitCount).toByte()
            }
        }
        if (bitCount > 0) {
            require((accumulator and ((1 shl bitCount) - 1)) == 0) { "Non-canonical base64url encoding" }
        }
        require(outputSize in 1..maxBytes) { "Decoded value size is invalid" }
        return output.copyOf(outputSize)
    }

    private fun requireExactKeys(json: JSONObject, expected: Set<String>) {
        val actual = json.keys().asSequence().toSet()
        require(actual == expected) { "Unexpected or missing manifest fields" }
    }
}
