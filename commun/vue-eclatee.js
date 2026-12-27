"use strict";
/* ==========================================================================
   Vue éclatée 3D — commune à l'éditeur PCB et à la visionneuse IPC-2581
   --------------------------------------------------------------------------
   Les couches de cuivre écartées en hauteur, leurs pistes lumineuses, les
   perçages métallisés en traits bleus d'une couche à l'autre, les composants
   dessus et dessous. On tourne, on zoome, on règle l'écartement, on clique un
   net pour le suivre à travers les couches, ou un composant pour allumer tous les siens.

   L'entrée est la scène J de commun/animation-3d.js (contour, composants,
   finition…) relevée avec ses `couches`, du dessus au dessous : [{nom, pistes
   [[xa,ya,xb,yb,w,net]], pads, zone}], `liens` [[x,y,perçage,a,b,net]] (a, b :
   rangs de couche) et `nets` (les noms) ; chaque composant porte ses `nets` (rangs).
   ========================================================================== */

/* Le net sous le rayon : la piste ou le perçage le plus proche à moins de `tol`
   (en écart angulaire, mm par mm d'éloignement) ; à égalité, le plus près de
   l'œil, jamais au-delà de `fond` mm. -1 sans rien. `pas` : l'écart entre deux couches, en mm. */
function eclateeViser(THREE,J,rayon,pas,tol,fond){
  const a=new THREE.Vector3(), b=new THREE.Vector3(), p=new THREE.Vector3();
  let net=-1, ecart=tol, loin=Infinity;
  const juge=(r,n)=>{
    const d=Math.sqrt(rayon.distanceSqToSegment(a,b,p)), L=p.distanceTo(rayon.origin), e=Math.max(0,d-r)/L;
    if(L<=fond&&(e<ecart||(e===ecart&&L<loin))){ecart=e;loin=L;net=n;}
  };
  J.couches.forEach((C,i)=>{for(const s of C.pistes)if(s[5]>=0){a.set(s[0],s[1],-i*pas);b.set(s[2],s[3],-i*pas);juge(s[4]/2,s[5]);}});
  for(const v of J.liens)if(v[5]>=0){a.set(v[0],v[1],-v[3]*pas);b.set(v[0],v[1],-v[4]*pas);juge(v[2]/2,v[5]);}
  return net;
}

