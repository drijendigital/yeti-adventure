// Sky dome (gradient, sun or moon, lit clouds, stars, aurora) and a ring of real mountain geometry.
import { THREE, V3, U, GLSL_HAZE, noise2, clamp, smooth, lerp } from './core.js';

const S = { uZen: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uCloud: { value: .5 }, uStars: { value: 0 }, uAurora: { value: 0 }, uMoon: { value: 0 }, uDisc: { value: 1 } };

const skyFrag = `
precision highp float; varying vec3 vD; uniform sampler2D uNoise; uniform float uTime,uCloud,uStars,uAurora,uMoon,uDisc; uniform vec3 uZen,uMid,uSunCol,uAmb;
${GLSL_HAZE}
float h21(vec2 p){p=fract(p*vec2(234.34,435.345));p+=dot(p,p+34.23);return fract(p.x*p.y);}
float cl(vec2 u){ return texture2D(uNoise,u).r*.62+texture2D(uNoise,u*2.7+.3).g*.26+texture2D(uNoise,u*7.1).g*.12; }
void main(){
  vec3 rd=normalize(vD); float y=rd.y; vec3 hz=haze(rd);
  vec3 col=mix(hz,uMid,smoothstep(-.01,.26,y)); col=mix(col,uZen,smoothstep(.12,.8,y));
  float sd=max(dot(rd,uSunDir),0.); vec3 sc=uSunCol/max(max(uSunCol.r,uSunCol.g),uSunCol.b);
  col+=sc*uFogSun*(pow(sd,10.)*.22+pow(sd,70.)*.4+pow(sd,600.)*.9)*uDisc;
  if(uStars>0.&&y>0.){ vec2 g=rd.xz/(y+.35)*95.; vec2 id=floor(g); float r=h21(id); vec2 o=fract(g)-.5-(vec2(h21(id+7.),h21(id+3.))-.5)*.7;
    float tw=.6+.4*sin(uTime*(2.+r*5.)+r*90.); col+=vec3(.8,.9,1.)*step(.9,r)*smoothstep(.11,.0,length(o))*(r-.89)*16.*tw*uStars*smoothstep(0.,.25,y); }
  if(uAurora>0.&&y>.02){ vec3 a=vec3(0.); for(int i=0;i<14;i++){ float fi=float(i); float t=(.55+fi*.05)/(y+.12); vec2 p=rd.xz*t; 
      float n=texture2D(uNoise,p*.055+vec2(uTime*.0022,fi*.0009)).r; float b=max(1.-abs(n-.5)*9.,0.); float s=texture2D(uNoise,vec2(p.x*.5+uTime*.01,p.y*.5)).g;
      a+=mix(vec3(.05,1.,.45),vec3(.55,.12,.95),fi/13.)*b*b*(.35+s)*exp(-fi*.13); }
    col+=a*.42*uAurora*smoothstep(.02,.16,y)*(1.-smoothstep(.65,1.,y)); }
  // clouds: two density samples, the second towards the sun gives self-shadow and silver lining
  if(y>.005){ vec2 u=rd.xz/(y+.16)*.085+uTime*vec2(.0011,.0004); float d=cl(u); vec2 l=normalize(uSunDir.xz+1e-4)*.022; float d2=cl(u+l);
    float th=mix(.7,.34,uCloud); float a=smoothstep(th,th+.2,d); float lit=exp(-max(d2-th,0.)*6.5);
    vec3 cc=uAmb*.75+mix(uMid,hz,.5)*.45+sc*uFogSun*(lit*.95+pow(sd,12.)*lit*1.6); col=mix(col,mix(cc,hz,smoothstep(.2,.02,y)),a*smoothstep(.005,.12,y)*.92); col*=1.+uFlash*.8*a; }
  float disc=smoothstep(.99955,.99972,sd);
  if(uMoon>.5){ disc=smoothstep(.99925,.99935,sd); float c=texture2D(uNoise,rd.xy*9.).r; col=mix(col,vec3(1.5,1.75,1.9)*(.55+c*.7),disc);} else col+=sc*disc*26.*uDisc;
  gl_FragColor=vec4(col,1.);
}`;

