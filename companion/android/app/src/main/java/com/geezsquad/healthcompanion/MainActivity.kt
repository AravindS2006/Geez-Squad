package com.geezsquad.healthcompanion

import android.content.ActivityNotFoundException
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.getValue
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.geezsquad.healthcompanion.health.ALL_READ_PERMISSIONS
import com.geezsquad.healthcompanion.ui.MainScreen
import com.geezsquad.healthcompanion.ui.MainViewModel
import com.geezsquad.healthcompanion.ui.theme.HealthCompanionTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            HealthCompanionTheme {
                val mainViewModel: MainViewModel = viewModel()
                val uiState by mainViewModel.uiState.collectAsStateWithLifecycle()

                val requestPermissionsLauncher = rememberLauncherForActivityResult(
                    contract = PermissionController.createRequestPermissionResultContract(),
                ) { grantedPermissions ->
                    mainViewModel.onPermissionsResult(grantedPermissions)
                }

                val requestBackgroundPermissionLauncher = rememberLauncherForActivityResult(
                    contract = PermissionController.createRequestPermissionResultContract(),
                ) { grantedPermissions ->
                    mainViewModel.onBackgroundPermissionResult(
                        HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND in grantedPermissions,
                    )
                }

                val createDocumentLauncher = rememberLauncherForActivityResult(
                    contract = ActivityResultContracts.CreateDocument("application/json"),
                ) { destinationUri ->
                    mainViewModel.onDocumentDestinationSelected(destinationUri)
                }

                LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
                    mainViewModel.refreshStatus()
                }

                MainScreen(
                    state = uiState,
                    onRequestPermissions = {
                        try {
                            requestPermissionsLauncher.launch(ALL_READ_PERMISSIONS)
                        } catch (_: ActivityNotFoundException) {
                            mainViewModel.reportError(
                                "Could not open the Health Connect permission screen on this device.",
                            )
                        }
                    },
                    onRequestBackgroundPermission = {
                        try {
                            requestBackgroundPermissionLauncher.launch(
                                setOf(HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND),
                            )
                        } catch (_: ActivityNotFoundException) {
                            mainViewModel.reportError(
                                "Could not open the Health Connect background permission screen on this device.",
                            )
                        }
                    },
                    onReadData = mainViewModel::readLast7Days,
                    onSaveJson = {
                        try {
                            createDocumentLauncher.launch(uiState.suggestedFileName)
                        } catch (_: ActivityNotFoundException) {
                            mainViewModel.reportError(
                                "No system document picker is available on this device.",
                            )
                        }
                    },
                    onClearPreview = mainViewModel::clearPreview,
                    onPairingInputChanged = mainViewModel::onPairingInputChanged,
                    onSyncConsentChanged = mainViewModel::onSyncConsentChanged,
                    onPairAndEnableSync = mainViewModel::pairAndEnableSync,
                    onToggleAutoSync = mainViewModel::setAutoSyncEnabled,
                    onSyncNow = { mainViewModel.syncNow(isAutoResume = false) },
                    onDisableAndDisconnect = mainViewModel::disableAndDisconnect,
                    onOpenSettings = { openHealthConnectSettings(mainViewModel) },
                    onOpenInstallHealthConnect = { openHealthConnectInstallPage(mainViewModel) },
                    onOpenRationale = {
                        startActivity(Intent(this, PermissionsRationaleActivity::class.java))
                    },
                )
            }
        }
    }

    private fun openHealthConnectSettings(viewModel: MainViewModel) {
        try {
            startActivity(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))
        } catch (_: ActivityNotFoundException) {
            viewModel.reportError(
                "Could not open Health Connect settings. Open them manually from Android Settings.",
            )
        }
    }

    private fun openHealthConnectInstallPage(viewModel: MainViewModel) {
        val providerPackageName = "com.google.android.apps.healthdata"
        val uriString =
            "market://details?id=$providerPackageName&url=healthconnect%3A%2F%2Fonboarding"
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setPackage("com.android.vending")
            data = Uri.parse(uriString)
            putExtra("overlay", true)
            putExtra("callerId", packageName)
        }
        try {
            startActivity(intent)
        } catch (_: ActivityNotFoundException) {
            viewModel.reportError(
                "Google Play Store is not available to install or update Health Connect.",
            )
        }
    }
}
