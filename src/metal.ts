// 스토리의 액체 금속. 라이브러리 없이 WebGL로 그린다.
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// SHAPES의 순서가 셰이더 shape()의 번호다.
export const SHAPES = ['orb', 'rise', 'sink', 'star', 'hourglass', 'ring', 'band'] as const
export type Shape = (typeof SHAPES)[number]

const HEAD = `precision highp float;
uniform vec2 R; uniform float T;
vec3 film(float x){ return .5+.5*cos(6.2831*(x+vec3(0.,.28,.58))); }
`

// A에서 B로 X(0~1)만큼 녹아 가는 덩어리 하나를 레이마칭으로 그린다.
export const METAL = `${HEAD}
uniform float A,B,X; uniform vec3 C;
const float IRIS=.5; // 무지갯빛 세기. 0 = 은색
mat2 r(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float sm(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
float star(vec2 p,float R1,float f){
  const vec2 k1=vec2(.809017,-.587785),k2=vec2(-.809017,-.587785);
  p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=R1;
  vec2 ba=f*vec2(.587785,.809017)-vec2(0.,1.); float h=clamp(dot(p,ba)/dot(ba,ba),0.,R1);
  return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y);
}
float drops(vec3 p){
  float d=length(p-vec3(sin(T*.5)*.25,-.55+sin(T*.4)*.06,0.))-.62;
  d=sm(d,length(p-vec3(.38+sin(T*.6)*.08,.22,.1*cos(T*.5)))-.42,.42);
  d=sm(d,length(p-vec3(-.12+.1*cos(T*.45),.82+.07*sin(T*.7),0.))-.25,.36);
  d=sm(d,length(p-vec3(.34,1.28+.1*sin(T*.8),0.))-.11,.16);
  return d+.018*sin(5.*p.x+T)*sin(4.*p.y-T)*sin(4.*p.z);
}
float shape(vec3 p,float k){
  if(k<.5) return (length(p)-1.02+.07*sin(3.2*p.x+T*.7)*sin(3.*p.y-T*.5)*sin(2.6*p.z+T*.4)+.03*sin(6.*p.y+T))*.8;
  if(k<1.5) return drops(p);
  if(k<2.5) return drops(vec3(p.x,-p.y,p.z));
  if(k<3.5){
    p.xz*=r(.55*sin(T*.5)); p.xy*=r(.12*sin(T*.4)+.1);
    float d=star(p.xy,1.1,.55)+.16; return (length(vec2(max(d,0.),p.z))+min(d,0.)*.35-.24)*.8;
  }
  if(k<4.5){
    p.xy*=r(.28+.08*sin(T*.4)); p.xz*=r(T*.35); p.yz*=r(.2);
    float y=abs(p.y),d=(length(p.xz)-.1-.62*smoothstep(0.,.95,y))*.72;
    d=sm(max(d,y-.98),length(vec2(length(p.xz)-.66,y-.98))-.1,.12);
    return d+.012*sin(atan(p.z,p.x)*10.+p.y*9.);
  }
  if(k<5.5){
    p.xz*=r(.6*sin(T*.4)+.5); p.yz*=r(.35);
    return (length(vec2(length(p.xy)-.8,p.z))-.29+.035*sin(atan(p.y,p.x)*3.+T)+.012*sin(7.*p.x+T))*.85;
  }
  p.yz*=r(.7+.15*sin(T*.4)); p.xy*=r(T*.25);
  vec2 q=vec2(length(p.xy)-.76,p.z)*r(atan(p.y,p.x)*.5+T*.3),b=abs(q)-vec2(.31,.02);
  return (length(max(b,0.))+min(max(b.x,b.y),0.)-.07)*.6;
}
float map(vec3 p){ return X>=1.?shape(p,B):mix(shape(p,A),shape(p,B),X); }
vec3 env(vec3 d){
  float a=smoothstep(.25,.75,sin(d.y*5.+d.x*1.6+.6)),b=smoothstep(.86,.97,d.y),c=smoothstep(.7,.95,sin(d.x*4.-d.z*2.));
  return vec3(.025)+a*.62+b*.8+c*.35;
}
void main(){
  vec2 u=(2.*gl_FragCoord.xy-R)/min(R.x,R.y*.5); u.y-=.42;
  vec3 o=vec3(0.,0.,4.2),d=normalize(vec3(u*.56,-1.8)),p,c=C+.045*exp(-2.*dot(u,u));
  float t=2.2,h=1.;
  if(length(cross(o,d))<1.75) for(int i=0;i<80;i++){ p=o+d*t; h=map(p); if(h<.001||t>6.5) break; t+=h*.8; }
  if(h<.01){
    vec2 e=vec2(.004,0.);
    vec3 n=normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));
    float f=1.-max(0.,dot(n,-d)); vec3 i=film(f*.9+n.y*.25+T*.02);
    c=env(reflect(d,n))*mix(vec3(1.),.35+1.1*i,IRIS)+mix(vec3(.5),i,IRIS*2.)*pow(f,3.)*.55;
  }
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)*.03;
  gl_FragColor=vec4(c,1.);
}`

