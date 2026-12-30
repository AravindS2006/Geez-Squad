package com.geezsquad.healthcompanion.ui

import android.app.Application
import android.net.Uri
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.geezsquad.healthcompanion.export.suggestedExportFileName
import com.geezsquad.healthcompanion.health.AndroidHealthConnectDataReader
import com.geezsquad.healthcompanion.health.HealthConnectAvailability
import com.geezsquad.healthcompanion.health.HealthExportWriter
import com.geezsquad.healthcompanion.health.HealthMetricType
import com.geezsquad.healthcompanion.health.HealthReadResult
import com.geezsquad.healthcompanion.health.HealthReadSummary
import java.io.IOException
import java.time.LocalDate
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

data class MainUiState(
    val isCheckingStatus: Boolean = true,
    val isReading: Boolean = false,
    val isSaving: Boolean = false,
    val availability: HealthConnectAvailability = HealthConnectAvailability.Unavailable,
    val grantedMetrics: Set<HealthMetricType> = emptySet(),
    val summary: HealthReadSummary? = null,
    val statusNotice: String? = null,
    val statusError: String? = null,
    val errorMessage: String? = null,
) {
    val allPermissionsGranted: Boolean
        get() = grantedMetrics.size == HealthMetricType.entries.size

    val hasAnyPermissionGranted: Boolean
        get() = grantedMetrics.isNotEmpty()

    val suggestedFileName: String
        get() = suggestedExportFileName(summary?.windowEnd ?: LocalDate.now())
}

class MainViewModel(
    application: Application,
) : AndroidViewModel(application) {
    private val reader = AndroidHealthConnectDataReader(application.applicationContext)
    private val _uiState = MutableStateFlow(MainUiState())
    val uiState: StateFlow<MainUiState> = _uiState.asStateFlow()

    /**
     * Checks availability and already-granted permissions only.
     * Never shows a permission dialog or reads health data on app launch.
     */
    fun refreshStatus() {
        viewModelScope.launch {
            _uiState.update { it.copy(isCheckingStatus = true) }
            val snapshot = withContext(Dispatchers.IO) { reader.loadSnapshot() }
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

    fun readLast7Days() {
        if (_uiState.value.isReading || _uiState.value.isSaving) return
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
}
