package com.geezsquad.healthcompanion.sync

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.nio.charset.StandardCharsets
import java.security.GeneralSecurityException
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Non-secret view of persisted sync settings safe to expose to UI state.
 * The raw bearer token is never included here.
 */
data class SyncPersistedState(
    val isPaired: Boolean = false,
    val endpointHost: String? = null,
    val endpointDestination: String? = null,
    val autoSyncEnabled: Boolean = false,
    val consentAccepted: Boolean = false,
    val lastSyncEpochMs: Long? = null,
    val lastAttemptEpochMs: Long? = null,
    val lastSyncMessage: String? = null,
    val lastSyncIsError: Boolean = false,
)

/**
 * Internal credential bundle used only inside background/foreground sync execution.
 */
data class SyncCredentials(
    val endpoint: String,
    val token: String,
)

/**
 * Stores sync settings in MODE_PRIVATE SharedPreferences (excluded from backups by
 * allowBackup="false" and data_extraction_rules.xml) and encrypts the bearer token
 * using a non-exportable Android Keystore AES-256-GCM key.
 */
class HealthSyncStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun loadState(): SyncPersistedState = synchronized(STORE_LOCK) {
        val rawEndpoint = prefs.getString(KEY_ENDPOINT, null)
        val endpointValid =
            rawEndpoint != null && validateHttpsEndpoint(rawEndpoint) is EndpointValidationResult.Valid
        val hasToken = loadDecryptedToken() != null
        val isPaired = endpointValid && hasToken

        // Fail closed if endpoint or encrypted token is missing/unreadable.
        if (!isPaired && (rawEndpoint != null || prefs.contains(KEY_ENCRYPTED_TOKEN))) {
            if (!hasToken && prefs.contains(KEY_ENCRYPTED_TOKEN)) {
                prefs.edit()
                    .remove(KEY_ENCRYPTED_TOKEN)
                    .putBoolean(KEY_AUTO_SYNC_ENABLED, false)
                    .commit()
            }
        }

