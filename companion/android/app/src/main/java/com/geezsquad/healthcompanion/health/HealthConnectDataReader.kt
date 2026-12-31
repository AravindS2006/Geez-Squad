package com.geezsquad.healthcompanion.health

import android.content.Context
import android.os.RemoteException
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.aggregate.AggregateMetric
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ActiveCaloriesBurnedRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.geezsquad.healthcompanion.export.DailyHealthMetric
import com.geezsquad.healthcompanion.export.EXPORT_DAY_COUNT
import com.geezsquad.healthcompanion.export.HealthExportJsonSerializer
import com.geezsquad.healthcompanion.export.HealthExportPayload
import com.geezsquad.healthcompanion.export.buildExportPayload
import com.geezsquad.healthcompanion.export.buildPreviewWindow
import com.geezsquad.healthcompanion.export.dateWindow
import com.geezsquad.healthcompanion.export.normalizeActiveKcal
import com.geezsquad.healthcompanion.export.normalizeSleepMinutes
import com.geezsquad.healthcompanion.export.normalizeSteps
import java.io.IOException
import java.time.Duration
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId
import kotlinx.coroutines.CancellationException

enum class HealthMetricType(
    val label: String,
    val permission: String,
) {
    STEPS("Steps", HealthPermission.getReadPermission(StepsRecord::class)),
    SLEEP("Sleep", HealthPermission.getReadPermission(SleepSessionRecord::class)),
    ACTIVE_KCAL(
        "Active kcal",
        HealthPermission.getReadPermission(ActiveCaloriesBurnedRecord::class),
    ),
}

val ALL_READ_PERMISSIONS: Set<String> =
    HealthMetricType.entries.mapTo(linkedSetOf()) { it.permission }

sealed interface HealthConnectAvailability {
    data object Available : HealthConnectAvailability
    data object UpdateRequired : HealthConnectAvailability
    data object Unavailable : HealthConnectAvailability
}

sealed interface BackgroundReadStatus {
    data object Available : BackgroundReadStatus
    data object Unavailable : BackgroundReadStatus
}

data class HealthConnectSnapshot(
    val availability: HealthConnectAvailability,
    val grantedMetrics: Set<HealthMetricType>,
    val backgroundReadStatus: BackgroundReadStatus = BackgroundReadStatus.Unavailable,
    val hasBackgroundPermission: Boolean = false,
    val statusError: String? = null,
)

data class HealthReadSummary(
    val windowStart: LocalDate,
    val windowEnd: LocalDate,
    val zoneId: ZoneId,
    val grantedMetrics: Set<HealthMetricType>,
    val previewDays: List<DailyHealthMetric>,
    val payload: HealthExportPayload,
    val json: String,
)

sealed interface HealthReadResult {
    data class Success(val summary: HealthReadSummary) : HealthReadResult
    data class Unavailable(val availability: HealthConnectAvailability) : HealthReadResult
    data object NoPermissionsGranted : HealthReadResult
    data class Failure(val message: String) : HealthReadResult
}

/**
 * Pure helper mapping raw Health Connect aggregate values into a [DailyHealthMetric],
 * honoring the granted metric subset and never inventing zeros for absent values.
 */
internal fun mapDayMetricValues(
    date: LocalDate,
    grantedMetrics: Set<HealthMetricType>,
    rawSteps: Long?,
    rawSleepDuration: Duration?,
    rawActiveKilocalories: Double?,
): DailyHealthMetric =
    DailyHealthMetric(
        date = date,
        steps = if (HealthMetricType.STEPS in grantedMetrics) normalizeSteps(rawSteps) else null,
        sleepMinutes =
            if (HealthMetricType.SLEEP in grantedMetrics) {
                normalizeSleepMinutes(rawSleepDuration)
            } else {
                null
            },
        activeKcal =
            if (HealthMetricType.ACTIVE_KCAL in grantedMetrics) {
                normalizeActiveKcal(rawActiveKilocalories)
            } else {
                null
            },
    )

