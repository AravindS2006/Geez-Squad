package com.geezsquad.healthcompanion.sync

import java.net.URI
import java.net.URISyntaxException

const val PAIR_REQUEST_BODY: String = """{"action":"pair"}"""
const val EXPECTED_SYNC_PATH: String = "/api/health-sync"
const val MAX_SECRET_LENGTH: Int = 4096

data class PairingCredentials(
    val endpoint: String,
    val host: String,
    val code: String,
)

sealed interface PairingParseResult {
    data class Valid(val credentials: PairingCredentials) : PairingParseResult
    data class Invalid(val message: String) : PairingParseResult
}

sealed interface EndpointValidationResult {
    data class Valid(val endpoint: String, val host: String) : EndpointValidationResult
    data class Invalid(val message: String) : EndpointValidationResult
}

sealed interface PairOutcome {
    data class Success(val token: String) : PairOutcome
    data object RedirectBlocked : PairOutcome
    data class HttpError(val statusCode: Int) : PairOutcome
    data class NetworkError(val message: String) : PairOutcome
    data class InvalidResponse(val message: String) : PairOutcome
}

sealed interface SyncOutcome {
    data object Success : SyncOutcome
    data object Unauthorized : SyncOutcome
    data object RedirectBlocked : SyncOutcome
    data class HttpError(val statusCode: Int) : SyncOutcome
    data class NetworkError(val message: String) : SyncOutcome
}

/**
 * Splits a single pasted pairing string of the form `https://host/api/health-sync#CODE`
 * at `#`, validates the HTTPS endpoint and bearer code without logging either value.
 */
fun parsePairingInput(rawInput: String): PairingParseResult {
    val trimmed = rawInput.trim()
    if (trimmed.isEmpty()) {
        return PairingParseResult.Invalid("Paste the pairing link from the Geez Squad web app.")
    }

    val hashIndex = trimmed.indexOf('#')
    if (hashIndex < 0) {
        return PairingParseResult.Invalid(
            "Pairing link must include '#CODE' after the HTTPS endpoint.",
        )
    }
    if (trimmed.indexOf('#', startIndex = hashIndex + 1) >= 0) {
        return PairingParseResult.Invalid("Pairing link must contain only one '#' separator.")
    }

    val endpointPart = trimmed.substring(0, hashIndex)
    val codePart = trimmed.substring(hashIndex + 1)

    val endpointResult = validateHttpsEndpoint(endpointPart)
    if (endpointResult is EndpointValidationResult.Invalid) {
        return PairingParseResult.Invalid(endpointResult.message)
    }
    val validEndpoint = endpointResult as EndpointValidationResult.Valid

    if (!isValidBearerSecret(codePart)) {
        return PairingParseResult.Invalid(
            "Pairing code is missing or contains invalid characters.",
        )
    }

    return PairingParseResult.Valid(
        PairingCredentials(
            endpoint = validEndpoint.endpoint,
            host = validEndpoint.host,
            code = codePart,
        ),
    )
}

/**
 * Validates that [endpoint] is an exact HTTPS health-sync URL with path exactly
 * `/api/health-sync` and no userinfo, query, fragment, whitespace, prefix, or encoding variants.
 */
fun validateHttpsEndpoint(endpoint: String): EndpointValidationResult {
    if (endpoint.isEmpty()) {
        return EndpointValidationResult.Invalid("Sync endpoint URL is missing.")
    }
    if (endpoint.any { it <= ' ' || it == '\u007F' }) {
        return EndpointValidationResult.Invalid("Sync endpoint URL contains invalid characters.")
    }

    val uri = try {
        URI(endpoint)
    } catch (_: URISyntaxException) {
        return EndpointValidationResult.Invalid("Sync endpoint URL is not a valid URL.")
    }

    if (uri.isOpaque || !uri.scheme.equals("https", ignoreCase = true)) {
        return EndpointValidationResult.Invalid("Sync endpoint must use HTTPS.")
    }
    if (uri.rawUserInfo != null) {
        return EndpointValidationResult.Invalid("Sync endpoint must not include credentials.")
    }
    if (uri.rawQuery != null) {
        return EndpointValidationResult.Invalid("Sync endpoint must not include a query string.")
    }
    if (uri.rawFragment != null) {
        return EndpointValidationResult.Invalid("Sync endpoint must not include a URL fragment.")
    }
    val host = uri.host
    if (host.isNullOrBlank()) {
        return EndpointValidationResult.Invalid("Sync endpoint must include a valid host.")
    }
    if (uri.port != -1 && uri.port !in 1..65535) {
        return EndpointValidationResult.Invalid("Sync endpoint port is out of range.")
    }

    val rawPath = uri.rawPath ?: ""
    if (rawPath != EXPECTED_SYNC_PATH) {
        return EndpointValidationResult.Invalid(
            "Sync endpoint path must be exactly $EXPECTED_SYNC_PATH.",
        )
    }

    return EndpointValidationResult.Valid(endpoint = endpoint, host = host)
}

