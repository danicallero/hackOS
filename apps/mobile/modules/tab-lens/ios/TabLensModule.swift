import ExpoModulesCore
import UIKit

/// H55 (#1360): the pressed lens of the custom tab bar.
public class TabLensModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TabLens")
    View(TabLensView.self) {
      Prop("cellsTestID") { (view: TabLensView, value: String) in view.cellsTestID = value }
      Prop("cellCount") { (view: TabLensView, value: Int) in view.cellCount = value }
      Prop("selectedIndex") { (view: TabLensView, value: Int) in view.selectedIndex = value }
      Prop("itemHeight") { (view: TabLensView, value: Double) in view.itemHeight = CGFloat(value) }
      Prop("tint") { (view: TabLensView, value: UIColor) in view.tint = value }
      Prop("untintedCells") { (view: TabLensView, value: [Int]) in view.untintedCells = value }
    }
  }
}
