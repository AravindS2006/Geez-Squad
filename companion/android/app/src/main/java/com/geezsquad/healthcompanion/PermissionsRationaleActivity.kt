package com.geezsquad.healthcompanion

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.geezsquad.healthcompanion.ui.theme.HealthCompanionTheme

/**
 * Displays Health Connect permission rationale and privacy disclosures.
 * Launched by:
 * - androidx.health.ACTION_SHOW_PERMISSIONS_RATIONALE (Android 13 and lower)
 * - android.intent.action.VIEW_PERMISSION_USAGE + HEALTH_PERMISSIONS (Android 14+)
 * - The "Rationale" action inside MainScreen
 */
class PermissionsRationaleActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        setContent {
            HealthCompanionTheme {
                PermissionsRationaleScreen(onClose = ::finish)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun PermissionsRationaleScreen(onClose: () -> Unit) {
    Scaffold(
        topBar = {
            TopAppBar(title = { Text("Permissions & Privacy") })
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
            Text(
                text = stringResource(R.string.rationale_title),
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = stringResource(R.string.rationale_intro),
                style = MaterialTheme.typography.bodyMedium,
            )

            SectionHeading("Requested read-only permissions")
            Text(text = stringResource(R.string.rationale_steps), style = MaterialTheme.typography.bodyMedium)
            Text(text = stringResource(R.string.rationale_sleep), style = MaterialTheme.typography.bodyMedium)
            Text(text = stringResource(R.string.rationale_active_kcal), style = MaterialTheme.typography.bodyMedium)
            Text(text = stringResource(R.string.rationale_background), style = MaterialTheme.typography.bodyMedium)

            SectionHeading("Privacy, manual export & opt-in sync")
            Text(text = stringResource(R.string.rationale_network), style = MaterialTheme.typography.bodyMedium)
            Text(text = stringResource(R.string.rationale_absent_values), style = MaterialTheme.typography.bodyMedium)
            Text(text = stringResource(R.string.rationale_user_control), style = MaterialTheme.typography.bodyMedium)
            Text(
                text = stringResource(R.string.rationale_play_note),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Button(
                onClick = onClose,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 8.dp),
            ) {
                Text("Close")
            }
        }
    }
}

@Composable
private fun SectionHeading(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.titleMedium,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.padding(top = 4.dp),
    )
}
