/**
 * The living orb behind "My wave". The same file is used on the computer and on the phone (mobile/src/lib/waveShader.ts).
 * r: size in pixels, t: time, e: 0 resting .. 1 playing, b: beat 0..1, c: accent colour.
 */
export const WAVE_VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'

export const WAVE_FRAGMENT = `precision highp float;
uniform vec2 r;uniform float t,e,b;uniform vec3 c;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return n(p)*.55+n(p*2.03+7.1)*.3+n(p*4.1+3.7)*.15;}
vec3 hue(vec3 k,float a){vec3 x=vec3(.57735);return clamp(k*cos(a)+cross(x,k)*sin(a)+x*dot(x,k)*(1.-cos(a)),0.,1.);}
void main(){
  vec2 p=(gl_FragCoord.xy-.5*r)/r.y;
  float d=length(p);vec2 u=p/max(d,.0001);
  float R=.285+.008*sin(t*1.3)+.012*e+.035*b;
  float w=.035+.06*e+.05*b;
  vec3 a=vec3(0);float body=0.;
  for(int i=0;i<4;i++){
    float k=float(i);
    float edge=R+w*2.*(fbm(u*(1.15+k*.22)+vec2(k*5.3+t*.32,k*2.1-t*.27))-.5);
    float x=d-edge;
    vec3 col=hue(c,(k-1.5)*.8);
    a+=col*(.75*exp(-abs(x)*(70.-22.*e))+.5*exp(-abs(x)*13.)*(x<0.?1.:.8));
    body=max(body,smoothstep(.012,-.03,x));
  }
  vec2 q=vec2(fbm(p*3.2+t*.21),fbm(p*3.2-t*.17+9.));
  float flow=fbm(p*3.6+q*2.4+t*.12);
  a=a*.62+body*mix(hue(c,-.9),hue(c,.8),flow)*pow(flow,2.)*(.55+.5*e)*smoothstep(-.12,.3,d);
  a+=c*exp(-max(d-R,0.)*8.5)*(.1+.12*e+.16*b)*(1.-body);
  a*=smoothstep(.5,.34,d);
  float m=max(a.r,max(a.g,a.b))+.0001;
  a=mix(a*(1.-exp(-m*1.5))/m,1.-exp(-a*1.35),.3);
  gl_FragColor=vec4(a,clamp(max(max(a.r,max(a.g,a.b)),body*.82),0.,1.));
}`
