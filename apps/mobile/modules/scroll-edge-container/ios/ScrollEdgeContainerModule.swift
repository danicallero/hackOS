import ExpoModulesCore
import UIKit

/** H45: UIKit extends the scroll edge behind a pinned date instead of painting a second material. */
public class ScrollEdgeContainerModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ScrollEdgeContainer")
    View(ScrollEdgeContainerView.self) {
      Prop("title") { (view: ScrollEdgeContainerView, value: String) in view.title = value }
      Prop("horizontalInset") { (view: ScrollEdgeContainerView, value: Double) in
        view.horizontalInset = CGFloat(value)
      }
      Prop("ground") { (view: ScrollEdgeContainerView, value: UIColor) in
        view.ground.backgroundColor = value
      }
      Prop("listShown") { (view: ScrollEdgeContainerView, value: Bool) in view.listShown = value }
    }
  }
}

final class ScrollEdgeContainerView: ExpoView {
  private let titleLabel = UILabel()
  var title: String = "" {
    didSet {
      titleLabel.text = title
      setNeedsLayout()
    }
  }
  var horizontalInset: CGFloat = 0 { didSet { setNeedsLayout() } }
  /// UIKit ignores for good an edge interaction added inside a transparent view, and the list is
  /// transparent until its first jump (#1989).
  var listShown = false { didSet { updatePinnedProtection() } }
  private var edgeInteraction: UIInteraction?
  private var pinnedContainer: UIView?
  /// The edge alone leaves cards readable behind the date. It stays in the list, because UIKit tints
  /// what the container holds and the page's colour would show as a band (#2018).
  let ground = UIView()

  /// UIKit fades content hardly at all behind a lone label, but fully behind a button that has a
  /// title: this blank one, never seen or touched, makes the soft edge cover the date (#1989).
  private let edgeShape: UIButton = {
    let button = UIButton(type: .system)
    button.setTitle("\u{00a0}", for: .normal)
    button.isAccessibilityElement = false
    return button
  }()

