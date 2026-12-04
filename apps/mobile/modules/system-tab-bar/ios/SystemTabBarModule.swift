import ExpoModulesCore
import UIKit

/// H55 (#1360): the direct tabs as a standalone system tab bar.
public class SystemTabBarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SystemTabBar")
    View(SystemTabBarView.self) {
      Events("onTabPress", "onGlassLayout")
      Prop("items") { (view: SystemTabBarView, value: [SystemTabItem]) in view.items = value }
      Prop("selectedIndex") { (view: SystemTabBarView, value: Int) in view.selectedIndex = value }
      Prop("tint") { (view: SystemTabBarView, value: UIColor) in view.tint = value }
      Prop("colorScheme") { (view: SystemTabBarView, value: String) in view.colorScheme = value }
      Prop("hasAccessory") { (view: SystemTabBarView, value: Bool) in view.hasAccessory = value }
      OnViewDidUpdateProps { (view: SystemTabBarView) in view.apply() }
    }
  }
}

/// H55 (#1360): the foldable side column as a system tab bar controller.
public class SystemSideBarModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SystemSideBar")
    View(SystemSideBarView.self) {
      Events("onTabPress", "onOverflowSelect")
      Prop("items") { (view: SystemSideBarView, value: [SystemTabItem]) in view.items = value }
      Prop("selectedIndex") { (view: SystemSideBarView, value: Int) in view.selectedIndex = value }
      Prop("tint") { (view: SystemSideBarView, value: UIColor) in view.tint = value }
      Prop("colorScheme") { (view: SystemSideBarView, value: String) in view.colorScheme = value }
      Prop("overflow") { (view: SystemSideBarView, value: SystemOverflow?) in view.overflow = value }
      OnViewDidUpdateProps { (view: SystemSideBarView) in view.apply() }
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

struct SystemOverflow: Record {
  @Field var title: String = ""
  /// The ellipsis, or the symbol of the open overflow destination.
  @Field var symbol: String = ""
  @Field var testID: String = ""
  @Field var selected: Bool = false
  @Field var items: [SystemOverflowItem] = []
}

struct SystemOverflowItem: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var symbol: String = ""
  @Field var selected: Bool = false
}