/**
 * Validates RFC 6750-safe visible ASCII bearer secrets (codes and tokens) without whitespace
 * or control characters to prevent HTTP header injection.
 */
fun isValidBearerSecret(secret: String): Boolean {
    if (secret.isEmpty() || secret.length > MAX_SECRET_LENGTH) return false
    return secret.all { ch -> ch in '!'..'~' }
}

/**
 * Extracts a safe host label from a validated HTTPS endpoint for display in the UI.
 */
fun endpointHostLabel(endpoint: String?): String? {
    if (endpoint.isNullOrBlank()) return null
    return try {
        val uri = URI(endpoint)
        val host = uri.host ?: return null
        if (uri.port != -1 && uri.port != 443) "$host:${uri.port}" else host
    } catch (_: URISyntaxException) {
        null
    }
}

/**
 * Extracts a safe destination URL label (`https://host[:port]/api/health-sync`)
 * from a validated HTTPS endpoint for display in the UI without exposing secrets.
 */
fun endpointDestinationLabel(endpoint: String?): String? {
    if (endpoint.isNullOrBlank()) return null
    if (validateHttpsEndpoint(endpoint) !is EndpointValidationResult.Valid) return null
    val hostLabel = endpointHostLabel(endpoint) ?: return null
    return "https://$hostLabel$EXPECTED_SYNC_PATH"
}

/**
 * Constant-time token comparison paired with exact endpoint matching.
 */
fun credentialsMatch(
    expectedEndpoint: String,
    expectedToken: String,
    currentEndpoint: String?,
    currentToken: String?,
): Boolean {
    if (currentEndpoint == null || currentToken == null) return false
    if (expectedEndpoint != currentEndpoint) return false
    if (expectedToken.length != currentToken.length) return false
    var diff = 0
    for (i in expectedToken.indices) {
        diff = diff or (expectedToken[i].code xor currentToken[i].code)
    }
    return diff == 0
}

/**
 * Returns true only when stored credentials still match the in-flight sync credentials
 * and (when [requireEnabled] is true) auto-sync and consent remain enabled.
 */
fun shouldApplySyncAction(
    expectedEndpoint: String,
    expectedToken: String,
    currentEndpoint: String?,
    currentToken: String?,
    autoSyncEnabled: Boolean,
    consentAccepted: Boolean,
    requireEnabled: Boolean,
): Boolean {
    if (requireEnabled && (!autoSyncEnabled || !consentAccepted)) return false
    return credentialsMatch(
        expectedEndpoint = expectedEndpoint,
        expectedToken = expectedToken,
        currentEndpoint = currentEndpoint,
        currentToken = currentToken,
    )
}

/**
 * Dependency-free strict RFC 8259 JSON extractor for top-level `"token": "<string>"`.
 * Returns null if the body is not a valid JSON object, `"token"` is absent or not a string,
 * or the token value is not a safe bearer secret.
 */
fun extractTokenFromPairResponse(jsonBody: String): String? {
    val parser = MinimalJsonTokenParser(jsonBody)
    val token = parser.parseTopLevelToken() ?: return null
    return token.takeIf(::isValidBearerSecret)
}

