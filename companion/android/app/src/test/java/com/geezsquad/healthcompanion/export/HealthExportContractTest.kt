package com.geezsquad.healthcompanion.export

import java.time.Duration
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class HealthExportContractTest {
    @Test
    fun dateWindowReturnsSevenAscendingDaysIncludingToday() {
        val today = LocalDate.of(2026, 3, 2)
        val window = dateWindow(today)

        assertEquals(7, window.size)
        assertEquals(LocalDate.of(2026, 2, 24), window.first())
        assertEquals(today, window.last())
        assertEquals(
            listOf(
                LocalDate.of(2026, 2, 24),
                LocalDate.of(2026, 2, 25),
                LocalDate.of(2026, 2, 26),
                LocalDate.of(2026, 2, 27),
                LocalDate.of(2026, 2, 28),
                LocalDate.of(2026, 3, 1),
                LocalDate.of(2026, 3, 2),
            ),
            window,
        )
    }

    @Test
    fun dateWindowHandlesLeapYearAndYearRollover() {
        val leapWindow = dateWindow(LocalDate.of(2024, 3, 1))
        assertTrue(LocalDate.of(2024, 2, 29) in leapWindow)
        assertEquals(LocalDate.of(2024, 2, 24), leapWindow.first())

        val newYearWindow = dateWindow(LocalDate.of(2027, 1, 2))
        assertEquals(LocalDate.of(2026, 12, 27), newYearWindow.first())
        assertEquals(LocalDate.of(2027, 1, 2), newYearWindow.last())
    }

    @Test
    fun normalizationOmitsAbsentNonPositiveAndTruncatedZeroValues() {
        assertNull(normalizeSteps(null))
        assertNull(normalizeSteps(0L))
        assertNull(normalizeSteps(-5L))
        assertEquals(8420L, normalizeSteps(8420L))

        assertNull(normalizeSleepMinutes(null))
        assertNull(normalizeSleepMinutes(Duration.ZERO))
        assertNull(normalizeSleepMinutes(Duration.ofMinutes(-10)))
        assertNull(normalizeSleepMinutes(Duration.ofSeconds(45)))
        assertEquals(450L, normalizeSleepMinutes(Duration.ofHours(7).plusMinutes(30).plusSeconds(50)))

        assertNull(normalizeActiveKcal(null))
        assertNull(normalizeActiveKcal(Double.NaN))
        assertNull(normalizeActiveKcal(Double.POSITIVE_INFINITY))
        assertNull(normalizeActiveKcal(0.0))
        assertNull(normalizeActiveKcal(-12.3))
        assertNull(normalizeActiveKcal(0.4))
        assertEquals(315L, normalizeActiveKcal(314.6))
    }

    @Test
    fun buildPayloadOmitsEmptyDaysAndOutOfWindowDates() {
        val today = LocalDate.of(2026, 12, 30)
        val byDate = mapOf(
            LocalDate.of(2026, 12, 23) to DailyHealthMetric(LocalDate.of(2026, 12, 23), steps = 9999),
            LocalDate.of(2026, 12, 24) to DailyHealthMetric(LocalDate.of(2026, 12, 24), steps = 6100),
            LocalDate.of(2026, 12, 25) to DailyHealthMetric(LocalDate.of(2026, 12, 25)),
            LocalDate.of(2026, 12, 30) to DailyHealthMetric(
                LocalDate.of(2026, 12, 30),
                sleepMinutes = 435,
                activeKcal = 280,
            ),
            LocalDate.of(2026, 12, 31) to DailyHealthMetric(LocalDate.of(2026, 12, 31), steps = 100),
        )

        val preview = buildPreviewWindow(today, byDate)
        assertEquals(7, preview.size)
        assertNull(preview[1].steps)
        assertNull(preview[1].sleepMinutes)
        assertNull(preview[1].activeKcal)

        val payload = buildExportPayload(today, byDate)
        assertEquals(1, payload.version)
        assertEquals("Health Connect", payload.source)
        assertEquals(
            listOf(
                DailyHealthMetric(LocalDate.of(2026, 12, 24), steps = 6100),
                DailyHealthMetric(LocalDate.of(2026, 12, 30), sleepMinutes = 435, activeKcal = 280),
            ),
            payload.days,
        )
    }

    @Test
    fun serializerProducesExactContractAndOmitsNullFields() {
        val payload = HealthExportPayload(
            days = listOf(
                DailyHealthMetric(LocalDate.of(2026, 12, 24), steps = 8420, activeKcal = 310),
                DailyHealthMetric(LocalDate.of(2026, 12, 30), sleepMinutes = 450),
            ),
        )

        val compact = HealthExportJsonSerializer.encode(payload, pretty = false)
        assertEquals(
            """{"version":1,"source":"Health Connect","days":[{"date":"2026-12-24","steps":8420,"activeKcal":310},{"date":"2026-12-30","sleepMinutes":450}]}""",
            compact,
        )
        assertFalse(compact.contains("null"))
        assertFalse(compact.contains("sleepMinutes\":0"))
        assertFalse(compact.contains("steps\":0"))
        assertFalse(compact.contains("activeKcal\":0"))

        val pretty = HealthExportJsonSerializer.encode(payload, pretty = true)
        assertEquals(
            """
            {
              "version": 1,
              "source": "Health Connect",
              "days": [
                {
                  "date": "2026-12-24",
                  "steps": 8420,
                  "activeKcal": 310
                },
                {
                  "date": "2026-12-30",
                  "sleepMinutes": 450
                }
              ]
            }
            """.trimIndent() + "\n",
            pretty,
        )
    }

    @Test
    fun serializerProducesEmptyDaysArrayWhenNoDataExists() {
        val payload = HealthExportPayload(days = emptyList())
        assertEquals(
            """{"version":1,"source":"Health Connect","days":[]}""",
            HealthExportJsonSerializer.encode(payload, pretty = false),
        )
    }

    @Test
    fun quoteJsonEscapesSpecialAndControlCharacters() {
        assertEquals(
            "\"a\\\"b\\\\c\\n\\t\\u0007\"",
            HealthExportJsonSerializer.quoteJson("a\"b\\c\n\t\u0007"),
        )
    }

    @Test
    fun suggestedExportFileNameUsesIsoDate() {
        assertEquals(
            "geez-squad-health-connect-2026-12-30.json",
            suggestedExportFileName(LocalDate.of(2026, 12, 30)),
        )
    }
}
