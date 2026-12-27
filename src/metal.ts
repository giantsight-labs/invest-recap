// 스토리의 액체 금속. 라이브러리 없이 WebGL로 그린다.
export const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

// SHAPES의 순서가 셰이더 shape()의 번호다.
export const SHAPES = ['coin', 'rise', 'sink', 'gold', 'stack', 'pie', 'candles', 'lock'] as const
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
float box(vec3 p,vec3 b,float k){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-k; }
float seg(vec2 p,vec2 a,vec2 b){ vec2 q=p-a,e=b-a; return length(q-e*clamp(dot(q,e)/dot(e,e),0.,1.)); }
// 납작한 판: 평면 그림까지의 거리 d를 두께 h만큼 세운다
float slab(float d,float z,float h,float k){ vec2 q=vec2(d,abs(z)-h); return length(max(q,0.))+min(max(q.x,q.y),0.)-k; }
// 꺾이며 오르는 화살표
float arrow(vec3 p){
  p.xz*=r(.45*sin(T*.5));
  vec2 q=p.xy; q.y+=.04*sin(T*.8+q.x*2.);
  float d=min(min(seg(q,vec2(-1.,-.6),vec2(-.4,0.)),seg(q,vec2(-.4,0.),vec2(.05,-.35))),seg(q,vec2(.05,-.35),vec2(.9,.6)));
  d=min(d,min(seg(q,vec2(.9,.6),vec2(.4,.6)),seg(q,vec2(.9,.6),vec2(.9,.1))));
  return (length(vec2(d,p.z))-.15)*.9;
}
// 금괴 하나
float bar(vec3 p){ return max(box(p,vec3(.46,.2,.78),0.),dot(vec2(abs(p.x),p.y),vec2(.94,.34))-.36)-.05; }
// 동전 n개를 쌓은 더미
float pile(vec3 p,float n){
  float i=clamp(floor(p.y/.24+.5),0.,n-1.);
  p.y-=i*.24; p.xz+=.04*vec2(sin(i*2.4),cos(i*1.7));
  return slab(length(p.xz)-.5,p.y,.075,.035);
}
float shape(vec3 p,float k){
  if(k<.5){ // 원화 동전
    p.yz*=r(.12); p.xz*=r(.7*sin(T*.5));
    float l=length(p.xy); vec2 g=vec2(abs(p.x),p.y);
    float w=min(min(seg(g,vec2(0.,.2),vec2(.22,-.4)),seg(g,vec2(.22,-.4),vec2(.46,.4))),length(vec2(max(g.x-.56,0.),abs(g.y-.06)-.11)))-.055;
    float h=.08+.05*smoothstep(.76,.84,l)+.04*smoothstep(.03,-.03,w);
    return slab(l-1.,p.z,h,.04)*.55;
  }
  if(k<1.5) return arrow(p);
  if(k<2.5) return arrow(vec3(p.x,-p.y,p.z));
  if(k<3.5){ // 금괴 세 개
    p.yz*=r(-.4); p.xz*=r(.6+.3*sin(T*.4));
    return min(bar(vec3(abs(p.x)-.52,p.y+.27,p.z)),bar(vec3(p.x,p.y-.27,p.z)))*.85;
  }
  if(k<4.5){ // 동전 더미 둘
    p.yz*=r(-.4); p.xz*=r(T*.3);
    return min(pile(p-vec3(-.45,-.72,.1),6.),pile(p-vec3(.62,-.72,-.1),3.))*.8;
  }
  if(k<5.5){ // 한 조각이 빠져나온 원그래프
    p.yz*=r(-.25); p.xz*=r(.4*sin(T*.4)); p.xy*=r(-.7);
    vec2 q=vec2(abs(p.x),p.y),s=vec2(q.x,q.y-.22+.03*sin(T));
    float d=min(max(abs(length(q)-.68)-.26,-dot(q,vec2(.8,-.6))),max(abs(length(s)-.68)-.26,dot(s,vec2(.8,-.6))));
    return slab(d,p.z,.1,.06)*.85;
  }
  if(k<6.5){ // 봉차트의 봉 세 개
    p*=.8; p.xz*=r(.45*sin(T*.4)+.3);
    float i=clamp(floor(p.x/.62+.5),-1.,1.),h=.4-.11*abs(i);
    p.x-=i*.62; p.y-=.37*i+.05*sin(T*.9+i*2.);
    return min(box(p,vec3(.15,h,.15),.05),box(vec3(p.x,p.y-.06*i,p.z),vec3(.02,h+.24,.02),.035))*1.06;
  }
  // 잠긴 자물쇠: 고리, 몸통, 앞뒤로 뚫린 열쇠 구멍
  p.yz*=r(.1); p.xz*=r(.32*sin(T*.5));
  vec2 q=vec2(p.x,max(p.y-.38,0.));
  float ring=length(vec2(length(q)-.46,p.z))-.13;
  if(p.y<0.) ring=max(ring,-p.y-.2);
  float hole=min(length(p.xy-vec2(0.,-.3))-.17,seg(p.xy,vec2(0.,-.3),vec2(0.,-.62))-.085);
  float body=max(box(p-vec3(0.,-.42,0.),vec3(.66,.48,.14),.1),-hole);
  return min(ring,body)*.85;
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

// 셰이더를 올리고 값을 넣는 함수를 돌려준다. WebGL을 못 쓰면 undefined
function ready(canvas: HTMLCanvasElement, frag: string): { gl: WebGLRenderingContext; set: Set } | undefined {
  const gl = canvas.getContext('webgl', { powerPreference: 'low-power' })
  if (!gl) return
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
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const a = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(a)
  gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0)
  const at = new Map<string, WebGLUniformLocation | null>()
  const set: Set = (name, ...v) => {
    if (!at.has(name)) at.set(name, gl.getUniformLocation(program, name))
    const loc = at.get(name)!
    if (v.length === 1) gl.uniform1f(loc, v[0])
    else if (v.length === 2) gl.uniform2f(loc, v[0], v[1])
    else gl.uniform3f(loc, v[0], v[1], v[2])
  }
  return { gl, set }
}

