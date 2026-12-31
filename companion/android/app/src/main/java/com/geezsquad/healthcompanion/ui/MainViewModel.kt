package com.geezsquad.healthcompanion.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.geezsquad.healthcompanion.export.HealthExportJsonSerializer
import com.geezsquad.healthcompanion.export.suggestedExportFileName
import com.geezsquad.healthcompanion.health.AndroidHealthConnectDataReader
import com.geezsquad.healthcompanion.health.BackgroundReadStatus
import com.geezsquad.healthcompanion.health.HealthConnectAvailability
import com.geezsquad.healthcompanion.health.HealthExportWriter
import com.geezsquad.healthcompanion.health.HealthMetricType
import com.geezsquad.healthcompanion.health.HealthReadResult
import com.geezsquad.healthcompanion.health.HealthReadSummary
import com.geezsquad.healthcompanion.sync.HealthSyncClient
import com.geezsquad.healthcompanion.sync.HealthSyncScheduler
import com.geezsquad.healthcompanion.sync.HealthSyncStore
import com.geezsquad.healthcompanion.sync.HealthSyncWorker
import com.geezsquad.healthcompanion.sync.PairOutcome
import com.geezsquad.healthcompanion.sync.PairingParseResult
import com.geezsquad.healthcompanion.sync.SyncOutcome
import com.geezsquad.healthcompanion.sync.SyncPersistedState
import com.geezsquad.healthcompanion.sync.endpointDestinationLabel
import com.geezsquad.healthcompanion.sync.parsePairingInput
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class MainUiState(
    val isCheckingStatus: Boolean = true,
    val isReading: Boolean = false,
    val isSaving: Boolean = false,
    val isPairing: Boolean = false,
    val isSyncing: Boolean = false,
    val availability: HealthConnectAvailability = HealthConnectAvailability.Unavailable,
    val grantedMetrics: Set<HealthMetricType> = emptySet(),
    val backgroundReadStatus: BackgroundReadStatus = BackgroundReadStatus.Unavailable,
    val hasBackgroundPermission: Boolean = false,
    val syncState: SyncPersistedState = SyncPersistedState(),
    val pairingInput: String = "",
    val syncConsentChecked: Boolean = false,
    val syncNotice: String? = null,
    val syncError: String? = null,
    val summary: HealthReadSummary? = null,
    val statusNotice: String? = null,
    val statusError: String? = null,
    val errorMessage: String? = null,
) {
    val allPermissionsGranted: Boolean
        get() = grantedMetrics.size == HealthMetricType.entries.size

    val hasAnyPermissionGranted: Boolean
        get() = grantedMetrics.isNotEmpty()

    val canScheduleBackgroundSync: Boolean
        get() = syncState.isPaired &&
            syncState.autoSyncEnabled &&
            availability == HealthConnectAvailability.Available &&
            hasAnyPermissionGranted &&
            backgroundReadStatus == BackgroundReadStatus.Available &&
            hasBackgroundPermission

    val suggestedFileName: String
        get() = suggestedExportFileName(summary?.windowEnd ?: LocalDate.now())

    val pendingPairingDestination: String?
        get() = (parsePairingInput(pairingInput) as? PairingParseResult.Valid)
            ?.credentials
            ?.let { endpointDestinationLabel(it.endpoint) }
}

class MainViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val reader = AndroidHealthConnectDataReader(application.applicationContext)
    private val syncStore = HealthSyncStore(application.applicationContext)
    private val _uiState = MutableStateFlow(MainUiState())
    val uiState: StateFlow<MainUiState> = _uiState.asStateFlow()
    private var activeSyncJob: Job? = null

    /**
     * Checks availability, granted permissions, and persisted sync state.
     * Never shows a permission dialog. Triggers automatic sync on open/resume only when
     * the user explicitly paired, consented, and left auto-sync enabled.
     */
    fun refreshStatus() {
        viewModelScope.launch {
            _uiState.update { it.copy(isCheckingStatus = true) }
            val (snapshot, persistedSync) = withContext(Dispatchers.IO) {
                reader.loadSnapshot() to syncStore.loadState()
            }
            val shouldScheduleBackground =
                persistedSync.isPaired &&
                    persistedSync.autoSyncEnabled &&
                    snapshot.availability == HealthConnectAvailability.Available &&
                    snapshot.grantedMetrics.isNotEmpty() &&
                    snapshot.backgroundReadStatus == BackgroundReadStatus.Available &&
                    snapshot.hasBackgroundPermission

            if (shouldScheduleBackground) {
                HealthSyncScheduler.schedulePeriodic(getApplication())
            } else {
                HealthSyncScheduler.cancelPeriodic(getApplication())
            }

            _uiState.update { current ->
                val hasFreshPermissions = snapshot.statusError == null
                val nextGranted =
                    if (hasFreshPermissions) snapshot.grantedMetrics else current.grantedMetrics
                val permissionsChanged =
                    hasFreshPermissions &&
                        current.summary != null &&
                        current.summary.grantedMetrics != nextGranted
                current.copy(
                    isCheckingStatus = false,
                    availability = snapshot.availability,
                    grantedMetrics = nextGranted,
                    backgroundReadStatus = snapshot.backgroundReadStatus,
                    hasBackgroundPermission = snapshot.hasBackgroundPermission,
                    syncState = persistedSync,
                    summary = if (permissionsChanged) null else current.summary,
                    statusNotice =
                        if (permissionsChanged) {
                            "Health Connect permissions changed. Tap Read last 7 days to refresh."
                        } else {
                            current.statusNotice
                        },
                    errorMessage = current.errorMessage,
                    statusError = snapshot.statusError,
                )
            }

            val nowMs = System.currentTimeMillis()
            val lastAttemptMs = persistedSync.lastAttemptEpochMs
            val isDebounced = lastAttemptMs != null && (nowMs - lastAttemptMs) < RESUME_SYNC_DEBOUNCE_MS
            if (persistedSync.isPaired &&
                persistedSync.autoSyncEnabled &&
                snapshot.availability == HealthConnectAvailability.Available &&
                snapshot.grantedMetrics.isNotEmpty() &&
                !isDebounced
            ) {
                syncNow(isAutoResume = true)
            }
        }
    }

    /**
     * Handles the callback from the user-triggered Health Connect permission prompt.
     * Reads the last 7 days immediately only after the user grants at least one permission.
     */
    fun onPermissionsResult(grantedPermissions: Set<String>) {
        val grantedMetrics = AndroidHealthConnectDataReader.grantedMetricsFrom(grantedPermissions)
        _uiState.update { current ->
            val summaryStillValid =
                current.summary == null || current.summary.grantedMetrics == grantedMetrics
            current.copy(
                grantedMetrics = grantedMetrics,
                summary = if (summaryStillValid) current.summary else null,
                errorMessage = null,
                statusNotice =
                    if (grantedMetrics.isEmpty()) {
                        "No permissions were granted. If the prompt stops appearing, open Health Connect settings."
                    } else if (grantedMetrics.size < HealthMetricType.entries.size) {
                        "Partial access granted. Unselected metrics will be omitted from the JSON export."
                    } else {
                        null
                    },
            )
        }
        if (grantedMetrics.isNotEmpty()) {
            readLast7Days()
        }
    }

    fun onBackgroundPermissionResult(granted: Boolean) {
        _uiState.update {
            it.copy(
                syncNotice =
                    if (granted) {
                        "Background sync permission granted."
                    } else {
                        "Background read permission not granted. Automatic sync will run when you open the app."
                    },
                syncError = null,
            )
        }
        refreshStatus()
    }

    fun readLast7Days() {
        if (_uiState.value.isReading || _uiState.value.isSaving || _uiState.value.isSyncing) return
        viewModelScope.launch {
            _uiState.update { it.copy(isReading = true, errorMessage = null, statusNotice = null) }
            val result = withContext(Dispatchers.IO) { reader.readLast7Days() }
            when (result) {
                is HealthReadResult.Success -> {
                    _uiState.update {
                        it.copy(
                            isReading = false,
                            availability = HealthConnectAvailability.Available,
                            grantedMetrics = result.summary.grantedMetrics,
                            summary = result.summary,
                            statusError = null,
                            statusNotice =
                                if (result.summary.payload.days.isEmpty()) {
                                    "No recorded data found for the last 7 days. The Geez Squad web importer requires at least 1 day with data, so Save JSON file is disabled."
                                } else {
                                    "Loaded ${result.summary.payload.days.size} day(s) with recorded data."
                                },
                        )
                    }
                }
                is HealthReadResult.Unavailable -> {
                    _uiState.update {
                        it.copy(
                            isReading = false,
                            availability = result.availability,
                            summary = null,
                            errorMessage = "Health Connect is not available on this device.",
                        )
                    }
                }
                HealthReadResult.NoPermissionsGranted -> {
                    _uiState.update {
                        it.copy(
                            isReading = false,
                            grantedMetrics = emptySet(),
                            summary = null,
                            statusNotice = "Grant at least one read permission to preview Health Connect data.",
                        )
                    }
                }
                is HealthReadResult.Failure -> {
                    _uiState.update {
                        it.copy(
                            isReading = false,
                            errorMessage = result.message,
                        )
                    }
                }
            }
        }
    }

    fun onPairingInputChanged(value: String) {
        _uiState.update { it.copy(pairingInput = value, syncError = null) }
    }

    fun onSyncConsentChanged(checked: Boolean) {
        _uiState.update { it.copy(syncConsentChecked = checked, syncError = null) }
    }

    fun pairAndEnableSync() {
        val current = _uiState.value
        if (current.isPairing || current.isSyncing) return
        if (!current.syncConsentChecked) {
            _uiState.update {
                it.copy(syncError = "Confirm consent before connecting automatic sync.")
            }
            return
        }

        val parsed = parsePairingInput(current.pairingInput)
        if (parsed is PairingParseResult.Invalid) {
            _uiState.update { it.copy(syncError = parsed.message, syncNotice = null) }
            return
        }
        val credentials = (parsed as PairingParseResult.Valid).credentials

        viewModelScope.launch {
            _uiState.update { it.copy(isPairing = true, syncError = null, syncNotice = null) }
            val outcome = withContext(Dispatchers.IO) {
                HealthSyncClient.pair(credentials.endpoint, credentials.code)
            }
            when (outcome) {
                is PairOutcome.Success -> {
                    val savedState = withContext(Dispatchers.IO) {
                        val saved = syncStore.savePairing(
                            endpoint = credentials.endpoint,
                            token = outcome.token,
                            autoSyncEnabled = true,
                        )
                        if (saved) syncStore.loadState() else null
                    }
                    if (savedState == null) {
                        _uiState.update {
                            it.copy(
                                isPairing = false,
                                syncError = "Could not securely store the sync token on this device.",
                            )
                        }
                        return@launch
                    }

                    val latestState = _uiState.value
                    if (latestState.availability == HealthConnectAvailability.Available &&
                        latestState.hasAnyPermissionGranted &&
                        latestState.backgroundReadStatus == BackgroundReadStatus.Available &&
                        latestState.hasBackgroundPermission
                    ) {
                        HealthSyncScheduler.schedulePeriodic(getApplication())
                    }

                    _uiState.update {
                        it.copy(
                            isPairing = false,
                            pairingInput = "",
                            syncConsentChecked = false,
                            syncState = savedState,
                            syncNotice = "Connected to ${endpointDestinationLabel(credentials.endpoint) ?: credentials.host}.",
                            syncError = null,
                        )
                    }

                    if (latestState.availability == HealthConnectAvailability.Available &&
                        latestState.hasAnyPermissionGranted
                    ) {
                        syncNow(isAutoResume = false)
                    }
                }
                PairOutcome.RedirectBlocked -> {
                    _uiState.update {
                        it.copy(
                            isPairing = false,
                            syncError = "Pairing blocked: server attempted a redirect.",
                        )
                    }
                }
                is PairOutcome.HttpError -> {
                    _uiState.update {
                        it.copy(
                            isPairing = false,
                            syncError = "Pairing failed (HTTP ${outcome.statusCode}). Generate a fresh link and try again.",
                        )
                    }
                }
                is PairOutcome.InvalidResponse -> {
                    _uiState.update {
                        it.copy(
                            isPairing = false,
                            syncError = outcome.message,
                        )
                    }
                }
                is PairOutcome.NetworkError -> {
                    _uiState.update {
                        it.copy(
                            isPairing = false,
                            syncError = outcome.message,
                        )
                    }
                }
            }
        }
    }

    fun setAutoSyncEnabled(enabled: Boolean) {
        viewModelScope.launch {
            val updated = withContext(Dispatchers.IO) {
                syncStore.setAutoSyncEnabled(enabled)
                syncStore.loadState()
            }
            val current = _uiState.value
            if (enabled &&
                updated.isPaired &&
                current.availability == HealthConnectAvailability.Available &&
                current.hasAnyPermissionGranted &&
                current.backgroundReadStatus == BackgroundReadStatus.Available &&
                current.hasBackgroundPermission
            ) {
                HealthSyncScheduler.schedulePeriodic(getApplication())
            } else {
                HealthSyncScheduler.cancelPeriodic(getApplication())
            }
            _uiState.update {
                it.copy(
                    syncState = updated,
                    syncNotice =
                        if (enabled) {
                            "Automatic sync enabled."
                        } else {
                            "Automatic sync paused. Manual JSON export remains available."
                        },
                    syncError = null,
                )
            }
        }
    }

    fun disableAndDisconnect() {
        activeSyncJob?.cancel()
        activeSyncJob = null
        HealthSyncScheduler.cancelPeriodic(getApplication())
        _uiState.update {
            it.copy(
                isSyncing = false,
                syncState = SyncPersistedState(),
                pairingInput = "",
                syncConsentChecked = false,
                syncError = null,
                syncNotice = "Automatic sync disabled and token forgotten.",
            )
        }
        viewModelScope.launch {
            withContext(Dispatchers.IO) { syncStore.clearAll() }
            _uiState.update { current ->
                if (current.syncState.isPaired) {
                    current
                } else {
                    current.copy(
                        isSyncing = false,
                        syncState = SyncPersistedState(),
                        pairingInput = "",
                        syncConsentChecked = false,
                        syncError = null,
                        syncNotice = "Automatic sync disabled and token forgotten.",
                    )
                }
            }
        }
    }

    fun syncNow(isAutoResume: Boolean = false) {
        val current = _uiState.value
        if (current.isSyncing || current.isPairing || current.isReading || current.isSaving) return
        if (activeSyncJob?.isActive == true) return

        val requireEnabled = isAutoResume
        val job = viewModelScope.launch(start = CoroutineStart.LAZY) {
            try {
                val credentials = withContext(Dispatchers.IO) {
                    if (requireEnabled) {
                        syncStore.loadCredentialsIfEnabled()
                    } else {
                        syncStore.loadCredentialsForManualSync()
                    }
                } ?: return@launch

                val nowMs = System.currentTimeMillis()
                _uiState.update {
                    it.copy(
                        isSyncing = true,
                        syncError = null,
                        syncNotice = if (isAutoResume) it.syncNotice else null,
                    )
                }
                val attemptRecorded = withContext(Dispatchers.IO) {
                    if (!isActive) return@withContext false
                    syncStore.recordAttemptIfCurrent(
                        expected = credentials,
                        requireEnabled = requireEnabled,
                        epochMs = nowMs,
                    )
                }
                if (!attemptRecorded) return@launch

                val readResult = withContext(Dispatchers.IO) { reader.readLast7Days() }
                if (!isActive) return@launch

                when (readResult) {
                    is HealthReadResult.Success -> {
                        if (readResult.summary.payload.days.isEmpty()) {
                            val message = "No recorded data in the last 7 days to sync."
                            val updatedState = withContext(Dispatchers.IO) {
                                val recorded = syncStore.recordSyncResultIfCurrent(
                                    expected = credentials,
                                    requireEnabled = requireEnabled,
                                    epochMs = nowMs,
                                    succeeded = true,
                                    message = message,
                                )
                                if (recorded && isActive) syncStore.loadState() else null
                            } ?: return@launch
                            _uiState.update {
                                it.copy(
                                    isSyncing = false,
                                    summary = readResult.summary,
                                    syncState = updatedState,
                                    syncNotice = message,
                                    syncError = null,
                                )
                            }
                            return@launch
                        }

                        val compactJson = HealthExportJsonSerializer.encode(
                            readResult.summary.payload,
                            pretty = false,
                        )
                        val uploadOutcome = withContext(Dispatchers.IO) {
                            if (!isActive ||
                                !syncStore.hasCurrentCredentials(
                                    expected = credentials,
                                    requireEnabled = requireEnabled,
                                )
                            ) {
                                return@withContext null
                            }
                            HealthSyncClient.upload(credentials.endpoint, credentials.token, compactJson)
                        } ?: return@launch

                        if (!isActive) return@launch

                        when (uploadOutcome) {
                            SyncOutcome.Success -> {
                                val message = "Synced ${readResult.summary.payload.days.size} day(s) of daily totals."
                                val updatedState = withContext(Dispatchers.IO) {
                                    val recorded = syncStore.recordSyncResultIfCurrent(
                                        expected = credentials,
                                        requireEnabled = requireEnabled,
                                        epochMs = nowMs,
                                        succeeded = true,
                                        message = message,
                                    )
                                    if (recorded && isActive) syncStore.loadState() else null
                                } ?: return@launch
                                _uiState.update {
                                    it.copy(
                                        isSyncing = false,
                                        availability = HealthConnectAvailability.Available,
                                        grantedMetrics = readResult.summary.grantedMetrics,
                                        summary = readResult.summary,
                                        syncState = updatedState,
                                        syncNotice = message,
                                        syncError = null,
                                    )
                                }
                            }
                            SyncOutcome.Unauthorized -> {
                                val updatedState = withContext(Dispatchers.IO) {
                                    val cleared = syncStore.forgetTokenAndDisableIfCurrent(
                                        expected = credentials,
                                        requireEnabled = requireEnabled,
                                        statusMessage = HealthSyncWorker.TOKEN_REJECTED_MESSAGE,
                                    )
                                    if (cleared && isActive) syncStore.loadState() else null
                                } ?: return@launch
                                HealthSyncScheduler.cancelPeriodic(getApplication())
                                _uiState.update {
                                    it.copy(
                                        isSyncing = false,
                                        syncState = updatedState,
                                        syncConsentChecked = false,
                                        syncNotice = null,
                                        syncError = HealthSyncWorker.TOKEN_REJECTED_MESSAGE,
                                    )
                                }
                            }
                            SyncOutcome.RedirectBlocked -> {
                                val message = "Sync blocked: server attempted a redirect."
                                val updatedState = withContext(Dispatchers.IO) {
                                    val recorded = syncStore.recordSyncResultIfCurrent(
                                        expected = credentials,
                                        requireEnabled = requireEnabled,
                                        epochMs = nowMs,
                                        succeeded = false,
                                        message = message,
                                    )
                                    if (recorded && isActive) syncStore.loadState() else null
                                } ?: return@launch
                                _uiState.update {
                                    it.copy(
                                        isSyncing = false,
                                        syncState = updatedState,
                                        syncError = message,
                                    )
                                }
                            }
                            is SyncOutcome.HttpError -> {
                                val message = "Sync failed (HTTP ${uploadOutcome.statusCode})."
                                val updatedState = withContext(Dispatchers.IO) {
                                    val recorded = syncStore.recordSyncResultIfCurrent(
                                        expected = credentials,
                                        requireEnabled = requireEnabled,
                                        epochMs = nowMs,
                                        succeeded = false,
                                        message = message,
                                    )
                                    if (recorded && isActive) syncStore.loadState() else null
                                } ?: return@launch
                                _uiState.update {
                                    it.copy(
                                        isSyncing = false,
                                        syncState = updatedState,
                                        syncError = message,
                                    )
                                }
                            }
                            is SyncOutcome.NetworkError -> {
                                val updatedState = withContext(Dispatchers.IO) {
                                    val recorded = syncStore.recordSyncResultIfCurrent(
                                        expected = credentials,
                                        requireEnabled = requireEnabled,
                                        epochMs = nowMs,
                                        succeeded = false,
                                        message = uploadOutcome.message,
                                    )
                                    if (recorded && isActive) syncStore.loadState() else null
                                } ?: return@launch
                                _uiState.update {
                                    it.copy(
                                        isSyncing = false,
                                        syncState = updatedState,
                                        syncError = uploadOutcome.message,
                                    )
                                }
                            }
                        }
                    }
                    HealthReadResult.NoPermissionsGranted -> {
                        val message = "Grant at least one Health Connect permission before syncing."
                        val updatedState = withContext(Dispatchers.IO) {
                            val recorded = syncStore.recordSyncResultIfCurrent(
                                expected = credentials,
                                requireEnabled = requireEnabled,
                                epochMs = nowMs,
                                succeeded = false,
                                message = message,
                            )
                            if (recorded && isActive) syncStore.loadState() else null
                        } ?: return@launch
                        _uiState.update {
                            it.copy(
                                isSyncing = false,
                                grantedMetrics = emptySet(),
                                syncState = updatedState,
                                syncError = message,
                            )
                        }
                    }
                    is HealthReadResult.Unavailable -> {
                        val stillCurrent = withContext(Dispatchers.IO) {
                            syncStore.hasCurrentCredentials(
                                expected = credentials,
                                requireEnabled = requireEnabled,
                            )
                        }
                        if (!stillCurrent || !isActive) return@launch
                        _uiState.update {
                            it.copy(
                                isSyncing = false,
                                availability = readResult.availability,
                                syncError = "Health Connect is not available on this device.",
                            )
                        }
                    }
                    is HealthReadResult.Failure -> {
                        val updatedState = withContext(Dispatchers.IO) {
                            val recorded = syncStore.recordSyncResultIfCurrent(
                                expected = credentials,
                                requireEnabled = requireEnabled,
                                epochMs = nowMs,
                                succeeded = false,
                                message = readResult.message,
                            )
                            if (recorded && isActive) syncStore.loadState() else null
                        } ?: return@launch
                        _uiState.update {
                            it.copy(
                                isSyncing = false,
                                syncState = updatedState,
                                syncError = readResult.message,
                            )
                        }
                    }
                }
            } finally {
                if (activeSyncJob === coroutineContext[Job]) {
                    activeSyncJob = null
                    _uiState.update { it.copy(isSyncing = false) }
                }
            }
        }
        activeSyncJob = job
        job.start()
    }

    fun onDocumentDestinationSelected(destinationUri: Uri?) {
        if (destinationUri == null) {
            _uiState.update { it.copy(statusNotice = "Save cancelled.", errorMessage = null) }
            return
        }
        val json = _uiState.value.summary?.json
        if (json == null) {
            _uiState.update {
                it.copy(errorMessage = "Read Health Connect data before saving a JSON file.")
            }
            return
        }
        if (_uiState.value.isSaving) return

        viewModelScope.launch {
            _uiState.update { it.copy(isSaving = true, errorMessage = null, statusNotice = null) }
            try {
                withContext(Dispatchers.IO) {
                    HealthExportWriter.writeJson(getApplication(), destinationUri, json)
                }
                _uiState.update {
                    it.copy(
                        isSaving = false,
                        statusNotice = "Saved JSON file via the system document picker.",
                    )
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: IOException) {
                _uiState.update {
                    it.copy(
                        isSaving = false,
                        errorMessage = "Could not write the JSON file to the chosen location.",
                    )
                }
            } catch (_: SecurityException) {
                _uiState.update {
                    it.copy(
                        isSaving = false,
                        errorMessage = "Permission to write to the chosen document was denied.",
                    )
                }
            }
        }
    }

    fun clearPreview() {
        _uiState.update {
            it.copy(
                summary = null,
                statusNotice = "Preview cleared from memory.",
                errorMessage = null,
            )
        }
    }

    fun reportError(message: String) {
        _uiState.update { it.copy(errorMessage = message, statusNotice = null) }
    }

    companion object {
        private const val RESUME_SYNC_DEBOUNCE_MS: Long = 60_000L
    }
}
