import { THREE, patch, merge, xf } from './core.js';

const atlas = new THREE.TextureLoader().load('./faces.webp');
atlas.colorSpace = THREE.SRGBColorSpace;
atlas.anisotropy = 4;
const profiles=new THREE.TextureLoader().load('./profiles.webp');
profiles.colorSpace=THREE.SRGBColorSpace;
const mm = .00038;
const bell = x => Math.exp(-x*x);
const V = (x,y,z) => new THREE.Vector3(-x*mm,(855-y)*mm,-z*mm);

// Cross sections in atlas pixels: height, half-width, front, rear.
const rings = [
 [0,0,30,30],[38,145,172,-132],[95,222,246,-225],[175,269,288,-301],
 [267,277,309,-323],[350,261,318,-325],[425,243,312,-316],
 [505,238,319,-288],[575,232,323,-246],[650,218,316,-177],
 [710,196,303,-79],[766,142,300,47],[813,82,289,151],[838,2,228,226]
];
function section(y,k) {
  let i=0;
  while(i<rings.length-2 && y>rings[i+1][0]) i++;
  const a=rings[i], b=rings[i+1], t=(y-a[0])/(b[0]-a[0]);
  const prev=rings[Math.max(0,i-1)],next=rings[Math.min(rings.length-1,i+2)];
  return a[k]+(b[k]-a[k])*t*t*(3-2*t)+t*(1-t)*((1-t)*(b[k]-prev[k])-t*(next[k]-a[k]))*.5;
}
function relief(x,y,jay) {
  const u=Math.abs(x), tip=jay?550:536;
  const bump=(cx,cy,w,h)=>bell((u-cx)/w)*bell((y-cy)/h);
  return 47*bump(0,458,38,99)+80*bump(0,tip,51,42)+32*bump(58,tip+8,26,24)
    -20*bump(103,426,61,36)+18*bump(105,377,90,32)+20*bump(148,516,72,65)
    +24*bump(0,638,110,68)+9*bump(0,665,82,16)+22*bump(0,760,86,44)
    -9*bump(113,630,22,38);
}

export function skierHead(jay) {
  const root=new THREE.Group(), center=jay?1335:470;
  const pos=[], views=[], uv=[], idx=[], cols=112, rows=92;
  for(let j=0;j<=rows;j++){
    const y=838*j/rows, w=section(y,1)+(jay?9:0)*bell((y-660)/125);
    const front=section(y,2), back=section(y,3);
    for(let i=0;i<=cols;i++){
      const angle=(i/cols-.5)*Math.PI*2, c=Math.cos(angle), s=Math.sin(angle);
      const x=w*s, hair=y<175 || (c<0 && y<565);
      const z=back+(front-back)*.5*(1+Math.sign(c)*Math.pow(Math.abs(c),c>0?.73:1))
        +(c>0?relief(x,y,jay)*Math.min(1,3*c):0);
      const wave=hair?1+.012*Math.sin(11*angle+y*.017)*Math.sin(y*.033+angle*3):1;
      const nape=Math.max(0,-c)*bell((y-645)/139);
      const crown=bell(y/176);
      const lift=54*crown+Math.min(y*.15,12)*bell((y-80)/120)*Math.sin(angle*5+y*.012);
      pos.push(...V(x*wave*(1+.046*crown+.04*nape),y-lift+83*nape,z*wave-64*nape).toArray());
      const offset=jay?627:0;
      const sideX=(jay?221:211)+z*.72;
      const sideY=22+y*.655;
      const rearX=314-x*.69;
      views.push((offset+sideX)/1254,1-sideY/1254,(offset+rearX)/1254,c);
      uv.push((center+x*.975)/1774,1-y/887);
      if(i&&j){const n=j*(cols+1)+i;idx.push(n-cols-2,n,n-cols-1,n-cols-2,n-1,n);}
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  geo.setAttribute("views",new THREE.Float32BufferAttribute(views,4));
  geo.setIndex(idx);geo.computeVertexNormals();
  function attach(g,opts){
    const m=new THREE.Mesh(g,patch(new THREE.MeshStandardMaterial({roughness:.83,...opts})));
    m.castShadow=true; root.add(m);
  }
  const face=patch(new THREE.MeshStandardMaterial({map:atlas,roughness:.88}),{
    v:[['#include <common>','#include <common>\nattribute vec4 views; varying vec4 projections;'],
       ['#include <begin_vertex>','#include <begin_vertex>\nprojections=views;']],
    f:[['#include <common>','#include <common>\nuniform sampler2D profiles; varying vec4 projections;'],
       ['#include <map_fragment>',`
        vec3 side=texture2D(profiles,projections.xy).rgb;
        vec3 back=texture2D(profiles,vec2(projections.z,.48-(1.-vMapUv.y)*.452)).rgb;
        vec3 skin=texture2D(map,vMapUv).rgb;
        vec3 wrap=mix(back,side,smoothstep(-.83,-.36,projections.w));
        vec3 col=mix(wrap,skin,smoothstep(.18,.59,projections.w));
        float sideMask=1.-smoothstep(.32,.75,projections.w);
        float cap=smoothstep(.53,.74,vMapUv.y);
        float hairMask=max(max(cap,sideMask),smoothstep(.68,.78,vMapUv.y));
        float tone=dot(col,vec3(.3,.59,.11));
        float black=hairMask*(1.-smoothstep(.12,.34,col.r-col.b));
        diffuseColor.rgb*=mix(col,vec3(.78,.87,1.)*(.32*tone+.0006),black);`]]
  },{profiles:{value:profiles}});
  const skull=new THREE.Mesh(geo,face);skull.castShadow=true;root.add(skull);
  attach(xf(new THREE.CylinderGeometry(.075,.069,.139,28),{p:[0,.061,.016]}),{color:'#bd7351'});
  const ears=[], frames=[];
  function line(list,points,r) {
    const path=new THREE.CatmullRomCurve3(points.map(p=>V(...p)));
    list.push(new THREE.TubeGeometry(path,18,r*mm,7,false));
  }
  for(const side of [-1,1]){
    const ear=xf(new THREE.SphereGeometry(1,24,20),{p:V(242*side,528,8).toArray(),s:[.013,.039,.024],r:[.23,0,-side*.14]});
    const pt=ear.attributes.position;
    for(let k=0;k<pt.count;k++){
      const ex=(jay?856:218)-pt.getZ(k)/mm*.79;
      const ey=378+((.124-pt.getY(k))/mm)*.69;
      ear.attributes.uv.setXY(k,ex/1254,1-ey/1254);
    }
    ears.push(ear);
    if(jay){
      frames.push(xf(new THREE.TorusGeometry(94*mm,4.5*mm,8,56),{p:V(side*115,442,368).toArray(),s:[1,.93,1]}));
      line(frames,[[207*side,424,368],[238*side,420,341],[257*side,440,90],[257*side,466,4]],5);
    }
  }
  attach(merge(ears),{map:profiles});
  if(jay){
    line(frames,[[-24,428,369],[0,420,373],[24,428,369]],5);
    attach(merge(frames),{color:'#d79a4d',metalness:.58,roughness:.28});
  }
  return root;
}
