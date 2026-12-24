import {THREE,V3} from './core.js';
export function studio(game){
  const screen=document.getElementById('menu'),toggle=document.getElementById('inspect');
  const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(32,1,.03,10);
  scene.background=new THREE.Color('#aac7db');
  scene.fog=game.sc.fog;
  scene.add(new THREE.HemisphereLight(0xfffaff,0xdce9ff,1.18));
  const key=new THREE.DirectionalLight(0xffeed9,2.12),rim=new THREE.DirectionalLight(0xd2ebff,2);
  scene.add(key,rim,key.target,rim.target);
  const target=V3(),q=new THREE.Quaternion();
  let start,angle=0,full=false;
  const view=document.getElementById('turn');
  function open(active){
    game.inspect=active;
    screen.classList.toggle('studio',active);
    toggle.textContent=active?'Back to runs':'View in 3D';
    angle=0;
  }
  toggle.onclick=()=>open(!game.inspect);
  view.onpointerdown=e=>{start=[e.clientX,angle];view.setPointerCapture(e.pointerId)};
  view.onpointermove=e=>{if(start)angle=start[1]+(e.clientX-start[0])*5/innerWidth};
  view.onlostpointercapture=()=>start=null;
  document.querySelectorAll('[data-angle]').forEach(b=>b.onclick=()=>angle=+b.dataset.angle*Math.PI/180);
  document.getElementById('zoom').onclick=e=>{full=!full;e.currentTarget.textContent=full?'Face':'Full kit'};
  window.addEventListener('keydown',e=>{if(game.inspect&&e.key==='Escape')open(false)});
  return ()=>{
    const {r,sk}=game;
    sk.head.getWorldQuaternion(q);
    if(full){target.set(0,.85,0);sk.group.localToWorld(target);sk.group.getWorldQuaternion(q)}
    else {target.set(0,.14,-.01);sk.head.localToWorld(target)}
    camera.fov=full?32:21;camera.aspect=game.c3.aspect;
    const d=(full?4.65:1.75)*Math.max(1,(full?.75:.48)/camera.aspect);
    camera.position.set(Math.sin(angle)*d,.025*d,-Math.cos(angle)*d).applyQuaternion(q).add(target);
    camera.up.set(0,1,0).applyQuaternion(q);camera.lookAt(target);camera.updateProjectionMatrix();
    key.target.position.copy(target);rim.target.position.copy(target);
    key.position.set(4,3,-4).applyQuaternion(q).add(target);
    rim.position.set(-3,2,2).applyQuaternion(q).add(target);
    scene.add(sk.group,sk.scarf);
    const color=r.outputColorSpace;
    try {r.outputColorSpace=THREE.SRGBColorSpace;r.setRenderTarget(null);r.render(scene,camera)}
    finally {r.outputColorSpace=color;game.sc.add(sk.group,sk.scarf)}
  };
}