        SyncPersistedState(
            isPaired = isPaired,
            endpointHost = if (isPaired) endpointHostLabel(rawEndpoint) else null,
            endpointDestination = if (isPaired) endpointDestinationLabel(rawEndpoint) else null,
            autoSyncEnabled = isPaired && prefs.getBoolean(KEY_AUTO_SYNC_ENABLED, false),
            consentAccepted = isPaired && prefs.getBoolean(KEY_CONSENT_ACCEPTED, false),
            lastSyncEpochMs = prefs.getLong(KEY_LAST_SYNC_MS, -1L).takeIf { it > 0L },
            lastAttemptEpochMs = prefs.getLong(KEY_LAST_ATTEMPT_MS, -1L).takeIf { it > 0L },
            lastSyncMessage = prefs.getString(KEY_LAST_MESSAGE, null),
            lastSyncIsError = prefs.getBoolean(KEY_LAST_IS_ERROR, false),
        )
    }

    fun loadCredentialsIfEnabled(): SyncCredentials? = synchronized(STORE_LOCK) {
        if (!prefs.getBoolean(KEY_AUTO_SYNC_ENABLED, false) ||
            !prefs.getBoolean(KEY_CONSENT_ACCEPTED, false)
        ) {
            return@synchronized null
        }
        loadCredentialsForManualSyncLocked()
    }

    fun loadCredentialsForManualSync(): SyncCredentials? = synchronized(STORE_LOCK) {
        loadCredentialsForManualSyncLocked()
    }

    fun hasCurrentCredentials(
        expected: SyncCredentials,
        requireEnabled: Boolean,
    ): Boolean = synchronized(STORE_LOCK) {
        hasCurrentCredentialsLocked(expected, requireEnabled)
    }

    private fun loadCredentialsForManualSyncLocked(): SyncCredentials? {
        val endpoint = prefs.getString(KEY_ENDPOINT, null) ?: return null
        if (validateHttpsEndpoint(endpoint) !is EndpointValidationResult.Valid) return null
        val token = loadDecryptedToken() ?: return null
        return SyncCredentials(endpoint = endpoint, token = token)
    }

    private fun hasCurrentCredentialsLocked(
        expected: SyncCredentials,
        requireEnabled: Boolean,
    ): Boolean {
        val currentEndpoint = prefs.getString(KEY_ENDPOINT, null)
        val endpointValid =
            currentEndpoint != null &&
                validateHttpsEndpoint(currentEndpoint) is EndpointValidationResult.Valid
        val currentToken = if (endpointValid) loadDecryptedToken() else null
        return shouldApplySyncAction(
            expectedEndpoint = expected.endpoint,
            expectedToken = expected.token,
            currentEndpoint = if (endpointValid) currentEndpoint else null,
            currentToken = currentToken,
            autoSyncEnabled = prefs.getBoolean(KEY_AUTO_SYNC_ENABLED, false),
            consentAccepted = prefs.getBoolean(KEY_CONSENT_ACCEPTED, false),
            requireEnabled = requireEnabled,
        )
    }

    fun savePairing(endpoint: String, token: String, autoSyncEnabled: Boolean = true): Boolean {
        if (validateHttpsEndpoint(endpoint) !is EndpointValidationResult.Valid) return false
        if (!isValidBearerSecret(token)) return false
        val encrypted = encryptToken(token) ?: return false

        return synchronized(STORE_LOCK) {
            prefs.edit()
                .putString(KEY_ENDPOINT, endpoint)
                .putString(KEY_ENCRYPTED_TOKEN, encrypted)
                .putBoolean(KEY_AUTO_SYNC_ENABLED, autoSyncEnabled)
                .putBoolean(KEY_CONSENT_ACCEPTED, true)
                .remove(KEY_LAST_SYNC_MS)
                .remove(KEY_LAST_ATTEMPT_MS)
                .putString(KEY_LAST_MESSAGE, "Connected. Ready to sync daily totals.")
                .putBoolean(KEY_LAST_IS_ERROR, false)
                .commit()
        }
    }

    fun setAutoSyncEnabled(enabled: Boolean): Boolean = synchronized(STORE_LOCK) {
        prefs.edit()
            .putBoolean(KEY_AUTO_SYNC_ENABLED, enabled)
            .commit()
    }

    fun recordAttemptIfCurrent(
        expected: SyncCredentials,
        requireEnabled: Boolean,
        epochMs: Long,
    ): Boolean = synchronized(STORE_LOCK) {
        if (!hasCurrentCredentialsLocked(expected, requireEnabled)) return@synchronized false
        prefs.edit()
            .putLong(KEY_LAST_ATTEMPT_MS, epochMs)
            .commit()
    }

    fun recordSyncResultIfCurrent(
        expected: SyncCredentials,
        requireEnabled: Boolean,
        epochMs: Long,
        succeeded: Boolean,
        message: String,
    ): Boolean = synchronized(STORE_LOCK) {
        if (!hasCurrentCredentialsLocked(expected, requireEnabled)) return@synchronized false
        val editor = prefs.edit()
            .putLong(KEY_LAST_ATTEMPT_MS, epochMs)
            .putString(KEY_LAST_MESSAGE, message)
            .putBoolean(KEY_LAST_IS_ERROR, !succeeded)
        if (succeeded) {
            editor.putLong(KEY_LAST_SYNC_MS, epochMs)
        }
        editor.commit()
    }

    /**
     * Forgets the stored token and disables auto-sync (for example after HTTP 401)
     * only if the stored credentials (and enabled flag, when [requireEnabled] is true)
     * still match [expected].
     */
    fun forgetTokenAndDisableIfCurrent(
        expected: SyncCredentials,
        requireEnabled: Boolean,
        statusMessage: String,
    ): Boolean = synchronized(STORE_LOCK) {
        if (!hasCurrentCredentialsLocked(expected, requireEnabled)) return@synchronized false
        prefs.edit()
            .remove(KEY_ENCRYPTED_TOKEN)
            .remove(KEY_ENDPOINT)
            .putBoolean(KEY_AUTO_SYNC_ENABLED, false)
            .putBoolean(KEY_CONSENT_ACCEPTED, false)
            .putString(KEY_LAST_MESSAGE, statusMessage)
            .putBoolean(KEY_LAST_IS_ERROR, true)
            .commit()
    }

    /**
     * Completely disconnects sync and removes all persisted sync state and token material.
     */
    fun clearAll() {
        synchronized(STORE_LOCK) {
            prefs.edit().clear().commit()
        }
    }

    private fun encryptToken(token: String): String? =
        try {
            val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
            val iv = cipher.iv
            val ciphertext = cipher.doFinal(token.toByteArray(StandardCharsets.UTF_8))
            val ivEncoded = Base64.encodeToString(iv, Base64.NO_WRAP)
            val dataEncoded = Base64.encodeToString(ciphertext, Base64.NO_WRAP)
            "$ivEncoded:$dataEncoded"
        } catch (_: GeneralSecurityException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }

    private fun loadDecryptedToken(): String? {
        val encoded = prefs.getString(KEY_ENCRYPTED_TOKEN, null) ?: return null
        val separatorIndex = encoded.indexOf(':')
        if (separatorIndex <= 0 || separatorIndex >= encoded.lastIndex) return null
        return try {
            val iv = Base64.decode(encoded.substring(0, separatorIndex), Base64.NO_WRAP)
            val ciphertext = Base64.decode(encoded.substring(separatorIndex + 1), Base64.NO_WRAP)
            val key = getExistingKey() ?: return null
            val cipher = Cipher.getInstance(AES_GCM_TRANSFORMATION)
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(GCM_TAG_BITS, iv))
            val plaintext = cipher.doFinal(ciphertext).toString(StandardCharsets.UTF_8)
            plaintext.takeIf(::isValidBearerSecret)
        } catch (_: GeneralSecurityException) {
            null
        } catch (_: IllegalArgumentException) {
            null
        }
    }

    private fun getExistingKey(): SecretKey? {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        return keyStore.getKey(KEYSTORE_ALIAS, null) as? SecretKey
    }

    private fun getOrCreateKey(): SecretKey {
        getExistingKey()?.let { return it }
        val keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        val spec = KeyGenParameterSpec.Builder(
            KEYSTORE_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setRandomizedEncryptionRequired(true)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    companion object {
        private val STORE_LOCK: Any = Any()
        private const val PREFS_NAME: String = "geez_squad_health_sync"
        private const val ANDROID_KEYSTORE: String = "AndroidKeyStore"
        private const val KEYSTORE_ALIAS: String = "geez_squad_health_sync_token_v1"
        private const val AES_GCM_TRANSFORMATION: String = "AES/GCM/NoPadding"
        private const val GCM_TAG_BITS: Int = 128

        private const val KEY_ENDPOINT: String = "endpoint"
        private const val KEY_ENCRYPTED_TOKEN: String = "token_enc_v1"
        private const val KEY_AUTO_SYNC_ENABLED: String = "auto_sync_enabled"
        private const val KEY_CONSENT_ACCEPTED: String = "consent_accepted"
        private const val KEY_LAST_SYNC_MS: String = "last_sync_epoch_ms"
        private const val KEY_LAST_ATTEMPT_MS: String = "last_attempt_epoch_ms"
        private const val KEY_LAST_MESSAGE: String = "last_sync_message"
        private const val KEY_LAST_IS_ERROR: String = "last_sync_is_error"
    }
}
