import Foundation

enum HealthSyncClientError: LocalizedError, Equatable, Sendable {
    case invalidEndpoint
    case invalidCredential
    case invalidPayload(String)
    case redirectBlocked
    case unauthorized
    case httpStatus(Int)
    case invalidResponse
    case invalidTokenResponse
    case networkFailure

    var errorDescription: String? {
        switch self {
        case .invalidEndpoint:
            return "Sync endpoint must be a valid HTTPS /api/health-sync URL."
        case .invalidCredential:
            return "The pairing code or saved token is invalid."
        case .invalidPayload(let detail):
            return detail
        case .redirectBlocked:
            return "Sync endpoint attempted a redirect, which is blocked for security."
        case .unauthorized:
            return "The server rejected the pairing code or saved token."
        case .httpStatus(let code):
            return "Sync failed with HTTP status \(code)."
        case .invalidResponse:
            return "The server returned an unexpected response."
        case .invalidTokenResponse:
            return "The server did not return a valid pairing token."
        case .networkFailure:
            return "Could not reach the sync server. Check your connection and try again."
        }
    }
}

enum HealthSyncUploadOutcome: Equatable, Sendable {
    case success
    case unauthorized
}

enum HealthSyncRequestBuilder {
    static let pairBody = Data(#"{"action":"pair"}"#.utf8)

    static func makePairingRequest(endpointURL: URL, pairingCode: String) throws -> URLRequest {
        let validatedURL = try HealthSyncParser.validateEndpointURL(endpointURL)
        guard !pairingCode.isEmpty, pairingCode.utf8.count <= HealthSyncParser.maxPairingCodeLength else {
            throw HealthSyncClientError.invalidCredential
        }
        guard pairingCode.unicodeScalars.allSatisfy({ $0.value >= 0x21 && $0.value <= 0x7E }) else {
            throw HealthSyncClientError.invalidCredential
        }

        var request = URLRequest(url: validatedURL)
        request.httpMethod = "POST"
        request.httpBody = pairBody
        request.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        request.setValue("Bearer \(pairingCode)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }

    static func makeUploadRequest(endpointURL: URL, token: String, healthFileJSON: Data) throws -> URLRequest {
        let validatedURL = try HealthSyncParser.validateEndpointURL(endpointURL)
        guard HealthSyncParser.isValidToken(token) else {
            throw HealthSyncClientError.invalidCredential
        }
        guard !healthFileJSON.isEmpty else {
            throw HealthSyncClientError.invalidPayload("Export JSON is empty.")
        }
        guard healthFileJSON.count <= HealthExportContract.maxFileBytes else {
            throw HealthSyncClientError.invalidPayload("Export JSON exceeds the \(HealthExportContract.maxFileBytes)-byte limit.")
        }

        var request = URLRequest(url: validatedURL)
        request.httpMethod = "POST"
        request.httpBody = healthFileJSON
        request.cachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        return request
    }
}

private final class NoRedirectSessionDelegate: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession,
        task: URLSessionTask,
        willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest,
        completionHandler: @escaping (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}

/// HTTPS-only, no-redirect, ephemeral URLSession client for pairing and daily-totals upload.
/// Never logs URLs, headers, pairing codes, tokens, or response bodies.
final class HealthSyncClient: @unchecked Sendable {
    private let session: URLSession
    private let delegate: NoRedirectSessionDelegate

    init(configuration: URLSessionConfiguration? = nil) {
        let delegate = NoRedirectSessionDelegate()
        let config = configuration ?? Self.defaultConfiguration()
        self.delegate = delegate
        self.session = URLSession(configuration: config, delegate: delegate, delegateQueue: nil)
    }

    deinit {
        session.invalidateAndCancel()
    }

    static func defaultConfiguration() -> URLSessionConfiguration {
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        config.requestCachePolicy = .reloadIgnoringLocalAndRemoteCacheData
        config.timeoutIntervalForRequest = 15
        config.timeoutIntervalForResource = 30
        config.waitsForConnectivity = false
        return config
    }

    /// Step 1: POST exact endpoint with `Authorization: Bearer CODE` and `{"action":"pair"}`.
    /// Returns the issued bearer token on HTTP 200.
    func pair(endpointURL: URL, pairingCode: String) async throws -> String {
        let request: URLRequest
        do {
            request = try HealthSyncRequestBuilder.makePairingRequest(
                endpointURL: endpointURL,
                pairingCode: pairingCode
            )
        } catch let error as HealthSyncClientError {
            throw error
        } catch {
            throw HealthSyncClientError.invalidEndpoint
        }

        let (data, httpResponse) = try await send(request)
        if (300...399).contains(httpResponse.statusCode) {
            throw HealthSyncClientError.redirectBlocked
        }
        if httpResponse.statusCode == 401 || httpResponse.statusCode == 403 {
            throw HealthSyncClientError.unauthorized
        }
        guard httpResponse.statusCode == 200 else {
            throw HealthSyncClientError.httpStatus(httpResponse.statusCode)
        }
        do {
            return try HealthSyncParser.extractToken(from: data)
        } catch {
            throw HealthSyncClientError.invalidTokenResponse
        }
    }

    /// Step 2: Separate POST to the same exact endpoint with `Authorization: Bearer token`
    /// and the raw `healthFile` JSON body (`version`, `source`, `days`).
    func upload(endpointURL: URL, token: String, healthFileJSON: Data) async throws -> HealthSyncUploadOutcome {
        let request: URLRequest
        do {
            request = try HealthSyncRequestBuilder.makeUploadRequest(
                endpointURL: endpointURL,
                token: token,
                healthFileJSON: healthFileJSON
            )
        } catch let error as HealthSyncClientError {
            throw error
        } catch {
            throw HealthSyncClientError.invalidEndpoint
        }

        let (_, httpResponse) = try await send(request)
        if (300...399).contains(httpResponse.statusCode) {
            throw HealthSyncClientError.redirectBlocked
        }
        if httpResponse.statusCode == 200 {
            return .success
        }
        if httpResponse.statusCode == 401 {
            return .unauthorized
        }
        throw HealthSyncClientError.httpStatus(httpResponse.statusCode)
    }

    private func send(_ request: URLRequest) async throws -> (Data, HTTPURLResponse) {
        do {
            let (bytes, response) = try await session.bytes(for: request)
            guard let httpResponse = response as? HTTPURLResponse else {
                throw HealthSyncClientError.invalidResponse
            }
            // The endpoint is pasted by the user. Bound even chunked or compressed replies.
            var data = Data()
            for try await byte in bytes {
                guard data.count < 65_536 else {
                    bytes.task.cancel()
                    throw HealthSyncClientError.invalidResponse
                }
                data.append(byte)
            }
            return (data, httpResponse)
        } catch let error as HealthSyncClientError {
            throw error
        } catch {
            throw HealthSyncClientError.networkFailure
        }
    }
}
