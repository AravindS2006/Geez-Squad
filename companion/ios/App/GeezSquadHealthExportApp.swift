import SwiftUI
import UIKit

final class AppDelegate: NSObject, UIApplicationDelegate {
    @MainActor let viewModel = HealthExportViewModel()

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        Task { @MainActor [weak self] in
            await self?.viewModel.registerBackgroundObserversIfEnabled()
        }
        return true
    }
}

@main
struct GeezSquadHealthExportApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate

    var body: some Scene {
        WindowGroup {
            ContentView(viewModel: appDelegate.viewModel)
        }
    }
}
