package com.geezsquad.healthcompanion.sync

import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.SocketTimeoutException
import java.net.URI
import java.nio.charset.StandardCharsets
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLException

/**
 * Minimal HTTPS client for pairing and uploading daily health totals.
 *
 * Security guarantees:
 * - Strictly requires a validated HTTPS endpoint.
 * - Never follows HTTP redirects (`instanceFollowRedirects = false`) so bearer headers cannot leak.
 * - Caps response reads and enforces connect/read timeouts.
 * - Never logs URLs, pairing codes, bearer tokens, response bodies, or health data.
 */
object HealthSyncClient {
    private const val CONNECT_TIMEOUT_MS: Int = 15_000
    private const val READ_TIMEOUT_MS: Int = 20_000
    private const val MAX_RESPONSE_BYTES: Int = 64 * 1024

    fun pair(endpoint: String, code: String): PairOutcome {
        val validEndpoint = validateHttpsEndpoint(endpoint)
        if (validEndpoint is EndpointValidationResult.Invalid) {
            return PairOutcome.NetworkError(validEndpoint.message)
        }
        if (!isValidBearerSecret(code)) {
            return PairOutcome.NetworkError("Pairing code is invalid.")
        }

        val bodyBytes = PAIR_REQUEST_BODY.toByteArray(StandardCharsets.UTF_8)
        var connection: HttpsURLConnection? = null
        return try {
            connection = openPostConnection(endpoint, code, bodyBytes)
            val statusCode = connection.responseCode
            when {
                statusCode in 300..399 -> PairOutcome.RedirectBlocked
                statusCode == 200 -> {
                    val responseText = readBoundedUtf8(connection.inputStream)
                        ?: return PairOutcome.InvalidResponse("Pairing response was too large.")
                    val token = extractTokenFromPairResponse(responseText)
                        ?: return PairOutcome.InvalidResponse(
                            "Server returned an invalid pairing response.",
                        )
                    PairOutcome.Success(token)
                }
                else -> PairOutcome.HttpError(statusCode)
            }
        } catch (_: SocketTimeoutException) {
            PairOutcome.NetworkError("Pairing timed out. Check your connection and try again.")
        } catch (_: SSLException) {
            PairOutcome.NetworkError("Secure HTTPS connection failed.")
        } catch (_: IOException) {
            PairOutcome.NetworkError("Could not reach the sync server. Check your connection.")
        } finally {
            connection?.disconnect()
        }
    }

    fun upload(endpoint: String, token: String, healthFileJson: String): SyncOutcome {
        val validEndpoint = validateHttpsEndpoint(endpoint)
        if (validEndpoint is EndpointValidationResult.Invalid) {
            return SyncOutcome.NetworkError(validEndpoint.message)
        }
        if (!isValidBearerSecret(token)) {
            return SyncOutcome.Unauthorized
        }

        val bodyBytes = healthFileJson.toByteArray(StandardCharsets.UTF_8)
        var connection: HttpsURLConnection? = null
        return try {
            connection = openPostConnection(endpoint, token, bodyBytes)
            val statusCode = connection.responseCode
            when {
                statusCode == 200 -> {
                    drainSafely(connection.inputStream)
                    SyncOutcome.Success
                }
                statusCode == 401 -> SyncOutcome.Unauthorized
                statusCode in 300..399 -> SyncOutcome.RedirectBlocked
                else -> SyncOutcome.HttpError(statusCode)
            }
        } catch (_: SocketTimeoutException) {
            SyncOutcome.NetworkError("Sync timed out. Will try again later.")
        } catch (_: SSLException) {
            SyncOutcome.NetworkError("Secure HTTPS connection failed during sync.")
        } catch (_: IOException) {
            SyncOutcome.NetworkError("Could not reach the sync server during sync.")
        } finally {
            connection?.disconnect()
        }
    }

    private fun openPostConnection(
        endpoint: String,
        bearerSecret: String,
        bodyBytes: ByteArray,
    ): HttpsURLConnection {
        val rawConnection = URI.create(endpoint).toURL().openConnection()
        val connection = rawConnection as? HttpsURLConnection
            ?: throw IOException("Refusing non-HTTPS connection.")
        connection.requestMethod = "POST"
        connection.instanceFollowRedirects = false
        connection.useCaches = false
        connection.connectTimeout = CONNECT_TIMEOUT_MS
        connection.readTimeout = READ_TIMEOUT_MS
        connection.doInput = true
        connection.doOutput = true
        connection.setRequestProperty("Authorization", "Bearer $bearerSecret")
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8")
        connection.setRequestProperty("Accept", "application/json")
        connection.setFixedLengthStreamingMode(bodyBytes.size)
        connection.outputStream.use { out ->
            out.write(bodyBytes)
            out.flush()
        }
        return connection
    }

    private fun readBoundedUtf8(stream: InputStream): String? {
        stream.use { input ->
            val buffer = ByteArray(4096)
            val output = ByteArrayOutputStream()
            var total = 0
            while (true) {
                val read = input.read(buffer)
                if (read == -1) break
                total += read
                if (total > MAX_RESPONSE_BYTES) return null
                output.write(buffer, 0, read)
            }
            return output.toString(StandardCharsets.UTF_8.name())
        }
    }

    private fun drainSafely(stream: InputStream) {
        try {
            stream.use { input ->
                val buffer = ByteArray(1024)
                var total = 0
                while (total < MAX_RESPONSE_BYTES) {
                    val read = input.read(buffer)
                    if (read == -1) break
                    total += read
                }
            }
        } catch (_: IOException) {
            // Response body is not required for sync success.
        }
    }
}
