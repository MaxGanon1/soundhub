package com.soundhub.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class NowWidgetModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("NowWidget")
    Events("onButton")

    OnStartObserving { listening = this@NowWidgetModule }
    OnStopObserving { if (listening === this@NowWidgetModule) listening = null }
    OnDestroy {
      if (listening === this@NowWidgetModule) listening = null
      // nothing plays any more
      appContext.reactContext?.let {
        NowWidget.prefs(it).edit().putBoolean("playing", false).apply()
        NowWidget.draw(it)
      }
    }

    Function("update") { title: String, artist: String, cover: String, playing: Boolean ->
      NowWidget.update(context.applicationContext, title, artist, cover, playing)
    }

    /** True once after play was pressed on the widget while the app was closed. */
    Function("takePlay") {
      val p = NowWidget.prefs(context)
      val play = p.getBoolean("play", false) && System.currentTimeMillis() - p.getLong("playAt", 0) < 60_000
      p.edit().remove("play").apply()
      return@Function play
    }

    /** Asks the home screen to add the widget; false when it cannot do that. */
    Function("pin") {
      val manager = AppWidgetManager.getInstance(context)
      return@Function Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.isRequestPinAppWidgetSupported &&
        manager.requestPinAppWidget(ComponentName(context, NowWidget::class.java), null, null)
    }
  }

  companion object {
    @Volatile private var listening: NowWidgetModule? = null

    fun press(button: String): Boolean {
      val module = listening ?: return false
      module.sendEvent("onButton", mapOf("button" to button))
      return true
    }
  }
}
