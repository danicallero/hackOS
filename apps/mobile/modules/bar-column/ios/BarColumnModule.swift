import ExpoModulesCore

public class BarColumnModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BarColumn")
    View(BarColumnExpoView.self) {
      Prop("trailingInset") { (view: BarColumnExpoView, value: Double) in
        view.column.trailingInset = CGFloat(value)
      }
    }
  }
}

final class BarColumnExpoView: ExpoView {
  let column = BarColumnView()

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    addSubview(column)
  }
}
