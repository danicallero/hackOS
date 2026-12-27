import ExpoModulesCore
import UIKit

private let shortcutPressed = Notification.Name("HackosHardwareShortcutPressed")

extension UIViewController {
  @objc fileprivate func hackosShortcut(_ command: UIKeyCommand) {
    NotificationCenter.default.post(name: shortcutPressed, object: command.propertyList)
  }
}

/// The responder chain delivers these only while no text field holds the keys. No
/// discoverability title, so the system's shortcut overlay adds no visible copy.
public class HardwareShortcutsModule: Module {
  private var observer: NSObjectProtocol?
  private var installed: [UIKeyCommand] = []
  private weak var host: UIViewController?

  public func definition() -> ModuleDefinition {
    Name("HardwareShortcuts")

    Events("onShortcut")

    OnCreate {
      self.observer = NotificationCenter.default.addObserver(
        forName: shortcutPressed, object: nil, queue: .main
      ) { [weak self] notification in
        guard let id = notification.object as? String else { return }
        self?.sendEvent("onShortcut", ["id": id])
      }
    }

    Function("setShortcuts") { (items: [[String: String]]) in
      // Never `sync`: the main thread may be waiting for the JS thread that calls this.
      DispatchQueue.main.async { self.install(items) }
    }

    OnDestroy {
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      DispatchQueue.main.async { self.install([]) }
    }
  }

  private func install(_ items: [[String: String]]) {
    guard let root = Self.appWindow()?.rootViewController else { return }
    if root !== host {
      installed.forEach { host?.removeKeyCommand($0) }
      installed = []
      host = root
    }
    installed.forEach { root.removeKeyCommand($0) }
    installed = items.compactMap { item in
      guard let id = item["id"], let input = item["input"] else { return nil }
      let command = UIKeyCommand(
        title: "", action: #selector(UIViewController.hackosShortcut(_:)), input: input, modifierFlags: .command,
        propertyList: id)
      command.wantsPriorityOverSystemBehavior = true
      return command
    }
    installed.forEach { root.addKeyCommand($0) }
  }

  /// An alert has its own key window above the app's.
  private static func appWindow() -> UIWindow? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .filter { $0.windowLevel == .normal }
    return windows.first { $0.isKeyWindow } ?? windows.first { !$0.isHidden }
  }
}
