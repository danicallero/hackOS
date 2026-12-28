import UIKit

/// H55: UIKit places a bar's items by the safe area of its navigation controller. The page cannot
/// do it from its own side: the search button stands after any space put among the items, and
/// neither the margins of the bar nor the safe area of the screen moves them (iOS 27).
final class BarColumnView: UIView {
  private let page = BarColumnController()

  var trailingInset: CGFloat = 0 { didSet { page.trailingInset = trailingInset } }

  /// The controller stays only while the view is on screen: UIKit aborts when a view comes back into
  /// a window under another controller than the parent of its own.
  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      detach()
    } else if page.parent == nil, let screen = stackScreen() {
      screen.addChild(page)
      addSubview(page.view)
      page.didMove(toParent: screen)
      page.barChanged()
    }
  }

  private func detach() {
    guard page.parent != nil else { return }
    page.willMove(toParent: nil)
    page.view.removeFromSuperview()
    page.removeFromParent()
    page.barChanged()
  }

  private func stackScreen() -> UIViewController? {
    var responder = next
    while let current = responder {
      if let controller = current as? UIViewController, controller.parent is UINavigationController {
        return controller
      }
      responder = current.next
    }
    return nil
  }
}

/// The stack is shared by its pages, and its bar follows the one on top. A page that left the stack
/// comes back into the window for a moment while it is taken apart, without a word to the one on
/// top, so the bar is read again once the stack has settled.
private final class BarColumnController: UIViewController {
  var trailingInset: CGFloat = 0 { didSet { placeItems() } }
  private weak var stack: UINavigationController?

  override func loadView() {
    view = UIView()
    view.isHidden = true
  }

  override func viewWillAppear(_ animated: Bool) {
    super.viewWillAppear(animated)
    barChanged()
  }

  override func viewDidAppear(_ animated: Bool) {
    super.viewDidAppear(animated)
    barChanged()
  }

  override func viewWillDisappear(_ animated: Bool) {
    super.viewWillDisappear(animated)
    barChanged()
  }

  func barChanged() {
    stack = navigationController ?? stack
    placeItems()
    DispatchQueue.main.async { self.placeItems() }
  }

  private func placeItems() {
    guard let stack else { return }
    let page = stack.topViewController?.children.lazy.compactMap { $0 as? BarColumnController }.first
    let inset = page?.trailingInset ?? 0
    if stack.additionalSafeAreaInsets.right != inset { stack.additionalSafeAreaInsets.right = inset }
  }
}
