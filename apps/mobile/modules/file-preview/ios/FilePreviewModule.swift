import ExpoModulesCore
import QuickLook

/// #935, H16: Quick Look brings paging, zoom, search and Share without bundling a
/// PDF renderer.
public class FilePreviewModule: Module {
  public func definition() -> ModuleDefinition {
    Name("FilePreview")

    AsyncFunction("preview") { (url: URL, title: String, promise: Promise) in
      // UIKit ignores a presentation from a controller that is leaving.
      guard url.isFileURL, let presenter = self.appContext?.utilities?.currentViewController(),
        presenter.presentedViewController == nil, !presenter.isBeingDismissed
      else {
        promise.reject("ERR_FILE_PREVIEW", "A local file and a visible screen are required")
        return
      }
      let source = PreviewSource(item: PreviewItem(url: url, title: title), promise: promise)
      let controller = QLPreviewController()
      controller.dataSource = source
      controller.delegate = source
      // The controller only keeps weak references to its data source.
      objc_setAssociatedObject(controller, &PreviewSource.key, source, .OBJC_ASSOCIATION_RETAIN)
      presenter.present(controller, animated: true) { source.wasShown = true }
    }.runOnQueue(.main)
  }
}

/// Quick Look titles the file with this, not the cache file's name.
private final class PreviewItem: NSObject, QLPreviewItem {
  let previewItemURL: URL?
  let previewItemTitle: String?

  init(url: URL, title: String) {
    previewItemURL = url
    previewItemTitle = title
  }
}

/// Lives as long as its Quick Look controller, so the promise settles however that goes away: its
/// Done button, a screen dismissed under it, or a presentation UIKit refused.
private final class PreviewSource: NSObject, QLPreviewControllerDataSource, QLPreviewControllerDelegate {
  static var key = 0
  private let item: PreviewItem
  private var promise: Promise?
  var wasShown = false

  init(item: PreviewItem, promise: Promise) {
    self.item = item
    self.promise = promise
  }

  deinit { settle() }

  func numberOfPreviewItems(in controller: QLPreviewController) -> Int { 1 }

  func previewController(_ controller: QLPreviewController, previewItemAt index: Int) -> QLPreviewItem {
    item
  }

  func previewControllerDidDismiss(_ controller: QLPreviewController) {
    settle()
  }

  private func settle() {
    if wasShown {
      promise?.resolve(nil)
    } else {
      promise?.reject("ERR_FILE_PREVIEW", "The preview could not be shown")
    }
    promise = nil
  }
}
