package com.geezsquad.healthcompanion.ui

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.geezsquad.healthcompanion.R
import com.geezsquad.healthcompanion.export.DailyHealthMetric
import com.geezsquad.healthcompanion.health.BackgroundReadStatus
import com.geezsquad.healthcompanion.health.HealthConnectAvailability
import com.geezsquad.healthcompanion.health.HealthMetricType
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MainScreen(
    state: MainUiState,
    onRequestPermissions: () -> Unit,
    onRequestBackgroundPermission: () -> Unit,
    onReadData: () -> Unit,
    onSaveJson: () -> Unit,
    onClearPreview: () -> Unit,
    onPairingInputChanged: (String) -> Unit,
    onSyncConsentChanged: (Boolean) -> Unit,
    onPairAndEnableSync: () -> Unit,
    onToggleAutoSync: (Boolean) -> Unit,
    onSyncNow: () -> Unit,
    onDisableAndDisconnect: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenInstallHealthConnect: () -> Unit,
    onOpenRationale: () -> Unit,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Health Connect Sync") },
                actions = {
                    TextButton(onClick = onOpenRationale) {
                        Text("Rationale")
                    }
                },
            )
        },
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            PrivacyBanner()

            StatusAndActionsCard(
                state = state,
                onRequestPermissions = onRequestPermissions,
                onReadData = onReadData,
                onSaveJson = onSaveJson,
                onClearPreview = onClearPreview,
                onOpenSettings = onOpenSettings,
                onOpenInstallHealthConnect = onOpenInstallHealthConnect,
            )

            AutoSyncCard(
                state = state,
                onPairingInputChanged = onPairingInputChanged,
                onSyncConsentChanged = onSyncConsentChanged,
                onPairAndEnableSync = onPairAndEnableSync,
                onToggleAutoSync = onToggleAutoSync,
                onSyncNow = onSyncNow,
                onRequestBackgroundPermission = onRequestBackgroundPermission,
                onDisableAndDisconnect = onDisableAndDisconnect,
            )

            state.statusError?.let { message ->
                MessageCard(
                    message = message,
                    isError = true,
                )
            }

            state.errorMessage?.let { message ->
                MessageCard(
                    message = message,
                    isError = true,
                )
            }

            state.statusNotice?.let { message ->
                MessageCard(
                    message = message,
                    isError = false,
                )
            }

            state.summary?.let { summary ->
                DailyPreviewCard(
                    windowLabel = "${summary.windowStart} to ${summary.windowEnd} (${summary.zoneId.id})",
                    days = summary.previewDays,
                    exportedDayCount = summary.payload.days.size,
                )

                JsonPreviewCard(json = summary.json)
            }

            Spacer(modifier = Modifier.height(8.dp))
        }
    }
}

@Composable
private fun PrivacyBanner() {
    Surface(
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
        shape = MaterialTheme.shapes.medium,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            text = stringResource(R.string.privacy_banner),
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(12.dp),
        )
    }
}

@Composable
private fun StatusAndActionsCard(
    state: MainUiState,
    onRequestPermissions: () -> Unit,
    onReadData: () -> Unit,
    onSaveJson: () -> Unit,
    onClearPreview: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenInstallHealthConnect: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = "Status",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
            )

            when (state.availability) {
                HealthConnectAvailability.Available -> {
                    Text(
                        text = "Health Connect is available on this device.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    PermissionList(grantedMetrics = state.grantedMetrics)
                }
                HealthConnectAvailability.UpdateRequired -> {
                    Text(
                        text = "Health Connect needs to be installed or updated before reading data.",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                HealthConnectAvailability.Unavailable -> {
                    Text(
                        text = if (state.isCheckingStatus) {
                            "Checking Health Connect availability…"
                        } else {
                            "Health Connect is not available on this device."
                        },
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
            }

            if (state.isReading || state.isSaving) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    CircularProgressIndicator(modifier = Modifier.height(18.dp).width(18.dp), strokeWidth = 2.dp)
                    Text(
                        text = if (state.isSaving) "Saving JSON file…" else "Reading last 7 days…",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }

            when (state.availability) {
                HealthConnectAvailability.Available -> {
                    if (!state.allPermissionsGranted) {
                        Button(
                            onClick = onRequestPermissions,
                            enabled = !state.isReading && !state.isSaving && !state.isSyncing,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                if (state.hasAnyPermissionGranted) {
                                    "Grant remaining permissions"
                                } else {
                                    "Grant Health Connect permissions"
                                },
                            )
                        }
                    }

                    if (state.hasAnyPermissionGranted) {
                        Button(
                            onClick = onReadData,
                            enabled = !state.isReading && !state.isSaving && !state.isSyncing,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                if (state.summary == null) {
                                    "Read last 7 days"
                                } else {
                                    "Refresh last 7 days"
                                },
                            )
                        }
                    }

                    val summary = state.summary
                    if (summary != null) {
                        OutlinedButton(
                            onClick = onSaveJson,
                            enabled = !state.isReading && !state.isSaving && !state.isSyncing && summary.payload.days.isNotEmpty(),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Save JSON file")
                        }
                        TextButton(
                            onClick = onClearPreview,
                            enabled = !state.isReading && !state.isSaving && !state.isSyncing,
                            modifier = Modifier.align(Alignment.End),
                        ) {
                            Text("Clear preview")
                        }
                    }

                    TextButton(
                        onClick = onOpenSettings,
                        modifier = Modifier.align(Alignment.Start),
                    ) {
                        Text("Open Health Connect settings")
                    }
                }
                HealthConnectAvailability.UpdateRequired -> {
                    Button(
                        onClick = onOpenInstallHealthConnect,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text("Install or update Health Connect")
                    }
                }
                HealthConnectAvailability.Unavailable -> Unit
            }
        }
    }
}

