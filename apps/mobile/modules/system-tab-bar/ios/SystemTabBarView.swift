import ExpoModulesCore
import UIKit

/// The system draws the glass, the pressed lens, the drag and the accessibility.
/// JS owns routing: a press is reported and `selectedIndex` follows the route.
final class SystemTabBarView: ExpoView, UITabBarDelegate {
  private static let pictureSide: CGFloat = 24

  var items: [SystemTabItem] = []
  var selectedIndex = -1
  var tint: UIColor = .tintColor
  var colorScheme = "auto"

  let onTabPress = EventDispatcher()
  private let tabBar = UITabBar()
  private var pictures: [String: UIImage] = [:]
  private var requested: Set<String> = []

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    clipsToBounds = false
    tabBar.delegate = self
    addSubview(tabBar)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    tabBar.frame = bounds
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
      if let picture = item.picture {
        load(picture.uri, headers: picture.headers)
        load(picture.fallbackUri, headers: [:])
        let image = pictures[picture.uri] ?? pictures[picture.fallbackUri]
        bar.image = image.map { circle($0, ring: nil) } ?? UIImage(systemName: item.symbol)
        bar.selectedImage = image.map { circle($0, ring: tint) } ?? bar.image
      } else {
        bar.image = UIImage(systemName: item.symbol)
        bar.selectedImage = UIImage(systemName: item.selectedSymbol)
      }
    }
    tabBar.selectedItem = bars.indices.contains(selectedIndex) ? bars[selectedIndex] : nil
  }

  func tabBar(_ tabBar: UITabBar, didSelect item: UITabBarItem) {
    onTabPress(["index": item.tag])
  }

  private func load(_ uri: String, headers: [String: String]) {
    guard !uri.isEmpty, !requested.contains(uri), let url = URL(string: uri) else { return }
    requested.insert(uri)
    var request = URLRequest(url: url)
    headers.forEach { request.setValue($1, forHTTPHeaderField: $0) }
    URLSession.shared.dataTask(with: request) { [weak self] data, _, _ in
      let image = data.flatMap(UIImage.init(data:))
      DispatchQueue.main.async {
        guard let self else { return }
        guard let image else {
          // Retried the next time the props change.
          self.requested.remove(uri)
          return
        }
        self.pictures[uri] = image
        self.apply()
      }
    }.resume()
  }

  /// Round, aspect-filled and never tinted; the selected one gets a ring in the tint.
  private func circle(_ image: UIImage, ring: UIColor?) -> UIImage {
    let side = Self.pictureSide + 4
    let bounds = CGRect(x: 0, y: 0, width: side, height: side)
    return UIGraphicsImageRenderer(bounds: bounds).image { context in
      if let ring {
        ring.resolvedColor(with: traitCollection).setStroke()
        let path = UIBezierPath(ovalIn: bounds.insetBy(dx: 0.75, dy: 0.75))
        path.lineWidth = 1.5
        path.stroke()
      }
      let inner = bounds.insetBy(dx: 2, dy: 2)
      context.cgContext.addEllipse(in: inner)
      context.cgContext.clip()
      let scale = max(inner.width / image.size.width, inner.height / image.size.height)
      let size = CGSize(width: image.size.width * scale, height: image.size.height * scale)
      image.draw(in: CGRect(
        x: inner.midX - size.width / 2, y: inner.midY - size.height / 2,
        width: size.width, height: size.height))
    }.withRenderingMode(.alwaysOriginal)
  }
}