/* La scène. Rend {ecarter(0…1), viser(x,y), suivre(nets, composant), tourner, glisser, zoomer, recadrer, poser(l,h), rendre(), detruire()}. */
function eclateeScene(THREE,J,canvas){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});
  renderer.setClearColor(0x07090c,1);
  const scene=new THREE.Scene(), carte=new THREE.Group(), der=J.couches.length-1;
  const xs=J.contour.map(p=>p[0]), ys=J.contour.map(p=>p[1]);
  const x1=Math.min(...xs), x2=Math.max(...xs), y1=Math.min(...ys), y2=Math.max(...ys), taille=Math.hypot(x2-x1,y2-y1);
  carte.position.set(-(x1+x2)/2,-(y1+y2)/2,0);
  scene.add(carte,new THREE.AmbientLight(0xffffff,1.6));
  const soleil=new THREE.DirectionalLight(0xffffff,3);scene.add(soleil);
  const v2=p=>new THREE.Vector2(p[0],p[1]);

  /* ---------- les pistes : un rectangle par trait, la gélule et son halo au fragment ---------- */
  /* le maximum, pas la somme : les bouts superposés de deux traits ne brillent pas plus que le reste,
     et une forêt de vias laisse voir les pistes derrière elle */
  const LUEUR={transparent:true,depthWrite:false,blending:THREE.CustomBlending,
    blendEquation:THREE.MaxEquation,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor};
  const suivi={value:0}, marques=[];               // marques : par couche, l'attribut des traits suivis
  function traits(segs,couleur){
    const pos=[],loc=[],dim=[],idx=[];
    for(const [xa,ya,xb,yb,w] of segs){
      const L=Math.hypot(xb-xa,yb-ya), ux=L?(xb-xa)/L:1, uy=L?(yb-ya)/L:0, r=w/2, m=3*w+0.1, b=pos.length/3;   // m : la marge du halo
      for(const [s,t] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
        const u=s*(L/2+m), v=t*m;
        pos.push((xa+xb)/2+ux*u-uy*v,(ya+yb)/2+uy*u+ux*v,0);
        loc.push(u,v);dim.push(L/2,r);
      }
      idx.push(b,b+1,b+2,b,b+2,b+3);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
    g.setAttribute("loc",new THREE.Float32BufferAttribute(loc,2));
    g.setAttribute("dim",new THREE.Float32BufferAttribute(dim,2));
    const lui=new THREE.BufferAttribute(new Float32Array(segs.length*4),1);
    g.setAttribute("lui",lui);marques.push({lui,segs});
    g.setIndex(idx);
    return new THREE.Mesh(g,new THREE.ShaderMaterial({uniforms:{suivi,teinte:{value:couleur.clone().convertLinearToSRGB()}},
      vertexShader:"attribute vec2 loc,dim;attribute float lui;varying vec2 vl,vd;varying float vn;"+
        "void main(){vl=loc;vd=dim;vn=lui;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}",
      fragmentShader:"uniform float suivi;uniform vec3 teinte;varying vec2 vl,vd;varying float vn;"+
        "void main(){float a=length(vec2(max(abs(vl.x)-vd.x,0.0),vl.y)),f=max(fwidth(a),1e-5),d=a-max(vd.y,0.6*f);"+   // jamais plus fine qu'un pixel
        "float c=clamp(0.5-d/f,0.0,1.0),h=0.4*exp(-max(d,0.0)/(1.2*vd.y+0.02));"+
        "vec3 k=vn>0.5?vec3(0.45,0.95,1.0):teinte*(1.0-0.72*suivi);"+
        "gl_FragColor=vec4(k*max(c,h),1.0);}",
      side:THREE.DoubleSide,...LUEUR}));
  }
  function plaques(liste){
    const pos=[],idx=[];
    for(const p of liste){
      const pts=p.map(v2), b=pos.length/3;
      for(const q of pts)pos.push(q.x,q.y,0);
      for(const f of THREE.ShapeUtils.triangulateShape(pts,[]))idx.push(b+f[0],b+f[1],b+f[2]);
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);
    return new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:J.finition,side:THREE.DoubleSide}));
  }
  function nomCouche(txt,couleur){
    const c=document.createElement("canvas"), g=c.getContext("2d");
    c.width=512;c.height=64;
    g.font="600 40px system-ui,sans-serif";g.textAlign="right";g.textBaseline="middle";g.fillStyle="#"+couleur.getHexString();
    g.fillText(txt,504,32,496);
    const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;
    const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthWrite:false})), h=0.03*taille;
    s.center.set(1,0.5);s.scale.set(8*h,h,1);s.position.set(x1-0.02*taille,y1,0);
    return s;
  }

  /* ---------- les étages ---------- */
  const etages=J.couches.map((C,i)=>{
    const G=new THREE.Group(), couleur=new THREE.Color().setHSL((26+32*i/Math.max(1,der))/360,1,0.5);   // de l'orange au jaune
    if(C.zone){
      const g=new THREE.PlaneGeometry(C.zone.l,C.zone.h);g.translate(C.zone.x,C.zone.y,-0.01);
      const t=new THREE.TextureLoader().load(C.zone.png,()=>api.change());
      G.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({map:t,color:couleur,opacity:0.1,transparent:true,depthWrite:false,side:THREE.DoubleSide})));
    }
    if(i===0||i===der){
      const p=plaques(C.pads);p.position.z=i?-0.02:0.02;G.add(p);
    }
    const t=traits(C.pistes,couleur);t.position.z=i&&i===der?-0.03:0.03;t.renderOrder=2;
    G.add(t,nomCouche(C.nom,couleur));
    carte.add(G);
    return G;
  });
  /* la carte elle-même : une plaque sombre sous le dessus, son bord en trait clair */
  const forme=new THREE.Shape(J.contour.map(v2));
  for(const d of J.decoupes)forme.holes.push(new THREE.Path(d.map(v2)));
  const plaque=new THREE.Mesh(new THREE.ShapeGeometry(forme),
    new THREE.MeshBasicMaterial({color:0x0c1015,transparent:true,opacity:0.5,depthWrite:false,side:THREE.DoubleSide}));
  plaque.position.z=-0.05;plaque.renderOrder=1;etages[0].add(plaque);
  for(const c of [J.contour].concat(J.decoupes))
    etages[0].add(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(c.map(v2)),new THREE.LineBasicMaterial({color:0x8a929b})));
  const poli=c=>new THREE.MeshStandardMaterial({color:c,roughness:0.5,metalness:0.1,side:THREE.DoubleSide});
  const boitiers=J.composants.map(c=>{
    const {m,mats,bas}=anim3dBoitier(THREE,J,c,poli);
    m.position.z=c.face?bas-0.05-(der?0:J.ep):bas+0.05;
    etages[c.face?der:0].add(m);
    return {m,mats};
  });

  /* les perçages : des tubes de hauteur 1 par couche, le groupe s'étire avec l'écartement */
  const liens=J.liens.filter(v=>v[4]>v[3]), tubes=new THREE.InstancedMesh(new THREE.CylinderGeometry(0.5,0.5,1,8,1,true).rotateX(Math.PI/2),
    new THREE.MeshBasicMaterial({color:0xffffff,...LUEUR}),liens.length);
  tubes.renderOrder=2;
  /* les vias de couture d'un plan, par centaines, cachent les couches : plus discrets, suivis ou non.
     shortcut: reconnus à plus de 100 perçages sur le net ; par la classe du net si ça trompe */
  const nb=new Map();
  for(const v of liens)nb.set(v[5],(nb.get(v[5])||0)+1);
  const couture=v=>nb.get(v[5])>100;
  const M=new THREE.Matrix4(), teinte=new THREE.Color();
  liens.forEach(([x,y,d,a,b],i)=>tubes.setMatrixAt(i,M.makeScale(d,d,b-a).setPosition(x,y,-(a+b)/2)));
  tubes.frustumCulled=false;                       // sa sphère englobante ne suit pas l'étirement
  carte.add(tubes);

  /* ---------- la caméra ---------- */
  const camera=new THREE.PerspectiveCamera(35,1,1,10), cible=new THREE.Vector3();
  camera.up.set(0,0,1);
  let az,el,zoom,pas=0,H=1;
  const tan=Math.tan(35*Math.PI/360);
  const recul=()=>zoom*0.62*taille/tan*Math.max(1,1/camera.aspect);
  function viserCamera(){
    const d=recul();
    camera.position.set(cible.x+d*Math.cos(el)*Math.cos(az),cible.y+d*Math.cos(el)*Math.sin(az),cible.z+d*Math.sin(el));
    camera.near=d/100;camera.far=d+6*taille;camera.updateProjectionMatrix();
    camera.lookAt(cible);camera.updateMatrixWorld();
  }
  const api={
    change(){},                                     // l'appelant y met sa demande d'image
    /* 0 : l'épaisseur réelle ; 1 : une pile haute comme la diagonale de la carte */
    ecarter(k){
      const avant=pas;
      pas=der?(J.ep+k*(taille-J.ep))/der:0;
      etages.forEach((G,i)=>{G.position.z=-i*pas;});
      tubes.scale.z=pas||1;
      cible.z-=(pas-avant)*der/2;                   // la vue reste au milieu de la pile
    },
    /* nets : les rangs suivis, [] pour aucun ; composant : le rang de celui qu'on a cliqué, -1 sinon */
    suivre(nets,composant){
      const N=new Set(nets), un=N.size>0||composant>=0;
      suivi.value=un?1:0;
      for(const {lui,segs} of marques){segs.forEach((s,i)=>lui.array.fill(N.has(s[5])?1:0,4*i,4*i+4));lui.needsUpdate=true;}
      liens.forEach((v,i)=>tubes.setColorAt(i,teinte.set(!un?(couture(v)?0x0f2a5c:0x2f7dff):N.has(v[5])?(couture(v)?0x1b525a:0x73f2ff):0x0b1a36)));
      boitiers.forEach((b,i)=>{for(const x of b.mats)x.emissive.set(i===composant?0x1c6f78:0);});
      if(tubes.instanceColor)tubes.instanceColor.needsUpdate=true;
    },
    /* x, y : de -1 à 1 dans le canevas. Rend {net, composant}, des rangs, -1 sans rien : un composant
       touché l'emporte, sauf si une piste ou un via passe exactement devant lui */
    viser(x,y){
      const r=new THREE.Raycaster();
      viserCamera();scene.updateMatrixWorld();r.setFromCamera(new THREE.Vector2(x,y),camera);
      let composant=-1, fond=Infinity;
      boitiers.forEach((b,i)=>{const h=r.intersectObject(b.m)[0];if(h&&h.distance<fond){fond=h.distance;composant=i;}});
      r.ray.origin.sub(carte.position);
      const net=eclateeViser(THREE,J,r.ray,pas,composant<0?8*2*tan/H:1e-9,fond);       // 8 pixels autour, sinon pile dessus
      return {net,composant:net<0?composant:-1};
    },
    tourner(dx,dy){az-=dx*0.008;el=Math.max(-1.5,Math.min(1.5,el+dy*0.008));},
    glisser(dx,dy){
      const k=2*recul()*tan/H, e=camera.matrixWorld.elements;
      cible.addScaledVector(new THREE.Vector3(e[0],e[1],e[2]),-dx*k).addScaledVector(new THREE.Vector3(e[4],e[5],e[6]),dy*k);
    },
    zoomer(k){zoom=Math.min(4,Math.max(0.03,zoom*k));},
    recadrer(){az=-1.1;el=0.6;zoom=1.05;cible.set(0,0,-pas*der/2);},
    poser(l,h){
      H=h;renderer.setPixelRatio(Math.min(2,devicePixelRatio||1));renderer.setSize(l,h,false);
      camera.aspect=l/h;
    },
    rendre(){viserCamera();soleil.position.copy(camera.position).add(new THREE.Vector3(0,0,taille));renderer.render(scene,camera);},
    detruire(){
      scene.traverse(x=>{if(x.geometry)x.geometry.dispose();if(x.material){if(x.material.map)x.material.map.dispose();x.material.dispose();}});
      renderer.dispose();renderer.forceContextLoss();       // un téléphone n'a que quelques contextes WebGL
    }
  };
  api.recadrer();api.suivre([],-1);
  return api;
}

