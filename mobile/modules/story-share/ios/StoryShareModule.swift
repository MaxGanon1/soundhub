import ExpoModulesCore
import UIKit

/// Opens the Instagram story editor with a picture as the background.
public class StoryShareModule: Module {
  public func definition() -> ModuleDefinition {
    Name("StoryShare")

    AsyncFunction("hasInstagram") { () -> Bool in
      guard let url = URL(string: "instagram-stories://share") else { return false }
      return UIApplication.shared.canOpenURL(url)
    }.runOnQueue(.main)

    // `uri` is a file:// link to the picture
    AsyncFunction("instagram") { (uri: String, appId: String, promise: Promise) in
      guard let file = URL(string: uri), let data = try? Data(contentsOf: file),
        let url = URL(string: "instagram-stories://share?source_application=\(appId)")
      else {
        promise.reject("E_STORY", "No picture")
        return
      }
      UIPasteboard.general.setItems(
        [["com.instagram.sharedSticker.backgroundImage": data]],
        options: [.expirationDate: Date().addingTimeInterval(300)]
      )
      UIApplication.shared.open(url, options: [:]) { ok in
        if ok {
          promise.resolve(nil)
        } else {
          promise.reject("E_STORY", "Instagram did not open")
        }
      }
    }.runOnQueue(.main)
  }
}
