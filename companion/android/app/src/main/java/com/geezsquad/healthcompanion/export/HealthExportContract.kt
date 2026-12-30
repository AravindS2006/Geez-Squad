package com.geezsquad.healthcompanion.export

import java.time.Duration
import java.time.LocalDate
import kotlin.math.roundToLong

const val EXPORT_VERSION: Int = 1
const val EXPORT_SOURCE: String = "Health Connect"
const val EXPORT_DAY_COUNT: Int = 7

/**
 * Daily aggregated health values for a single local calendar day.
 * Any null metric is genuinely absent (or omitted) and must never be encoded as 0.
 */
data class DailyHealthMetric(
    val date: LocalDate,
    val steps: Long? = null,
    val sleepMinutes: Long? = null,
    val activeKcal: Long? = null,
) {
    val hasAnyMetric: Boolean
        get() = steps != null || sleepMinutes != null || activeKcal != null
}

/**
 * Export JSON root contract:
 * {
 *   "version": 1,
 *   "source": "Health Connect",
 *   "days": [{ "date": "YYYY-MM-DD", "steps"?: int, "sleepMinutes"?: int, "activeKcal"?: int }]
 * }
 */
data class HealthExportPayload(
    val version: Int = EXPORT_VERSION,
    val source: String = EXPORT_SOURCE,
    val days: List<DailyHealthMetric>,
)

/**
 * Returns [dayCount] consecutive local calendar dates ending on [today] inclusive, in ascending order.
 */
fun dateWindow(today: LocalDate, dayCount: Int = EXPORT_DAY_COUNT): List<LocalDate> {
    require(dayCount > 0) { "dayCount must be positive" }
    return ((dayCount - 1L) downTo 0L).map { offset -> today.minusDays(offset) }
}

/**
 * Health Connect returns null when no records exist (and requires StepsRecord.count >= 1 on write).
 * Non-positive totals are treated as absent so zero is never invented for empty buckets.
 */
fun normalizeSteps(rawCount: Long?): Long? = rawCount?.takeIf { it > 0L }

/**
 * Converts aggregated sleep duration into whole completed minutes (floor).
 * Null, negative, zero, and sub-minute totals are omitted instead of emitting 0.
 */
fun normalizeSleepMinutes(rawDuration: Duration?): Long? =
    rawDuration
        ?.takeIf { !it.isNegative && !it.isZero }
        ?.toMinutes()
        ?.takeIf { it > 0L }

/**
 * Converts aggregated active energy in kilocalories into the nearest whole integer.
 * Null, non-finite, non-positive, and values that round to 0 are omitted instead of emitting 0.
 */
fun normalizeActiveKcal(rawKilocalories: Double?): Long? =
    rawKilocalories
        ?.takeIf { it.isFinite() && it > 0.0 }
        ?.roundToLong()
        ?.takeIf { it > 0L }

/**
 * Builds the full ascending window for on-screen preview, preserving nulls for missing days/metrics.
 */
fun buildPreviewWindow(
    today: LocalDate,
    byDate: Map<LocalDate, DailyHealthMetric>,
    dayCount: Int = EXPORT_DAY_COUNT,
): List<DailyHealthMetric> =
    dateWindow(today, dayCount).map { date ->
        val existing = byDate[date]
        DailyHealthMetric(
            date = date,
            steps = existing?.steps,
            sleepMinutes = existing?.sleepMinutes,
            activeKcal = existing?.activeKcal,
        )
    }

/**
 * Builds the exportable payload restricted to the requested window, omitting days with no metrics.
 */
fun buildExportPayload(
    today: LocalDate,
    byDate: Map<LocalDate, DailyHealthMetric>,
    dayCount: Int = EXPORT_DAY_COUNT,
): HealthExportPayload =
    HealthExportPayload(
        version = EXPORT_VERSION,
        source = EXPORT_SOURCE,
        days = buildPreviewWindow(today, byDate, dayCount).filter { it.hasAnyMetric },
    )

fun suggestedExportFileName(today: LocalDate): String = "geez-squad-health-connect-$today.json"

/**
 * Minimal, dependency-free RFC 8259 JSON serializer for [HealthExportPayload].
 * Emits bare integer literals and omits every absent (null) metric field.
 */
object HealthExportJsonSerializer {
    fun encode(payload: HealthExportPayload, pretty: Boolean = true): String {
        val sb = StringBuilder(256)
        val nl = if (pretty) "\n" else ""
        val indent1 = if (pretty) "  " else ""
        val indent2 = if (pretty) "    " else ""
        val indent3 = if (pretty) "      " else ""
        val sep = if (pretty) ": " else ":"

        sb.append('{').append(nl)
        sb.append(indent1).append("\"version\"").append(sep).append(payload.version).append(',').append(nl)
        sb.append(indent1).append("\"source\"").append(sep).append(quoteJson(payload.source)).append(',').append(nl)
        sb.append(indent1).append("\"days\"").append(sep).append('[')

        if (payload.days.isNotEmpty()) {
            sb.append(nl)
            payload.days.forEachIndexed { index, day ->
                sb.append(indent2).append('{').append(nl)
                val fields = buildList<Pair<String, String>> {
                    add("date" to quoteJson(day.date.toString()))
                    day.steps?.let { add("steps" to it.toString()) }
                    day.sleepMinutes?.let { add("sleepMinutes" to it.toString()) }
                    day.activeKcal?.let { add("activeKcal" to it.toString()) }
                }
                fields.forEachIndexed { fieldIndex, (key, rawValue) ->
                    sb.append(indent3)
                        .append(quoteJson(key))
                        .append(sep)
                        .append(rawValue)
                    if (fieldIndex < fields.lastIndex) {
                        sb.append(',')
                    }
                    sb.append(nl)
                }
                sb.append(indent2).append('}')
                if (index < payload.days.lastIndex) {
                    sb.append(',')
                }
                sb.append(nl)
            }
            sb.append(indent1)
        }

        sb.append(']').append(nl)
        sb.append('}')
        if (pretty) {
            sb.append('\n')
        }
        return sb.toString()
    }

    internal fun quoteJson(value: String): String {
        val sb = StringBuilder(value.length + 2)
        sb.append('"')
        for (ch in value) {
            when (ch) {
                '"' -> sb.append("\\\"")
                '\\' -> sb.append("\\\\")
                '\b' -> sb.append("\\b")
                '\u000C' -> sb.append("\\f")
                '\n' -> sb.append("\\n")
                '\r' -> sb.append("\\r")
                '\t' -> sb.append("\\t")
                else -> {
                    if (ch < ' ') {
                        sb.append("\\u")
                        sb.append(ch.code.toString(16).padStart(4, '0'))
                    } else {
                        sb.append(ch)
                    }
                }
            }
        }
        sb.append('"')
        return sb.toString()
    }
}