  /// The edge is strong only above its lower end, so it ends this far below the date.
  private func edgeReach(below height: CGFloat) -> CGFloat { max(48, height * 0.8) }
  private var wrappedHeight: CGFloat?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    // UIKit recognizes UILabel as an edge-protected element; RN's paragraph view is not one.
    titleLabel.textColor = .secondaryLabel
    titleLabel.numberOfLines = 0
    updateFont()
    titleLabel.accessibilityTraits.insert(.header)
    addSubview(ground)
    addSubview(titleLabel)
  }

  // `adjustsFontForContentSizeCategory` does nothing for a font built from a descriptor (#1930).
  private func updateFont() {
    let sectionFont = UIFont.preferredFont(forTextStyle: .footnote, compatibleWith: traitCollection)
    let descriptor = sectionFont.fontDescriptor.addingAttributes([
      .traits: [UIFontDescriptor.TraitKey.weight: UIFont.Weight.semibold]
    ])
    titleLabel.font = UIFont(descriptor: descriptor, size: sectionFont.pointSize + 1)
    setNeedsLayout()
  }

  override func traitCollectionDidChange(_ previousTraitCollection: UITraitCollection?) {
    super.traitCollectionDidChange(previousTraitCollection)
    if traitCollection.preferredContentSizeCategory != previousTraitCollection?.preferredContentSizeCategory {
      updateFont()
    }
  }

  /// React Native lays out this view without seeing the label, so a date that wraps past the
  /// section's minimum height has to ask for its own (#1930).
  private func reserveTitleHeight() {
    let width = bounds.width - 2 * horizontalInset
    guard width > 0, !title.isEmpty else { return }
    let fitting = titleLabel.sizeThatFits(CGSize(width: width, height: .greatestFiniteMagnitude))
    let height = fitting.height.rounded(.up)
    guard height != wrappedHeight, wrappedHeight != nil || height > bounds.height else { return }
    wrappedHeight = height
    setStyleSize(nil, height: NSNumber(value: Double(height)))
  }

  private weak var contentScrollView: UIScrollView?
  private var offsetObservation: NSKeyValueObservation?
  private var sizeObservation: NSKeyValueObservation?
  private var insetObservation: NSKeyValueObservation?

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil {
      clearPinnedContainer()
      contentScrollView = nil
      offsetObservation?.invalidate()
      offsetObservation = nil
      sizeObservation?.invalidate()
      sizeObservation = nil
      insetObservation?.invalidate()
      insetObservation = nil
    } else {
      connectScrollEdge()
    }
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    reserveTitleHeight()
    if pinnedContainer == nil {
      titleLabel.frame = bounds.insetBy(dx: horizontalInset, dy: 0)
    }
    connectScrollEdge()
    refreshAll()
  }

  private static let live = NSHashTable<ScrollEdgeContainerView>.weakObjects()

  override func didMoveToSuperview() {
    super.didMoveToSuperview()
    Self.live.add(self)
  }

  private func connectScrollEdge() {
    guard #available(iOS 26.0, *), window != nil else { return }
    var ancestor = superview
    while let view = ancestor {
      if let scrollView = view as? UIScrollView {
        if contentScrollView !== scrollView {
          clearPinnedContainer()
          offsetObservation?.invalidate()
          sizeObservation?.invalidate()
          insetObservation?.invalidate()
          contentScrollView = scrollView
          offsetObservation = scrollView.observe(\.contentOffset, options: [.initial, .new]) { [weak self] _, _ in
            self?.updatePinnedProtection()
          }
          // Dates arriving or resizing move their neighbours without any scroll. React Native sizes the
          // content before it moves the rows, so the dates are placed in the layout pass that follows (#2018).
          sizeObservation = scrollView.observe(\.contentSize, options: [.new]) { [weak self] _, _ in
            self?.setNeedsLayout()
          }
          insetObservation = scrollView.observe(\.contentInset, options: [.new]) { [weak self] _, _ in
            self?.updatePinnedProtection()
          }
        }
        updatePinnedProtection()
        return
      }
      ancestor = view.superview
    }
  }

  /// Layout position inside the scroll content, ignoring the sticky transform React Native applies
  /// a few frames late: the pinned state is derived from this, never from where the label is drawn.
  private func contentY(in scrollView: UIScrollView) -> CGFloat? {
    var y: CGFloat = 0
    var view: UIView? = self
    while let current = view, current !== scrollView {
      // Not `frame`, which includes the transform: a late one left yesterday's date pinned after a text size change.
      y += current.center.y - current.bounds.height * current.layer.anchorPoint.y
      view = current.superview
    }
    return view === scrollView ? y : nil
  }

  private func refreshAll() {
    for view in Self.live.allObjects where view.contentScrollView === contentScrollView {
      view.updatePinnedProtection()
    }
  }

  private func updatePinnedProtection() {
    guard #available(iOS 26.0, *), listShown, let scrollView = contentScrollView,
      let naturalY = contentY(in: scrollView), !title.isEmpty
    else {
      titleLabel.isHidden = false
      return clearPinnedContainer()
    }
    let offsetY = scrollView.contentOffset.y
    // H45: not the safe area, which counts the bar twice while a page is popped (#1904).
    let pinnedY = scrollView.adjustedContentInset.top
    let height = bounds.height
    let nextY = Self.live.allObjects
      .filter { $0 !== self && $0.contentScrollView === scrollView }
      .compactMap { $0.contentY(in: scrollView) }
      .filter { $0 > naturalY + 1 }
      .min()
    let pushedY = nextY.map { $0 - offsetY - height } ?? .greatestFiniteMagnitude
    let shownY = min(pinnedY, pushedY)
    let supersededByLater = Self.live.allObjects.contains {
      $0 !== self && $0.contentScrollView === scrollView
        && ($0.contentY(in: scrollView).map { $0 > naturalY + 1 && $0 - offsetY <= pinnedY + 0.5 } ?? false)
    }
    let reachedBar = naturalY - offsetY <= pinnedY + 0.5
    let pinned = reachedBar && shownY > pinnedY - height && !supersededByLater
    // H47: a date the next one has replaced would otherwise scroll on under the screen's title.
    titleLabel.isHidden = reachedBar && !pinned
    guard pinned, let parent = scrollView.superview else { return clearPinnedContainer() }
    let container: UIView
    if let existing = pinnedContainer {
      container = existing
    } else {
      container = UIView()
      container.isUserInteractionEnabled = false
      container.clipsToBounds = true
      parent.addSubview(container)
      titleLabel.removeFromSuperview()
      container.addSubview(edgeShape)
      container.addSubview(titleLabel)
      pinnedContainer = container
      let interaction = UIScrollEdgeElementContainerInteraction()
      interaction.scrollView = scrollView
      interaction.edge = .top
      container.addInteraction(interaction)
      edgeInteraction = interaction
      scrollView.topEdgeEffect.style = .soft
    }
    let hidden = max(0, pinnedY - shownY)
    let viewport = scrollView.convert(scrollView.bounds, to: parent)
    // The date coming up next has to stay sharp, so the edge gives way to it.
    let reach = min(edgeReach(below: height), max(0, pushedY - pinnedY))
    container.frame = CGRect(x: viewport.minX, y: viewport.minY + pinnedY,
                             width: viewport.width, height: max(0, height - hidden) + reach)
    ground.frame = CGRect(x: 0, y: offsetY + pinnedY - naturalY,
                          width: bounds.width, height: max(0, height - hidden))
    edgeShape.frame = container.bounds
    titleLabel.frame = CGRect(x: horizontalInset, y: -hidden,
                              width: viewport.width - 2 * horizontalInset, height: height)
  }

  private func clearPinnedContainer() {
    ground.frame = bounds
    if let edgeInteraction { pinnedContainer?.removeInteraction(edgeInteraction) }
    edgeInteraction = nil
    if pinnedContainer != nil {
      titleLabel.removeFromSuperview()
      addSubview(titleLabel)
      titleLabel.frame = bounds.insetBy(dx: horizontalInset, dy: 0)
      pinnedContainer?.removeFromSuperview()
      pinnedContainer = nil
    }
  }
}