private class MinimalJsonTokenParser(
    private val input: String,
) {
    private var pos: Int = 0

    fun parseTopLevelToken(): String? {
        skipWhitespace()
        if (!consumeChar('{')) return null
        skipWhitespace()
        if (peekChar() == '}') {
            pos++
            skipWhitespace()
            return null
        }

        var foundToken: String? = null
        while (true) {
            skipWhitespace()
            val key = parseString() ?: return null
            skipWhitespace()
            if (!consumeChar(':')) return null
            skipWhitespace()

            if (key == "token") {
                if (foundToken != null) return null
                foundToken = parseString() ?: return null
            } else {
                if (!skipValue(depth = 0)) return null
            }

            skipWhitespace()
            when {
                consumeChar(',') -> continue
                consumeChar('}') -> {
                    skipWhitespace()
                    return if (pos == input.length) foundToken else null
                }
                else -> return null
            }
        }
    }

    private fun skipValue(depth: Int): Boolean {
        if (depth > 16) return false
        skipWhitespace()
        val ch = peekChar() ?: return false
        return when (ch) {
            '"' -> parseString() != null
            '{' -> skipObject(depth + 1)
            '[' -> skipArray(depth + 1)
            't' -> consumeLiteral("true")
            'f' -> consumeLiteral("false")
            'n' -> consumeLiteral("null")
            '-', in '0'..'9' -> skipNumber()
            else -> false
        }
    }

    private fun skipObject(depth: Int): Boolean {
        if (!consumeChar('{')) return false
        skipWhitespace()
        if (consumeChar('}')) return true
        while (true) {
            skipWhitespace()
            if (parseString() == null) return false
            skipWhitespace()
            if (!consumeChar(':')) return false
            if (!skipValue(depth)) return false
            skipWhitespace()
            when {
                consumeChar(',') -> continue
                consumeChar('}') -> return true
                else -> return false
            }
        }
    }

    private fun skipArray(depth: Int): Boolean {
        if (!consumeChar('[')) return false
        skipWhitespace()
        if (consumeChar(']')) return true
        while (true) {
            if (!skipValue(depth)) return false
            skipWhitespace()
            when {
                consumeChar(',') -> continue
                consumeChar(']') -> return true
                else -> return false
            }
        }
    }

    private fun skipNumber(): Boolean {
        if (consumeChar('-')) {
            // Optional sign
        }
        val firstDigit = peekChar() ?: return false
        when (firstDigit) {
            '0' -> pos++
            in '1'..'9' -> {
                pos++
                while (peekChar() in '0'..'9') pos++
            }
            else -> return false
        }
        if (consumeChar('.')) {
            if (peekChar() !in '0'..'9') return false
            while (peekChar() in '0'..'9') pos++
        }
        val exp = peekChar()
        if (exp == 'e' || exp == 'E') {
            pos++
            val sign = peekChar()
            if (sign == '+' || sign == '-') pos++
            if (peekChar() !in '0'..'9') return false
            while (peekChar() in '0'..'9') pos++
        }
        return true
    }

    private fun parseString(): String? {
        if (!consumeChar('"')) return null
        val sb = StringBuilder()
        while (pos < input.length) {
            val ch = input[pos++]
            when {
                ch == '"' -> return sb.toString()
                ch < ' ' -> return null
                ch == '\\' -> {
                    if (pos >= input.length) return null
                    when (val esc = input[pos++]) {
                        '"' -> sb.append('"')
                        '\\' -> sb.append('\\')
                        '/' -> sb.append('/')
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            if (pos + 4 > input.length) return null
                            val hex = input.substring(pos, pos + 4)
                            val codePoint = hex.toIntOrNull(16) ?: return null
                            sb.append(codePoint.toChar())
                            pos += 4
                        }
                        else -> return null
                    }
                }
                else -> sb.append(ch)
            }
        }
        return null
    }

    private fun consumeLiteral(literal: String): Boolean {
        if (input.regionMatches(pos, literal, 0, literal.length)) {
            pos += literal.length
            return true
        }
        return false
    }

    private fun consumeChar(expected: Char): Boolean {
        if (pos < input.length && input[pos] == expected) {
            pos++
            return true
        }
        return false
    }

    private fun peekChar(): Char? = if (pos < input.length) input[pos] else null

    private fun skipWhitespace() {
        while (pos < input.length) {
            when (input[pos]) {
                ' ', '\t', '\r', '\n' -> pos++
                else -> return
            }
        }
    }
}