// 카드 이미지에 까는 멈춘 그림. draw가 돌려주는 캔버스는 다음 draw 때 바뀌므로 바로 옮겨 그린다.
// 그림마다 컨텍스트를 만들면 브라우저의 한도에 걸려 하나로 돌려쓴다.
export function poser(w: number, h: number, bg: number[]): { draw: (shape: Shape) => HTMLCanvasElement; stop: () => void } | undefined {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
  const on = ready(canvas, METAL)
  if (!on) return
  const { gl, set } = on
  gl.viewport(0, 0, w, h)
  set('R', w, h)
  set('T', 2)
  set('X', 1)
  set('C', bg[0], bg[1], bg[2])
  return {
    draw(shape) {
      set('B', SHAPES.indexOf(shape))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      return canvas
    },
    stop: () => gl.getExtension('WEBGL_lose_context')?.loseContext(),
  }
}

// host를 가득 채우는 캔버스를 만들어 그린다. frame은 매 프레임 값을 넣는다 (t = 시작 후 초).
// WebGL을 못 쓰거나 컨텍스트를 잃으면 host의 CSS 배경이 그대로 보인다.
export function paint(host: HTMLElement, frag: string, frame: (set: Set, t: number) => void): { redraw: () => void; stop: () => void } {
  const canvas = document.createElement('canvas')
  const on = ready(canvas, frag)
  if (!on) return { redraw() {}, stop() {} }
  const { gl, set } = on
  host.append(canvas)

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
    gl.viewport(0, 0, cw, ch)
    set('R', cw, ch)
    const t = Math.max(0, now - start) / 1000
    set('T', t + 2)
    frame(set, t)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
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
