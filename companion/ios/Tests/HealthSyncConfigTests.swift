import XCTest
@testable import GeezSquadHealthExport

final class HealthSyncConfigTests: XCTestCase {
    func testParseValidPairingString() throws {
        let parsed = try HealthSyncParser.parsePairingString("https://app.geezsquad.com/api/health-sync#AbC_123-xyz.456")
        XCTAssertEqual(parsed.endpointURL.absoluteString, "https://app.geezsquad.com/api/health-sync")
        XCTAssertEqual(parsed.pairingCode, "AbC_123-xyz.456")
    }

    func testParseTrimsSurroundingWhitespaceAndAcceptsPort() throws {
        let parsed = try HealthSyncParser.parsePairingString("  https://sync.example.com:8443/api/health-sync#CODE-99 \n")
        XCTAssertEqual(parsed.endpointURL.absoluteString, "https://sync.example.com:8443/api/health-sync")
        XCTAssertEqual(parsed.pairingCode, "CODE-99")
    }

    func testParseRejectsInvalidInputs() {
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .missingFragment)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .missingFragment)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync#a#b")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .missingFragment)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("http://app.example.com/api/health-sync#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .insecureScheme)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/other#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .unexpectedPath)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync/#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .unexpectedPath)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync?foo=bar#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .invalidEndpoint)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://user:pass@app.example.com/api/health-sync#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .invalidEndpoint)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync#")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .invalidPairingCode)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync#BAD CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .invalidPairingCode)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync/extra#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .unexpectedPath)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/foo/../api/health-sync#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .unexpectedPath)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com//api/health-sync#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .unexpectedPath)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health-sync?#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .invalidEndpoint)
        }
        XCTAssertThrowsError(try HealthSyncParser.parsePairingString("https://app.example.com/api/health%2Dsync#CODE")) { error in
            XCTAssertEqual(error as? HealthSyncParseError, .unexpectedPath)
        }
    }

    func testPreviewDestinationExposesValidatedEndpointWithoutCode() {
        XCTAssertEqual(
            HealthSyncParser.previewDestination(from: "https://app.example.com:8443/api/health-sync#SECRET_CODE"),
            "https://app.example.com:8443/api/health-sync"
        )
        XCTAssertNil(HealthSyncParser.previewDestination(from: "https://app.example.com/api/other#SECRET_CODE"))
        XCTAssertNil(HealthSyncParser.previewDestination(from: "http://app.example.com/api/health-sync#SECRET_CODE"))
        XCTAssertNil(HealthSyncParser.previewDestination(from: "https://app.example.com/api/health-sync"))
    }

    func testExtractTokenValidatesJSONShapeAndCharacters() throws {
        let fixture = String(repeating: "a", count: 43)
        let valid = try JSONEncoder().encode(["token": fixture])
        XCTAssertEqual(try HealthSyncParser.extractToken(from: valid), fixture)

        XCTAssertThrowsError(try HealthSyncParser.extractToken(from: Data(#"{}"#.utf8)))
        XCTAssertThrowsError(try HealthSyncParser.extractToken(from: Data(#"{"token":""}"#.utf8)))
        XCTAssertThrowsError(try HealthSyncParser.extractToken(from: Data(#"{"token":"has space"}"#.utf8)))
        XCTAssertThrowsError(try HealthSyncParser.extractToken(from: Data(#"{"token":123}"#.utf8)))
    }

    func testRequestBuilderConstructsExactPairAndUploadRequests() throws {
        let url = URL(string: "https://app.example.com/api/health-sync")!

        let pairRequest = try HealthSyncRequestBuilder.makePairingRequest(endpointURL: url, pairingCode: "PAIR123")
        XCTAssertEqual(pairRequest.httpMethod, "POST")
        XCTAssertEqual(pairRequest.url, url)
        XCTAssertEqual(pairRequest.value(forHTTPHeaderField: "Authorization"), "Bearer PAIR123")
        XCTAssertEqual(pairRequest.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertEqual(pairRequest.httpBody, Data(#"{"action":"pair"}"#.utf8))

        let payload = HealthExportPayload(days: [DailyHealthMetric(date: "2026-12-30", steps: 5000)])
        let body = HealthExportJSONSerializer.encodeUTF8(payload, pretty: false)
        let uploadRequest = try HealthSyncRequestBuilder.makeUploadRequest(
            endpointURL: url,
            token: "TOK_456",
            healthFileJSON: body
        )
        XCTAssertEqual(uploadRequest.httpMethod, "POST")
        XCTAssertEqual(uploadRequest.url, url)
        XCTAssertEqual(uploadRequest.value(forHTTPHeaderField: "Authorization"), "Bearer TOK_456")
        XCTAssertEqual(uploadRequest.value(forHTTPHeaderField: "Content-Type"), "application/json")
        XCTAssertEqual(uploadRequest.httpBody, body)
    }

    func testRequestBuilderRejectsInsecureURLAndOversizedPayload() {
        let insecure = URL(string: "http://app.example.com/api/health-sync")!
        XCTAssertThrowsError(try HealthSyncRequestBuilder.makePairingRequest(endpointURL: insecure, pairingCode: "PAIR")) { error in
            XCTAssertEqual(error as? HealthSyncClientError, .invalidEndpoint)
        }

        let valid = URL(string: "https://app.example.com/api/health-sync")!
        let tooLarge = Data(repeating: 0x20, count: HealthExportContract.maxFileBytes + 1)
        XCTAssertThrowsError(try HealthSyncRequestBuilder.makeUploadRequest(endpointURL: valid, token: "TOK", healthFileJSON: tooLarge))
    }

    func testStoredStateDisplayHostAndDestinationOmitCodeAndToken() {
        let state = StoredHealthSyncState(endpoint: "https://app.example.com/api/health-sync", token: "secret-token")
        XCTAssertEqual(state.displayHost, "app.example.com")
        XCTAssertEqual(state.displayDestination, "https://app.example.com/api/health-sync")
        XCTAssertNotNil(state.endpointURL)

        let withPort = StoredHealthSyncState(endpoint: "https://app.example.com:8443/api/health-sync", token: "secret-token")
        XCTAssertEqual(withPort.displayHost, "app.example.com:8443")
        XCTAssertEqual(withPort.displayDestination, "https://app.example.com:8443/api/health-sync")
    }
}
