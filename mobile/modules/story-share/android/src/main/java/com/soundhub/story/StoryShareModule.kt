package com.soundhub.story

import android.content.Intent
import android.net.Uri
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Opens the Instagram story editor with a picture as the background. */
class StoryShareModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("StoryShare")

    AsyncFunction("hasInstagram") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      return@AsyncFunction Intent(ACTION).setType("image/png").resolveActivity(context.packageManager) != null
    }

    /** `uri` is a content:// link to the picture. */
    AsyncFunction("instagram") { uri: String, appId: String ->
      val activity = appContext.currentActivity ?: throw Exceptions.MissingActivity()
      val intent = Intent(ACTION)
        .setPackage("com.instagram.android")
        .setDataAndType(Uri.parse(uri), "image/png")
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        .putExtra("source_application", appId)
      activity.startActivity(intent)
    }
  }

  companion object {
    private const val ACTION = "com.instagram.share.ADD_TO_STORY"
  }
}