// 유형 카드의 흐르는 금속판. 검은 글씨를 얹으므로 어두워지지 않게 한다.
export const FOIL = `${HEAD}
uniform vec2 M;
void main(){
  vec2 q=(2.*gl_FragCoord.xy-R)/R.x*.85+M*.25;
  for(int i=0;i<4;i++){ float f=float(i)+1.; q+=.42/f*vec2(sin(q.y*f*1.5+T*.22+f),cos(q.x*f*1.3-T*.18+f*2.)); }
  float v=.5+.5*sin(q.x*2.6+q.y*1.8);
  vec3 c=mix(vec3(.64),vec3(.97,.96,.95),pow(v,1.4));
  c=mix(c,c*(.55+.75*film(q.x*.35+q.y*.22+v*.4)),.6)+.25*pow(v,14.);
  gl_FragColor=vec4(c,1.);
}`

type Set = (name: string, ...v: number[]) => void

// host를 가득 채우는 캔버스를 만들어 그린다. frame은 매 프레임 값을 넣는다 (t = 시작 후 초).
// WebGL을 못 쓰거나 컨텍스트를 잃으면 host의 CSS 배경이 그대로 보인다.
export function paint(host: HTMLElement, frag: string, frame: (set: Set, t: number) => void): { redraw: () => void; stop: () => void } {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl', { powerPreference: 'low-power' })
  const none = { redraw() {}, stop() {} }
  if (!gl) return none
  const program = gl.createProgram()
  for (const [type, src] of [
    [gl.VERTEX_SHADER, 'attribute vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }'],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const s = gl.createShader(type)!
    gl.shaderSource(s, src)
    gl.compileShader(s)
    gl.attachShader(program, s)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return none
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(a)
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  host.append(canvas)

  const at = new Map<string, WebGLUniformLocation | null>()
  const set: Set = (name, ...v) => {
    if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name))
    const loc = at.get(name)!
    if (v.length === 1) gl.uniform1f(loc, v[0])
    else if (v.length === 2) gl.uniform2f(loc, v[0], v[1])
    else gl.uniform3f(loc, v[0], v[1], v[2])
  }

  const start = performance.now()
  let quality = 1
  let raf = 0
  let slow = 0
  let prev = 0
  let seen = true // 스크롤로 화면을 벗어나면 그리지 않는다
  function draw(now: number) {
    const { clientWidth: w, clientHeight: h } = host
    // 화소 수를 제한하고, 그래도 느린 기기에서는 해상도를 더 낮춘다.
    const scale = Math.min(devicePixelRatio, 2, Math.sqrt(1.2e6 / Math.max(1, w * h))) * quality
    const [cw, ch] = [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))]
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw
      canvas.height = ch
    }
    gl!.viewport(0, 0, cw, ch)
    set('R', cw, ch)
    const t = Math.max(0, now - start) / 1000
    set('T', t + 2)
    frame(set, t)
    gl!.drawArrays(gl!.TRIANGLES, 0, 3)
  }
  function loop(now: number) {
    const gap = now - prev
    prev = now
    // 1초 넘게 비면 탭을 벗어났던 것이라 세지 않는다
    if (gap < 1000) slow = gap > 28 ? slow + 1 : Math.max(0, slow - 1)
    if (slow > 20 && quality > 0.4) {
      quality *= 0.75
      slow = 0
    }
    if (seen) draw(now)
    raf = requestAnimationFrame(loop)
  }
  const redraw = () => draw(performance.now())
  const resize = new ResizeObserver(() => still() && redraw())
  resize.observe(host)
  const view = new IntersectionObserver((es) => (seen = es.at(-1)!.isIntersecting))
  view.observe(host)
  if (!still()) raf = requestAnimationFrame(loop)

  return {
    redraw: () => still() && redraw(),
    stop() {
      cancelAnimationFrame(raf)
      resize.disconnect()
      view.disconnect()
      canvas.remove()
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
