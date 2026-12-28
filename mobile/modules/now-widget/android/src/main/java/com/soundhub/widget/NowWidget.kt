package com.soundhub.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Shader
import android.widget.RemoteViews
import java.io.ByteArrayOutputStream
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/** Home screen widget: the current song with previous, play and next. What it shows is kept, so it survives a restart. */
class NowWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    val p = prefs(context)
    update(context.applicationContext, p.getString("title", "") ?: "", p.getString("artist", "") ?: "", p.getString("cover", "") ?: "", p.getBoolean("playing", false))
  }

  override fun onReceive(context: Context, intent: Intent) {
    val button = intent.action?.removePrefix(PREFIX)
    if (button == null || button == intent.action) return super.onReceive(context, intent)
    if (NowWidgetModule.press(button)) return
    // the app is not running: open it, it brings the last queue back and starts playing
    val open = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    prefs(context).edit().putBoolean("play", true).putLong("playAt", System.currentTimeMillis()).apply()
    try {
      context.startActivity(open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: Exception) {
    }
  }

  companion object {
    private const val PREFIX = "com.soundhub.widget."
    private const val SIDE = 192
    private const val MAX_BYTES = 2 * 1024 * 1024
    private val worker = Executors.newSingleThreadExecutor()

    fun prefs(context: Context) = context.getSharedPreferences("now_widget", Context.MODE_PRIVATE)
    private fun coverFile(context: Context) = File(context.filesDir, "now_widget.png")
    private fun ids(context: Context) = AppWidgetManager.getInstance(context).getAppWidgetIds(ComponentName(context, NowWidget::class.java))

    fun update(context: Context, title: String, artist: String, cover: String, playing: Boolean) {
      val p = prefs(context)
      p.edit().putString("title", title).putString("artist", artist).putString("cover", cover).putBoolean("playing", playing).apply()
      draw(context)
      if (p.getString("loaded", "") == cover || ids(context).isEmpty()) return
      worker.execute {
        val ok = cover.isNotEmpty() && load(context, cover)
        if (!ok) coverFile(context).delete()
        if (p.getString("cover", "") == cover) {
          p.edit().putString("loaded", if (ok || cover.isEmpty()) cover else "").apply()
          draw(context)
        }
      }
    }

    private fun load(context: Context, link: String): Boolean = try {
      val c = URL(link).openConnection() as HttpURLConnection
      c.connectTimeout = 8000
      c.readTimeout = 8000
      // the link comes from outside: a picture is never this big, anything more is not read
      val bytes = c.inputStream.use { input ->
        val kept = ByteArrayOutputStream()
        val part = ByteArray(16 * 1024)
        var n = input.read(part)
        while (n >= 0) {
          if (kept.size() + n > MAX_BYTES) throw IllegalStateException("cover is too big")
          kept.write(part, 0, n)
          n = input.read(part)
        }
        kept.toByteArray()
      }
      val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
      BitmapFactory.decodeByteArray(bytes, 0, bytes.size, bounds)
      val options = BitmapFactory.Options().apply { inSampleSize = maxOf(1, minOf(bounds.outWidth, bounds.outHeight) / SIDE) }
      val full = BitmapFactory.decodeByteArray(bytes, 0, bytes.size, options)
      val side = minOf(full.width, full.height)
      val square = Bitmap.createScaledBitmap(Bitmap.createBitmap(full, (full.width - side) / 2, (full.height - side) / 2, side, side), SIDE, SIDE, true)
      val out = Bitmap.createBitmap(SIDE, SIDE, Bitmap.Config.ARGB_8888)
      val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { shader = BitmapShader(square, Shader.TileMode.CLAMP, Shader.TileMode.CLAMP) }
      Canvas(out).drawRoundRect(0f, 0f, SIDE.toFloat(), SIDE.toFloat(), 48f, 48f, paint)
      coverFile(context).outputStream().use { out.compress(Bitmap.CompressFormat.PNG, 100, it) }
      true
    } catch (_: Throwable) {
      false
    }

    fun draw(context: Context) {
      val ids = ids(context)
      if (ids.isEmpty()) return
      val p = prefs(context)
      val title = p.getString("title", "") ?: ""
      val views = RemoteViews(context.packageName, R.layout.now_widget)
      views.setTextViewText(R.id.title, title.ifEmpty { "SoundHub" })
      views.setTextViewText(R.id.artist, if (title.isEmpty()) context.getString(R.string.now_widget_empty) else p.getString("artist", ""))
      views.setImageViewResource(R.id.toggle, if (p.getBoolean("playing", false)) R.drawable.now_widget_pause else R.drawable.now_widget_play)
      val art = if (p.getString("loaded", "") == p.getString("cover", "")) BitmapFactory.decodeFile(coverFile(context).path) else null
      if (art != null) views.setImageViewBitmap(R.id.cover, art) else views.setImageViewResource(R.id.cover, android.R.color.transparent)
      val flags = PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
      for ((id, name) in listOf(R.id.prev to "prev", R.id.toggle to "toggle", R.id.next to "next")) {
        val intent = Intent(context, NowWidget::class.java).setAction(PREFIX + name)
        views.setOnClickPendingIntent(id, PendingIntent.getBroadcast(context, 0, intent, flags))
      }
      context.packageManager.getLaunchIntentForPackage(context.packageName)?.let {
        views.setOnClickPendingIntent(R.id.root, PendingIntent.getActivity(context, 0, it, flags))
      }
      AppWidgetManager.getInstance(context).updateAppWidget(ids, views)
    }
  }
}
