import ExpoModulesCore
import UIKit

/// The iPhone Duo fold, as the division reserved region of the key window's root view.
/// `UIViewReservedRegion` exists from iOS 27.1; earlier systems have none, so every
/// call reports "no region" there instead of failing.
public class FoldRegionModule: Module {
  private var observer: NSObjectProtocol?
  private var poseTimer: DispatchSourceTimer?
  private var didRegisterTraits = false
  private var sentPose: NSDictionary?

  public func definition() -> ModuleDefinition {
    Name("FoldRegion")

    Events("onChange")

    AsyncFunction("getPose") { (promise: Promise) in
      promise.resolve(Self.pose())
      // JS drops this answer if an event overtook it, so the next tick sends the pose again.
      self.sentPose = nil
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
      self.sentPose = nil
      if let observer = self.observer { NotificationCenter.default.removeObserver(observer) }
      self.observer = nil
    }
    if Thread.isMainThread { stop() } else { DispatchQueue.main.async(execute: stop) }
  }

  /// React cannot measure a native toolbar item. The item keeps the label React gave it; the views
  /// UIKit draws for it only carry one while an assistive technology is running (#1959).
  private static func barItemFrame(label: String) -> [String: Double]? {
    guard #available(iOS 17.0, *), let window = appWindow(), let root = window.rootViewController
    else { return nil }
    for controller in shownControllers(from: root) {
      let item = controller.navigationItem
      let items = (item.leftBarButtonItems ?? []) + (item.rightBarButtonItems ?? [])
      for button in items where button.accessibilityLabel == label && !button.isHidden {
        // An item folded into the bar's overflow menu has no place of its own.
        if let frame = button.frame(in: window), frame.width > 0, frame.height > 0 {
          return ["x": frame.minX, "y": frame.minY, "width": frame.width, "height": frame.height]
        }
      }
    }
    return nil
  }

  /// Every controller on screen, the topmost first: a sheet's button wins over the page under it.
  private static func shownControllers(from root: UIViewController) -> [UIViewController] {
    let presented = root.presentedViewController.map(shownControllers) ?? []
    let nested = root.children.reversed().flatMap(shownControllers)
    let isShown = root.viewIfLoaded?.window != nil
    return presented + nested + (isShown ? [root] : [])
  }

  private func sendPose() {
    let pose = Self.pose()
    guard sentPose?.isEqual(to: pose) != true else { return }
    sentPose = pose as NSDictionary
    sendEvent("onChange", pose)
  }

  private static func pose() -> [String: Any] {
    let divisionRegion: Any = region(division: true).map { $0 as Any } ?? NSNull()
    let edge: Any = verticalBarEdge().map { $0 as Any } ?? NSNull()
    let occlusionRegion: Any = region(division: false).map { $0 as Any } ?? NSNull()
    return ["region": divisionRegion, "barEdge": edge, "occlusion": occlusionRegion]
  }

  @MainActor
  private func watchTraits() {
    guard !didRegisterTraits, #available(iOS 17.0, *), let window = Self.appWindow() else { return }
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
      guard let window = appWindow() else { return }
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

  /// An alert has its own key window above the app's.
  private static func appWindow() -> UIWindow? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap { $0.windows }
      .filter { $0.windowLevel == .normal }
    return windows.first { $0.isKeyWindow } ?? windows.first { !$0.isHidden }
  }

  private static func region(division: Bool) -> [String: Any]? {
    guard #available(iOS 27.1, *) else { return nil }
    var result: [String: Any]?
    let read = {
      guard let root = appWindow()?.rootViewController?.view else { return }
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
