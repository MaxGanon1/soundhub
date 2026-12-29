package com.soundhub.soundfx

import android.media.audiofx.BassBoost
import android.media.audiofx.Equalizer
import android.media.audiofx.LoudnessEnhancer
import android.media.audiofx.PresetReverb
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.abs
import kotlin.math.ln

/**
 * Android's own sound effects on the player's audio session.
 * Phones differ: an effect that the phone refuses is skipped, the answer says which ones are on.
 */
class SoundFxModule : Module() {
  private var session = 0
  private var eq: Equalizer? = null
  private var bass: BassBoost? = null
  private var reverb: PresetReverb? = null
  private var loud: LoudnessEnhancer? = null

  // The app describes the curve at these frequencies; each band of the phone takes the nearest point
  private val points = doubleArrayOf(60.0, 230.0, 910.0, 3600.0, 14000.0)

  private fun release() {
    try { eq?.release() } catch (_: Throwable) {}
    try { bass?.release() } catch (_: Throwable) {}
    try { reverb?.release() } catch (_: Throwable) {}
    try { loud?.release() } catch (_: Throwable) {}
    eq = null; bass = null; reverb = null; loud = null
  }

  override fun definition() = ModuleDefinition {
    Name("SoundFx")

    OnDestroy { release() }

    /** eqDb: 5 values in dB; bassLevel 0..1; reverbLevel 0..1; gainDb makes up for the volume the effects take away. Returns e.g. "eq5 bass reverb". */
    Function("apply") { sessionId: Int, eqDb: List<Double>, bassLevel: Double, reverbLevel: Double, gainDb: Double ->
      if (sessionId <= 0) return@Function "no-session"
      if (sessionId != session) { release(); session = sessionId }
      val on = mutableListOf<String>()

      try {
        val e = eq ?: Equalizer(0, sessionId).also { eq = it }
        val flat = eqDb.all { abs(it) < 0.05 }
        val min = e.bandLevelRange[0].toInt()
        val max = e.bandLevelRange[1].toInt()
        for (b in 0 until e.numberOfBands.toInt()) {
          val hz = e.getCenterFreq(b.toShort()) / 1000.0
          var best = 0
          for (i in points.indices) if (abs(ln(points[i] / hz)) < abs(ln(points[best] / hz))) best = i
          val mb = ((eqDb.getOrNull(best) ?: 0.0) * 100).toInt().coerceIn(min, max)
          e.setBandLevel(b.toShort(), mb.toShort())
        }
        e.enabled = !flat
        on.add("eq${e.numberOfBands}")
      } catch (t: Throwable) { on.add("eq-fail:${t.javaClass.simpleName}") }

      try {
        val b = bass ?: BassBoost(0, sessionId).also { bass = it }
        if (b.strengthSupported) b.setStrength((bassLevel.coerceIn(0.0, 1.0) * 1000).toInt().toShort())
        b.enabled = bassLevel > 0.01
        on.add("bass")
      } catch (t: Throwable) { on.add("bass-fail:${t.javaClass.simpleName}") }

      try {
        val r = reverb ?: PresetReverb(0, sessionId).also { reverb = it }
        r.preset = when {
          reverbLevel < 0.01 -> PresetReverb.PRESET_NONE
          reverbLevel < 0.2 -> PresetReverb.PRESET_SMALLROOM
          reverbLevel < 0.4 -> PresetReverb.PRESET_MEDIUMROOM
          reverbLevel < 0.6 -> PresetReverb.PRESET_LARGEROOM
          else -> PresetReverb.PRESET_LARGEHALL
        }
        r.enabled = reverbLevel >= 0.01
        on.add("reverb")
      } catch (t: Throwable) { on.add("reverb-fail:${t.javaClass.simpleName}") }

      // Android turns the song down when effects are on; this brings it back up
      try {
        val l = loud ?: LoudnessEnhancer(sessionId).also { loud = it }
        l.setTargetGain((gainDb.coerceIn(0.0, 12.0) * 100).toInt())
        l.enabled = gainDb > 0.05
        on.add("gain")
      } catch (t: Throwable) { on.add("gain-fail:${t.javaClass.simpleName}") }

      return@Function on.joinToString(" ")
    }
  }
}
