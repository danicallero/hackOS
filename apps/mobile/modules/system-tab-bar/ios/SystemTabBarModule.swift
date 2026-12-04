import ExpoModulesCore
import UIKit

/// H55 (#1360): the direct tabs as a standalone system tab bar.
public class SystemTabBarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SystemTabBar")
    View(SystemTabBarView.self) {
      Events("onTabPress")
      Prop("items") { (view: SystemTabBarView, value: [SystemTabItem]) in view.items = value }
      Prop("selectedIndex") { (view: SystemTabBarView, value: Int) in view.selectedIndex = value }
      Prop("tint") { (view: SystemTabBarView, value: UIColor) in view.tint = value }
      Prop("colorScheme") { (view: SystemTabBarView, value: String) in view.colorScheme = value }
      OnViewDidUpdateProps { (view: SystemTabBarView) in view.apply() }
    }
  }
}

struct SystemTabItem: Record {
  @Field var title: String = ""
  @Field var symbol: String = ""
  @Field var selectedSymbol: String = ""
  @Field var testID: String = ""
  /// A round picture instead of the symbol (the account photo).
  @Field var picture: SystemTabPicture?
}

struct SystemTabPicture: Record {
  @Field var uri: String = ""
  @Field var headers: [String: String] = [:]
  /// Shown until `uri` arrives, and kept when it cannot load.
  @Field var fallbackUri: String = ""
}
