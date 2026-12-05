import UIKit

/// The images of a tab item: SF symbols, or a round account picture loaded once.
final class TabImages {
  private static let pictureSide: CGFloat = 22
  /// Lighter than the system's default, which reads oversized beside the overflow circle.
  private static let symbolConfiguration = UIImage.SymbolConfiguration(pointSize: 15, weight: .medium)

  var onLoad: () -> Void = {}
  private var pictures: [String: UIImage] = [:]
  private var requested: Set<String> = []

  static func symbol(_ name: String) -> UIImage? {
    UIImage(systemName: name, withConfiguration: symbolConfiguration)
  }

  func images(
    for item: SystemTabItem, tint: UIColor, traits: UITraitCollection
  ) -> (normal: UIImage?, selected: UIImage?) {
    guard let picture = item.picture else {
      return (Self.symbol(item.symbol), Self.symbol(item.selectedSymbol))
    }
    load(picture.uri, headers: picture.headers)
    load(picture.fallbackUri, headers: [:])
    guard let image = pictures[picture.uri] ?? pictures[picture.fallbackUri] else {
      return (Self.symbol(item.symbol), Self.symbol(item.selectedSymbol))
    }
    return (circle(image, ring: nil, traits: traits), circle(image, ring: tint, traits: traits))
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
        self.onLoad()
      }
    }.resume()
  }

  /// Round, aspect-filled and never tinted; the selected one gets a ring in the tint.
  private func circle(_ image: UIImage, ring: UIColor?, traits: UITraitCollection) -> UIImage {
    let side = Self.pictureSide + 4
    let bounds = CGRect(x: 0, y: 0, width: side, height: side)
    return UIGraphicsImageRenderer(bounds: bounds).image { context in
      if let ring {
        ring.resolvedColor(with: traits).setStroke()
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
