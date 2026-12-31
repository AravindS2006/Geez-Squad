package com.geezsquad.healthcompanion.sync

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HealthSyncContractTest {
    @Test
    fun parsePairingInputSplitsAtHashAndPreservesExactEndpoint() {
        val raw = "https://geez.example.com/api/health-sync#pair-code_123"
        val result = parsePairingInput(raw)
        assertTrue(result is PairingParseResult.Valid)
        val creds = (result as PairingParseResult.Valid).credentials
        assertEquals("https://geez.example.com/api/health-sync", creds.endpoint)
        assertEquals("geez.example.com", creds.host)
        assertEquals("pair-code_123", creds.code)
    }

    @Test
    fun parsePairingInputTrimsOuterWhitespaceAndSupportsPortWithExactPath() {
        val raw = "  https://localhost:8443/api/health-sync#tok.abc-99 \n"
        val result = parsePairingInput(raw)
        assertTrue(result is PairingParseResult.Valid)
        val creds = (result as PairingParseResult.Valid).credentials
        assertEquals("https://localhost:8443/api/health-sync", creds.endpoint)
        assertEquals("localhost", creds.host)
        assertEquals("tok.abc-99", creds.code)
        assertEquals("localhost:8443", endpointHostLabel(creds.endpoint))
        assertEquals("https://localhost:8443/api/health-sync", endpointDestinationLabel(creds.endpoint))
    }

    @Test
    fun parsePairingInputRejectsMalformedInputsAndMultipleHashes() {
        assertTrue(parsePairingInput("") is PairingParseResult.Invalid)
        assertTrue(parsePairingInput("https://geez.example.com/api/health-sync") is PairingParseResult.Invalid)
        assertTrue(parsePairingInput("https://geez.example.com/api/health-sync#") is PairingParseResult.Invalid)
        assertTrue(parsePairingInput("https://geez.example.com/api/health-sync#a#b") is PairingParseResult.Invalid)
        assertTrue(parsePairingInput("https://geez.example.com/api/health-sync#bad code") is PairingParseResult.Invalid)
        assertTrue(parsePairingInput("https://geez.example.com/api/health-sync#bad\ncode") is PairingParseResult.Invalid)
        assertTrue(parsePairingInput("https://geez.example.com/studio/api/health-sync#pair-code") is PairingParseResult.Invalid)
        assertTrue(parsePairingInput("https://geez.example.com/api%2Fhealth-sync#pair-code") is PairingParseResult.Invalid)
    }

    @Test
    fun validateHttpsEndpointRejectsInsecureOrUnexpectedUrls() {
        assertTrue(validateHttpsEndpoint("http://geez.example.com/api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("ftp://geez.example.com/api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://user:pass@geez.example.com/api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health-sync?next=https://evil.test") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health-sync?") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health-sync#frag") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health-sync#") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/other") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health-sync/") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/studio/api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com//api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/a/../api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/./api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/%61pi/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api%2Fhealth-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api%2fhealth-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health%2dsync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/API/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health-sync;v=1") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https:///api/health-sync") is EndpointValidationResult.Invalid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com/api/health-sync") is EndpointValidationResult.Valid)
        assertTrue(validateHttpsEndpoint("https://geez.example.com:443/api/health-sync") is EndpointValidationResult.Valid)
    }

    @Test
    fun endpointDestinationLabelFormatsValidatedEndpointsOnly() {
        assertEquals(
            "https://geez.example.com/api/health-sync",
            endpointDestinationLabel("https://geez.example.com/api/health-sync"),
        )
        assertEquals(
            "https://geez.example.com/api/health-sync",
            endpointDestinationLabel("https://geez.example.com:443/api/health-sync"),
        )
        assertEquals(
            "https://localhost:8443/api/health-sync",
            endpointDestinationLabel("https://localhost:8443/api/health-sync"),
        )
        assertNull(endpointDestinationLabel("https://geez.example.com/studio/api/health-sync"))
        assertNull(endpointDestinationLabel("https://geez.example.com/api%2Fhealth-sync"))
        assertNull(endpointDestinationLabel("http://geez.example.com/api/health-sync"))
        assertNull(endpointDestinationLabel(null))
        assertNull(endpointDestinationLabel("   "))
    }

    @Test
    fun credentialsMatchAndShouldApplySyncActionGuardDisconnectAndRepairs() {
        val endpoint = "https://geez.example.com/api/health-sync"
        val token = "tok-current-1"
        assertTrue(credentialsMatch(endpoint, token, endpoint, token))
        assertFalse(credentialsMatch(endpoint, token, null, token))
        assertFalse(credentialsMatch(endpoint, token, endpoint, null))
        assertFalse(credentialsMatch(endpoint, token, "https://other.example.com/api/health-sync", token))
        assertFalse(credentialsMatch(endpoint, token, endpoint, "tok-replaced"))
        assertFalse(credentialsMatch(endpoint, token, endpoint, "tok-short"))

        assertTrue(
            shouldApplySyncAction(
                expectedEndpoint = endpoint,
                expectedToken = token,
                currentEndpoint = endpoint,
                currentToken = token,
                autoSyncEnabled = true,
                consentAccepted = true,
                requireEnabled = true,
            ),
        )
        assertFalse(
            shouldApplySyncAction(
                expectedEndpoint = endpoint,
                expectedToken = token,
                currentEndpoint = endpoint,
                currentToken = token,
                autoSyncEnabled = false,
                consentAccepted = true,
                requireEnabled = true,
            ),
        )
        assertFalse(
            shouldApplySyncAction(
                expectedEndpoint = endpoint,
                expectedToken = token,
                currentEndpoint = endpoint,
                currentToken = token,
                autoSyncEnabled = true,
                consentAccepted = false,
                requireEnabled = true,
            ),
        )
        assertTrue(
            shouldApplySyncAction(
                expectedEndpoint = endpoint,
                expectedToken = token,
                currentEndpoint = endpoint,
                currentToken = token,
                autoSyncEnabled = false,
                consentAccepted = false,
                requireEnabled = false,
            ),
        )
        assertFalse(
            shouldApplySyncAction(
                expectedEndpoint = endpoint,
                expectedToken = token,
                currentEndpoint = null,
                currentToken = null,
                autoSyncEnabled = false,
                consentAccepted = false,
                requireEnabled = false,
            ),
        )
        assertFalse(
            shouldApplySyncAction(
                expectedEndpoint = endpoint,
                expectedToken = token,
                currentEndpoint = endpoint,
                currentToken = "tok-new-pair",
                autoSyncEnabled = true,
                consentAccepted = true,
                requireEnabled = false,
            ),
        )
    }

    @Test
    fun isValidBearerSecretRejectsControlWhitespaceAndEmpty() {
        assertFalse(isValidBearerSecret(""))
        assertFalse(isValidBearerSecret("has space"))
        assertFalse(isValidBearerSecret("line\r\nHeader: x"))
        assertFalse(isValidBearerSecret("a".repeat(MAX_SECRET_LENGTH + 1)))
        assertTrue(isValidBearerSecret("eyJhbGciOiJIUzI1NiJ9.payload_123-abc"))
    }

    @Test
    fun extractTokenFromPairResponseParsesStrictJsonObjects() {
        assertEquals(
            "secret-token.123",
            extractTokenFromPairResponse("""{"token":"secret-token.123"}"""),
        )
        assertEquals(
            "tok_after_nested",
            extractTokenFromPairResponse(
                """{ "ok": true, "meta": { "nested": "}" }, "items": [1, -2.5e3, false, null], "token" : "tok_after_nested" }""",
            ),
        )
        assertEquals(
            "abc123",
            extractTokenFromPairResponse("""{"token":"abc\u0031\u0032\u0033"}"""),
        )
    }

    @Test
    fun extractTokenFromPairResponseRejectsInvalidOrUnsafeResponses() {
        assertNull(extractTokenFromPairResponse("""{}"""))
        assertNull(extractTokenFromPairResponse("""{"token":null}"""))
        assertNull(extractTokenFromPairResponse("""{"token":12345}"""))
        assertNull(extractTokenFromPairResponse("""{"token":""}"""))
        assertNull(extractTokenFromPairResponse("""{"token":"bad token"}"""))
        assertNull(extractTokenFromPairResponse("""{"token":"bad\ntoken"}"""))
        assertNull(extractTokenFromPairResponse("""{"token":"a","token":"b"}"""))
        assertNull(extractTokenFromPairResponse("""{"token":"abc"} trailing"""))
        assertNull(extractTokenFromPairResponse("""["token"]"""))
        assertNull(extractTokenFromPairResponse("""not json"""))
    }

    @Test
    fun pairRequestBodyMatchesContract() {
        assertEquals("""{"action":"pair"}""", PAIR_REQUEST_BODY)
    }
}