class AndroidHealthConnectDataReader(
    private val context: Context,
) {
    fun checkAvailability(): HealthConnectAvailability =
        when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> HealthConnectAvailability.Available
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED ->
                HealthConnectAvailability.UpdateRequired
            else -> HealthConnectAvailability.Unavailable
        }

    fun checkBackgroundReadStatus(): BackgroundReadStatus {
        if (checkAvailability() != HealthConnectAvailability.Available) {
            return BackgroundReadStatus.Unavailable
        }
        return try {
            val client = HealthConnectClient.getOrCreate(context)
            val status = client.features.getFeatureStatus(
                HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND,
            )
            if (status == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE) {
                BackgroundReadStatus.Available
            } else {
                BackgroundReadStatus.Unavailable
            }
        } catch (_: Exception) {
            BackgroundReadStatus.Unavailable
        }
    }

    suspend fun hasBackgroundReadPermission(): Boolean {
        if (checkAvailability() != HealthConnectAvailability.Available) {
            return false
        }
        return try {
            val client = HealthConnectClient.getOrCreate(context)
            val granted = client.permissionController.getGrantedPermissions()
            HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND in granted
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            false
        }
    }

    suspend fun loadSnapshot(): HealthConnectSnapshot {
        val availability = checkAvailability()
        if (availability != HealthConnectAvailability.Available) {
            return HealthConnectSnapshot(availability = availability, grantedMetrics = emptySet())
        }

        return try {
            val client = HealthConnectClient.getOrCreate(context)
            val grantedPermissions = client.permissionController.getGrantedPermissions()
            val bgStatus = checkBackgroundReadStatus()
            val hasBgPermission =
                HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND in grantedPermissions
            HealthConnectSnapshot(
                availability = availability,
                grantedMetrics = grantedMetricsFrom(grantedPermissions),
                backgroundReadStatus = bgStatus,
                hasBackgroundPermission = hasBgPermission,
            )
        } catch (e: CancellationException) {
            throw e
        } catch (_: Exception) {
            HealthConnectSnapshot(
                availability = availability,
                grantedMetrics = emptySet(),
                statusError = "Could not inspect Health Connect permissions right now.",
            )
        }
    }

    suspend fun readLast7Days(
        zoneId: ZoneId = ZoneId.systemDefault(),
        today: LocalDate = LocalDate.now(zoneId),
    ): HealthReadResult {
        val availability = checkAvailability()
        if (availability != HealthConnectAvailability.Available) {
            return HealthReadResult.Unavailable(availability)
        }

        return try {
            val client = HealthConnectClient.getOrCreate(context)
            val grantedPermissions = client.permissionController.getGrantedPermissions()
            val grantedMetrics = grantedMetricsFrom(grantedPermissions)
            if (grantedMetrics.isEmpty()) {
                return HealthReadResult.NoPermissionsGranted
            }

            val windowDates = dateWindow(today, EXPORT_DAY_COUNT)
            val windowDateSet = windowDates.toSet()
            val startDateTime = windowDates.first().atStartOfDay()
            val endDateTime = windowDates.last().plusDays(1).atStartOfDay()

            val metrics: Set<AggregateMetric<*>> = buildSet {
                if (HealthMetricType.STEPS in grantedMetrics) {
                    add(StepsRecord.COUNT_TOTAL)
                }
                if (HealthMetricType.SLEEP in grantedMetrics) {
                    add(SleepSessionRecord.SLEEP_DURATION_TOTAL)
                }
                if (HealthMetricType.ACTIVE_KCAL in grantedMetrics) {
                    add(ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL)
                }
            }

            val response = client.aggregateGroupByPeriod(
                AggregateGroupByPeriodRequest(
                    metrics = metrics,
                    timeRangeFilter = TimeRangeFilter.between(startDateTime, endDateTime),
                    timeRangeSlicer = Period.ofDays(1),
                ),
            )

            val byDate = LinkedHashMap<LocalDate, DailyHealthMetric>()
            for (bucket in response) {
                val bucketDate = bucket.startTime.toLocalDate()
                if (bucketDate !in windowDateSet) continue

                val dayMetric = mapDayMetricValues(
                    date = bucketDate,
                    grantedMetrics = grantedMetrics,
                    rawSteps =
                        if (HealthMetricType.STEPS in grantedMetrics) {
                            bucket.result[StepsRecord.COUNT_TOTAL]
                        } else {
                            null
                        },
                    rawSleepDuration =
                        if (HealthMetricType.SLEEP in grantedMetrics) {
                            bucket.result[SleepSessionRecord.SLEEP_DURATION_TOTAL]
                        } else {
                            null
                        },
                    rawActiveKilocalories =
                        if (HealthMetricType.ACTIVE_KCAL in grantedMetrics) {
                            bucket.result[ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL]?.inKilocalories
                        } else {
                            null
                        },
                )
                if (dayMetric.hasAnyMetric) {
                    byDate[bucketDate] = dayMetric
                }
            }

            val previewDays = buildPreviewWindow(today, byDate, EXPORT_DAY_COUNT)
            val payload = buildExportPayload(today, byDate, EXPORT_DAY_COUNT)
            val json = HealthExportJsonSerializer.encode(payload, pretty = true)

            HealthReadResult.Success(
                HealthReadSummary(
                    windowStart = windowDates.first(),
                    windowEnd = windowDates.last(),
                    zoneId = zoneId,
                    grantedMetrics = grantedMetrics,
                    previewDays = previewDays,
                    payload = payload,
                    json = json,
                ),
            )
        } catch (e: CancellationException) {
            throw e
        } catch (_: SecurityException) {
            HealthReadResult.Failure(
                "Health Connect denied access to one or more metrics. Review permissions and try again.",
            )
        } catch (_: RemoteException) {
            HealthReadResult.Failure("Health Connect service did not respond. Please try again.")
        } catch (_: IOException) {
            HealthReadResult.Failure("Could not read Health Connect data right now. Please try again.")
        } catch (_: IllegalStateException) {
            HealthReadResult.Failure("Health Connect rejected the aggregation query. Please update Health Connect and try again.")
        }
    }

    companion object {
        fun grantedMetricsFrom(grantedPermissions: Set<String>): Set<HealthMetricType> =
            HealthMetricType.entries.filterTo(linkedSetOf()) { it.permission in grantedPermissions }
    }
}
