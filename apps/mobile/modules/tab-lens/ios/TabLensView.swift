import ExpoModulesCore
import UIKit

private enum Metrics {
  /// How far the lifted lens grows past its resting cell, in points per side.
  static let liftX: CGFloat = 8
  static let liftY: CGFloat = 9
  static let magnification: CGFloat = 1.15
  /// Horizontal travel that turns a press into a drag (same as the JS gesture).
  static let dragSlop: CGFloat = 8
}

/// The view itself never takes touches: it watches them from its parent (the direct tab
/// group), so the JS gesture keeps owning navigation and VoiceOver and keyboards are untouched.
/// Every motion is a Core Animation animation, so a screen mounting on release cannot hitch it.
final class TabLensView: ExpoView, UIGestureRecognizerDelegate {
  var cellsTestID = ""
  var cellCount = 0
  var selectedIndex = -1
  var itemHeight: CGFloat = 0
  var tint: UIColor = .tintColor
  var untintedCells: [Int] = []

  private var press: UILongPressGestureRecognizer?
  private var lens: UIVisualEffectView?
  private let clip = UIView()
  private let copy = UIImageView()
  private let hole = HoleMaskView()
  private weak var maskedCells: UIView?
  private var startX: CGFloat = 0
  private var dragged = false
  /// Bumped on every press so a finished landing cannot remove a newer lens.
  private var generation = 0

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    isUserInteractionEnabled = false
    accessibilityElementsHidden = true
    clipsToBounds = false
    clip.isUserInteractionEnabled = false
    clip.clipsToBounds = true
    clip.layer.cornerCurve = .continuous
    clip.addSubview(copy)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if let press { press.view?.removeGestureRecognizer(press) }
    press = nil
    removeLens()
    guard window != nil, let host = superview else { return }
    let recognizer = UILongPressGestureRecognizer(target: self, action: #selector(handlePress))
    recognizer.minimumPressDuration = 0
    recognizer.allowableMovement = .greatestFiniteMagnitude
    recognizer.cancelsTouchesInView = false
    recognizer.delaysTouchesEnded = false
    recognizer.delegate = self
    host.addGestureRecognizer(recognizer)
    press = recognizer
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    // A rotation or a changed tab set mid-press would leave stale geometry.
    if let lens, lens.bounds.height != itemHeight + Metrics.liftY * 2 { removeLens() }
  }

  func gestureRecognizer(
    _ gestureRecognizer: UIGestureRecognizer,
    shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer
  ) -> Bool { true }

  @objc private func handlePress(_ recognizer: UILongPressGestureRecognizer) {
    guard #available(iOS 26.0, *) else { return }
    let x = recognizer.location(in: self).x
    switch recognizer.state {
    case .began:
      startX = x
      dragged = false
      lift(at: x)
    case .changed:
      if !dragged && abs(x - startX) < Metrics.dragSlop { return }
      dragged = true
      animate(duration: 0.18, bounce: 0) { self.place(centerX: self.clampedX(x)) }
    case .ended:
      land(on: index(at: x))
    case .cancelled, .failed:
      land(on: selectedIndex)
    default:
      break
    }
  }

  private var cellWidth: CGFloat { cellCount > 0 ? bounds.width / CGFloat(cellCount) : 0 }

  /// The resting inset of a cell inside the bar, equal on every side.
  private var inset: CGFloat { max(0, (bounds.height - itemHeight) / 2) }

  private var restingSize: CGSize {
    CGSize(width: max(0, cellWidth - inset * 2), height: itemHeight)
  }

  private var liftedSize: CGSize {
    CGSize(width: restingSize.width + Metrics.liftX * 2, height: itemHeight + Metrics.liftY * 2)
  }

  private func centerX(of index: Int) -> CGFloat { (CGFloat(index) + 0.5) * cellWidth }

  private func clampedX(_ x: CGFloat) -> CGFloat {
    min(max(x, cellWidth / 2), max(cellWidth / 2, bounds.width - cellWidth / 2))
  }

  private func index(at x: CGFloat) -> Int {
    min(cellCount - 1, max(0, Int(max(0, x) / cellWidth)))
  }

