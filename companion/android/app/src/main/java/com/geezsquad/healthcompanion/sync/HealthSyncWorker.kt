package com.geezsquad.healthcompanion.sync

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.geezsquad.healthcompanion.export.HealthExportJsonSerializer
import com.geezsquad.healthcompanion.health.AndroidHealthConnectDataReader
import com.geezsquad.healthcompanion.health.BackgroundReadStatus
import com.geezsquad.healthcompanion.health.HealthReadResult
import java.util.concurrent.TimeUnit
import kotlin.coroutines.coroutineContext
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.isActive

/**
 * Periodic background worker that uploads aggregated daily Health Connect totals only when:
 * 1. The user has paired, consented, and left auto-sync enabled.
 * 2. Health Connect supports background reading and the user granted background read permission.
 *
 * Reuses [AndroidHealthConnectDataReader] and [HealthSyncClient] without logging secrets or data.
 */
class HealthSyncWorker(
    appContext: Context,
    workerParams: WorkerParameters,
) : CoroutineWorker(appContext, workerParams) {

    override suspend fun doWork(): Result {
        val store = HealthSyncStore(applicationContext)
        val credentials = store.loadCredentialsIfEnabled() ?: return Result.success()

        val reader = AndroidHealthConnectDataReader(applicationContext)
        if (reader.checkBackgroundReadStatus() != BackgroundReadStatus.Available) {
            return Result.success()
        }
        if (!reader.hasBackgroundReadPermission()) {
            return Result.success()
        }

        if (!coroutineContext.isActive ||
            !store.hasCurrentCredentials(credentials, requireEnabled = true)
        ) {
            return Result.success()
        }

        val nowMs = System.currentTimeMillis()
        val readResult = try {
            reader.readLast7Days()
        } catch (e: CancellationException) {
            throw e
        }

        if (!coroutineContext.isActive) {
            return Result.success()
        }

        return when (readResult) {
            is HealthReadResult.Success -> {
                if (readResult.summary.payload.days.isEmpty()) {
                    store.recordSyncResultIfCurrent(
                        expected = credentials,
                        requireEnabled = true,
                        epochMs = nowMs,
                        succeeded = true,
                        message = "Background check complete: no recorded days to sync.",
                    )
                    return Result.success()
                }

                val compactJson =
                    HealthExportJsonSerializer.encode(readResult.summary.payload, pretty = false)
                if (!coroutineContext.isActive ||
                    !store.hasCurrentCredentials(credentials, requireEnabled = true)
                ) {
                    return Result.success()
                }
                when (val uploadResult = HealthSyncClient.upload(credentials.endpoint, credentials.token, compactJson)) {
                    SyncOutcome.Success -> {
                        store.recordSyncResultIfCurrent(
                            expected = credentials,
                            requireEnabled = true,
                            epochMs = nowMs,
                            succeeded = true,
                            message = "Synced ${readResult.summary.payload.days.size} day(s) in background.",
                        )
                        Result.success()
                    }
                    SyncOutcome.Unauthorized -> {
                        val cleared = store.forgetTokenAndDisableIfCurrent(
                            expected = credentials,
                            requireEnabled = true,
                            statusMessage = TOKEN_REJECTED_MESSAGE,
                        )
                        if (cleared) {
                            HealthSyncScheduler.cancelPeriodic(applicationContext)
                        }
                        Result.success()
                    }
                    SyncOutcome.RedirectBlocked -> {
                        val recorded = store.recordSyncResultIfCurrent(
                            expected = credentials,
                            requireEnabled = true,
                            epochMs = nowMs,
                            succeeded = false,
                            message = "Sync blocked: server attempted a redirect.",
                        )
                        if (recorded) Result.failure() else Result.success()
                    }
                    is SyncOutcome.HttpError -> {
                        val isRetryable = uploadResult.statusCode == 429 || uploadResult.statusCode >= 500
                        val recorded = store.recordSyncResultIfCurrent(
                            expected = credentials,
                            requireEnabled = true,
                            epochMs = nowMs,
                            succeeded = false,
                            message = "Sync failed (HTTP ${uploadResult.statusCode}).",
                        )
                        if (!recorded) {
                            Result.success()
                        } else if (isRetryable && runAttemptCount < MAX_RETRY_ATTEMPTS) {
                            Result.retry()
                        } else {
                            Result.failure()
                        }
                    }
                    is SyncOutcome.NetworkError -> {
                        val recorded = store.recordSyncResultIfCurrent(
                            expected = credentials,
                            requireEnabled = true,
                            epochMs = nowMs,
                            succeeded = false,
                            message = uploadResult.message,
                        )
                        if (!recorded) {
                            Result.success()
                        } else if (runAttemptCount < MAX_RETRY_ATTEMPTS) {
                            Result.retry()
                        } else {
                            Result.failure()
                        }
                    }
                }
            }
            HealthReadResult.NoPermissionsGranted -> {
                store.recordSyncResultIfCurrent(
                    expected = credentials,
                    requireEnabled = true,
                    epochMs = nowMs,
                    succeeded = false,
                    message = "Grant Health Connect permissions to sync daily totals.",
                )
                Result.success()
            }
            is HealthReadResult.Unavailable -> Result.success()
            is HealthReadResult.Failure -> {
                store.recordSyncResultIfCurrent(
                    expected = credentials,
                    requireEnabled = true,
                    epochMs = nowMs,
                    succeeded = false,
                    message = readResult.message,
                )
                Result.success()
            }
        }
    }

    companion object {
        private const val MAX_RETRY_ATTEMPTS: Int = 3
        const val TOKEN_REJECTED_MESSAGE: String =
            "Sync token was rejected (HTTP 401) and removed. Paste a new pairing link to reconnect."
    }
}

object HealthSyncScheduler {
    const val PERIODIC_WORK_NAME: String = "geez_squad_periodic_health_sync"
    private const val SYNC_INTERVAL_HOURS: Long = 6L

    fun schedulePeriodic(context: Context) {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val workRequest = PeriodicWorkRequestBuilder<HealthSyncWorker>(
            SYNC_INTERVAL_HOURS,
            TimeUnit.HOURS,
        )
            .setConstraints(constraints)
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30L, TimeUnit.MINUTES)
            .build()

        WorkManager.getInstance(context.applicationContext).enqueueUniquePeriodicWork(
            PERIODIC_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            workRequest,
        )
    }

    fun cancelPeriodic(context: Context) {
        WorkManager.getInstance(context.applicationContext).cancelUniqueWork(PERIODIC_WORK_NAME)
    }
}
