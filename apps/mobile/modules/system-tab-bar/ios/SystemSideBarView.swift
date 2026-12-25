import ExpoModulesCore
import UIKit

/// H55 (#1360): the side column of a foldable iPhone, drawn by a system tab bar
/// controller so the glass, the placement around the camera and the lens are UIKit's.
/// It covers the window with clear pages and takes touches only on its bar.
final class SystemSideBarView: ExpoView, UITabBarControllerDelegate {
  private static let overflowId = "overflow"

  var items: [SystemTabItem] = []
  var selectedIndex = -1
  var tint: UIColor = .tintColor
  var colorScheme = "auto"
  var overflow: SystemOverflow?

  let onTabPress = EventDispatcher()
  let onOverflowSelect = EventDispatcher()
  private let controller = LaidOutTabBarController()
  private let images = TabImages()
  /// Invisible, over the overflow tab: it takes the touch, so UIKit anchors the menu there.
  private let anchor = UIButton()
  private var identifiers: [String] = []

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    backgroundColor = .clear
    controller.delegate = self
    controller.onLayout = { [weak self] in self?.placeAnchor() }
    controller.view.backgroundColor = .clear
    // See `resizeController`.
    controller.view.autoresizingMask = []
    images.onLoad = { [weak self] in self?.apply() }
    anchor.showsMenuAsPrimaryAction = true
    anchor.isAccessibilityElement = false
    addSubview(anchor)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    setNeedsLayout()
  }

  /// Attached at layout, not on entering the window: a page covered while the phone unfolds comes
  /// back with its old size and grows in the same pass. A tab bar controller that is narrower than
  /// the window, even for that moment, loses its side column until the next resize (H55, #1923).
  private func attachController() {
    guard window != nil, !bounds.isEmpty, let parent = owningViewController() else { return }
    if controller.parent === parent {
      if controller.view.superview !== self {
        insertSubview(controller.view, at: 0)
      }
      return
    }
    if controller.parent != nil {
      detachController()
    }
    parent.addChild(controller)
    resizeController()
    insertSubview(controller.view, at: 0)
    controller.didMove(toParent: parent)
  }

  override func willMove(toWindow newWindow: UIWindow?) {
    super.willMove(toWindow: newWindow)
    guard newWindow == nil else { return }
    detachController()
  }

  private func detachController() {
    guard controller.parent != nil else { return }
    controller.willMove(toParent: nil)
    controller.view.removeFromSuperview()
    controller.removeFromParent()
  }

  private func owningViewController() -> UIViewController? {
    var responder: UIResponder? = next
    while let current = responder {
      if let found = current as? UIViewController { return found }
      responder = current.next
    }
    return nil
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    attachController()
    if controller.parent != nil {
      resizeController()
    }
    placeAnchor()
  }

  /// Sized only at layout, never by autoresizing or to an empty size, for the same reason: React
  /// Native gives a hidden subtree an empty frame and can restore it in one pass.
  private func resizeController() {
    guard !bounds.isEmpty else { return }
    controller.view.frame = bounds
  }

  /// A menu opens from where its button stood before the touch, so the anchor cannot
  /// wait for the press to move.
  private func placeAnchor() {
    guard #available(iOS 18.0, *), let frame = overflowFrame(), anchor.frame != frame else { return }
    anchor.frame = frame
    bringSubviewToFront(anchor)
  }

  @available(iOS 18.0, *)
  private func overflowFrame() -> CGRect? {
    controller.tab(forIdentifier: Self.overflowId)?.frame(in: self)
  }

  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    guard #available(iOS 18.0, *) else { return nil }
    placeAnchor()
    for tab in controller.tabs {
      guard let frame = tab.frame(in: self), frame.insetBy(dx: -4, dy: -4).contains(point) else {
        continue
      }
      return tab.identifier == Self.overflowId ? anchor : super.hitTest(point, with: event)
    }
    return nil
  }

  func apply() {
    // Only a foldable iPhone mounts this view, and those run a newer system.
    guard #available(iOS 26.1, *) else { return }
    controller.view.tintColor = tint
    controller.overrideUserInterfaceStyle =
      colorScheme == "dark" ? .dark : colorScheme == "light" ? .light : .unspecified
    let wanted = items.indices.map(String.init) + (overflow == nil ? [] : [Self.overflowId])
    if wanted != identifiers {
      identifiers = wanted
      controller.tabs = wanted.map { identifier in
        UITab(title: "", image: nil, identifier: identifier) { _ in
          let page = UIViewController()
          page.view.backgroundColor = .clear
          return page
        }
      }
      if overflow != nil, #available(iOS 27.0, *) {
        controller.prominentTabIdentifier = Self.overflowId
      }
    }
    for (index, item) in items.enumerated() {
      guard let tab = controller.tab(forIdentifier: String(index)) else { continue }
      let pair = images.images(for: item, tint: tint, traits: traitCollection)
      tab.title = item.title
      tab.accessibilityIdentifier = item.testID
      tab.image = pair.normal
      tab.selectedImage = pair.selected
    }
    if let overflow, let tab = controller.tab(forIdentifier: Self.overflowId) {
      tab.title = overflow.title
      tab.accessibilityIdentifier = overflow.testID
      tab.image = TabImages.symbol(overflow.symbol)
      anchor.menu = UIMenu(
        children: overflow.items.map { item in
          UIAction(
            title: item.title, image: UIImage(systemName: item.symbol),
            state: item.selected ? .on : .off
          ) { [weak self] _ in self?.onOverflowSelect(["id": item.id]) }
        })
    }
    select()
    // The bar lays its tabs out after this pass.
    DispatchQueue.main.async { [weak self] in self?.placeAnchor() }
  }

  @available(iOS 18.0, *)
  private func select() {
    let identifier =
      overflow?.selected == true ? Self.overflowId : selectedIndex >= 0 ? String(selectedIndex) : nil
    if let identifier, let tab = controller.tab(forIdentifier: identifier),
      controller.selectedTab !== tab
    {
      controller.selectedTab = tab
    }
  }

  @available(iOS 18.0, *)
  func tabBarController(_ tabBarController: UITabBarController, shouldSelectTab tab: UITab) -> Bool {
    if let index = Int(tab.identifier) { onTabPress(["index": index]) }
    // The route owns the selection: it comes back through the props.
    return false
  }
}

private final class LaidOutTabBarController: UITabBarController {
  var onLayout: () -> Void = {}

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    onLayout()
  }
}