  @available(iOS 26.0, *)
  private func lift(at x: CGFloat) {
    guard cellWidth > 0, itemHeight > 0, let host = superview,
          let cells = findCells(in: host) else { return }
    removeLens()
    generation += 1
    // Taken before the mask and before the pressed cell dims.
    copy.image = snapshot(of: cells)

    let glass = UIGlassEffect(style: .clear)
    let lens = UIVisualEffectView(effect: nil)
    lens.isUserInteractionEnabled = false
    lens.cornerConfiguration = .capsule()
    let origin = selectedIndex >= 0 ? centerX(of: selectedIndex) : clampedX(x)
    lens.bounds = CGRect(origin: .zero, size: restingSize)
    lens.contentView.addSubview(clip)
    addSubview(lens)
    self.lens = lens

    let cellsFrame = cells.convert(cells.bounds, to: self)
    copy.bounds = CGRect(origin: .zero, size: cellsFrame.size)
    copy.transform = CGAffineTransform(scaleX: Metrics.magnification, y: Metrics.magnification)
    layoutLens(size: restingSize, centerX: origin)

    hole.configure(size: CGSize(width: liftedSize.width - 4, height: cells.bounds.height))
    hole.center = cells.convert(CGPoint(x: origin, y: bounds.midY), from: self)
    cells.mask = hole
    maskedCells = cells

    // Grow and materialize where the selection rests, then glide to the finger.
    animate(duration: 0.28, bounce: 0.18) {
      lens.effect = glass
      self.layoutLens(size: self.liftedSize, centerX: origin)
    }
    animate(duration: 0.36, bounce: 0.1) { self.place(centerX: self.clampedX(x)) }
  }

  private func land(on index: Int) {
    guard let lens else { return }
    let landing = generation
    let target = index >= 0 ? centerX(of: index) : lens.center.x
    animate(duration: 0.34, bounce: 0.08, {
      self.layoutLens(size: self.restingSize, centerX: target)
      self.placeHole(centerX: target)
      // UIKit dematerializes glass when the effect is cleared; its alpha must stay 1.
      lens.effect = nil
    }, completion: {
      if landing == self.generation { self.removeLens() }
    })
  }

  private func removeLens() {
    maskedCells?.mask = nil
    maskedCells = nil
    clip.removeFromSuperview()
    lens?.removeFromSuperview()
    lens = nil
  }

  private func place(centerX: CGFloat) {
    guard let lens else { return }
    layoutLens(size: lens.bounds.size, centerX: centerX)
    placeHole(centerX: centerX)
  }

  private func placeHole(centerX: CGFloat) {
    guard let cells = maskedCells else { return }
    hole.center = cells.convert(CGPoint(x: centerX, y: bounds.midY), from: self)
  }

  private func layoutLens(size: CGSize, centerX: CGFloat) {
    guard let lens else { return }
    lens.bounds = CGRect(origin: .zero, size: size)
    lens.center = CGPoint(x: centerX, y: bounds.midY)
    clip.frame = CGRect(origin: .zero, size: size)
    clip.layer.cornerRadius = size.height / 2
    // The copy counter-moves so the cell under the lens stays under it, magnified.
    copy.center = CGPoint(
      x: size.width / 2 + (bounds.midX - centerX) * Metrics.magnification,
      y: size.height / 2
    )
  }

  /// The cells as drawn, painted in the selection tint like the system bar's lens.
  private func snapshot(of cells: UIView) -> UIImage {
    let renderer = UIGraphicsImageRenderer(bounds: cells.bounds)
    let plain = renderer.image { _ in
      cells.drawHierarchy(in: cells.bounds, afterScreenUpdates: false)
    }
    let width = cells.bounds.width / CGFloat(max(1, cellCount))
    return renderer.image { context in
      plain.draw(in: cells.bounds)
      tint.resolvedColor(with: traitCollection).setFill()
      for index in 0..<cellCount where !untintedCells.contains(index) {
        context.fill(
          CGRect(x: CGFloat(index) * width, y: 0, width: width, height: cells.bounds.height),
          blendMode: .sourceAtop
        )
      }
    }
  }

  private func findCells(in view: UIView) -> UIView? {
    if view.accessibilityIdentifier == cellsTestID { return view }
    for child in view.subviews where child !== self {
      if let found = findCells(in: child) { return found }
    }
    return nil
  }

  private func animate(
    duration: TimeInterval,
    bounce: CGFloat,
    _ changes: @escaping () -> Void,
    completion: (() -> Void)? = nil
  ) {
    if UIAccessibility.isReduceMotionEnabled {
      UIView.performWithoutAnimation(changes)
      completion?()
      return
    }
    if #available(iOS 17.0, *) {
      UIView.animate(
        springDuration: duration, bounce: bounce, initialSpringVelocity: 0, delay: 0,
        options: [.beginFromCurrentState, .allowUserInteraction],
        animations: changes, completion: { _ in completion?() })
    }
  }
}

/// A mask that hides a capsule: the real cells disappear under the lens, so the
/// magnified copy has no ghost behind it. Moving it is a plain position animation.
private final class HoleMaskView: UIView {
  override class var layerClass: AnyClass { CAShapeLayer.self }

  func configure(size: CGSize) {
    let shape = layer as! CAShapeLayer
    bounds = CGRect(origin: .zero, size: size)
    let path = UIBezierPath(rect: bounds.insetBy(dx: -2000, dy: -200))
    path.append(UIBezierPath(roundedRect: bounds, cornerRadius: min(size.width, size.height) / 2))
    shape.path = path.cgPath
    shape.fillRule = .evenOdd
    shape.fillColor = UIColor.black.cgColor
  }
}
