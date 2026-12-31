import Foundation
import Security

protocol HealthSyncCredentialStore: Sendable {
    func load() -> StoredHealthSyncState?
    func save(_ state: StoredHealthSyncState) throws
    func clear() throws
}

enum HealthSyncKeychainError: LocalizedError, Equatable, Sendable {
    case saveFailed(OSStatus)
    case deleteFailed(OSStatus)

    var errorDescription: String? {
        switch self {
        case .saveFailed:
            return "Could not save sync credentials in the iOS Keychain."
        case .deleteFailed:
            return "Could not remove saved sync credentials from the iOS Keychain."
        }
    }
}

/// Device-only Keychain store for the automatic sync endpoint, bearer token, opt-in flag,
/// and last-synced timestamp. Never logs values and never writes to UserDefaults or iCloud.
final class KeychainHealthSyncCredentialStore: HealthSyncCredentialStore, Sendable {
    private let service: String
    private let account: String

    init(
        service: String = "com.geezsquad.healthcompanion.sync",
        account: String = "connection"
    ) {
        self.service = service
        self.account = account
    }

    func load() -> StoredHealthSyncState? {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: account,
            kSecReturnData: true,
            kSecMatchLimit: kSecMatchLimitOne,
        ]

        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let data = result as? Data else {
            return nil
        }

        guard let state = try? JSONDecoder().decode(StoredHealthSyncState.self, from: data) else {
            return nil
        }
        guard state.endpointURL != nil, HealthSyncParser.isValidToken(state.token) else {
            return nil
        }
        return state
    }

    func save(_ state: StoredHealthSyncState) throws {
        let data = try JSONEncoder().encode(state)
        let matchQuery: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: account,
        ]

        let attributesToUpdate: [CFString: Any] = [
            kSecValueData: data,
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
        ]

        let updateStatus = SecItemUpdate(matchQuery as CFDictionary, attributesToUpdate as CFDictionary)
        if updateStatus == errSecSuccess {
            return
        }
        if updateStatus != errSecItemNotFound {
            throw HealthSyncKeychainError.saveFailed(updateStatus)
        }

        var addQuery = matchQuery
        addQuery[kSecValueData] = data
        addQuery[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly

        let addStatus = SecItemAdd(addQuery as CFDictionary, nil)
        guard addStatus == errSecSuccess else {
            throw HealthSyncKeychainError.saveFailed(addStatus)
        }
    }

    func clear() throws {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: account,
        ]
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else {
            throw HealthSyncKeychainError.deleteFailed(status)
        }
    }
}
