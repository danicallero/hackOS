import ExpoModulesCore
import UIKit

/// JS owns routing: a press is reported and `selectedIndex` follows the route.
final class SystemTabBarView: ExpoView, UITabBarDelegate {
  /// A tab bar draws its glass this far in from each side of its frame.
  private static let glassInset: CGFloat = 21
  private static let accessoryGap: CGFloat = 8
  private static let phoneGlassHeight: CGFloat = 62

  var items: [SystemTabItem] = []
  var selectedIndex = -1
  var tint: UIColor = .tintColor
  var colorScheme = "auto"
  var hasAccessory = false { didSet { setNeedsLayout() } }

  let onTabPress = EventDispatcher()
  let onGlassLayout = EventDispatcher()
  private let tabBar = UITabBar()
  private let images = TabImages()
  private var reported = CGRect.null

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = false
    tabBar.delegate = self
    images.onLoad = { [weak self] in self?.apply() }
    addSubview(tabBar)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    let width = bounds.width
    let accessory = hasAccessory ? Self.phoneGlassHeight + Self.accessoryGap : 0
    tabBar.frame = CGRect(x: 0, y: 0, width: width - accessory, height: bounds.height)
    tabBar.layoutIfNeeded()
    var glass = glassFrame()
    // Where the glass is narrower than the room (iPad), the bar and its accessory are
    // centered as one group.
    if glass.width < tabBar.frame.width - 2 * Self.glassInset - 1 {
      let group = glass.width + (hasAccessory ? Self.accessoryGap + glass.height : 0)
      tabBar.frame = CGRect(
        x: (width - group) / 2 - Self.glassInset, y: 0,
        width: glass.width + 2 * Self.glassInset, height: bounds.height)
      tabBar.layoutIfNeeded()
      glass = glassFrame()
    }
    let frame = glass.offsetBy(dx: tabBar.frame.minX, dy: tabBar.frame.minY)
    guard frame != reported, width > 0 else { return }
    reported = frame
    onGlassLayout([
      "x": frame.minX, "y": frame.minY, "width": frame.width, "height": frame.height,
    ])
  }

  /// The bar's frame spans the window, wider than its glass: beside it the page takes the touch.
  override func hitTest(_ point: CGPoint, with event: UIEvent?) -> UIView? {
    let glass = glassFrame().offsetBy(dx: tabBar.frame.minX, dy: tabBar.frame.minY)
    guard glass.insetBy(dx: -4, dy: -4).contains(point) else { return nil }
    return super.hitTest(point, with: event)
  }

  private func glassFrame() -> CGRect {
    let platter = tabBar.subviews.first { String(describing: type(of: $0)).contains("Platter") }
    return platter?.frame
      ?? CGRect(
        x: Self.glassInset, y: 0, width: tabBar.bounds.width - 2 * Self.glassInset,
        height: Self.phoneGlassHeight)
  }

  func apply() {
    tabBar.tintColor = tint
    tabBar.overrideUserInterfaceStyle =
      colorScheme == "dark" ? .dark : colorScheme == "light" ? .light : .unspecified
    var bars = tabBar.items ?? []
    if bars.count != items.count {
      bars = items.indices.map { UITabBarItem(title: nil, image: nil, tag: $0) }
      tabBar.items = bars
    }
    for (bar, item) in zip(bars, items) {
      bar.title = item.title
      bar.accessibilityIdentifier = item.testID
      let pair = images.images(for: item, tint: tint, traits: traitCollection)
      bar.image = pair.normal
      bar.selectedImage = pair.selected
    }
    tabBar.selectedItem = bars.indices.contains(selectedIndex) ? bars[selectedIndex] : nil
    setNeedsLayout()
  }

  func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
    onTabPress(["index": item.tag])
  }
}
