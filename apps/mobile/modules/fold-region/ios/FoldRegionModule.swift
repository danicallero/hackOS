import ExpoModulesCore
import UIKit

/// The iPhone Duo fold, as the division reserved region of the key window's root view.
/// `UIViewReservedRegion` exists from iOS 27.1; earlier systems have none, so every
/// call reports "no region" there instead of failing.
public class FoldRegionModule: Module {
  private var observer: NSObjectProtocol?
  private var poseTimer: DispatchSourceTimer?
  private var didRegisterTraits = false

  public func definition() -> ModuleDefinition {
    Name("FoldRegion")

    Events("onChange")

    AsyncFunction("getPose") { (promise: Promise) in
      promise.resolve(Self.pose())
    }.runOnQueue(.main)

    AsyncFunction("barItemFrame") { (label: String, promise: Promise) in
      promise.resolve(Self.barItemFrame(label: label))
    }.runOnQueue(.main)

    OnStartObserving {
      self.startObserving()
    }

    OnStopObserving {
      self.stopObserving()
    }
  }

  private func startObserving() {
    let start = { [weak self] in
      guard let self, self.poseTimer == nil else { return }
      self.observer = NotificationCenter.default.addObserver(
        forName: UIApplication.didBecomeActiveNotification,
        object: nil,
        queue: .main
      ) { [weak self] _ in
        self?.sendPose()
      }
      MainActor.assumeIsolated { self.watchTraits() }
      self.sendPose()

      let timer = DispatchSource.makeTimerSource(queue: .main)
      timer.schedule(deadline: .now() + .milliseconds(400), repeating: .milliseconds(400))
      timer.setEventHandler { [weak self] in self?.sendPose() }
      timer.resume()
      self.poseTimer = timer
    }
    if Thread.isMainThread { start() } else { DispatchQueue.main.async(execute: start) }
  }

  private func stopObserving() {
    let stop = { [weak self] in
      guard let self else { return }
      self.poseTimer?.cancel()
      self.poseTimer = nil
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }
    if Thread.isMainThread { stop() } else { DispatchQueue.main.async(execute: stop) }
  }

  /// The window frame of a native navigation-bar item, found by its accessibility label: React
  /// cannot measure a toolbar item, and the card of the wallet grows from, and returns to, it.
  private static func barItemFrame(label: String) -> [String: Double]? {
    guard let window = keyWindow() else { return nil }
    func inNavigationBar(_ view: UIView) -> Bool {
      var ancestor: UIView? = view
      while let current = ancestor {
        let name = String(describing: type(of: current))
        if current is UINavigationBar || name.contains("NavigationBar") || name.contains("ButtonBar") {
          return true
        }
        ancestor = current.superview
      }
      return false
    }
    func search(_ view: UIView) -> UIView? {
      if view.accessibilityLabel == label, !view.isHidden, inNavigationBar(view),
        view.bounds.width > 0
      {
        return view
      }
      for child in view.subviews {
        if let found = search(child) { return found }
      }
      return nil
    }
    guard let item = search(window) else { return nil }
    let frame = item.convert(item.bounds, to: nil)
    return ["x": frame.minX, "y": frame.minY, "width": frame.width, "height": frame.height]
  }

  private func sendPose() {
    sendEvent("onChange", Self.pose())
  }

  private static func pose() -> [String: Any] {
    let divisionRegion: Any = region(division: true).map { $0 as Any } ?? NSNull()
    let edge: Any = verticalBarEdge().map { $0 as Any } ?? NSNull()
    let occlusionRegion: Any = region(division: false).map { $0 as Any } ?? NSNull()
    return ["region": divisionRegion, "barEdge": edge, "occlusion": occlusionRegion]
  }

  /// Pose changes reach an app as trait and geometry changes, so the window's traits are
  /// watched and the region is re-read on each.
  @MainActor
  private func watchTraits() {
    guard !didRegisterTraits, #available(iOS 17.0, *), let window = Self.keyWindow() else { return }
    didRegisterTraits = true
    window.registerForTraitChanges(
      [UITraitHorizontalSizeClass.self, UITraitVerticalSizeClass.self, UITraitUserInterfaceIdiom.self]
    ) { [weak self] (_: UIWindow, _) in
      self?.sendPose()
    }
  }

  private static func verticalBarEdge() -> String? {
    var result: String?
    let read = {
      guard let window = keyWindow() else { return }
      if #available(iOS 27.1, *) {
        switch window.traitCollection.verticalBarEdge {
        case .leading: result = "left"
        case .trailing: result = "right"
        default: break
        }
      }
      if result == nil, let screen = window.windowScene?.screen {
        // Split View: the app fills one half. The system puts controls on each app's outer
        // edge, so the half's position on the display says which side the column is on.
        let frame = window.convert(window.bounds, to: screen.coordinateSpace)
        let narrower = frame.width < screen.bounds.width - 100
        if narrower && frame.minX < 1 { result = "left" }
        else if narrower && frame.maxX > screen.bounds.width - 1 { result = "right" }
      }
    }
    read()
    return result
  }

  private static func keyWindow() -> UIWindow? {
    UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .first { $0.isKeyWindow }
  }

  private static func region(division: Bool) -> [String: Any]? {
    guard #available(iOS 27.1, *) else { return nil }
    var result: [String: Any]?
    let read = {
      guard let root = keyWindow()?.rootViewController?.view else { return }
      let regions = division ? root.reservedRegions(kind: .division) : root.reservedRegions(kind: .occlusion)
      guard let region = regions.first(where: { $0.isActive }) else {
        return
      }
      result = [
        "x": region.frame.origin.x,
        "y": region.frame.origin.y,
        "width": region.frame.size.width,
        "height": region.frame.size.height,
      ]
    }
    read()
    return result
  }
}