@Composable
private fun PermissionList(grantedMetrics: Set<HealthMetricType>) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        HealthMetricType.entries.forEach { metric ->
            val granted = metric in grantedMetrics
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(text = metric.label, style = MaterialTheme.typography.bodySmall)
                Text(
                    text = if (granted) "Granted" else "Not granted",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = if (granted) FontWeight.SemiBold else FontWeight.Normal,
                    color = if (granted) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                )
            }
        }
    }
}

@Composable
private fun AutoSyncCard(
    state: MainUiState,
    onPairingInputChanged: (String) -> Unit,
    onSyncConsentChanged: (Boolean) -> Unit,
    onPairAndEnableSync: () -> Unit,
    onToggleAutoSync: (Boolean) -> Unit,
    onSyncNow: () -> Unit,
    onRequestBackgroundPermission: () -> Unit,
    onDisableAndDisconnect: () -> Unit,
) {
    val sync = state.syncState
    val busy = state.isPairing || state.isSyncing || state.isReading || state.isSaving

    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = "Automatic sync (optional)",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
            )

            if (!sync.isPaired) {
                Text(
                    text = "Off by default. Paste the single pairing link from the Geez Squad web dashboard (https://host/api/health-sync#CODE). Manual JSON export always remains available.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )

                OutlinedTextField(
                    value = state.pairingInput,
                    onValueChange = onPairingInputChanged,
                    label = { Text("Pairing link") },
                    placeholder = { Text("https://host/api/health-sync#CODE") },
                    singleLine = true,
                    visualTransformation = PasswordVisualTransformation(),
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Password),
                    enabled = !busy,
                    modifier = Modifier.fillMaxWidth(),
                )

                state.pendingPairingDestination?.let { destination ->
                    Text(
                        text = "Destination: $destination",
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Checkbox(
                        checked = state.syncConsentChecked,
                        onCheckedChange = onSyncConsentChanged,
                        enabled = !busy,
                    )
                    Text(
                        text = "I consent to sending daily totals (steps, sleep minutes, active kcal for the last 7 days) over HTTPS to my paired Geez Squad server on app open/resume and periodically in the background where supported.",
                        style = MaterialTheme.typography.bodySmall,
                    )
                }

                if (state.isPairing) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.height(18.dp).width(18.dp),
                            strokeWidth = 2.dp,
                        )
                        Text(
                            text = "Pairing over HTTPS…",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }

                Button(
                    onClick = onPairAndEnableSync,
                    enabled = !busy && state.syncConsentChecked && state.pairingInput.isNotBlank(),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Connect & enable auto-sync")
                }
            } else {
                Text(
                    text = "Paired with ${sync.endpointDestination ?: sync.endpointHost ?: "your Geez Squad server"} (token encrypted in Android Keystore).",
                    style = MaterialTheme.typography.bodyMedium,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        text = "Auto-sync on open/resume",
                        style = MaterialTheme.typography.bodyMedium,
                    )
                    Switch(
                        checked = sync.autoSyncEnabled,
                        onCheckedChange = onToggleAutoSync,
                        enabled = !busy,
                    )
                }

                when {
                    state.backgroundReadStatus == BackgroundReadStatus.Unavailable -> {
                        Text(
                            text = "Periodic background sync is not supported by Health Connect on this device. Sync runs when you open or resume the app.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    !state.hasBackgroundPermission -> {
                        Text(
                            text = "Grant background read access to allow periodic uploads while the app is closed.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        OutlinedButton(
                            onClick = onRequestBackgroundPermission,
                            enabled = !busy && state.availability == HealthConnectAvailability.Available,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("Enable background sync")
                        }
                    }
                    sync.autoSyncEnabled && state.hasAnyPermissionGranted -> {
                        Text(
                            text = "Periodic background sync is enabled (every ~6 hours when connected).",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.primary,
                        )
                    }
                }

                sync.lastSyncEpochMs?.let { epochMs ->
                    Text(
                        text = "Last successful sync: ${formatEpochMs(epochMs)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                if (state.isSyncing) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        CircularProgressIndicator(
                            modifier = Modifier.height(18.dp).width(18.dp),
                            strokeWidth = 2.dp,
                        )
                        Text(
                            text = "Syncing daily totals…",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }

                Button(
                    onClick = onSyncNow,
                    enabled = !busy &&
                        state.availability == HealthConnectAvailability.Available &&
                        state.hasAnyPermissionGranted,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Sync now")
                }

                OutlinedButton(
                    onClick = onDisableAndDisconnect,
                    enabled = !state.isPairing,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("Disable & disconnect (forget token)")
                }
            }

            state.syncError?.let { message ->
                MessageCard(message = message, isError = true)
            }

            val noticeToShow = state.syncNotice ?: sync.lastSyncMessage?.takeUnless { sync.lastSyncIsError }
            noticeToShow?.let { message ->
                if (state.syncError == null) {
                    MessageCard(message = message, isError = false)
                }
            }
            if (state.syncError == null && sync.lastSyncIsError && sync.lastSyncMessage != null) {
                MessageCard(message = sync.lastSyncMessage, isError = true)
            }
        }
    }
}

