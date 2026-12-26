import ExpoModulesCore
import UIKit

public class LargeTitleMarginModule: Module {
  public func definition() -> ModuleDefinition {
    Name("LargeTitleMargin")
    View(LargeTitleMarginView.self) {}
  }
}

private final class SystemMargins {
  let insets: NSDirectionalEdgeInsets
  let preservesSuperview: Bool

  init(of bar: UINavigationBar) {
    insets = bar.directionalLayoutMargins
    preservesSuperview = bar.preservesSuperviewLayoutMargins
  }

  func restore(to bar: UINavigationBar) {
    bar.preservesSuperviewLayoutMargins = preservesSuperview
    bar.directionalLayoutMargins = insets
  }
}

/// H55: UIKit starts a large title at the bar's own margin, whatever the width of the page, and no
/// screen option reaches that margin. React lays the innermost child out as the page's rows, and its
/// edges become the bar's margins. The buttons of the bar do not follow them.
final class LargeTitleMarginView: ExpoView {
  /// In order of arrival. During a push or a swipe back both pages are on screen and share one bar.
  private static var shown: [LargeTitleMarginView] = []
  private static let systemMargins = NSMapTable<UINavigationBar, SystemMargins>.weakToStrongObjects()

  private weak var bar: UINavigationBar?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    Self.shown.removeAll { $0 === self }
    if window != nil {
      Self.shown.append(self)
      apply()
    } else if let bar {
      self.bar = nil
      // After a cancelled swipe back the page that stays gets its own margins again.
      if let remaining = Self.shown.last(where: { $0.bar === bar }) {
        remaining.apply()
      } else if let margins = Self.systemMargins.object(forKey: bar) {
        margins.restore(to: bar)
        Self.systemMargins.removeObject(forKey: bar)
      }
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    if Self.shown.last(where: { $0.bar === bar }) === self { apply() }
  }

  private func apply() {
    guard window != nil, let bar = bar ?? navigationBar() else { return }
    self.bar = bar
    var row: UIView = self
    while let child = row.subviews.first { row = child }
    guard row !== self, row.bounds.width > 0 else { return }

    // Not against the bar: the page is off to one side of it while a push slides it in.
    let edges = row.convert(row.bounds, to: self)
    let rightToLeft = bar.effectiveUserInterfaceLayoutDirection == .rightToLeft
    let left = max(0, edges.minX)
    let right = max(0, bounds.width - edges.maxX)
    if Self.systemMargins.object(forKey: bar) == nil {
      Self.systemMargins.setObject(SystemMargins(of: bar), forKey: bar)
    }
    var margins = bar.directionalLayoutMargins
    // Otherwise the margins of the bar's container are a minimum, wider than the gutter of a pane.
    bar.preservesSuperviewLayoutMargins = false
    margins.leading = rightToLeft ? right : left
    margins.trailing = rightToLeft ? left : right
    if margins != bar.directionalLayoutMargins { bar.directionalLayoutMargins = margins }
  }

  private func navigationBar() -> UINavigationBar? {
    var responder = next
    while let current = responder {
      if let bar = (current as? UIViewController)?.navigationController?.navigationBar { return bar }
      responder = current.next
    }
    return nil
  }
}
