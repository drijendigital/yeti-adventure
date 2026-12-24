// HDR pipeline: multisampled scene, bloom, sun shafts, speed blur, lens flare, frost, filmic grade.
import { THREE, U, V3, clamp } from './core.js';
const VS = 'varying vec2 vUv; void main(){ vUv=position.xy*.5+.5; gl_Position=vec4(position.xy,0.,1.); }';
const pass = (fs, un) => new THREE.ShaderMaterial({ uniforms: un, vertexShader: VS, fragmentShader: 'precision highp float; varying vec2 vUv;\n' + fs, depthTest: false, depthWrite: false });
export class Post {
  constructor(renderer) {
    this.r = renderer; this.cam = new THREE.Camera(); this.tri = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))); this.tri.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.tri);
    const T = { value: null }, px = { value: new THREE.Vector2() };
    this.down = pass(`uniform sampler2D t; uniform vec2 px; uniform float first; vec3 f(vec2 o){ return min(texture2D(t,vUv+o*px).rgb,vec3(30.)); }
      void main(){ vec3 c=f(vec2(0.))*4.+f(vec2(-1.,-1.))+f(vec2(1.,-1.))+f(vec2(-1.,1.))+f(vec2(1.,1.)); c/=8.; if(first>.5){ float l=max(max(c.r,c.g),c.b); c*=clamp((l-1.7)/max(l,.001),0.,1.); } gl_FragColor=vec4(c,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() }, first: { value: 0 } });
    this.up = pass(`uniform sampler2D t; uniform vec2 px; void main(){ vec3 c=vec3(0.); c+=texture2D(t,vUv+vec2(-2.,0.)*px).rgb+texture2D(t,vUv+vec2(2.,0.)*px).rgb+texture2D(t,vUv+vec2(0.,2.)*px).rgb+texture2D(t,vUv+vec2(0.,-2.)*px).rgb; c+=2.*(texture2D(t,vUv+px*vec2(-1.,1.)).rgb+texture2D(t,vUv+px).rgb+texture2D(t,vUv-px).rgb+texture2D(t,vUv+px*vec2(1.,-1.)).rgb); gl_FragColor=vec4(c/12.,1.); }`, { t: { value: null }, px: { value: new THREE.Vector2() } });
    this.up.blending = THREE.CustomBlending; this.up.blendSrc = THREE.OneFactor; this.up.blendDst = THREE.OneFactor; this.up.transparent = true;
    this.rays = pass(`uniform sampler2D t; uniform vec2 sun; uniform float asp; void main(){ vec2 d=(sun-vUv)/22.*.92; vec2 p=vUv+d*fract(sin(dot(gl_FragCoord.xy,vec2(12.99,78.23)))*43758.5); float w=1.; vec3 c=vec3(0.); for(int i=0;i<22;i++){ c+=min(texture2D(t,p).rgb,vec3(4.))*w; w*=.955; p+=d; } vec2 q=(vUv-sun)*vec2(asp,1.); gl_FragColor=vec4(c/22.*smoothstep(1.35,.05,length(q)),1.); }`, { t: { value: null }, sun: { value: new THREE.Vector2() }, asp: { value: 1 } });
    this.final = pass(`uniform sampler2D t,tB,tR,tS,uNoise; uniform vec2 res,sun; uniform float time,speed,sunOn,hurt,dead,frost,expo,sat,fadeK,flash; uniform vec3 tintS,tintH;
      vec3 aces(vec3 x){ x*=.62; return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.); }
      float ring(vec2 p,vec2 c,float r,float s){ return smoothstep(r,r*(1.-s),length(p-c)); }
      void main(){ vec2 c=vUv-.5; float r2=dot(c,c); vec2 asp=vec2(res.x/res.y,1.); vec3 col;
        float ca=(.0011+.0032*speed)*r2*4.; float bl=speed*.05*smoothstep(.05,.45,r2); 
        if(bl>.0015){ col=vec3(0.); float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233))+time)*43758.5); for(int i=0;i<6;i++){ float k=1.-bl*(float(i)+j)/6.; vec2 u=.5+c*k; col+=vec3(texture2D(t,u+c*ca).r,texture2D(t,u).g,texture2D(t,u-c*ca).b); } col/=6.; }
        else col=vec3(texture2D(t,vUv+c*ca).r,texture2D(t,vUv).g,texture2D(t,vUv-c*ca).b);
        vec3 b=texture2D(tB,vUv).rgb; col+=b*.11; col+=texture2D(tR,vUv).rgb*.26*sunOn;
        if(sunOn>.01){ vec3 sv=texture2D(tS,clamp(sun,.02,.98)).rgb; float v=clamp(dot(sv,vec3(.33))*.55,0.,1.)*sunOn; vec2 s=(sun-.5)*asp,p=c*asp; 
          vec3 g=vec3(.35,.7,1.)*ring(p,-s*.35,.055,.25)*.05+vec3(1.,.55,.25)*ring(p,-s*.75,.1,.12)*.035+vec3(.4,1.,.7)*ring(p,-s*1.25,.035,.4)*.07+vec3(1.,.4,.6)*ring(p,s*.45,.022,.5)*.09; 
          float hl=length(p-s); g+=vec3(1.,.72,.5)*exp(-pow((hl-.42)*17.,2.))*.022; g+=vec3(1.,.62,.45)*exp(-abs(p.y-s.y)*85.)*exp(-abs(p.x-s.x)*2.3)*.2; col+=g*v*1.6; }
        col*=expo*(1.+flash); 
        if(frost>.01){ vec4 n=texture2D(uNoise,vUv*asp*1.3),n2=texture2D(uNoise,vUv*asp*4.1); float e=max(abs(c.x)*1.02,abs(c.y)*1.02)*2.; float f=smoothstep(1.08-frost*.42,1.2,e+(n.r-.5)*.62+(abs(n2.g-.5))*.38); col=mix(col,col*.55+vec3(.52,.64,.76)*(.35+n2.r*.8),f*.85); }
        col=aces(col); float l=dot(col,vec3(.2126,.7152,.0722)); col=mix(vec3(l),col,sat*(1.-dead*.9)); col+=tintS*(1.-l)*(1.-l)*.5+tintH*l*.35; 
        col=mix(col,col*col*(3.-2.*col),.28+dead*.4); col*=1.-r2*(.62+speed*.25); col=mix(col,vec3(.55,.03,.03),hurt*smoothstep(.12,.5,r2)*.75); 
        col=pow(max(col,0.),vec3(1./2.2)); col+=(fract(sin(dot(gl_FragCoord.xy+time*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022; gl_FragColor=vec4(col*fadeK,1.); }`,
      { t: T, tB: { value: null }, tR: { value: null }, tS: { value: null }, uNoise: U.uNoise, res: { value: new THREE.Vector2() }, sun: { value: new THREE.Vector2() }, time: { value: 0 }, speed: { value: 0 }, sunOn: { value: 0 }, hurt: { value: 0 }, dead: { value: 0 }, frost: { value: 0 }, expo: { value: 1 }, sat: { value: 1 }, fadeK: { value: 1 }, flash: { value: 0 }, tintS: { value: new THREE.Color(0, .01, .03) }, tintH: { value: new THREE.Color(.03, .015, 0) } });
    this.f = this.final.uniforms; this.mips = []; this.v = V3(); this.samples = 4;
  }
  size(w, h) {
    w = Math.max(64, Math.round(w)); h = Math.max(64, Math.round(h)); if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.scene?.dispose(); this.mips.forEach(m => m.dispose()); this.ray?.dispose();
    const o = { type: THREE.HalfFloatType, depthBuffer: false }; this.scene = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples });
    this.mips = []; let a = w, b = h; for (let i = 0; i < 6; i++) { a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); this.mips.push(new THREE.WebGLRenderTarget(a, b, o)); } this.ray = new THREE.WebGLRenderTarget(w >> 2, h >> 2, o); this.f.res.value.set(w, h);
  }
  draw(m, target) { this.tri.material = m; this.r.setRenderTarget(target); this.r.render(this.sc, this.cam); }
  render(scene, camera) {
    const r = this.r, f = this.f; r.setRenderTarget(this.scene); r.clear(); r.render(scene, camera);
    let src = this.scene; this.mips.forEach((m, i) => { const u = this.down.uniforms; u.t.value = src.texture; u.px.value.set(1 / src.width, 1 / src.height); u.first.value = i === 0 ? 1 : 0; this.draw(this.down, m); src = m; });
    const s = this.v.copy(U.uSunDir.value).multiplyScalar(1000).add(camera.position).project(camera), on = s.z < 1 ? clamp(1.5 - Math.max(Math.abs(s.x), Math.abs(s.y))) : 0; f.sun.value.set(s.x * .5 + .5, s.y * .5 + .5); f.sunOn.value = on * (this.rayI ?? 1);
    if (f.sunOn.value > .01) { const u = this.rays.uniforms; u.t.value = this.mips[1].texture; u.sun.value.copy(f.sun.value); u.asp.value = this.w / this.h; this.draw(this.rays, this.ray); }
    f.tS.value = this.mips[3].texture; const ac = r.autoClear; r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i--) { const u = this.up.uniforms; u.t.value = this.mips[i].texture; u.px.value.set(.5 / this.mips[i].width, .5 / this.mips[i].height); this.draw(this.up, this.mips[i - 1]); }
    r.autoClear = ac; f.t.value = this.scene.texture; f.tB.value = this.mips[0].texture; f.tR.value = this.ray.texture; f.time.value = U.uTime.value % 100; this.draw(this.final, null);
  }
}