/* La fenêtre, plein écran. donnees() : la scène J ; net : le nom du net à suivre d'entrée. */
async function eclateeOuvrir(donnees,net){
  if(document.getElementById("vueEclatee"))return;
  const f=document.createElement("div");
  f.id="vueEclatee";f.setAttribute("role","dialog");f.setAttribute("aria-modal","true");f.setAttribute("aria-label","Vue éclatée 3D");
  f.style.cssText="position:fixed;inset:0;z-index:9990;background:#07090c;color:#d8dde3;font:13px system-ui,sans-serif";
  f.innerHTML='<canvas style="position:absolute;inset:0;width:100%;height:100%;touch-action:none;cursor:grab"></canvas>'+
    '<b data-e="net" aria-live="polite" style="position:absolute;left:14px;right:110px;max-height:25vh;overflow:hidden;top:calc(12px + env(safe-area-inset-top));font-size:15px;color:#73f2ff;pointer-events:none"></b>'+
    '<button class="tb" data-e="fermer" style="position:absolute;right:12px;top:calc(10px + env(safe-area-inset-top))">Fermer</button>'+
    '<div style="position:absolute;left:14px;right:14px;bottom:calc(12px + env(safe-area-inset-bottom));display:flex;flex-wrap:wrap;gap:6px 18px;align-items:center;pointer-events:none">'+
    '<label style="display:flex;gap:8px;align-items:center;pointer-events:auto">Écartement <input data-e="ecart" type="range" min="0" max="100" value="0"></label>'+
    '<span style="opacity:.65">Glisser : tourner · molette ou pincer : zoom · clic droit ou deux doigts : déplacer · clic : suivre un net ou un composant · double-clic : recadrer</span></div>';
  document.body.appendChild(f);
  const el=k=>f.querySelector('[data-e="'+k+'"]'), cv=f.querySelector("canvas"), curseur=el("ecart");
  let A=null, image=0, ouvert=true;
  const demander=()=>{if(!image&&A)image=requestAnimationFrame(()=>{image=0;if(A)A.rendre();});};
  const taille=()=>{if(A&&f.clientWidth&&f.clientHeight){A.poser(f.clientWidth,f.clientHeight);demander();}};
  /* la vue a le clavier : les raccourcis de la carte, derrière, ne partent pas */
  const touche=e=>{e.stopPropagation();if(e.key==="Escape")fermer();};
  function fermer(){
    ouvert=false;
    removeEventListener("resize",taille);removeEventListener("keydown",touche,true);
    if(A)A.detruire();
    A=null;f.remove();
  }
  addEventListener("keydown",touche,true);
  addEventListener("resize",taille);
  el("fermer").onclick=fermer;
  curseur.focus();
  try{
    const THREE=anim3dThree(), J=donnees();
    await anim3dModeles(J);
    if(!ouvert)return;                               // fermée pendant le chargement des modèles
    A=eclateeScene(THREE,J,cv);
    A.change=demander;
    const suivre=(n,k)=>{
      const c=J.composants[k], nets=c?c.nets:n<0?[]:[n], noms=nets.map(i=>J.nets[i]||"").join(", ");
      A.suivre(nets,k);
      el("net").textContent=c?c.ref+" : "+(noms||"aucun net"):noms;
      demander();
    };
    suivre(net?J.nets.indexOf(net):-1,-1);
    taille();

    /* ouverture : les couches s'écartent, sauf si on a déjà pris le curseur */
    let main=J.couches.length<2;
    curseur.disabled=main;
    const ecarter=k=>{A.ecarter(k);demander();};
    ecarter(0);
    curseur.oninput=()=>{main=true;ecarter(curseur.value/100);};
    let t0=null;
    const ouvrir=t=>{
      if(main||!A)return;
      if(t0===null)t0=t;
      const u=Math.min(1,(t-t0)/1500), k=0.6*u*u*(3-2*u);
      curseur.value=100*k;ecarter(k);
      if(u<1)requestAnimationFrame(ouvrir);
    };
    requestAnimationFrame(ouvrir);

    /* souris et doigts */
    const P=new Map();
    let bouge=0;
    const milieu=()=>{const a=[...P.values()], b=a[1]||a[0];return {x:(a[0].x+b.x)/2,y:(a[0].y+b.y)/2,d:Math.hypot(a[0].x-b.x,a[0].y-b.y)};};
    cv.onpointerdown=e=>{
      cv.setPointerCapture(e.pointerId);
      if(!P.size)bouge=0;
      P.set(e.pointerId,{x:e.clientX,y:e.clientY});
    };
    cv.onpointermove=e=>{
      const p=P.get(e.pointerId);
      if(!p||!A)return;
      const avant=milieu();
      p.x=e.clientX;p.y=e.clientY;
      const m=milieu(), dx=m.x-avant.x, dy=m.y-avant.y;
      bouge+=Math.abs(dx)+Math.abs(dy)+Math.abs(m.d-avant.d);
      if(P.size>1){A.glisser(dx,dy);if(avant.d&&m.d)A.zoomer(avant.d/m.d);}
      else if(e.buttons&2||e.shiftKey)A.glisser(dx,dy);
      else A.tourner(dx,dy);
      demander();
    };
    cv.onpointerup=e=>{
      const seul=P.size===1;
      if(P.delete(e.pointerId)&&seul&&bouge<6&&e.button===0){
        const r=cv.getBoundingClientRect();
        const v=A.viser((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2);
        suivre(v.net,v.composant);
      }
    };
    cv.onpointercancel=e=>{P.delete(e.pointerId);};
    cv.oncontextmenu=e=>e.preventDefault();
    cv.ondblclick=()=>{A.recadrer();demander();};
    cv.addEventListener("wheel",e=>{e.preventDefault();A.zoomer(Math.exp(e.deltaY*0.001));demander();},{passive:false});
  }catch(e){
    fermer();
    alert("Vue éclatée impossible : "+(e&&e.message||e));
  }
}