private fun formatEpochMs(epochMs: Long): String =
    DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm")
        .withZone(ZoneId.systemDefault())
        .format(Instant.ofEpochMilli(epochMs))

@Composable
private fun MessageCard(
    message: String,
    isError: Boolean,
) {
    Surface(
        color = if (isError) {
            MaterialTheme.colorScheme.errorContainer
        } else {
            MaterialTheme.colorScheme.surfaceVariant
        },
        contentColor = if (isError) {
            MaterialTheme.colorScheme.onErrorContainer
        } else {
            MaterialTheme.colorScheme.onSurfaceVariant
        },
        shape = MaterialTheme.shapes.medium,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Text(
            text = message,
            style = MaterialTheme.typography.bodySmall,
            modifier = Modifier.padding(12.dp),
        )
    }
}

@Composable
private fun DailyPreviewCard(
    windowLabel: String,
    days: List<DailyHealthMetric>,
    exportedDayCount: Int,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = "7-day preview",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "$windowLabel · $exportedDayCount of ${days.size} day(s) included in JSON",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Row(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = "Date",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.weight(1.4f),
                )
                Text(
                    text = "Steps",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.End,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "Sleep m",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.End,
                    modifier = Modifier.weight(1f),
                )
                Text(
                    text = "kcal",
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.End,
                    modifier = Modifier.weight(1f),
                )
            }
            HorizontalDivider()

            days.forEach { day ->
                Row(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = day.date.toString(),
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.weight(1.4f),
                    )
                    Text(
                        text = day.steps?.toString() ?: "—",
                        style = MaterialTheme.typography.bodySmall,
                        textAlign = TextAlign.End,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = day.sleepMinutes?.toString() ?: "—",
                        style = MaterialTheme.typography.bodySmall,
                        textAlign = TextAlign.End,
                        modifier = Modifier.weight(1f),
                    )
                    Text(
                        text = day.activeKcal?.toString() ?: "—",
                        style = MaterialTheme.typography.bodySmall,
                        textAlign = TextAlign.End,
                        modifier = Modifier.weight(1f),
                    )
                }
            }

            Text(
                text = "“—” means no value was available; absent metrics and empty days are omitted from the JSON file instead of exporting 0.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun JsonPreviewCard(json: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Text(
                text = "JSON export preview",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold,
            )
            Surface(
                color = MaterialTheme.colorScheme.surface,
                shape = MaterialTheme.shapes.small,
                modifier = Modifier.fillMaxWidth(),
            ) {
                SelectionContainer {
                    Text(
                        text = json,
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier
                            .horizontalScroll(rememberScrollState())
                            .padding(12.dp),
                    )
                }
            }
        }
    }
}