export class Sky {
  constructor(scene) {
    this.mat = new THREE.ShaderMaterial({ uniforms: { ...U, ...S }, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`, fragmentShader: skyFrag });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = 5;
    scene.add(this.dome);
    this.envScene = new THREE.Scene(); this.envScene.add(new THREE.Mesh(this.dome.geometry, new THREE.ShaderMaterial({ uniforms: this.mat.uniforms, side: THREE.BackSide, depthWrite: false,
      vertexShader: `varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
      fragmentShader: skyFrag.replace('gl_FragColor=vec4(col,1.);', 'col=min(col,vec3(3.)); col=mix(col,uFogCol*.55+uAmb*.35+uFogSun*.1,smoothstep(.02,-.25,y)); gl_FragColor=vec4(col,1.);') })));
    this.mount = this.makeMountains(); scene.add(this.mount);
  }
  makeMountains() {
    const NA = 260, NR = 34, pos = [], idx = [], g = new THREE.BufferGeometry();
    const ridge = (x, y) => { let a = 1, s = 0, w = 1; for (let i = 0; i < 6; i++) { let n = 1 - Math.abs(noise2(x, y)); n = n * n * w; s += a * n; w = clamp(n * 1.6); a *= .5; x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; } return s / 1.6; };
    for (let j = 0; j <= NR; j++) for (let i = 0; i <= NA; i++) {
      const a = lerp(-2.25, 2.25, i / NA), r = 750 * Math.pow(9.5, j / NR), x = Math.sin(a) * r, z = -Math.cos(a) * r;
      const h = ridge(x * .00042 + 11.2, z * .00042 + 4.4), side = .5 + .5 * smooth(.05, .75, Math.abs(a - .06));
      const env = smooth(700, 3600, r) * (1 - .35 * smooth(5000, 7000, r));
      pos.push(x, -760 + env * (120 + h * h * 1420 * side) + noise2(x * .004, z * .004) * 40 * env, z);
    }
    for (let j = 0; j < NR; j++) for (let i = 0; i < NA; i++) { const a = j * (NA + 1) + i, b = a + 1, c = a + NA + 1, d = c + 1; idx.push(a, b, c, b, d, c); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.ShaderMaterial({ uniforms: { ...U, ...S }, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vN,vP,vR; void main(){ vN=normal; vP=position; vec4 w=modelMatrix*vec4(position,1.); vR=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `precision highp float; varying vec3 vN,vP,vR; uniform sampler2D uNoise; uniform vec3 uSunCol,uAmb,uMid; ${GLSL_HAZE}
      void main(){ vec3 n=normalize(vN); if(n.y<0.)n=-n; vec4 a=texture2D(uNoise,vP.xz*.0011),b=texture2D(uNoise,vP.xz*.0047+vP.y*.0021),c=texture2D(uNoise,vec2(vP.x+vP.z,vP.y*2.2)*.0085);
        n=normalize(n+vec3((a.b-.5)*1.1+(b.b-.5)*1.3,0.,(a.a-.5)*1.1+(b.a-.5)*1.3)); 
        float snow=smoothstep(.42,.62,n.y+(c.g-.5)*.55+(b.r-.5)*.25+clamp(vP.y*.00012,-.05,.1)); vec3 alb=mix(vec3(.13,.12,.13)*(.55+c.r*.9),vec3(.88,.92,.98),snow);
        float nl=max(dot(n,uSunDir),0.); vec3 col=alb*(uSunCol*nl*.32+uAmb*(.42+.35*n.y)+uMid*.12);
        float d=length(vR); vec3 rd=vR/d; float f=1.-exp(-d*(.00015+uFogD*.05)); float low=exp(-max(vP.y+520.,0.)/270.); f=clamp(f+low*.9,0.,1.);
        gl_FragColor=vec4(mix(col,mix(haze(rd),uMid,.42*(1.-low)),f),1.); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
  }
  apply(L) {
    const az = L.sun[0] * Math.PI / 180, el = L.sun[1] * Math.PI / 180;
    U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
    U.uSunCol.value.setRGB(...L.sunCol).multiplyScalar(L.sunI); U.uFogCol.value.setRGB(...L.hor); U.uFogSun.value.setRGB(...L.glow); U.uFogD.value = L.fog;
    U.uAmb.value.setRGB(lerp(L.mid[0], L.hor[0], .35) * L.amb, lerp(L.mid[1], L.hor[1], .35) * L.amb, lerp(L.mid[2], L.hor[2], .35) * L.amb);
    S.uZen.value.setRGB(...L.zen); S.uMid.value.setRGB(...L.mid); S.uCloud.value = L.cloud; S.uStars.value = L.stars || 0; S.uAurora.value = L.aurora || 0; S.uMoon.value = L.moon ? 1 : 0; S.uDisc.value = L.fog > .006 ? .05 : L.aurora ? 0 : 1;
  }
  env(renderer) { this.pm ??= new THREE.PMREMGenerator(renderer); this.rt?.dispose(); this.rt = this.pm.fromScene(this.envScene, .02, .1, 100); return this.rt.texture; }
  follow(p) { this.mount.position.set(p.x, p.y, p.z); }
}
