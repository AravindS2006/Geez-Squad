import Foundation

struct HealthSyncPairingInput: Equatable, Sendable {
    let endpointURL: URL
    let pairingCode: String
}

struct StoredHealthSyncState: Codable, Equatable, Sendable {
    let endpoint: String
    let token: String
    let isEnabled: Bool
    let lastSyncedAt: Date?

    init(
        endpoint: String,
        token: String,
        isEnabled: Bool = true,
        lastSyncedAt: Date? = nil
    ) {
        self.endpoint = endpoint
        self.token = token
        self.isEnabled = isEnabled
        self.lastSyncedAt = lastSyncedAt
    }

    var endpointURL: URL? {
        try? HealthSyncParser.validateEndpointString(endpoint)
    }

    var displayHost: String {
        guard let url = endpointURL, let host = url.host else { return "" }
        if let port = url.port {
            return "\(host):\(port)"
        }
        return host
    }

    var displayDestination: String {
        guard let url = endpointURL else { return "" }
        return url.absoluteString
    }
}

enum HealthSyncParseError: LocalizedError, Equatable, Sendable {
    case missingFragment
    case invalidEndpoint
    case insecureScheme
    case unexpectedPath
    case invalidPairingCode
    case invalidTokenResponse

    var errorDescription: String? {
        switch self {
        case .missingFragment:
            return "Paste the full pairing link including # and the pairing code."
        case .invalidEndpoint:
            return "The pairing link must contain a valid HTTPS endpoint with no credentials or query parameters."
        case .insecureScheme:
            return "Only HTTPS endpoints are allowed for automatic sync."
        case .unexpectedPath:
            return "The pairing endpoint path must be /api/health-sync."
        case .invalidPairingCode:
            return "The pairing code after # is missing or contains invalid characters."
        case .invalidTokenResponse:
            return "The server did not return a valid pairing token."
        }
    }
}

enum HealthSyncParser {
    static let expectedPath = "/api/health-sync"
    static let maxPairingCodeLength = 512
    static let maxTokenLength = 1024

    /// Splits a pasted `https://host/api/health-sync#CODE` string at `#` and validates both halves.
    /// Never includes the endpoint or pairing code in thrown error descriptions.
    static func parsePairingString(_ raw: String) throws -> HealthSyncPairingInput {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty else {
            throw HealthSyncParseError.missingFragment
        }

        let parts = trimmed.split(separator: "#", maxSplits: 2, omittingEmptySubsequences: false)
        guard parts.count == 2 else {
            throw HealthSyncParseError.missingFragment
        }

        let endpointString = String(parts[0])
        let codeString = String(parts[1])

        guard !endpointString.isEmpty, containsOnlyVisibleASCII(endpointString) else {
            throw HealthSyncParseError.invalidEndpoint
        }
        guard isValidBearerValue(codeString, maxLength: maxPairingCodeLength) else {
            throw HealthSyncParseError.invalidPairingCode
        }

        let endpointURL = try validateEndpointString(endpointString)
        return HealthSyncPairingInput(endpointURL: endpointURL, pairingCode: codeString)
    }

    /// Extracts the validated HTTPS destination (`https://host[:port]/api/health-sync`)
    /// from pasted pairing text without exposing the pairing code.
    static func previewDestination(from raw: String) -> String? {
        guard let parsed = try? parsePairingString(raw) else { return nil }
        return parsed.endpointURL.absoluteString
    }

    static func validateEndpointString(_ string: String) throws -> URL {
        guard containsOnlyVisibleASCII(string), let components = URLComponents(string: string) else {
            throw HealthSyncParseError.invalidEndpoint
        }
        return try validateEndpointComponents(components)
    }

    static func validateEndpointURL(_ url: URL) throws -> URL {
        guard containsOnlyVisibleASCII(url.absoluteString),
              let components = URLComponents(url: url, resolvingAgainstBaseURL: false) else {
            throw HealthSyncParseError.invalidEndpoint
        }
        return try validateEndpointComponents(components)
    }

    static func isValidToken(_ token: String) -> Bool {
        isValidBearerValue(token, maxLength: maxTokenLength)
    }

    static func extractToken(from data: Data) throws -> String {
        struct PairResponse: Decodable {
            let token: String
        }
        let decoded: PairResponse
        do {
            decoded = try JSONDecoder().decode(PairResponse.self, from: data)
        } catch {
            throw HealthSyncParseError.invalidTokenResponse
        }
        guard isValidToken(decoded.token) else {
            throw HealthSyncParseError.invalidTokenResponse
        }
        return decoded.token
    }

    private static func validateEndpointComponents(_ components: URLComponents) throws -> URL {
        guard let scheme = components.scheme?.lowercased(), !scheme.isEmpty else {
            throw HealthSyncParseError.invalidEndpoint
        }
        guard scheme == "https" else {
            throw HealthSyncParseError.insecureScheme
        }
        guard
            let host = components.host,
            !host.isEmpty,
            containsOnlyVisibleASCII(host),
            components.user == nil,
            components.password == nil,
            components.query == nil,
            components.fragment == nil
        else {
            throw HealthSyncParseError.invalidEndpoint
        }
        guard components.percentEncodedPath == expectedPath, components.path == expectedPath else {
            throw HealthSyncParseError.unexpectedPath
        }
        if let port = components.port, !(1...65535).contains(port) {
            throw HealthSyncParseError.invalidEndpoint
        }

        var normalized = components
        normalized.scheme = "https"
        guard let url = normalized.url,
              let finalComponents = URLComponents(url: url, resolvingAgainstBaseURL: false),
              finalComponents.percentEncodedPath == expectedPath,
              url.path == expectedPath else {
            throw HealthSyncParseError.invalidEndpoint
        }
        return url
    }

    private static func isValidBearerValue(_ value: String, maxLength: Int) -> Bool {
        guard !value.isEmpty, value.utf8.count <= maxLength else {
            return false
        }
        return containsOnlyVisibleASCII(value)
    }

    private static func containsOnlyVisibleASCII(_ value: String) -> Bool {
        guard !value.isEmpty else { return false }
        for scalar in value.unicodeScalars {
            if scalar.value < 0x21 || scalar.value > 0x7E {
                return false
            }
        }
        return true
    }
}
