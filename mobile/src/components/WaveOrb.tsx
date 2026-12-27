import React, { useEffect, useRef, useState } from 'react'
import { AppState, StyleSheet, View } from 'react-native'
import { WebView } from 'react-native-webview'
import { WAVE_FRAGMENT, WAVE_VERTEX } from '../lib/waveShader'

// The phone gives no access to the sound itself, so the pulse is a drawn one. S = [visible, playing, r, g, b]
const PAGE = `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;height:100%;background:transparent;overflow:hidden}canvas{width:100%;height:100%;display:block}</style><canvas id="v"></canvas><script>
var S=[1,0,.66,.33,.97],v=document.getElementById('v'),g=v.getContext('webgl',{antialias:false,powerPreference:'low-power'});
function bad(){window.ReactNativeWebView&&window.ReactNativeWebView.postMessage('fail')}
function start(){
var P=g.createProgram();[[g.VERTEX_SHADER,${JSON.stringify(WAVE_VERTEX)}],[g.FRAGMENT_SHADER,${JSON.stringify(WAVE_FRAGMENT)}]].forEach(function(x){var s=g.createShader(x[0]);g.shaderSource(s,x[1]);g.compileShader(s);g.attachShader(P,s)});
g.linkProgram(P);if(!g.getProgramParameter(P,g.LINK_STATUS))return bad();g.useProgram(P);
g.bindBuffer(g.ARRAY_BUFFER,g.createBuffer());g.bufferData(g.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),g.STATIC_DRAW);
var a=g.getAttribLocation(P,'p');g.enableVertexAttribArray(a);g.vertexAttribPointer(a,2,g.FLOAT,false,0,0);
var U={};'rtebc'.split('').forEach(function(n){U[n]=g.getUniformLocation(P,n)});
var last=0,t=Math.random()*50,e=0,b=0,k=Math.min(devicePixelRatio,1.5),beat=0;
function draw(now){if(!S[0]){window.idle=1;return}requestAnimationFrame(draw);if(now-last<30)return;var d=Math.min((now-last)/1000,.1);last=now;
e+=((S[1]?1:0)-e)*Math.min(1,d*2.5);beat+=d*1.85;var f=beat%1,hit=S[1]?Math.exp(-f*5)*(Math.floor(beat)%2?.45:.8):0;b+=(hit-b)*Math.min(1,d*(hit>b?22:6));t+=d*(.45+.9*e+1.2*b);
var w=Math.round(v.clientWidth*k),h=Math.round(v.clientHeight*k);if(!w||!h)return;if(v.width!==w||v.height!==h){v.width=w;v.height=h;g.viewport(0,0,w,h)}
g.uniform2f(U.r,w,h);g.uniform1f(U.t,t);g.uniform1f(U.e,e);g.uniform1f(U.b,b);g.uniform3f(U.c,S[2],S[3],S[4]);g.drawArrays(g.TRIANGLES,0,3)}
window.set=function(s){S=s;if(s[0]&&window.idle){window.idle=0;requestAnimationFrame(draw)}};requestAnimationFrame(draw)}
g?start():bad()</script>`

/** Orb that breathes while resting and pulses while playing. Stops completely when `visible` is off or the app is in the background. */
export function WaveOrb({ playing, visible, accent, onFail }: { playing: boolean; visible: boolean; accent: string; onFail: () => void }): JSX.Element {
  const web = useRef<WebView>(null)
  const [front, setFront] = useState(AppState.currentState !== 'background')
  const [ready, setReady] = useState(false)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setFront(s !== 'background'))
    return () => sub.remove()
  }, [])

  const rgb = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255)
  const state = JSON.stringify([visible && front ? 1 : 0, playing ? 1 : 0, ...rgb])
  useEffect(() => {
    if (ready) web.current?.injectJavaScript(`window.set&&set(${state});true`)
  }, [state, ready])

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <WebView
        ref={web}
        source={{ html: PAGE }}
        originWhitelist={['*']}
        onLoadEnd={() => setReady(true)}
        onMessage={(ev) => ev.nativeEvent.data === 'fail' && onFail()}
        onContentProcessDidTerminate={onFail}
        onRenderProcessGone={onFail}
        scrollEnabled={false}
        style={styles.web}
      />
    </View>
  )
}

const styles = StyleSheet.create({ web: { flex: 1, backgroundColor: 'transparent' } })
