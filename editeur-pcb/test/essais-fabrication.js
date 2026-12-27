/* =============================================================================
   editeur-pcb/test/essais-fabrication.js
   Banc d'essai de l'éditeur PCB — police, contour, Gerber, Excellon,
   positions, animation 3D, saisie de coordonnées, placement.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-fabrication.js
   (ou node editeur-pcb/test/harness.js fabrication).
   ============================================================================= */
"use strict";
const {fs,path,realCanvas,fire,key,sc,zoneDialog,NET,T,TA,suiviDecor,suiviFin}=require("./commun.js");

T("police à traits",()=>{
  const s1=textStrokes("R1",0,0,1.2,false);
  if(!s1.length)throw new Error("aucun trait produit");
  if(s1.some(p=>p.length<2))throw new Error("polyligne dégénérée");
  const mir=textStrokes("R1",0,0,1.2,true);
  if(mir.length!==s1.length)throw new Error("le miroir doit produire autant de traits");
  if(Math.abs(mir[0][0].x+s1[0][0].x)>1e-9)throw new Error("miroir non symétrique");
});
T("Gerber : entête, ouvertures, unités",()=>{
  const g=gerberCopper(0);
  if(!/^G04 /.test(g))throw new Error("entête absente");
  if(g.indexOf("%FSLAX46Y46*%")<0)throw new Error("format de coordonnées manquant");
  if(g.indexOf("%MOMM*%")<0)throw new Error("unité millimétrique manquante");
  if(g.indexOf("%TF.FileFunction,Copper,L1,Top*%")<0)throw new Error("attribut de fonction manquant");
  if(!/M02\*\s*$/.test(g))throw new Error("fin de fichier manquante");
  const ad=(g.match(/%ADD\d+[^%]+%/g)||[]);
  if(!ad.length)throw new Error("aucune ouverture définie");
  if((g.match(/D03\*/g)||[]).length!==10+1)
    throw new Error("une éclosion par pastille et par via attendue");
  // toute ouverture utilisée doit avoir été définie
  const nums=new Set(ad.map(x=>+x.match(/%ADD(\d+)/)[1]));
  for(const m of g.match(/^D(\d+)\*$/gm)||[])
    if(!nums.has(+m.match(/D(\d+)/)[1]))throw new Error("ouverture "+m+" non définie");
});
T("Gerber : zone en polarité négative",()=>{
  S.zones.push({id:1,l:0,net:"GND",pts:boardZonePts()});
  S.tracks.push({l:0,net:"N1",w:0.3,x1:5,y1:5,x2:35,y2:25});
  touch();
  const g=gerberCopper(0);
  if(g.indexOf("G36*")<0||g.indexOf("G37*")<0)throw new Error("région de zone absente");
  if(g.indexOf("%LPC*%")<0)throw new Error("dégagements en polarité négative absents");
  if(g.lastIndexOf("%LPD*%")<g.lastIndexOf("%LPC*%"))
    throw new Error("le cuivre doit être redessiné après les dégagements");
});
T("sérigraphie : le Gerber place le repère où l'écran le montre, décalage compris, sans la valeur",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    const f=mkFp("D1","18R","0805",2);f.x=20;f.y=20;S.fps.push(f);touch();
    const pts=g=>(g.match(/X-?\d+Y-?\d+/g)||[]);
    const a=pts(gerberSilk(0));
    f.refOffX=2;f.refOffY=-1;touch();
    const b=pts(gerberSilk(0)), A=new Set(a), B=new Set(b);
    const neufs=b.filter(p=>!A.has(p)), partis=a.filter(p=>!B.has(p));
    if(!neufs.length||neufs.length!==partis.length)throw new Error("seul le repère doit bouger : "+neufs.length+"/"+partis.length);
    const xy=p=>p.match(/-?\d+/g).map(Number);
    partis.forEach((p,i)=>{const [x0,y0]=xy(p),[x1,y1]=xy(neufs[i]);
      // Y du Gerber vers le haut : un décalage de -1 mm à l'écran monte de 1 mm
      if(x1-x0!==2e6||y1-y0!==1e6)throw new Error("décalage du repère dans le Gerber : "+p+" → "+neufs[i]);});
    const tr=fpTextPos(f).ref;
    if(tr.x!==22||Math.abs(tr.y-(fpBBox(f).y1-tr.size*0.9-1))>1e-9)throw new Error("fpTextPos : "+JSON.stringify(tr));
    if("val" in fpTextPos(f))throw new Error("la valeur n'est pas imprimée : elle n'a plus de place en sérigraphie");
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("contour en disque : arcs G03 au Gerber, zone pleine carte sans débordement",()=>{
  const saved=serialize();
  try{
    setBoardDisque(20,20,13);
    const ol=gerberOutline();
    if((ol.match(/G03/g)||[]).length!==2||(ol.match(/D01\*/g)||[]).length!==2)throw new Error("deux demi-cercles attendus : "+ol.split("\n").filter(l=>/D01/.test(l)).length+" traits");
    if(!/G75\*/.test(ol))throw new Error("mode multi-quadrant non déclaré");
    // relu dans le fichier : centre = départ + (I, J), rayon de 13 mm aux deux bouts
    const o=gOrigin(), C=[(20-o.x)*1e6,(o.y-20)*1e6];let cur=null;
    for(const l of ol.split("\n")){
      let m=l.match(/^X(-?\d+)Y(-?\d+)D02/);if(m){cur=[+m[1],+m[2]];continue;}
      m=l.match(/^G03X(-?\d+)Y(-?\d+)I(-?\d+)J(-?\d+)D01/);if(!m)continue;
      const c=[cur[0]+ +m[3],cur[1]+ +m[4]];
      if(Math.hypot(c[0]-C[0],c[1]-C[1])>1000||Math.abs(Math.hypot(+m[1]-c[0],+m[2]-c[1])-13e6)>1000)   // 1 µm
        throw new Error("arc faux : centre "+c+" attendu "+C+" ; "+l);
    }
    if(Math.abs(S.board.w-26)>0.01)throw new Error("largeur du disque : "+S.board.w);
    // un dodécagone de 10 mm : cordes à 0,34 mm du cercle, il reste en cordes (la marge de bord est mesurée dessus)
    S.board.pts=[...Array(12).keys()].map(i=>({x:r3(20+10*Math.cos(i*Math.PI/6)),y:r3(20+10*Math.sin(i*Math.PI/6))}));boardChanged();
    const o12=gerberOutline();
    if(/G03/.test(o12)||(o12.match(/D01\*/g)||[]).length!==12)throw new Error("dodécagone : douze cordes attendues");
    // un polygone aux sommets plus fins que le micron, comme une carte écrite par un script
    S.board.pts=[...Array(120).keys()].map(i=>({x:20+12.9*Math.cos(i*Math.PI/60),y:20+12.9*Math.sin(i*Math.PI/60)}));
    boardChanged();
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardZonePts()}];touch();
    const d=runDrc().filter(e=>/débordant du contour/.test(e.msg));
    if(d.length)throw new Error("la zone pleine carte ne déborde pas : "+d[0].msg);
    S.zones[0].pts=S.zones[0].pts.map(p=>({x:p.x+0.05,y:p.y}));touch();
    if(!runDrc().some(e=>/débordant du contour/.test(e.msg)))throw new Error("50 µm dehors : le débordement doit être signalé");
  }finally{loadDoc(JSON.parse(saved),true);}
});
T("liaison directe : par zone (CMS seulement, ou toutes) et par pastille, au Gerber et à l'enregistrement",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    const U=mkFp("U1","","",2);U.x=20;U.y=20;S.fps.push(U);
    pcbAppliquerDefEmpreinte(U,"ESSAI-PLOT",{style:"chip",pins:2,
      pads:[{n:1,x:-3,y:0,w:3,h:3,shape:"rect",drill:0},{n:2,x:3,y:0,w:1.6,h:1.6,shape:"circ",drill:0.8}]});
    U.nets={1:"GND",2:"GND"};
    // le plot exposé réglé dans la Gestion LIB (pastille « connexion ») arrive tel quel sur la carte
    const E=mkFp("U9","","",1);E.x=40;E.y=40;S.fps.push(E);
    pcbAppliquerDefEmpreinte(E,"ESSAI-EP",{style:"chip",pins:1,pads:[{n:1,x:0,y:0,w:2,h:2,shape:"rect",drill:0,connexion:"directe"}]});
    if(padsWorld(E)[0].connexion!=="directe")throw new Error("la liaison de la LIB est perdue à la pose");
    S.fps.pop();
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:5,y:5},{x:35,y:5},{x:35,y:35},{x:5,y:35}]}];touch();
    const z=S.zones[0], p=n=>padsWorld(U).find(q=>q.n===n);
    const traits=()=>(gerberCopper(0).match(/D01\*/g)||[]).length;
    const deBras=traits();
    if(padLiaison(p(1),0)!=="thermique"||padLiaison(p(2),0)!=="thermique")throw new Error("bras par défaut");
    z.connexion="cms-directe";touch();
    if(padLiaison(p(1),0)!=="directe"||padLiaison(p(2),0)!=="thermique")throw new Error("cms-directe : le plot CMS seul");
    if(traits()!==deBras-4)throw new Error("le plot CMS perd ses 4 bras au Gerber : "+deBras+" → "+traits());
    z.connexion="directe";touch();
    if(traits()!==deBras-8)throw new Error("directe : plus aucun bras : "+traits());
    // la pastille l'emporte sur la zone
    fpSetPad(U,1,"connexion","thermique");touch();
    if(padLiaison(p(2),0)!=="thermique"||traits()!==deBras-4)throw new Error("la pastille impose ses bras");
    if(!conn(true).nets.get("GND")||conn(true).nets.get("GND").miss!==0)throw new Error("relié par la zone, avec ou sans bras");
    // « aucune » : la pastille garde son anneau, sans bras, et n'est plus reliée
    fpSetPad(U,1,"connexion","aucune");touch();
    if(padLiaison(p(2),0)!=="aucune"||padBras(p(2),0).ok.length||traits()!==deBras-8)throw new Error("aucune : ni bras ni liaison");
    if(conn(true).nets.get("GND").miss!==1)throw new Error("aucune : U1.2 n'est plus reliée à la zone");
    fpSetPad(U,1,"connexion","thermique");touch();
    // relu du fichier : les deux réglages restent
    loadDoc(JSON.parse(serialize()),true);
    const U2=S.fps.find(f=>f.ref==="U1");
    if(S.zones[0].connexion!=="directe"||padsWorld(U2).find(q=>q.n===2).connexion!=="thermique")throw new Error("réglages perdus à la relecture");
    // les panneaux s'ouvrent sur les deux réglages
    clearSel();S.sel.fps.add(U2.id);buildProps();
    clearSel();S.sel.zones.add(S.zones[0]);buildProps();clearSel();
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("bras thermiques : celui qui toucherait l'anode voisine n'est tracé nulle part, et le DRC le dit",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    // la LED de l'essai LED_UV : plot thermique GND de 3 mm, anode à 0,5 mm en dessous
    const L=mkFp("LED1","","",2);L.x=20;L.y=20;S.fps.push(L);
    pcbAppliquerDefEmpreinte(L,"ESSAI-LED",{style:"chip",pins:2,
      pads:[{n:1,x:0,y:2.5,w:1,h:1,shape:"rect",drill:0},{n:2,x:0,y:0,w:3,h:3,shape:"rect",drill:0}]});
    L.nets={1:"LED_A",2:"GND"};
    S.rule.cuMin=0;                    // les lanières (essai suivant) ajouteraient leurs propres traits au Gerber
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardZonePts()}];touch();
    const plot=()=>padsWorld(L).find(q=>q.n===2);
    const B=padBras(plot(),0);
    if(B.bras.length!==4||B.ok.length!==3)throw new Error("3 bras sur 4 attendus : "+B.ok.length);
    const vers=B.bras.find(b=>b.gene);
    if(!(Math.sin(vers.a)>0.9)||!/LED1\.1/.test(vers.gene))throw new Error("le bras retiré est celui vers l'anode : "+vers.gene);
    const traits=()=>(gerberCopper(0).match(/D01\*/g)||[]).length;
    const pres=traits();
    if(runDrc().some(e=>/Liaison thermique LED1\.2/.test(e.msg)))throw new Error("trois bras sur quatre : rien à dire");
    // l'anode loin : les quatre bras reviennent, au Gerber aussi
    L.pads[0].y=6;touch();
    if(padBras(plot(),0).ok.length!==4||traits()!==pres+1)throw new Error("anode éloignée : "+traits()+" / "+pres);
    // deux bras, dont un vers l'anode revenue : il n'en reste qu'un, remarque du DRC
    L.pads[0].y=2.5;L.pads[1].thermalSpokes=2;L.pads[1].thermalAngle=90;touch();
    const d=runDrc().find(e=>/Liaison thermique LED1\.2/.test(e.msg));
    if(!d||!d.info||!/1 bras sur 2 non tracé.*LED1\.1/.test(d.msg))throw new Error("remarque du DRC : "+(d&&d.msg));
    // un seul, vers l'anode : plus aucune liaison, erreur du DRC
    L.pads[1].thermalSpokes=1;touch();
    const e=runDrc().find(x=>/Liaison thermique LED1\.2/.test(x.msg));
    if(!e||e.info||!/aucun bras possible/.test(e.msg))throw new Error("aucun bras : "+(e&&e.msg));
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("cuivre mini : la bande trop étroite entre deux dégagements est retirée, partout",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    const L=mkFp("LED1","","",2);L.x=20;L.y=20;S.fps.push(L);
    S.rule.cuMin=0.2;
    const ca=clrK("GND","LED_A","cu","smd"), cb=classOf("GND").clr;   // le dégagement de l'anode, l'anneau du plot
    // anode et plot GND : 0,1 mm de cuivre entre les deux dégagements
    const gap=ca+cb+0.1, xm=20+0.5+ca+0.05;
    pcbAppliquerDefEmpreinte(L,"ESSAI-FENTE",{style:"chip",pins:2,
      pads:[{n:1,x:0,y:0,w:1,h:1,shape:"sharp",drill:0},{n:2,x:1+gap,y:0,w:1,h:1,shape:"sharp",drill:0}]});
    L.nets={1:"LED_A",2:"GND"};
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardZonePts()}];touch();
    const lan=zoneLanieres(0);
    if(lan.length!==1)throw new Error("une lanière attendue : "+lan.length);
    if(!inPoly(xm,20,lan[0])||inPoly(xm,21.5,lan[0])||inPoly(20.2,20,lan[0]))throw new Error("la fente seule : "+JSON.stringify(polyBBox(lan[0])));
    /* la fermeture de rayon cuMin/2, comme KiCad : la fente part ENTIÈRE et finit par deux congés,
       là où un disque de 0,1 mm se pose sur les coins des deux dégagements — ce cuivre-là reste. */
    const VA={x:20.5+ca,y:20.5+ca}, VB={x:20.5+gap-cb,y:20.5+cb};          // les coins vifs des deux dégagements
    const D=Math.hypot(VB.x-VA.x,VB.y-VA.y), hd=Math.sqrt(0.01-D*D/4);
    const cx=(VA.x+VB.x)/2-(VB.y-VA.y)/D*hd, cy=(VA.y+VB.y)/2+(VB.x-VA.x)/D*hd;   // le disque posé sur les deux coins
    if(inPoly(cx,cy,lan[0])||inPoly(cx,cy-0.07,lan[0]))throw new Error("le disque de 0,1 mm reste en cuivre");
    if(!inPoly(cx,cy-0.13,lan[0])||!inPoly(xm,20.5+Math.min(ca,cb)-0.02,lan[0]))throw new Error("sous le disque, la fente part jusqu'au bout");
    const regions=()=>(gerberCopper(0).match(/G36\*/g)||[]).length;
    const avec=regions();
    S.rule.cuMin=0;touch();
    if(zoneLanieres(0).length||regions()!==avec-1)throw new Error("cuMin à 0 : rien de retiré");
    S.rule.cuMin=0.2;L.pads[1].x=1+ca+cb+1.5;touch();
    if(zoneLanieres(0).length)throw new Error("1,5 mm de cuivre : rien à retirer");
    // la règle part au fichier et en revient, 0,2 mm pour un fichier muet
    const d=JSON.parse(serialize());d.rule.cuMin=0.15;loadDoc(d,true);
    if(S.rule.cuMin!==0.15)throw new Error("cuMin relu : "+S.rule.cuMin);
    delete d.rule.cuMin;loadDoc(d,true);
    if(S.rule.cuMin!==0.2)throw new Error("fichier muet : "+S.rule.cuMin);
    // le long d'une piste aussi : la bande est retirée, sur la longueur où elle est étroite
    const P=padsWorld(S.fps[0]).find(q=>q.n===1), ct=clrK("GND","SIG","cu","trk");
    const yPiste=e=>P.y+0.5+ca+e+ct+0.1;   // 0,1 mm : la demi-largeur de la piste
    S.tracks=[{l:0,net:"SIG",w:0.2,x1:P.x-3,y1:yPiste(0.1),x2:P.x+3,y2:yPiste(0.1)}];touch();
    const lp=zoneLanieres(0), ym=P.y+0.5+ca+0.05;
    if(!lp.some(H=>inPoly(P.x,ym,H)))throw new Error("la bande entre la piste et LED1.1 : "+lp.length+" lanières");
    if(lp.some(H=>inPoly(P.x-2.5,ym,H)))throw new Error("loin de la pastille, rien n'est retiré le long de la piste");
    S.tracks[0].y1=S.tracks[0].y2=yPiste(0.3);touch();
    if(zoneLanieres(0).some(H=>inPoly(P.x,P.y+0.5+ca+0.15,H)))throw new Error("0,3 mm de cuivre : rien à retirer");
    // un arc qui frôle la pastille au même écart : la bande est retirée aussi
    const yc=yPiste(0.1), arc={l:0,net:"SIG",w:0.2,x1:P.x-3,y1:yc,x2:P.x+3,y2:yc,ca:0.2};
    if(trkMid(arc).y<yc)arc.ca=-0.2;                     // le ventre vers l'extérieur, puis la corde rapprochée
    const fl=trkMid(arc).y-yc;arc.y1=arc.y2=yc-fl;
    S.tracks=[arc];touch();
    if(Math.abs(trkMid(arc).y-yc)>1e-6||!zoneLanieres(0).some(H=>inPoly(P.x,ym,H)))throw new Error("arc : la bande sous son ventre");
    // deux arcs concentriques de nets différents, 0,1 mm de cuivre entre leurs dégagements : seule la bande
    // entre eux part, pas le creux du virage (l'enveloppe de deux arcs entiers le couvrait : du cuivre sain)
    const cP=clrK("GND","P","cu","trk"), ecart=0.2+2*cP+0.1, arcs=[];
    for(const [net,R] of [["P",8],["N",8+ecart]])
      arcs.push({l:0,net,w:0.2,x1:20+R,y1:20,x2:20-R,y2:20,ca:Math.PI});
    S.fps=[];S.tracks=arcs;touch();
    const la=zoneLanieres(0), aireLan=la.reduce((s,H)=>s+Math.abs(signedArea(H)),0);
    const yv=trkMid(arcs[0]).y>20?1:-1, Rm=8+ecart/2;
    if(!la.some(H=>inPoly(20,20+yv*Rm,H)))throw new Error("la bande entre les deux arcs");
    if(la.some(H=>inPoly(20,20+yv*4,H)))throw new Error("le creux du virage est du cuivre sain : rien n'y part");
    if(aireLan>Math.PI*Rm*(ecart+0.4)*1.5)throw new Error("lanières des arcs trop grandes : "+aireLan.toFixed(1)+" mm²");
    S.fps=[L];
    // une piste du net de la zone tient le cuivre qu'elle touche : rien entre elle et la pastille
    S.tracks=[{l:0,net:"GND",w:0.2,x1:P.x-3,y1:yPiste(0.1),x2:P.x+3,y2:yPiste(0.1)}];touch();
    if(zoneLanieres(0).some(H=>inPoly(P.x,ym,H)))throw new Error("piste GND : rien à retirer");
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("cuivre mini : la poche entre trois dégagements, la fente le long du bord de carte et du contour de zone",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    S.fps=[];S.tracks=[];S.cuts=[];S.rule.cuMin=0.2;
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardZonePts()}];
    const cv=clrK("GND","A","cu","via"), bb=polyBBox(boardPoly()), cx=(bb.x1+bb.x2)/2, cy=(bb.y1+bb.y2)/2;
    const dans=(x,y)=>zoneLanieres(0).some(H=>inPoly(x,y,H));
    // trois vias en triangle autour d'une poche où ne tient qu'un disque de 0,08 mm : elle part entière
    const v0=mkVia(0,0,"A",0,S.cu-1), R=v0.d/2+cv, e=(R+0.08)*Math.sqrt(3), hT=e*Math.sqrt(3)/2;
    S.vias=[["A",cx-e/2,cy],["B",cx+e/2,cy],["C",cx,cy+hT]].map(([n,x,y])=>mkVia(x,y,n,0,S.cu-1));touch();
    const gy=cy+hT/3;                                   // le centre de la poche
    for(const [dx,dy] of [[0,0],[0.03,0.02],[-0.03,0.02],[0,-0.04]])
      if(!dans(cx+dx,gy+dy))throw new Error("la poche entre trois vias : un éclat reste en "+dx+","+dy);
    if(dans(cx,cy-R-0.3))throw new Error("hors de la poche, rien ne part");
    // une via à 0,1 mm de cuivre de la marge de bord : la bande part ; à 0,4 mm, rien
    const m=S.rule.edge, xb=bb.x1+m+0.1+R;
    S.vias=[mkVia(xb,cy,"A",0,S.cu-1)];touch();
    if(!dans(bb.x1+m+0.05,cy))throw new Error("la bande entre la via et le bord de carte");
    if(dans(bb.x1+m+0.05,cy+R+0.6))throw new Error("le long du bord, loin de la via, rien ne part");
    S.vias[0].x=xb+0.3;touch();
    if(zoneLanieres(0).length)throw new Error("0,4 mm de cuivre au bord : rien à retirer");
    // le contour d'une zone au milieu de la carte : même chose
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:cx,y:bb.y1+2},{x:bb.x2-2,y:bb.y1+2},{x:bb.x2-2,y:bb.y2-2},{x:cx,y:bb.y2-2}]}];
    S.vias=[mkVia(cx+0.1+R,cy,"A",0,S.cu-1)];touch();
    if(!dans(cx+0.05,cy))throw new Error("la bande entre la via et le contour de la zone");
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("cuivre mini : entre deux pastilles « rect » d'un SOIC, le congé suit leurs coins arrondis",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    /* l'écran et le Gerber arrondissent les coins d'une pastille « rect » (padRadius) : le
       calcul les prenait à coins vifs, et une dent de cuivre restait à la pointe entre deux
       dégagements (carte PIR V4) */
    S.fps=[];S.tracks=[];S.vias=[];S.cuts=[];S.rule.cuMin=0.2;
    const bb=polyBBox(boardPoly()), f=mkFp("U9","","SOIC-8",8);
    f.x=(bb.x1+bb.x2)/2;f.y=(bb.y1+bb.y2)/2;for(let i=1;i<=8;i++)f.nets[i]="N"+i;S.fps=[f];
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:boardZonePts()}];touch();
    const [a,b]=padsWorld(f).filter(q=>q.x>f.x).sort((p,q)=>p.y-q.y), e=clrK("GND","N1","cu","smd");
    const W=a.w+2*e, Rc=Math.min(padRadius(a.shape,W,a.h+2*e),W/2), ym=(a.y+b.y)/2;
    /* la fermeture : chaque point de cuivre gardé près de la pointe est atteint par un disque
       de rayon cuMin/2 posé dans le cuivre (à 10 µm près) */
    const r=S.rule.cuMin/2, L=zoneLanieres(0), dd=(x,y)=>Math.min(padDist(x,y,a),padDist(x,y,b))-e;
    let dents=0, entailles=0;
    for(let x=a.x+W/2-0.4;x<=a.x+W/2+0.2;x+=0.01)for(let y=ym-0.3;y<=ym+0.3;y+=0.01){
      if(dd(x,y)<=0.005)continue;
      // le meilleur disque qui contient ce point : marge = son jeu au dégagement le plus proche
      let jeu=-1;
      for(let k=0;k<5;k++)for(let j=0;j<24;j++){
        const t=r*k/4, cx=x+t*Math.cos(j*Math.PI/12), cy=y+t*Math.sin(j*Math.PI/12);
        jeu=Math.max(jeu,dd(cx,cy)-r);
      }
      const parti=L.some(H=>inPoly(x,y,H));
      if(!parti&&jeu<-0.01)dents++;                // cuivre qu'aucun disque n'atteint, resté
      if(parti&&jeu>0.02)entailles++;              // cuivre qu'un disque atteint, retiré
    }
    if(dents)throw new Error(dents+" point(s) de cuivre qu'aucun disque n'atteint : une dent reste à la pointe");
    if(entailles)throw new Error(entailles+" point(s) de cuivre sain retirés : une entaille près des coins arrondis");
    if(zoneLanieres(0).some(H=>inPoly(a.x+W/2+0.3,ym,H)))throw new Error("loin des pastilles, rien ne part");
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("outil « Via » : une pastille CMS du dessous, cliquée depuis Top, donne son net",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.cuts=[];S.zones=[];clearSel();setCuCount(4,true);S.avoid=true;
    const bb=polyBBox(boardPoly()), f=mkFp("U9","","SOIC-8",8);
    f.x=(bb.x1+bb.x2)/2;f.y=(bb.y1+bb.y2)/2;f.side=1;for(let i=1;i<=8;i++)f.nets[i]="N"+i;S.fps=[f];
    S.zones=[{id:S.nextId++,l:3,net:"GND",pts:boardZonePts()}];touch();
    S.active=0;setMode("via");
    const q=padsWorld(f)[0];
    fire("pointerdown",sc(q.x,q.y));fire("pointerup",sc(q.x,q.y));
    setMode("select");
    if(S.vias.length!==1||S.vias[0].net!==q.net)
      throw new Error("via sur la pastille du dessous : "+(S.vias.length?"net "+S.vias[0].net:"refusée ("+$("fHint").textContent+")"));
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("sérigraphie sur le cuivre nu : repère posé au-dessus des pastilles, sinon le DRC le dit",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    // une 0805 tournée de 90° : ses pastilles dépassent en haut et en bas
    const f=mkFp("D1","","0805",2);f.x=20;f.y=20;f.rot=90;S.fps.push(f);touch();
    const silk=()=>runDrc().filter(e=>/Sérigraphie sur le cuivre nu/.test(e.msg));
    if(silk().length)throw new Error("repère d'office sur une pastille : "+silk()[0].msg);
    const p1=padsWorld(f).find(q=>q.n===1), tr=fpTextPos(f).ref;
    f.refOffY=r3(p1.y-tr.y);touch();                 // le repère glissé sur la pastille du haut
    const r=silk();
    if(r.length!==1||!r[0].info||!/le repère D1 recouvre la pastille D1\.\d/.test(r[0].msg))throw new Error("repère sur pastille : "+r.map(e=>e.msg).join(" | "));
    delete f.refOffY;
    S.drawings=[{id:S.nextId++,shape:"text",type:"text",layer:"silkT",text:"UV",x1:p1.x,y1:p1.y,size:1,height:1,rot:0,width:0.15}];touch();
    if(!silk().some(e=>/le texte « UV » recouvre/.test(e.msg)))throw new Error("texte sur pastille");
    S.drawings[0].layer="silkB";touch();
    if(silk().length)throw new Error("la sérigraphie du dessous ne juge pas les pastilles du dessus");
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
/* Banc de charge : 300 boîtiers SO8 sous un plan GND, 1500 pistes. Le 21/10/2026, un calcul
   des bras quadratique faisait passer l'analyse des îlots de 0,4 à 9,7 s par retouche ; les
   bornes laissent dix fois la marge d'un Raspberry Pi, et attrapent ce genre de régression. */
T("charge : 300 boîtiers sous un plan, îlots et Gerber cuivre en temps raisonnable",()=>{
  const saved=serialize(), reg=suiviDecor();
  try{
    S.board={x:0,y:0,w:200,h:200,pts:null};S.rule.cuMin=0.2;
    for(let i=0;i<300;i++){
      const f=mkFp("U"+i,"","",8);f.x=5+(i%18)*10.5;f.y=5+Math.floor(i/18)*10.5;
      const pads=[];for(let k=0;k<8;k++)pads.push({n:k+1,x:(k<4?-2.5:2.5),y:-1.905+(k%4)*1.27,w:1.5,h:0.6,shape:"rect",drill:0});
      pcbAppliquerDefEmpreinte(f,"ESSAI-SO8",{style:"chip",pins:8,pads});
      f.nets={};for(let k=1;k<=8;k++)f.nets[k]=(k%4===0)?"GND":"N"+i+"_"+k;
      S.fps.push(f);
      for(let k=0;k<5;k++)S.tracks.push({l:0,net:"N"+i+"_1",w:0.2,x1:f.x-2.5,y1:f.y-1.905,x2:f.x-2.5-k-1,y2:f.y-8-k});
    }
    // et vingt longues diagonales : sans tronçons, leur boîte couvrait la carte entière
    for(let k=0;k<20;k++)S.tracks.push({l:0,net:"D"+k,w:0.2,x1:5+k*0.6,y1:3,x2:195,y2:193-k*0.6});
    S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:0.5,y:0.5},{x:199.5,y:0.5},{x:199.5,y:199.5},{x:0.5,y:199.5}]}];
    touch();
    let t=Date.now();conn(true);const tc=Date.now()-t;
    touch();t=Date.now();gerberCopper(0);const tg=Date.now()-t;
    if(tc>5000||tg>8000)throw new Error("îlots "+tc+" ms, Gerber "+tg+" ms : un calcul est devenu quadratique ?");
  }finally{suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("vue cuivre final : quatrième cran du contraste, dessinée sans erreur, H reboucle",()=>{
  const avant=S.contrast;
  try{
    setContrast(3);
    if(!/cuivre final/.test(document.getElementById("bContrast").innerHTML))throw new Error("libellé du bouton");
    draw();
    key("h",{});
    if(S.contrast!==0)throw new Error("H reboucle sur « complet » après « cuivre final » : "+S.contrast);
  }finally{setContrast(avant);}
});
T("zones interdites : patte qui ressort, composant interdit ou trop haut, hauteur par face",()=>{
  const saved=serialize(), reg=suiviDecor(), lib=window.CSV_LIB;
  try{
    window.CSV_LIB=[{"Part Name":"TRAV-2","Maximun Height":"8.5"},{"Part Name":"PUCE","Maximun Height":"1.2"}];
    // J1 traversant, posé dessus : ses pattes ressortent dessous ; R1 CMS dessus, 1,2 mm
    const J=mkFp("J1","","",2);J.style="row";J.pitch=2.54;J.x=20;J.y=20;J.csvPartName="TRAV-2";
    pcbAppliquerDefEmpreinte(J,"ESSAI-TRAV",{style:"row",pins:2,pads:[{n:1,x:0,y:0,w:1.6,h:1.6,shape:"circ",drill:0.9},{n:2,x:2.54,y:0,w:1.6,h:1.6,shape:"circ",drill:0.9}]});
    const R=mkFp("R1","","0805",2);R.x=40;R.y=20;R.csvPartName="PUCE";
    S.fps.push(J,R);touch();
    const rect=(x,y,w,h)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
    const drc=re=>runDrc().filter(e=>re.test(e.msg));
    // côté LED (dessous) : les pattes de J1 n'ont rien à y faire
    S.interdits=[{id:S.nextId++,face:"dessous",pts:rect(15,15,10,10),hMax:null,nom:"Côté LED"}];touch();
    const r1=drc(/ressort/);
    if(r1.length!==1||r1[0].info||!/Patte traversante J1\.\d : elle ressort sur le dessous dans « Côté LED »/.test(r1[0].msg))throw new Error("patte : "+r1.map(e=>e.msg).join(" | "));
    if(drc(/aucun composant n'y est permis/).length)throw new Error("J1 est posé dessus : la zone du dessous ne juge que ses pattes");
    // dessus, sans hauteur permise : J1 et R1 y sont interdits ; puis 3 mm : J1 (8,5) trop haut, R1 (1,2) passe
    S.interdits[0].face="dessus";S.interdits[0].pts=rect(15,15,30,10);touch();
    if(drc(/aucun composant n'y est permis/).length!==2||drc(/ressort/).length)throw new Error("dessus, aucun composant : "+runDrc().map(e=>e.msg).join(" | "));
    S.interdits[0].hMax=3;touch();
    const r3_=drc(/trop haut dans/);
    if(r3_.length!==1||!/J1 trop haut dans « Côté LED » : 8,50 mm pour 3,00 mm permis/.test(r3_[0].msg))throw new Error("hauteur : "+r3_.map(e=>e.msg).join(" | "));
    // hauteur maximale de la face, pour toute la carte ; une hauteur inconnue est dite, jamais supposée
    S.interdits=[];S.rule.hDessus=5;delete R.csvPartName;touch();
    if(drc(/J1 \(dessus\) trop haut : 8,50 mm pour 5,00 mm permis sur la carte/).length!==1)throw new Error("limite de la face");
    if(!drc(/1 composant\(s\) de hauteur inconnue \(R1\)/).length)throw new Error("hauteur inconnue de R1");
    // tracé au geste (deux coins, Entrée), relu du fichier, supprimé
    S.rule.hDessus=null;setMode("interdit");edgeClick(50,50,true);edgeClick(60,58,true);closeEdge();setMode("select");
    const z=interditsListe()[0];
    if(!z||z.pts.length!==4||z.face!=="dessus"||z.hMax!==null||!S.sel.interdits.has(z))throw new Error("zone tracée : "+JSON.stringify(z));
    z.hMax=2.5;loadDoc(JSON.parse(serialize()),true);
    const z2=interditsListe()[0];
    if(!z2||z2.hMax!==2.5||z2.nom!==z.nom)throw new Error("relue du fichier : "+JSON.stringify(z2));
    // couper puis coller : elle revient, décalée sous le pointeur, avec sa face et sa hauteur
    clearSel();S.sel.interdits.add(z2);cutSelPcb();
    if(interditsListe().length)throw new Error("Ctrl+X retire la zone");
    pasteClipPcb();
    const z3=interditsListe()[0];
    if(!z3||z3.hMax!==2.5||z3.face!=="dessus"||z3.pts.length!==4)throw new Error("Ctrl+V la rend : "+JSON.stringify(z3));
    clearSel();S.sel.interdits.add(z3);buildProps();deleteSel();
    if(interditsListe().length)throw new Error("Suppr retire la zone");
  }finally{window.CSV_LIB=lib;suiviFin(reg);loadDoc(JSON.parse(saved),true);}
});
T("Gerber : masque, pâte, sérigraphie, contour",()=>{
  if(gerberMask(0).indexOf("Soldermask,Top")<0)throw new Error("fonction du masque");
  if(gerberPaste(1).indexOf("Paste,Bot")<0)throw new Error("fonction de la pâte");
  const sk=gerberSilk(0);
  if(sk.indexOf("Legend,Top")<0)throw new Error("fonction de la sérigraphie");
  if((sk.match(/D01\*/g)||[]).length<8)throw new Error("contours et texte attendus");
  /* Le profil de découpe porte l'attribut normalisé, le keepout ne doit PAS le
     porter : deux fichiers annonçant le profil, et le fabricant ne sait plus
     lequel découper. */
  const ol=gerberOutline();
  if(ol.indexOf("Profile,NP")<0)throw new Error("fonction du profil de découpe");
  if((ol.match(/D01\*/g)||[]).length!==4)throw new Error("le profil a quatre côtés");
  const ed=gerberEdge();
  if(ed.indexOf("Other,Keepout")<0)throw new Error("fonction du keepout");
  if(ed.indexOf("Profile")>=0)throw new Error("le keepout ne doit pas s'annoncer profil");
  if((ed.match(/D01\*/g)||[]).length!==4)throw new Error("le keepout a quatre côtés");
});
T("perçage Excellon",()=>{
  const d=drillFile();
  // drillFile() retourne maintenant un tableau de fichiers
  if(!d.files.length)throw new Error("aucun fichier de perçage");
  const txt=d.files[0].text;
  if(txt.indexOf("M48")!==0)throw new Error("entête M48");
  if(txt.indexOf("METRIC,TZ")<0)throw new Error("unité manquante");
  if(!/T1C[\d.]+/.test(txt))throw new Error("aucun outil");
  if(txt.indexOf("M30")<0)throw new Error("fin de fichier");
  if(d.holes!==8+1)throw new Error("8 trous du DIP + 1 via, "+d.holes);
  // origine au coin inférieur gauche : plus de coordonnée négative
  const xs=txt.match(/^X(-?[\d.]+)Y(-?[\d.]+)$/gm)||[];
  if(!xs.length)throw new Error("aucune coordonnée");
  if(xs.some(l=>/-/.test(l)))throw new Error("coordonnée négative : origine mal placée");
});
T("dossier de fabrication complet",()=>{
  const {files,drill}=buildFabFiles();
  const names=files.map(f=>f.name);
  for(const n of ["carte.GTL","carte.GBL","carte.GTS","carte.GBS",
                  "carte.GTP","carte.GBP","carte.GTO","carte.GBO",
                  "carte.GM1","carte.GKO","carte-1-2.TXT","carte.ipc",
                  "LISEZ-MOI.txt",
                  "positions.csv","bom.csv","EMPILAGE.txt"])
    if(names.indexOf(n)<0)throw new Error("fichier manquant : "+n+" — obtenus : "+names.join(" "));
  /* Un fichier binaire (le Master Drawing PDF) porte f.data et non f.text :
     les deux comptent, mais aucun ne doit être vide. */
  if(files.some(f=>{
    const body=f.data||f.text;
    return !body||!body.length;
  }))throw new Error("fichier vide");
  if(drill.tools<1)throw new Error("aucun outil de perçage");
  // 4 couches : autant de fichiers cuivre (GTL, GL2, GL3, GBL)
  setCuCount(4);
  const f4=buildFabFiles().files.filter(f=>/\.(GTL|GBL|GL\d+)$/.test(f.name));
  if(f4.length!==4)throw new Error("4 fichiers cuivre attendus, "+f4.length);
  setCuCount(2);
});
T("netlist IPC-D-356",()=>{
  const txt=ipcNetlist();
  if(!txt)throw new Error("ipcNetlist() retourne du vide");
  if(txt.indexOf("IPC-D-356")<0)throw new Error("en-tete IPC-D-356 absente");
  const nets=netTable();
  if(nets.length){
    const n=noAcc(String(nets[0].name)).toUpperCase().slice(0,14);
    if(txt.indexOf(n)<0)throw new Error("net '"+nets[0].name+"' absent de la netlist");
  }
  const fp=S.fps[0];
  if(fp){
    const pads=padsOf(fp);
    if(pads.length){
      const p=pads.find(q=>q.net);
      if(p&&txt.indexOf("317")<0)throw new Error("aucun 317 dans la netlist");
    }
  }
  if(txt.indexOf("999")<0)throw new Error("fin 999 absente");
  /* colonnes IPC-D-356A et dixièmes de mil : un point à 10 mm de l'origine
     s'écrit +003937 (et non +000394, millièmes de pouce) */
  const o=gOrigin();
  const r=ipc317("GND","U1","4",0.8,true,[0,1],o.x+10,o.y-25.4);
  if(r.length!==57)throw new Error("317 : 57 colonnes attendues, "+r.length+" « "+r+" »");
  if(r.slice(20,26)!=="U1    "||r[26]!=="-"||r.slice(27,31)!=="4   ")
    throw new Error("repère/broche mal placés : « "+r+" »");
  if(r.slice(32,38)!=="D0315P")throw new Error("trou 0,8 mm = D0315P attendu : « "+r.slice(32,38)+" »");
  if(r.slice(41,49)!=="X+003937"||r.slice(49,57)!=="Y+010000")
    throw new Error("X/Y en 0,0001 pouce attendus : « "+r.slice(41)+" »");
  const smd=ipc317("GND","R1","1",0,true,[0],o.x,o.y);
  if(!smd.startsWith("327")||smd.slice(38,41)!=="A01")throw new Error("pastille CMS : 327 / A01 attendus : « "+smd+" »");
});
T("master drawing PDF",()=>{
  const {files}=buildFabFiles();
  const md=files.find(f=>/-MASTER-DRAWING\.pdf$/.test(f.name));
  if(!md)throw new Error("PDF absent du dossier de fab — obtenus : "
    +files.map(f=>f.name).join(" "));
  if(!(md.data instanceof Uint8Array)||!md.data.length)
    throw new Error("PDF vide ou non binaire");
  const head=String.fromCharCode(...md.data.slice(0,8));
  if(!head.startsWith("%PDF-1.4"))throw new Error("signature PDF absente : "+head);
  const tail=String.fromCharCode(...md.data.slice(-32));
  if(tail.indexOf("%%EOF")<0)throw new Error("marqueur %%EOF absent");
  /* Le binaire en chaîne latin1 pour chercher la structure. L'espace final de
     « /Type /Page » écarte « /Type /Pages », l'arbre. Le document fait trois
     pages nominales ; un débordement peut en ajouter une, ce qui reste valide
     — ce qui ne l'est pas, c'est un /Count qui mentirait sur le compte. */
  let bin="";
  for(let i=0;i<md.data.length;i+=0x8000)
    bin+=String.fromCharCode.apply(null,md.data.subarray(i,i+0x8000));
  let count=0, idx=0;
  while((idx=bin.indexOf("/Type /Page ",idx))>=0){count++;idx++;}
  if(count<3)throw new Error("au moins 3 objets Page attendus, "+count);
  if(bin.indexOf("/Count "+count)<0)
    throw new Error("/Count incohérent : "+count+" objets Page dans le fichier");
  /* Un objet Page par entrée de /Kids, et autant de cartouches numérotés */
  let sheets=0, si=0;
  while((si=bin.indexOf("SHEET: ",si))>=0){sheets++;si++;}
  if(sheets!==count)
    throw new Error(count+" cartouche(s) attendu(s), "+sheets);
  /* la graisse : Helvetica-Bold, ou la grasse embarquée (fichier compris) */
  if(bin.indexOf("/BaseFont /Helvetica-Bold")<0&&
     !(bin.indexOf("/FontFile2 ")>=0&&/\/BaseFont \/[A-Z]{6}\+PlansSans-Bold /.test(bin)))
    throw new Error("fonte grasse absente : ni Helvetica-Bold, ni PlansSans-Bold embarquée");
  if(bin.indexOf("/Contents ")<0)throw new Error("référence /Contents absente");
});
T("fichier de placement positions.csv",()=>{
  // le projet de test charge par défaut : vérifier le contenu
  const txt=positionsCsvText();
  if(!txt)throw new Error("positionsCsvText() retourne du vide");
  const lines=txt.trim().split(/\r?\n/);
  // en-tête + une ligne par empreinte
  if(lines.length!==1+S.fps.length)
    throw new Error("lignes attendues : "+(1+S.fps.length)+", obtenues : "+lines.length);
  // colonnes
  const head=lines[0].split(",");
  if(head.join(",")!=="Designator,Value,Package,X,Y,Rotation,Side")
    throw new Error("en-tete inattendu : "+head.join(","));
  // la dernière colonne est une face nommée, jamais un 0/1
  for(const l of lines.slice(1)){
    const side=l.split(",").pop();
    if(side!=="Top"&&side!=="Bottom")
      throw new Error("la face doit etre Top ou Bottom : "+side);
  }
  // origine au coin inférieur gauche : aucune coordonnée négative
  for(const l of lines.slice(1)){
    const col=l.split(",");
    if(+col[3]<0||+col[4]<0)
      throw new Error("coordonnee negative : origine mal placee sur "+col[0]);
  }
  // la marque d'ordre est posée par l'archive, pas par le texte : la doubler
  // dans les deux ferait un fichier à deux BOM, illisible pour un tableur
  if(txt.charCodeAt(0)===0xFEFF)
    throw new Error("le texte ne porte pas la marque d'ordre : zipBlob() l'ajoute");
});
T("nomenclature bom.csv pour assemblage",()=>{
  const txt=bomPcbCsvText();
  if(!txt)throw new Error("bomPcbCsvText() retourne du vide");
  const lines=txt.trim().split(/\r?\n/);
  if(lines.length<2)throw new Error("au moins en-tete + 1 ligne, "+lines.length);
  // en-tête de la section principale
  if(lines[0]!=="Reference,Value,Package")
    throw new Error("en-tete inattendu : "+lines[0]);
  // la marque d'ordre vient de l'archive, pas d'ici
  if(txt.charCodeAt(0)===0xFEFF)
    throw new Error("le texte ne porte pas la marque d'ordre : zipBlob() l'ajoute");
  // tri par repère (alphabétique et numérique à la fois)
  const refs=lines.slice(1,1+S.fps.length).map(l=>l.split(",")[0]);
  const sorted=[...refs].sort((a,b)=>String(a).localeCompare(String(b),"fr",{numeric:true}));
  if(refs.join("|")!==sorted.join("|"))
    throw new Error("les repères ne sont pas tries : "+refs.join(" "));
  /* Le récapitulatif suit une ligne vide, et porte son propre en-tête : il a
     quatre colonnes là où la section principale en a trois, les nommer évite
     au monteur de compter les virgules. */
  const emptyIdx=lines.indexOf("");
  if(emptyIdx<0)throw new Error("pas de separateur avant le recapitulatif");
  if(lines[emptyIdx+1]!=="Qty,Value,Package,References")
    throw new Error("en-tete du recapitulatif inattendu : "+lines[emptyIdx+1]);
  const recap=lines[emptyIdx+2];
  if(!/^\d+,.*,.*,/.test(recap))
    throw new Error("le recapitulatif doit commencer par une quantite : "+recap);
  // la somme des quantités doit retomber sur le nombre d'empreintes
  let qty=0;
  for(const l of lines.slice(emptyIdx+2))qty+=+l.split(",")[0]||0;
  if(qty!==S.fps.length)
    throw new Error("somme des quantites "+qty+" pour "+S.fps.length+" empreinte(s)");
});
T("placement : un composant sur chaque face",()=>{
  // empreinte top et bottom, vérification de la face dans le CSV
  const save=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();touch();
  S.board={x:0,y:0,w:50,h:50,pts:null};touch();
  const top=mkFp("U1","MCU","QFN-32",32);top.x=10;top.y=10;top.side=0;S.fps.push(top);
  const bot=mkFp("U2","EEPROM","SOIC-8",8);bot.x=20;bot.y=20;bot.side=1;S.fps.push(bot);
  touch();
  const txt=positionsCsvText();
  if(txt.indexOf("Top")<0)throw new Error("pas de face Top");
  if(txt.indexOf("Bottom")<0)throw new Error("pas de face Bottom");
  if(txt.indexOf("Top")>txt.indexOf("Bottom"))
    throw new Error("U1 (top) devrait precede U2 (bottom) en Y");
  loadDoc(JSON.parse(save),true);touch();
});
T("placement et bom.csv dans l'archive de fabrication",()=>{
  const {files}=buildFabFiles();
  const names=files.map(f=>f.name);
  if(names.indexOf("positions.csv")<0)throw new Error("positions.csv absent de l'archive");
  if(names.indexOf("bom.csv")<0)throw new Error("bom.csv absent de l'archive");
  // BOM UTF-8 ajouté par l'archive ZIP, pas par le texte source
  const pos=files.find(f=>f.name==="positions.csv");
  if(!pos.text.trim())throw new Error("positions.csv est vide");
  const bom=files.find(f=>f.name==="bom.csv");
  if(!bom.text.trim())throw new Error("bom.csv est vide");
  // chaque CSV a son en-tête correct
  if(pos.text.indexOf("Designator,Value,Package,X,Y,Rotation,Side")<0)
    throw new Error("en-tete positions.csv incorrect");
  if(bom.text.indexOf("Reference,Value,Package")<0)
    throw new Error("en-tete bom.csv incorrect");
  /* le LISEZ-MOI recense l'archive : les deux CSV doivent y figurer, sans quoi
     le monteur croit avoir reçu un dossier sans placement */
  const rm=files.find(f=>f.name==="LISEZ-MOI.txt").text;
  for(const n of ["positions.csv","bom.csv"])
    if(rm.indexOf(n)<0)throw new Error("le LISEZ-MOI ne cite pas "+n);
});
/* L'animation 3D de fabrication.zip : la scène (WebGL) et la vidéo (MediaRecorder)
   ne tournent que dans un navigateur ; ici, ce qu'elles reçoivent et ce que le
   dossier en dit. */
T("animation 3D : données de la scène, page autonome, dossier qui l'annonce",()=>{
  const avant=serialize();
  try{
    loadDoc(EXEMPLES[0].build());
    const fp=S.fps.find(f=>/^C\d/.test(f.ref));
    fp.side=1;                                       // un composant dessous
    const J=anim3dDonnees(), o=gOrigin();
    if(J.titre!==fabBase()||!(J.ep>0)||J.contour.length<3)throw new Error("carte : "+JSON.stringify([J.titre,J.ep,J.contour.length]));
    if(J.composants.length!==S.fps.length)throw new Error(J.composants.length+" composants pour "+S.fps.length+" empreintes");
    /* dessus d'abord, puis du plus gros au plus petit dans chaque face */
    const fin=J.composants.findIndex(c=>c.face===1);
    if(fin<0||J.composants.slice(fin).some(c=>c.face!==1))throw new Error("ordre des faces");
    if(J.composants[fin].ref!==fp.ref)throw new Error("le composant dessous : "+J.composants[fin].ref);
    const vol=c=>{const P=c.corps;let a=0;for(let i=0;i<P.length;i++){const q=P[(i+1)%P.length];a+=P[i][0]*q[1]-q[0]*P[i][1];}return Math.abs(a)/2*c.h;};
    for(let i=1;i<fin;i++)if(vol(J.composants[i])>vol(J.composants[i-1])+1e-6)throw new Error("ordre des volumes à "+J.composants[i].ref);
    /* repère des Gerber : la pastille 1 de U1 au même endroit */
    const u=S.fps.find(f=>f.ref==="U1")||S.fps[0], q=padsWorld(u)[0];
    const r=v=>Math.round(v*1000)/1000, pp=padWorldPts(q).map(p=>[r(p.x-o.x),r(o.y-p.y)]);
    if(!J.faces[0].cuivre.pads.some(P=>JSON.stringify(P)===JSON.stringify(pp)))throw new Error("pastille hors repère");
    if(!J.faces[0].cuivre.pistes.length)throw new Error("aucune piste dessus");
    if(!J.trous.length)throw new Error("aucun trou");
    /* la sérigraphie dessous vient du même relevé que son Gerber */
    if(J.faces[1].seri.segs.length!==silkTraits(1).filter(t=>t.k==="seg").length)throw new Error("sérigraphie dessous");
    /* la page : three.js embarqué, et un repère piégé ne ferme pas le script */
    J.titre="</script><b>";J.composants[0].ref="</script>";
    const html=anim3dPage(J);
    if(html.indexOf(THREE_CODE.toString())<0)throw new Error("three.js absent de la page");
    if(html.split("</script>").length!==3)throw new Error("une balise </script> de trop");
    if(html.indexOf("<title>&lt;/script&gt;")<0)throw new Error("titre non échappé");
    /* l'animation est à part du dossier de fabrication */
    if(/ASSEMBLAGE-3D/.test(buildFabFiles().files.map(f=>f.name+(f.text||"")).join()))throw new Error("animation dans le dossier de fabrication");
  }finally{loadDoc(JSON.parse(avant),true);}
});
/* La vue éclatée : toutes les couches et les perçages métallisés ; le clic (le vrai
   three.js, sans WebGL) trouve la piste, puis le via, là où l'écartement les met. */
T("vue éclatée : couches, perçages d'une couche à l'autre, net visé au clic",()=>{
  const avant=serialize();
  try{
    loadDoc(EXEMPLES[1].build());
    if(anim3dDonnees().couches)throw new Error("la page de l'animation n'a pas à porter toutes les couches");
    const J=anim3dDonnees(true,true), o=gOrigin(), r=v=>Math.round(v*1000)/1000;
    if(J.couches.length!==4||J.couches[0].nom!=="L1 · Top"||J.couches[3].nom!=="L4 · Bottom")throw new Error("couches : "+J.couches.map(c=>c.nom));
    if(J.couches[3].pistes!==J.faces[1].cuivre.pistes)throw new Error("le dessous n'est pas la dernière couche");
    const v=S.vias.find(v=>v.net), l=J.liens.find(l=>l[0]===r(v.x-o.x)&&l[1]===r(o.y-v.y));
    if(!l||l[3]!==v.a||l[4]!==v.b||J.nets[l[5]]!==v.net)throw new Error("via : "+JSON.stringify([v,l]));
    if(J.liens.length<=S.vias.length)throw new Error("les pastilles percées relient aussi les couches");
    /* un composant porte tous ses nets, alimentation et masse comprises */
    for(const fp of S.fps){
      const c=J.composants.find(c=>c.ref===fp.ref), n=[...new Set(padsWorld(fp).map(q=>q.net).filter(Boolean))].sort().join();
      if(c&&c.nets.map(i=>J.nets[i]).sort().join()!==n)throw new Error("nets de "+fp.ref+" : "+c.nets.map(i=>J.nets[i])+" au lieu de "+n);
    }
    const THREE=anim3dThree(), P=(x,y,z)=>new THREE.Vector3(x,y,z), pas=10;
    const vise=(de,vers,fond)=>eclateeViser(THREE,J,new THREE.Ray(de,vers.sub(de).normalize()),pas,0.002,fond||Infinity);
    const s=J.couches[3].pistes.find(s=>s[5]>=0&&Math.hypot(s[2]-s[0],s[3]-s[1])>2), mx=(s[0]+s[2])/2, my=(s[1]+s[3])/2;
    if(vise(P(mx,my,-130),P(mx,my,-30))!==s[5])throw new Error("piste du dessous, vue de dessous");
    J.couches.forEach(c=>{c.pistes=[];});J.liens=[l];
    if(vise(P(l[0]-50,l[1],-5),P(l[0],l[1],-5))!==l[5])throw new Error("via visé de côté, entre deux couches");
    if(vise(P(l[0]-50,l[1],-5),P(l[0],l[1],-5),40)!==-1)throw new Error("un via caché derrière un composant ne se vise pas");
    if(vise(P(l[0]-50,l[1],-5),P(l[0],l[1]+3,-5))!==-1)throw new Error("à 3 mm du via : rien");
  }finally{loadDoc(JSON.parse(avant),true);}
});
/* Les composants présentés : choisis d'office (les plus gros actifs), ou cochés et
   gardés avec la carte ; leurs nets allumés, sauf ceux de presque toute la carte. */
T("animation 3D : composants présentés, nets allumés, choix gardé avec la carte",()=>{
  const avant=serialize();
  try{
    loadDoc(EXEMPLES[0].build());
    S.anim3dEtiq=null;
    const auto=anim3dAuto();
    if(!auto.length||auto.length>6||auto.some(r=>/^(R|C|L|D|LED)\d/i.test(r)))throw new Error("choix d'office : "+auto.join());
    let J=anim3dDonnees();
    /* la page, pour rust/outils/tests/banc_anim3d_images.rs qui en prend des images dans Chromium */
    fs.mkdirSync(path.join(__dirname,"..","dist","essai-anim3d"),{recursive:true});
    fs.writeFileSync(path.join(__dirname,"..","dist","essai-anim3d","carte-ASSEMBLAGE-3D.html"),anim3dPage(J));
    if(J.vedettes.map(v=>v.ref).sort().join()!==J.composants.filter(c=>auto.includes(c.ref)).map(c=>c.ref).sort().join())throw new Error("vedettes : "+J.vedettes.map(v=>v.ref).join());
    const nNets=Math.max(-1,...J.faces.flatMap(F=>F.cuivre.pistes.map(p=>p[5])));
    if(nNets<0)throw new Error("pistes sans net");
    for(const v of J.vedettes){
      if(!v.nom&&!v.ref)throw new Error("vedette sans nom");
      if(!(v.taille>0)||v.nets.some(n=>n<0||n>nNets))throw new Error("vedette "+v.ref+" : "+JSON.stringify(v));
    }
    /* le net qui touche presque tout (masse) ne s'allume pas */
    const tous=new Map();
    for(const fp of S.fps)for(const q of padsWorld(fp))if(q.net){if(!tous.has(q.net))tous.set(q.net,new Set());tous.get(q.net).add(fp.ref);}
    const gros=[...tous].filter(([,r])=>r.size>Math.max(4,0.3*S.fps.length)).map(([n])=>n);
    if(gros.length){
      const idx=new Set(J.faces.flatMap(F=>F.cuivre.pistes).filter(p=>p[5]>=0).map(p=>p[5]));
      for(const v of J.vedettes)for(const n of v.nets)if(!idx.has(n))throw new Error("net sans piste allumé");
    }
    /* choix coché : gardé, relu, rejoué ; une liste vide ne présente rien */
    const ref=S.fps.find(f=>/^R\d/.test(f.ref)).ref;
    S.anim3dEtiq=[ref];
    const relu=JSON.parse(serialize());
    loadDoc(relu,true);
    if(JSON.stringify(S.anim3dEtiq)!==JSON.stringify([ref]))throw new Error("choix perdu : "+JSON.stringify(S.anim3dEtiq));
    J=anim3dDonnees();
    if(J.vedettes.length!==1||J.vedettes[0].ref!==ref)throw new Error("choix non suivi");
    S.anim3dEtiq=[];
    if(anim3dDonnees().vedettes.length)throw new Error("liste vide");
    const d=JSON.parse(serialize());d.anim3dEtiq=[ref,"\u0001x",42];
    loadDoc(d,true);
    if(JSON.stringify(S.anim3dEtiq)!==JSON.stringify([ref]))throw new Error("repères piégés gardés : "+JSON.stringify(S.anim3dEtiq));
    J=anim3dDonnees();J.vedettes[0].nom="</script>";
    if(anim3dPage(J).split("</script>").length!==3)throw new Error("une balise </script> de trop");
  }finally{loadDoc(JSON.parse(avant),true);}
});
/* Les modèles 3D de la LIB : la ligne du composant (Part Name), son maillage
   par /api/lib/fichier, sa pose ; le point du modèle doit tomber là où
   l'empreinte (fpXform) met le point correspondant, dessus comme dessous. */
TA("animation 3D : modèles de la LIB posés sur leur empreinte",async()=>{
  const avant=serialize(), fetchAvant=global.fetch, libAvant=window.CSV_LIB;
  try{
    loadDoc(EXEMPLES[0].build());
    const [a,b,c]=S.fps;
    a.csvPartName="ESSAI_3D";b.csvPartName="ESSAI_3D";b.side=1;b.rot=30;c.csvPartName="SANS_MAILLAGE";
    window.CSV_LIB=[{"Part Name":"ESSAI_3D","Modèle 3D":"Models/essai.stp","Position 3D":"haut=Y+ rot=90 x=1 y=0 z=0.5"},
                    {"Part Name":"SANS_MAILLAGE","Modèle 3D":"Models/absent.stp","Position 3D":"haut=Z+ rot=0 x=0 y=0 z=0"}];
    const demandes=[];
    global.fetch=url=>{
      if(/type=modele3d/.test(url))demandes.push(String(url));
      const ok=String(url)==="/api/lib/fichier?type=modele3d&nom=essai.stp.json";
      return Promise.resolve({ok,json:()=>Promise.resolve({data:{format:"maillage3d-1",u:0.001,
        g:[{c:"#808080",p:[0,0,0, 1000,0,0, 0,1000,0],i:[0,1,2]}]}})});
    };
    const J=anim3dDonnees(), n=await anim3dModeles(J);
    if(n!==2)throw new Error(n+" composant(s) posé(s) au lieu de 2");
    if(demandes.length!==2)throw new Error("un maillage demandé une seule fois : "+demandes.join(" "));
    if(Object.keys(J.modeles).join()!=="essai.stp")throw new Error("modèles gardés : "+Object.keys(J.modeles));
    if(J.composants.find(x=>x.ref===c.ref).mod)throw new Error("un maillage absent garde la boîte");
    if(J.composants.some(x=>x.m3d))throw new Error("m3d doit disparaître de la scène");
    const o=gOrigin();
    for(const fp of [a,b]){
      const C=J.composants.find(x=>x.ref===fp.ref), m=C.mat;
      /* (1,0,0) du modèle : Y vers le haut -> (1,0,0), tourné de 90° -> (0,1,0), décalé -> (1,1,0.5) */
      const X=m[0]*1000+m[12], Y=m[1]*1000+m[13], Z=m[2]*1000+m[14];   // 1 mm = 1000 µm du maillage
      const w=fpXform(fp)(1,-1), ex=w.x-o.x, ey=o.y-w.y, ez=fp.side?-0.5:0.5;
      if(Math.hypot(X-ex,Y-ey,Z-ez)>1e-6)throw new Error(fp.ref+" : "+[X,Y,Z]+" au lieu de "+[ex,ey,ez]);
    }
    if(anim3dPage(J).indexOf('"modeles":{"essai.stp"')<0)throw new Error("le maillage doit partir dans la page");
  }finally{global.fetch=fetchAvant;window.CSV_LIB=libAvant;loadDoc(JSON.parse(avant),true);}
});
/* Sans MediaRecorder (Node), l'animation part sans vidéo : le chemin entier
   tourne, et un second clic pendant l'enregistrement ne relance rien. */
TA("Repère en sérigraphie : sa rotation tourne les traits et survit à l'enregistrement",async()=>{
  const fp=S.fps[0];
  if(!fp)throw new Error("pas d'empreinte");
  const sans=textStrokes(fp.ref,fpTextPos(fp).ref.x,fpTextPos(fp).ref.y,1,false,0);
  fp.refRot=90;
  const t=fpTextPos(fp).ref, av=textStrokes(fp.ref,t.x,t.y,1,false,t.rot);
  if(t.rot!==90||av[0][0].x===sans[0][0].x)throw new Error("rotation sans effet");
  if(normFp(JSON.parse(JSON.stringify(fp)),0).refRot!==90)throw new Error("refRot perdu");
  delete fp.refRot;
});
T("ordre des scripts : aucun bouton branché sur une fonction d'un fichier chargé plus tard",()=>{
  // le banc charge un seul bundle, la page charge fichier par fichier : la fonction n'existe pas encore
  const dir=path.join(__dirname,"..");
  const html=fs.readFileSync(path.join(dir,"editeur-pcb.html"),"utf8");
  const fichiers=[...html.matchAll(/<script src="(js\/[^"]+)"/g)].map(m=>m[1]);
  const ou={};
  fichiers.forEach((f,i)=>{for(const m of fs.readFileSync(path.join(dir,f),"utf8").matchAll(/^(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm))if(!(m[1] in ou))ou[m[1]]=i;});
  const fautes=[];
  fichiers.forEach((f,i)=>{
    for(const m of fs.readFileSync(path.join(dir,f),"utf8").matchAll(/^\$\("[^"]+"\)\.on\w+\s*=\s*([A-Za-z_$][\w$]*)\s*;/gm))
      if(ou[m[1]]>i)fautes.push(f+" → "+m[1]+" ("+fichiers[ou[m[1]]]+")");
  });
  if(fautes.length)throw new Error(fautes.join(" ; "));
});
TA("Vérif BOM JLCPCB : valeur, tension, stock et boîtier jugés, candidats proposés, code posé sur la carte",async()=>{
  // les valeurs telles qu'on les écrit au schéma
  const eq=(a,b)=>Math.abs(a-b)<=Math.abs(b)*1e-9;
  if(!eq(vbValeur("6,8µ/6,3VX5R"),6.8e-6)||!eq(vbValeur("4k7"),4700)||!eq(vbValeur("39nC0G"),39e-9)||vbValeur("VREF")!==null)
    throw new Error("vbValeur");
  if(!eq(vbValeurFiche("50V 6pF C0G 0805 Multilayer","F"),6e-12)||!eq(vbValeurFiche("4.7kΩ ±1% 0603","Ω"),4700))
    throw new Error("vbValeurFiche");
  if(!jlcNonPose({ref:"TP101"})||jlcNonPose({ref:"C1"}))throw new Error("jlcNonPose");
  // H1 est un connecteur tant que son empreinte n'est pas un trou de fixation
  if(jlcNonPose({ref:"H1",pkg:"PinHeader_1x02"}))throw new Error("le connecteur H1 doit rester");
  if(!jlcNonPose({ref:"MH1",pkg:""})||!jlcNonPose({ref:"H2",pkg:"MountingHole_3.2mm_M3_Pad"}))
    throw new Error("un trou de fixation sort");
  // le cas de la capture JLCPCB : 6,8 µF demandé, C67560 est un 6 pF
  const g={refs:["C106"],val:"6,8µ/6,3VX5R",pkg:"0805",lcsc:"C67560"};
  const faux={lcsc:"C67560",model:"0805CG6R0C500NT",package:"0805",stock:89595,library_type:"extended",
    description:"50V 6pF C0G 0805 Multilayer Ceramic Capacitors MLCC"};
  const j1=vbJuger(g,faux,5);
  if(j1.statut!=="bloque"||!/valeur/.test(j1.notes.join()))throw new Error("6 pF accepté : "+JSON.stringify(j1));
  const bon={lcsc:"C1",model:"CL21A685KQ",package:"0805",stock:3,library_type:"basic",
    description:"6.8uF 6.3V X5R ±10% 0805 MLCC"};
  if(vbJuger(g,bon,5).statut!=="bloque")throw new Error("stock 3 pour 5 accepté");
  if(vbJuger(g,Object.assign({},bon,{stock:1e4})).statut!=="ok")throw new Error("bonne pièce refusée");
  if(vbJuger(g,Object.assign({},bon,{stock:1e4,description:"6.8uF 4V X5R 0805"}),5).statut!=="bloque")throw new Error("4 V accepté pour 6,3 V");
  if(vbJuger(g,Object.assign({},bon,{stock:1e4,package:"1206"}),5).statut!=="revoir")throw new Error("boîtier");
  if(!/6\.8uF 6\.3V X5R 0805 capacitor/.test(vbRequete(g)))throw new Error("requête : "+vbRequete(g));
  // de bout en bout, la passerelle simulée
  const avant=serialize(), sch=S.schDoc, f0=global.fetch;
  try{
    loadDoc(EXEMPLES[0].build());
    const [a,b]=S.fps.filter(f=>/^C\d/.test(f.ref));
    a.value="6,8µ/6,3VX5R";a.pkg="0805";b.value="100µ/6,3VX5R";b.pkg="1206";
    S.schDoc={pages:[{comps:[{ref:a.ref,value:a.value,lcsc:"C67560"}]}]};
    const appels=[];
    global.fetch=async(url,o)=>{
      const q=JSON.parse(o.body);appels.push(q.name);
      const data=q.name==="jlc_get_part"?faux
        :{results:[{lcsc:"C9",model:"X",package:"1206",stock:1e5,library_type:"extended",description:"100uF 6.3V X5R 1206"},
                   {lcsc:"C8",model:"Y",package:"1206",stock:1e5,library_type:"basic",description:"100uF 10V X5R 1206"},
                   {lcsc:"C7",model:"Z",package:"1206",stock:1e5,library_type:"basic",description:"10uF 10V X5R 1206"},
                   Object.assign({},bon,{lcsc:"C6",stock:1e5})]};
      return {ok:true,json:async()=>({data})};
    };
    const res=await vbVerifier(5);
    const ra=res.find(r=>r.g.refs.includes(a.ref)), rb=res.find(r=>r.g.refs.includes(b.ref));
    if(ra.statut!=="bloque"||rb.statut!=="bloque")throw new Error("statuts : "+ra.statut+" "+rb.statut);
    if(!appels.includes("jlc_get_part")||!appels.includes("jlc_search"))throw new Error("appels : "+appels);
    // la pièce connue passe par les équivalences de JLCPCB ; la bonne valeur (C6) est proposée
    if(!appels.includes("jlc_find_alternatives"))throw new Error("équivalences non demandées : "+appels);
    if(ra.candidats[0].p.lcsc!=="C6"||ra.candidats[0].statut!=="ok")throw new Error("équivalent de "+a.ref+" : "+ra.candidats.map(c=>c.p.lcsc));
    // rien d'approchant : ni autre boîtier, ni autre diélectrique, ni tolérance plus large, ni fiche illisible
    const strict=async(val,pkg,fiches)=>{
      const f1=global.fetch;
      global.fetch=async()=>({ok:true,json:async()=>({data:{results:fiches.map((d,i)=>({lcsc:"C5"+i,model:"M"+i,package:d[1],stock:1e5,library_type:"basic",description:d[0]}))}})});
      try{return (await vbVerifierLigne({refs:["C1"],val,pkg,lcsc:""},1)).candidats.map(c=>c.p.description);}
      finally{global.fetch=f1;}
    };
    const gardes=await strict("100n/16VX7R","0603",[["100nF 16V X7R 0603","0603"],["100nF 50V X7R 0603","0603"],
      ["100nF 16V X5R 0603","0603"],["100nF 16V X7R 0805","0805"],["120nF 16V X7R 0603","0603"],["MLCC 0603","0603"]]);
    if(gardes.join("|")!=="100nF 16V X7R 0603|100nF 50V X7R 0603")throw new Error("équivalents approchants : "+gardes.join("|"));
    // la recherche rend une fiche sans valeur : la fiche complète des meilleurs est relue (cas réel, 20/20 « valeur illisible »)
    {
      const f1=global.fetch, lus=[];
      global.fetch=async(u,o)=>{const q=JSON.parse(o.body);
        if(q.name==="jlc_get_part"){lus.push(q.arguments.lcsc);
          return {ok:true,json:async()=>({data:{lcsc:q.arguments.lcsc,model:"CL10A106",package:"0603",stock:1e6,library_type:"basic",
            description:q.arguments.lcsc==="C40"?"10uF 6.3V X5R 0603":"1uF 6.3V X5R 0603"}})};}
        return {ok:true,json:async()=>({data:{results:[{lcsc:"C41",model:"A",package:"0603",stock:9e5,library_type:"basic"},
          {lcsc:"C40",model:"B",package:"0603",stock:1e6,library_type:"basic"}]}})};};
      try{
        const l=await vbVerifierLigne({refs:["C1"],val:"10µ / 6,3 V X5R",pkg:"0603",lcsc:""},5);
        if(l.candidats.map(c=>c.p.lcsc).join()!=="C40"||lus.join()!=="C40,C41"||l.ecartes.n!==1)
          throw new Error("relecture : "+JSON.stringify({c:l.candidats.map(c=>c.p.lcsc),lus,e:l.ecartes}));
      }finally{global.fetch=f1;}
    }
    // « MCP16251 (boost, 3,3 V réglé) » : la référence est le premier mot ; une valeur en clair (LED rouge) reste à revoir
    if(vbJuger({refs:["U1"],val:"MCP16251 (boost, 3,3 V réglé)",pkg:"SOT-23-6"},{model:"MCP16251T-I/CH",package:"SOT-23-6",stock:9},1).statut!=="ok")
      throw new Error("MCP16251T-I/CH refusé");
    if(vbJuger({refs:["D1"],val:"LED rouge Vf < 2 V",pkg:"0805"},{model:"LED-0805-G",package:"0805",stock:9},1).statut!=="revoir")
      throw new Error("LED quelconque acceptée");
    // LED en clair : couleur et Vf lus dans la fiche, recherche en anglais
    {
      const d={refs:["D200"],val:"LED rouge Vf < 2 V",pkg:"0805"};
      const led=(desc,vf)=>vbJuger(d,{model:"X",package:"0805",stock:9,description:desc,specs:vf?{"Forward Voltage (VF)":vf}:{}},1);
      if(vbRequete(d)!=="red LED 0805")throw new Error("requête LED : "+vbRequete(d));
      if(led("Red 0805 LED","1.8V~2V").statut!=="ok")throw new Error("LED rouge 2 V refusée");
      if(led("Green 0805 LED","1.8V").statut!=="bloque")throw new Error("LED verte acceptée");
      if(led("Red 0805 LED","1.9V~2.4V").statut!=="bloque")throw new Error("Vf 2,4 V accepté");
      if(led("Red 0805 LED","").statut!=="revoir"||led("0805 LED","1.8V").statut!=="revoir")throw new Error("fiche LED illisible");
    }
    if(vbRequete({refs:["R1"],val:"10R",pkg:"0402"})!=="10Ω 0402 resistor"||vbRequete({refs:["R1"],val:"64,9k 0,5%",pkg:"0402R"})!=="64.9kΩ 0402 resistor")
      throw new Error("requête résistance : "+vbRequete({refs:["R1"],val:"10R",pkg:"0402"}));
    if(!/^MCP16251 SOT-23-6$/.test(vbRequete({refs:["U1"],val:"MCP16251 (boost, 3,3 V réglé)",pkg:"SOT-23-6"})))throw new Error("requête MCP");
    if(!jlcNonPose({ref:"P100",pkg:"Trou metalise diam. trou 1.2mm"})||jlcNonPose({ref:"P1",value:"X",pkg:"Trou x"}))throw new Error("trou métallisé");
    if(vbJuger({refs:["R1"],val:"10k 1%",pkg:"0603"},{package:"0603",stock:9,description:"10kΩ ±5% 0603"},1).statut!=="revoir")
      throw new Error("5 % accepté pour 1 %");
    if(vbListe({alternatives:[1]}).length!==1||vbListe([1,2]).length!==2||vbListe(null).length)throw new Error("vbListe");
    if(rb.candidats[0].p.lcsc!=="C8")throw new Error("Basic d'abord : "+rb.candidats.map(c=>c.p.lcsc));
    if(rb.candidats.some(c=>c.p.lcsc==="C7"))throw new Error("10 µF proposé pour 100 µF");
    // le rapport copiable : statut, équivalent coché, recherche et résultats écartés (le 10 µF)
    const rap=vbRapport(res,5,[[rb.g.refs,"C8"]]);
    if(!/^\[BLOQUANT\] /m.test(rap)||!rap.includes("[COCHÉ] C8")||!rap.includes("recherche : « ")||!/écarté\(s\) : valeur 10 µF/.test(rap))
      throw new Error("rapport :\n"+rap);
    // sans code au schéma ni sur la carte : celui de la LIB, retrouvé par la Part Name (jamais « xx »)
    {
      const lib0=window.CSV_LIB, r1=S.fps.find(f=>f.csvPartName&&!f.lcsc);
      try{
        window.CSV_LIB=[{"Part Name":r1.csvPartName,"vendor reference":"C2119"}];
        if(!jlcBomLignes().some(g=>g.refs.includes(r1.ref)&&g.lcsc==="C2119"))throw new Error("code de la LIB absent de la BOM");
        window.CSV_LIB=[{"Part Name":r1.csvPartName,"vendor reference":"xx"}];
        if(jlcBomLignes().some(g=>g.refs.includes(r1.ref)&&g.lcsc))throw new Error("« xx » pris pour un code LCSC");
      }finally{window.CSV_LIB=lib0;}
    }
    const n=vbAppliquer([[rb.g.refs,"C8"]]);
    if(n!==1||b.lcsc!=="C8"||!jlcBomCsvText().includes(",C8"))throw new Error("code non posé");
    // CPL : dessus, anti-horaire (360 − rot) ; dessous, JLCPCB veut l'angle tel quel (180 − l'angle KiCad, lui-même 180 − rot)
    if(jlcRotation({side:0,rot:90})!==270||jlcRotation({side:1,rot:90})!==90||jlcRotation({side:1,rot:0})!==0)throw new Error("rotation du CPL");
    if(normFp(JSON.parse(JSON.stringify(b)),0).lcsc!=="C8")throw new Error("lcsc perdu à l'enregistrement");
  }finally{global.fetch=f0;S.schDoc=sch;loadDoc(JSON.parse(avant),true);}
});
TA("PCBA JLCPCB : archive Gerber, BOM et CPL aux colonnes de JLCPCB",async()=>{
  const avant=serialize(), co=URL.createObjectURL, sch=S.schDoc, zips=[];
  URL.createObjectURL=b=>{zips.push(b);return "blob:essai";};
  try{
    loadDoc(EXEMPLES[0].build());
    const [a,b]=S.fps;
    a.rot=90;b.side=1;b.rot=0;
    S.schDoc={pages:[{comps:[{ref:a.ref,value:a.value,lcsc:"C25804"}]}]};
    const g=jlcGerberFiles().map(f=>f.name);
    if(!g.some(n=>/\.GTL$/.test(n))||!g.some(n=>/\.GM1$/.test(n)))throw new Error("Gerber : "+g.join(" "));
    if(g.some(n=>/\.GKO$|\.csv$|\.pdf$|\.ipc$|LISEZ/.test(n)))throw new Error("de trop dans l'archive Gerber : "+g.join(" "));
    if(!g.some(n=>/\.(DRL|TXT|XLN)$/i.test(n)))throw new Error("pas de perçage : "+g.join(" "));
    const bom=jlcBomCsvText().split("\r\n");
    if(bom[0]!=="Comment,Designator,Footprint,JLCPCB Part #")throw new Error("en-tête BOM : "+bom[0]);
    if(!bom.some(l=>l.endsWith(",C25804")&&l.includes(a.ref)))throw new Error("code LCSC absent : "+bom.join(" | "));
    const n=jlcBomLignes().reduce((t,l)=>t+l.refs.length,0);
    if(n!==jlcFpsAPoser().length)throw new Error("BOM : "+n+" repères pour "+jlcFpsAPoser().length);
    const cpl=jlcCplLignes().map(r=>r.join(",")), o=gOrigin();
    if(cpl[0]!=="Designator,Mid X,Mid Y,Layer,Rotation")throw new Error("en-tête CPL : "+cpl[0]);
    const la=cpl.find(l=>l.startsWith(a.ref+",")).split(","), lb=cpl.find(l=>l.startsWith(b.ref+",")).split(",");
    if(la[1]!==fmt(a.x-o.x,4)+"mm"||la[2]!==fmt(o.y-a.y,4)+"mm")throw new Error("position : "+la.join(","));
    // l'éditeur tourne dans le sens horaire, JLCPCB dans le sens anti-horaire
    if(la[3]!=="Top"||la[4]!=="270")throw new Error("rotation : "+la.join(","));
    if(lb[3]!=="Bottom"||lb[4]!=="0")throw new Error("dessous : "+lb.join(","));
    const files=exportJlcpcb();
    const noms=files.map(f=>f.name);
    if(noms.join()!==["carte-gerber.zip","carte-BOM-JLCPCB.csv","carte-CPL-JLCPCB.xlsx","LISEZ-MOI-JLCPCB.txt"].join())throw new Error("dossier : "+noms.join(" "));
    const xl=files[2].data, xt=new TextDecoder().decode(xl);
    if(xl[0]!==0x50||!xt.includes("xl/worksheets/sheet1.xml")||!xt.includes(a.ref)||!xt.includes("Mid X"))throw new Error("CPL .xlsx invalide");
    if(files[0].data[0]!==0x50||files[0].data[1]!==0x4b)throw new Error("l'archive Gerber n'est pas un zip");
    if(zips.length!==1)throw new Error(zips.length+" archive(s) livrée(s)");
    if(!/Sans code LCSC/.test(files[3].text)||files[3].text.includes(a.ref+" —"))throw new Error("LISEZ-MOI : "+files[3].text);
  }finally{URL.createObjectURL=co;S.schDoc=sch;loadDoc(JSON.parse(avant),true);}
});
TA("animation 3D : enregistrée à part, un second clic pendant l'enregistrement ne relance rien",async()=>{
  const avant=serialize(), co=URL.createObjectURL, blobs=[];
  URL.createObjectURL=b=>{blobs.push(b);return "blob:essai";};
  try{
    loadDoc(EXEMPLES[0].build());
    const p1=anim3dExporter(), p2=anim3dExporter();
    if(!/déjà en cours/.test($("fHint").textContent))throw new Error("second clic : "+$("fHint").textContent);
    if(await p2!==null)throw new Error("le second clic a relancé");
    const r=await p1;
    /* sans MediaRecorder (banc), la page seule, et pas de dossier de fabrication */
    if(!r||blobs.length!==1)throw new Error(blobs.length+" fichier(s)");
    if(!/Animation 3D enregistrée : .*ASSEMBLAGE-3D\.html — pas de vidéo/.test($("fHint").textContent))throw new Error("barre d'état : "+$("fHint").textContent);
    /* la garde retombe : un nouvel enregistrement repart */
    if(!await anim3dExporter()||blobs.length!==2)throw new Error("la garde n'est pas retombée");
  }finally{
    URL.createObjectURL=co;
    loadDoc(JSON.parse(avant),true);
  }
});
/* Un Excellon par portée : le défaut de fabrication silencieux qu'on vient de
   corriger. Sur 4 couches avec un via borgne 1-2 et un traversant 1-4, le
   fabricant doit recevoir deux fichiers distincts, sinon il perce de part en
   part un trou qui devait s'arrêter à la couche 2. */
T("perçage Excellon : un fichier par portée de via",()=>{
  const save=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(4);
  S.board={x:0,y:0,w:40,h:30,pts:null};
  const cls=classOf(null);
  // via traversant 1-4, via borgne 1-2, via enterré 2-3
  S.vias.push({x:10,y:10,d:cls.via,drill:cls.drill,net:null,a:0,b:3});
  S.vias.push({x:15,y:10,d:cls.via,drill:cls.drill,net:null,a:0,b:1});
  S.vias.push({x:20,y:10,d:cls.via,drill:cls.drill,net:null,a:1,b:2});
  touch();
  const d=drillFile();
  const names=d.files.map(f=>f.name);
  for(const n of ["carte-1-4.TXT","carte-1-2.TXT","carte-2-3.TXT"])
    if(names.indexOf(n)<0)
      throw new Error("fichier de portée manquant : "+n+" — obtenus : "+names.join(" "));
  if(d.files.length!==3)
    throw new Error("3 portées attendues, "+d.files.length+" : "+names.join(" "));
  // chaque fichier ne contient QUE les trous de sa portée
  const byName=new Map(d.files.map(f=>[f.name,f]));
  for(const n of names)
    if(byName.get(n).holes!==1)
      throw new Error(n+" devrait porter 1 trou, "+byName.get(n).holes);
  // la nature de la portée est annoncée dans l'entête
  if(byName.get("carte-1-2.TXT").text.indexOf("borgne")<0)
    throw new Error("la portée 0-1 devrait s'annoncer borgne");
  if(byName.get("carte-2-3.TXT").text.indexOf("enterre")<0)
    throw new Error("la portée 1-2 devrait s'annoncer enterree");
  if(byName.get("carte-1-4.TXT").text.indexOf("traverse")<0)
    throw new Error("la portée 0-3 devrait s'annoncer traversante");
  // les pastilles traversantes ne partent que dans le fichier traversant
  const fp=mkFp("U9","","",8);fp.style="dip";fp.x=25;fp.y=20;S.fps.push(fp);touch();
  const d2=drillFile();
  const m2=new Map(d2.files.map(f=>[f.name,f]));
  if(m2.get("carte-1-4.TXT").holes!==1+8)
    throw new Error("traversant : 1 via + 8 pastilles, "+m2.get("carte-1-4.TXT").holes);
  if(m2.get("carte-1-2.TXT").holes!==1)
    throw new Error("le borgne ne doit pas recevoir les pastilles, "+
                    m2.get("carte-1-2.TXT").holes);
  // l'archive porte bien un fichier par portée
  const fabNames=buildFabFiles().files.map(f=>f.name);
  for(const n of ["carte-1-4.TXT","carte-1-2.TXT","carte-2-3.TXT"])
    if(fabNames.indexOf(n)<0)throw new Error("archive : "+n+" manquant");
  loadDoc(JSON.parse(save),true);setCuCount(2);touch();
});
/* Sans via, les pastilles traversantes sortent quand meme : un simple deux
   couches percé ne doit pas repartir sans fichier de perçage. */
T("perçage Excellon : pastilles sans via",()=>{
  const save=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(2);
  const fp=mkFp("U8","","",8);fp.style="dip";fp.x=20;fp.y=15;S.fps.push(fp);touch();
  const d=drillFile();
  if(d.files.length!==1)
    throw new Error("un seul fichier attendu, "+d.files.length);
  if(d.files[0].name!=="carte-1-2.TXT")
    throw new Error("nom du fichier traversant : "+d.files[0].name);
  if(d.holes!==8)throw new Error("8 trous du DIP, "+d.holes);
  loadDoc(JSON.parse(save),true);touch();
});
T("archive ZIP",()=>{
  if(crc32(new TextEncoder().encode("123456789"))!==0xCBF43926)
    throw new Error("CRC32 faux");
  const b=zipBlob([{name:"a.txt",text:"bonjour"},{name:"b.txt",text:"monde"}]);
  if(!b)throw new Error("archive non produite");
});
let savedDoc=null;
T("contour de carte à main levée",()=>{
  savedDoc=serialize();          // ces essais repartent d'une carte neuve
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(2);S.board={x:0,y:0,w:40,h:30,pts:null};
  if(boardPoly().length!==4)throw new Error("le rectangle donne quatre sommets");
  setMode("edge");
  // un L : on retire le coin supérieur droit
  edgeClick(0,0);edgeClick(20,0);edgeMove(20,15);edgeClick(20,15);
  edgeClick(40,15);edgeClick(40,30);edgeClick(0,30);
  if(S.edgeDraft.pts.length!==6)throw new Error("6 sommets attendus");
  edgeClick(0,0);                       // retour au premier point : fermeture
  if(S.edgeDraft)throw new Error("le contour aurait dû se fermer");
  if(!S.board.pts||S.board.pts.length!==6)throw new Error("contour non enregistré");
  if(Math.abs(S.board.w-40)>1e-6||Math.abs(S.board.h-30)>1e-6)
    throw new Error("l'emprise devrait suivre le contour : "+S.board.w+"x"+S.board.h);
  if(!S.sel.edge)throw new Error("le contour devrait être sélectionné après fermeture");
  // l'échancrure est bien hors carte, le reste dedans
  if(inBoard(35,5,0))throw new Error("le coin retiré doit être hors carte");
  if(!inBoard(10,10,0))throw new Error("le corps de la carte doit être dedans");
  if(inBoard(0.1,0.1,1))throw new Error("la marge de bord doit être respectée");
  setMode("select");
});
T("le contour pilote zones, DRC et Gerber",()=>{
  // une zone pleine carte épouse le contour
  S.cuL[0].plane=true;S.cuL[0].net="GND";syncAutoZones();
  const z=S.zones.find(o=>o.auto);
  if(!z||z.pts.length!==6)throw new Error("le plan devrait reprendre les 6 sommets");
  // un via dans l'échancrure est signalé
  S.vias.push({x:35,y:5,d:0.8,drill:0.4,a:0,b:1,net:"GND"});touch();
  if(!runDrc().some(e=>/hors du contour/.test(e.msg)))
    throw new Error("le via hors contour devrait être signalé");
  S.vias.pop();touch();
  // le remplissage lui-même s'arrête au contour : rien de cuivré dans l'échancrure
  if(realCanvas){
    const M=zoneMask(0,"GND");
    if(!M)throw new Error("masque non calculé");
    if(maskAt(M,35,5))throw new Error("l'échancrure ne doit pas être cuivrée");
    if(!maskAt(M,10,20))throw new Error("le corps de la carte doit l'être");
    if(maskAt(M,0.1,0.1))throw new Error("la marge de bord doit rester nue");
  }
  const ed=gerberEdge();
  if((ed.match(/D01\*/g)||[]).length!==6)throw new Error("le contour Gerber a six côtés");
  const g=gerberCopper(0);
  if(g.indexOf("%LPC*%")<0)throw new Error("rognage du plan absent");
  // l'entaille de la région extérieure referme bien le contour
  if((g.match(/G36\*/g)||[]).length<2)throw new Error("région de rognage absente");
  S.cuL[0].plane=false;syncAutoZones();
});
T("Gerber : piste d'un autre net qui entre dans une zone, dégagée",()=>{
  const sv=serialize();
  S.zones=[{id:S.nextId++,l:0,net:"GND",pts:[{x:1,y:1},{x:15,y:1},{x:15,y:29},{x:1,y:29}]}];
  S.tracks=[];S.vias=[];
  const lpc=g=>{const a=g.indexOf("%LPC*%");const b=g.indexOf("%LPD*%",a);
    return (g.slice(a,b<0?g.length:b).match(/D01\*/g)||[]).length;};
  const vide=lpc(gerberCopper(0));
  // milieu de la piste (x=20) hors de la zone, début (x=5) dedans
  S.tracks=[{id:S.nextId++,l:0,net:"N$1",x1:5,y1:15,x2:35,y2:15,w:0.25}];
  if(lpc(gerberCopper(0))<=vide)throw new Error("la piste N$1 doit être dégagée dans la zone GND");
  // la même piste au net de la zone : rien à dégager
  S.tracks[0].net="GND";
  if(lpc(gerberCopper(0))!==vide)throw new Error("piste du net de la zone : pas de dégagement");
  loadDoc(JSON.parse(sv),true);
});
T("netlist : boîtier changé, les pistes suivent les pastilles",()=>{
  const sv=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];
  importNetlist(NET,false);
  const r1=S.fps.find(f=>f.ref==="R1"), p=padsWorld(r1);
  S.tracks.push({id:S.nextId++,l:0,net:r1.nets[1],w:0.3,x1:p[0].x,y1:p[0].y,x2:p[0].x-10,y2:p[0].y});
  S.tracks.push({id:S.nextId++,l:0,net:r1.nets[2],w:0.3,x1:p[1].x,y1:p[1].y,x2:p[1].x+10,y2:p[1].y});
  importNetlist(NET.replace("R1      10k               0603","R1      10k               2512"),false);
  const r=S.fps.find(f=>f.ref==="R1");
  if(r.pkg!=="2512")throw new Error("boîtier non appliqué : "+r.pkg);
  for(const q of padsWorld(r))
    if(!S.tracks.some(t=>padDist(t.x1,t.y1,q)<=0.02||padDist(t.x2,t.y2,q)<=0.02))
      throw new Error("pastille "+q.n+" de R1 : plus aucune piste ne la touche");
  loadDoc(JSON.parse(sv),true);
});
T("DRC : pastille posée sur une piste longue, pastilles allongées proches",()=>{
  const t={x1:0,y1:10,x2:100,y2:10,w:0.2};
  const q={x:51.04,y:10,w:0.4,h:0.4,rot:0,shape:"rect"};
  if(segPadDist(t,q)>0)throw new Error("pastille sur la piste : écart "+segPadDist(t,q)+" au lieu de ≤ 0");
  const a={x:0,y:0,w:2,h:0.5,rot:0,shape:"rect"}, b={x:2.1,y:0,w:2,h:0.5,rot:0,shape:"rect"};
  const d=padPadDist(a,b);
  if(Math.abs(d-0.1)>1e-6)throw new Error("deux pastilles 2×0,5 à 0,10 mm : "+d);
});
T("redimensionner et revenir au rectangle",()=>{
  const before=S.board.pts.map(p=>({x:p.x,y:p.y}));
  setBoardSize(80,30);
  if(Math.abs(S.board.w-80)>1e-6)throw new Error("largeur non appliquée");
  if(Math.abs(S.board.pts[1].x-before[1].x*2)>0.01)
    throw new Error("le contour libre devrait être mis à l'échelle");
  if(S.board.pts.length!==6)throw new Error("la mise à l'échelle ne change pas le dessin");
  setBoardRect();
  if(S.board.pts)throw new Error("retour au rectangle raté");
  if(boardPoly().length!==4)throw new Error("le rectangle englobant fait quatre sommets");
  if(!inBoard(70,5,0))throw new Error("le rectangle recouvre l'ancienne échancrure");
  S.board={x:0,y:0,w:40,h:30,pts:null};boardChanged();
  loadDoc(JSON.parse(savedDoc),true);
});
T("orientation des contours",()=>{
  const cw=[{x:0,y:0},{x:1,y:0},{x:1,y:1},{x:0,y:1}];
  const a=orient(cw,true), b=orient(cw,false);
  if(Math.sign(signedArea(a))===Math.sign(signedArea(b)))
    throw new Error("les deux sens devraient s'opposer");
  if(a.length!==cw.length)throw new Error("l'orientation ne perd pas de sommet");
});
T("origine utilisateur",()=>{
  savedDoc=serialize();        // ces trois essais repartent d'une carte neuve
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(2);S.board={x:0,y:0,w:60,h:40,pts:null};boardChanged();
  S.origin={x:0,y:0};S.grid=0.5;
  placeOrigin(10.2,6.3);
  if(Math.abs(S.origin.x-10)>1e-9||Math.abs(S.origin.y-6.5)>1e-9)
    throw new Error("origine mal arrondie : "+S.origin.x+";"+S.origin.y);
  if(Math.abs(ux(15)-5)>1e-9||Math.abs(uy(6.5))>1e-9)throw new Error("conversion en coordonnées utilisateur");
  if(Math.abs(wxu(5)-15)>1e-9)throw new Error("conversion inverse");
  // la grille s'accroche à l'origine, pas au zéro absolu
  if(Math.abs(snapX(15.1)-15)>1e-9)throw new Error("accrochage sur la grille d'origine");
  if(Math.abs(snapY(6.4)-6.5)>1e-9)throw new Error("accrochage Y : "+snapY(6.4));
  // une pastille proche attire l'origine
  const f=mkFp("J1","","",2);f.style="row";f.x=30;f.y=20;S.fps.push(f);touch();
  const q=padsWorld(f)[0];
  placeOrigin(q.x+0.05,q.y+0.05);
  if(Math.abs(S.origin.x-q.x)>1e-9||Math.abs(S.origin.y-q.y)>1e-9)
    throw new Error("l'origine devrait se poser sur la pastille");
  // repère des fichiers de fabrication
  S.fabOrigin=false;
  if(Math.abs(gOrigin().y-(S.board.y+S.board.h))>1e-9)throw new Error("repère carte");
  S.fabOrigin=true;
  if(Math.abs(gOrigin().x-S.origin.x)>1e-9)throw new Error("repère utilisateur");
  const d=drillFile();
  const txt=d.files[0].text;
  if(txt.indexOf("X0.000Y0.000")<0&&!/X-?0\./.test(txt))
    throw new Error("le perçage devrait suivre l'origine choisie");
  S.fabOrigin=false;S.origin={x:0,y:0};touch();
});
T("saisie de coordonnées : absolu, relatif, polaire",()=>{
  S.fps=[];S.tracks=[];S.vias=[];touch();
  S.origin={x:5,y:5};
  setMode("track");
  coordOpen();
  if(!S.coord.open)throw new Error("la boîte devrait s'ouvrir");
  coordMode("abs");
  document.getElementById("ciA").value="10";
  document.getElementById("ciB").value="4";
  coordApply();
  if(!S.route)throw new Error("le tracé devrait démarrer");
  if(Math.abs(S.route.pt.x-15)>1e-9||Math.abs(S.route.pt.y-9)>1e-9)
    throw new Error("point absolu faux : "+S.route.pt.x+";"+S.route.pt.y);
  coordMode("rel");
  document.getElementById("ciA").value="10";
  document.getElementById("ciB").value="0";
  coordApply();
  if(Math.abs(S.route.pt.x-25)>1e-9||Math.abs(S.route.pt.y-9)>1e-9)
    throw new Error("point relatif faux : "+S.route.pt.x+";"+S.route.pt.y);
  coordMode("pol");
  document.getElementById("ciA").value="5";
  document.getElementById("ciB").value="90";        // 90° = vers le haut de l'écran
  coordApply();
  if(Math.abs(S.route.pt.x-25)>1e-9||Math.abs(S.route.pt.y-4)>1e-9)
    throw new Error("point polaire faux : "+S.route.pt.x+";"+S.route.pt.y);
  commitRoute();
  if(!S.tracks.length)throw new Error("les segments saisis doivent être posés");
  const ends=S.tracks.map(t=>t.x2+","+t.y2);
  if(ends.indexOf("25,4")<0)throw new Error("le dernier point n'a pas été posé : "+ends.join(" "));
  coordClose();
  if(S.coord.open)throw new Error("la boîte devrait se fermer");
});
T("saisie de coordonnées : zone, contour, empreinte",()=>{
  setMode("zone");
  coordOpen();coordMode("abs");
  const put=(a,b)=>{document.getElementById("ciA").value=String(a);
                    document.getElementById("ciB").value=String(b);coordApply();};
  put(0,0);put(20,0);put(20,10);
  if(!S.zoneDraft||S.zoneDraft.pts.length!==3)throw new Error("3 sommets saisis attendus");
  if(Math.abs(S.zoneDraft.pts[1].x-25)>1e-9)throw new Error("sommet mal placé");
  closeZone();zoneDialog("");
  setMode("edge");
  coordOpen();coordMode("abs");
  put(0,0);put(30,0);put(30,20);put(0,20);
  closeEdge();
  if(!S.board.pts||S.board.pts.length!==4)throw new Error("contour saisi non enregistré");
  if(Math.abs(S.board.w-30)>1e-6)throw new Error("emprise du contour saisi");
  // une empreinte sélectionnée se place aussi au clavier
  const f=S.fps[0]||mkFp("J1","","",2);
  if(!S.fps.length)S.fps.push(f);
  setMode("select");clearSel();S.sel.fps.add(f.id);
  coordOpen();coordMode("abs");put(12,7);
  if(Math.abs(f.x-17)>1e-9||Math.abs(f.y-12)>1e-9)
    throw new Error("empreinte mal positionnée : "+f.x+";"+f.y);
  coordClose();
  S.origin={x:0,y:0};
  loadDoc(JSON.parse(savedDoc),true);
});
let savedAvoid=null;
T("raccourcis et retour à la sélection",()=>{
  savedAvoid=serialize();
  setMode("select");
  key("t");if(S.mode!=="track")throw new Error("T devrait passer en tracé");
  key("v");if(S.mode!=="via")throw new Error("V devrait passer en via");
  key("z");if(S.mode!=="zone")throw new Error("Z devrait passer en zone");
  key("Escape");if(S.mode!=="select")throw new Error("Échap devrait rendre la sélection");
  // V pose un via quand un tracé est en cours, au lieu de changer d'outil
  setMode("track");S.tracks=[];S.vias=[];touch();
  startRoute(5,5,true);
  const n=S.vias.length;
  key("v");
  if(S.vias.length!==n+1)throw new Error("V devrait poser un via pendant le tracé");
  if(S.mode!=="track")throw new Error("l'outil ne doit pas changer pendant le tracé");
  key("Escape");
  if(S.route)throw new Error("Échap devrait clore le tracé");
  if(S.mode!=="select")throw new Error("puis revenir à la sélection");
  S.vias=[];touch();
});
/* La conduite « signaler » : celle de l'éditeur avant le moteur PNS, et qui
   reste disponible. Rien ne s'écarte, rien ne se contourne — le point visé est
   repoussé hors des obstacles, et un trajet qui traverse est refusé. */
T("anti-collision au tracé, conduite « signaler »",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];touch();
  setCuCount(2);S.board={x:0,y:0,w:60,h:40,pts:null};boardChanged();
  setActive(0);S.avoid=true;S.rule.route="mark";
  const cl=classOf("SIG").clr;
  // une piste étrangère en travers de la route
  S.tracks.push({l:0,net:"AUTRE",w:0.4,x1:20,y1:0,x2:20,y2:40});
  touch();
  setMode("track");
  startRoute(10,20,true);
  S.route.net="SIG";S.route.w=0.3;
  // viser pile sur l'obstacle : le point doit être repoussé au-delà de l'isolation
  updateRoute(20,20);
  const e=S.route.end;
  if(!e.pushed)throw new Error("le point aurait dû être repoussé");
  const d=Math.abs(e.x-20)-0.2-0.15;
  if(d<cl-1e-3)throw new Error("isolation non respectée après repoussage : "+fmt(d,3));
  // et le trajet qui traverse reste refusé
  routeToPoint({x:30,y:20});
  if(!S.route.bad)throw new Error("un trajet qui traverse doit être signalé");
  const before=S.tracks.length;
  stepRoute();
  if(S.tracks.length!==before)throw new Error("un trajet en défaut ne doit pas se poser");
  if(S.route.done.length)throw new Error("aucun segment ne doit être retenu");
  // même net : aucun obstacle
  S.route.net="AUTRE";
  routeToPoint({x:30,y:20});
  if(S.route.bad)throw new Error("son propre net n'est pas un obstacle");
  // anti-collision coupé : plus rien ne retient
  S.route.net="SIG";S.avoid=false;
  routeToPoint({x:30,y:20});
  if(S.route.bad)throw new Error("anti-collision coupé : plus de refus");
  stepRoute();
  if(!S.route.done.length)throw new Error("le trajet forcé doit passer");
  S.avoid=true;S.rule.route="shove";cancelRoute();
});
T("halo sur les pastilles du net suivi",()=>{
  S.fps=[];touch();
  const f=mkFp("J1","","",3);f.style="row";f.x=20;f.y=20;
  f.nets={1:"SIG",2:"GND",3:"SIG"};
  S.fps.push(f);touch();
  S.hlNet=null;S.route=null;
  if(focusNet())throw new Error("aucun net suivi par défaut");
  S.hlNet="SIG";
  if(focusNet()!=="SIG")throw new Error("le net choisi dans la liste est suivi");
  S.hlNet=null;
  setMode("track");startRoute(20,20,true);
  if(focusNet()!=="SIG"&&focusNet()!=="GND")
    throw new Error("le net du tracé est suivi : "+focusNet());
  cancelRoute();setMode("select");
  draw();
  loadDoc(JSON.parse(savedAvoid),true);
});
T("zone de milliers de sommets : l'index par bandes répond comme inPoly",()=>{
  // une étoile dentelée, concave, de 400 sommets
  const pts=[];
  for(let k=0;k<400;k++){const a=k*Math.PI*2/400, r=k%2?20:8+(k%7);
    pts.push({x:50+r*Math.cos(a),y:40+r*Math.sin(a)});}
  const z={l:0,net:"GND",pts};
  let x=0.37;
  for(let k=0;k<5000;k++){
    x=(x*9301+49297)%233280/233280;const px=28+x*44;
    x=(x*9301+49297)%233280/233280;const py=18+x*44;
    if(zoneContient(z,px,py)!==inPoly(px,py,pts))
      throw new Error("écart en "+px+","+py);
  }
});
T("simulation : une couche « signal » coulée (carte importée) part en plan de référence",()=>{
  const saved=serialize();
  S.zones=[];setCuCount(4,true);
  for(let i=0;i<4;i++)setLayerRole(i,"signal");
  const roles=()=>simStackup().layers.filter(l=>l.type==="copper").map(l=>l.role).join(",");
  if(roles()!=="signal,signal,signal,signal")throw new Error("sans cuivre coulé : "+roles());
  /* JS-1 : une petite zone ne fait pas un plan pour toute la carte, un coulage qui la couvre si */
  S.zones.push({id:S.nextId++,l:1,net:"GND",pts:[{x:2,y:2},{x:6,y:2},{x:6,y:6},{x:2,y:6}]});touch();
  if(roles()!=="signal,signal,signal,signal")throw new Error("zone de 4 mm en Inner 1 : "+roles());
  S.zones=[{id:S.nextId++,l:1,net:"GND",pts:boardPoly()}];touch();
  if(roles()!=="signal,plane,signal,signal")throw new Error("coulage GND en Inner 1 : "+roles());
  loadDoc(JSON.parse(saved),true);
});
T("pinout : symbole en plusieurs parties, broches non connectées, broche sans pastille",()=>{
  const sch={pages:[{comps:[
    {ref:"U1",npins:3,pinMap:["1","2","3"],pinNames:["A","B","C"]},
    {ref:"U1",npins:2,pinMap:["4","5"],pinNames:["D","E"]},          // seconde partie du même boîtier
    {ref:"D1",npins:2,pinMap:["1","3"],pinNames:["A","K"]},           // BAS16 : la broche 2 n'existe pas
    {ref:"X1",npins:2,pinMap:["1","9"],pinNames:["X1","X2"]},         // « 9 » n'a pas de pastille
    {ref:"LED1",npins:2,pinMap:["1","2/3"],pinNames:["A","K"]}]}]};   // K sur deux pattes (commun/brochage.js)
  const m=pcbComposantsSchema(sch);
  const u=m.get("U1"), dd=m.get("D1");
  if(u.npins!==5||u.pinNames[3]!=="D"||u.pinMap.length!==5)throw new Error("parties : "+JSON.stringify(u.pinNames));
  if(dd.pinNames[2]!=="K"||dd.pinNames[1]!==undefined)throw new Error("BAS16 : la broche 3 va sur la pastille 3");
  const fp=(ref,n)=>{const f=mkFp(ref,"","",n);f.style="row";return f;};
  const r=(ref,n)=>pcbVerifierPinoutComposant(m.get(ref),fp(ref,n)).pinCountCheck;
  if(!r("U1",5).ok)throw new Error("5 broches en deux parties pour 5 pastilles : "+r("U1",5).msg);
  if(!r("D1",3).ok)throw new Error("2 broches pour 3 pastilles : "+r("D1",3).msg);
  if(r("X1",3).ok||!/9/.test(r("X1",3).msg))throw new Error("broche 9 sans pastille : "+r("X1",3).msg);
  if(r("U1",4).ok)throw new Error("5 broches au schéma pour 4 pastilles acceptées");
  const led=m.get("LED1");
  if(led.pinNames[1]!=="K"||led.pinNames[2]!=="K")throw new Error("K=2/3 : le nom va aux deux pattes : "+JSON.stringify(led.pinNames));
  if(!r("LED1",3).ok)throw new Error("K=2/3 sur 3 pastilles : "+r("LED1",3).msg);
  if(r("LED1",2).ok||!/3/.test(r("LED1",2).msg))throw new Error("K=2/3 sur 2 pastilles : la 3 manque : "+r("LED1",2).msg);
});
T("sérigraphie : le contour d'office est rogné autour des pastilles, à l'écran comme au Gerber",()=>{
  const ouv=[{q:{x:0,y:0,w:1,h:1,shape:"rect",rot:0},grow:0.05}];
  // un trait qui traverse la pastille : deux morceaux, chacun à distance de l'ouverture
  const m=silkRogne(-3,0,3,0,0.15,ouv);
  if(m.length!==2)throw new Error("traversée : "+JSON.stringify(m));
  const lim=0.5+0.05+0.075+SILK_GARDE;
  if(Math.abs(m[0][2]+lim)>1e-3||Math.abs(m[1][0]-lim)>1e-3)throw new Error("coupe : "+JSON.stringify(m));
  if(silkRogne(-3,2,3,2,0.15,ouv).length!==1)throw new Error("trait éloigné coupé");
  if(silkRogne(-0.2,0,0.2,0,0.15,ouv).length!==0)throw new Error("trait dans la pastille gardé");
  // une pastille ronde tournée, un trait qui l'effleure à peine
  const rond=[{q:{x:0,y:0,w:1,h:1,shape:"circ",rot:0.7},grow:0}];
  const r=silkRogne(-3,0.6,3,0.6,0.15,rond);
  for(const s of r)for(const t of [0,0.5,1]){const x=s[0]+(s[2]-s[0])*t,y=s[1]+(s[3]-s[1])*t;
    if(padDist(x,y,rond[0].q)<0.075+SILK_GARDE-1e-3)throw new Error("morceau trop près du rond");}
  // SOIC-8 posé : aucun trait du Gerber de sérigraphie ne touche une ouverture du vernis
  const f=mkFp("U7","","",8);f.pkg="SOIC-8";f.x=50;f.y=40;f.side=0;
  const P=[];for(let k=0;k<4;k++){P.push({n:k+1,x:-2.473,y:(k-1.5)*1.27,w:1.969,h:0.599,shape:"rect",drill:0});
                                  P.push({n:8-k,x:2.473,y:(k-1.5)*1.27,w:1.969,h:0.599,shape:"rect",drill:0});}
  f.pads=P;f.body={x1:-1.8,y1:-2.65,x2:1.8,y2:2.65};
  const avant=S.fps.slice();S.fps.push(f);
  try{
    const segs=silkContour(f,maskOpenings(0),0.15);
    if(!segs.length)throw new Error("contour disparu");
    for(const sg of segs)for(const {q,grow} of maskOpenings(0))
      if(segPadDist({x1:sg[0],y1:sg[1],x2:sg[2],y2:sg[3],w:0.15},q)<grow-1e-3)throw new Error("trait sur la pastille "+q.n);
  }finally{S.fps.length=0;S.fps.push(...avant);}
});
T("pinout : un boîtier qui a son fichier dans la LIB se compare à ce fichier, pas à PKG_LIB",()=>{
  // SOIC-8 de la LIB : rangées à 4,95 mm (la table générique dit 5,4)
  const soic=(e)=>{const p=[];for(let k=0;k<4;k++){p.push({n:k+1,x:-e/2,y:(k-1.5)*1.27,w:1.97,h:0.6,shape:"rect",drill:0});
                                                  p.push({n:8-k,x:e/2,y:(k-1.5)*1.27,w:1.97,h:0.6,shape:"rect",drill:0});}return p;};
  const f=mkFp("U100","","",8);f.pkg="SOIC-8";f.pads=soic(4.95);
  const av=FPLIB["SOIC-8"];
  try{
    FPLIB["SOIC-8"]={name:"SOIC-8",style:"sop",pins:8,pads:soic(4.95)};
    const ok=pcbVerifierPinoutComposant({ref:"U100",pkg:"SOIC-8",npins:8},f);
    if(!ok.spanCheck.ok||ok.spanCheck.attendu!==4.95)throw new Error("SOIC-8 de la LIB refusé : "+ok.spanCheck.msg);
    f.pads=soic(5.4);
    if(pcbVerifierPinoutComposant({ref:"U100",pkg:"SOIC-8",npins:8},f).spanCheck.ok)
      throw new Error("SOIC-8 à 5,4 mm accepté alors que la LIB dit 4,95");
    delete FPLIB["SOIC-8"];
    if(!pcbVerifierPinoutComposant({ref:"U100",pkg:"SOIC-8",npins:8},f).spanCheck.ok)
      throw new Error("sans fichier dans la LIB, la table (5,4 mm) devait servir");
  }finally{if(av)FPLIB["SOIC-8"]=av;else delete FPLIB["SOIC-8"];}
});
T("pinout : une seule rangée de pastilles (2512, barrette) n'a pas d'écartement nul",()=>{
  const deux=(ref,pkg,dx,w,h)=>{const f=mkFp(ref,"","",2);f.pkg=pkg;
    f.pads=[{n:1,x:-dx/2,y:0,w,h,shape:"rect",drill:0},{n:2,x:dx/2,y:0,w,h,shape:"rect",drill:0}];return f;};
  const r=pcbVerifierPinoutComposant({ref:"R1",pkg:"2512",npins:2},deux("R1","2512",6.2,1.2,3.4));
  if(!r.spanCheck.ok||r.spanCheck.span!==6.2)throw new Error("2512 à 6,2 mm : "+r.spanCheck.msg);
  // la 2512 IPC-7351B de la LIB (entraxe 5,95 mm, densité N) : conforme à la table (6,2 mm)
  const ipc=pcbVerifierPinoutComposant({ref:"R1",pkg:"2512",npins:2},deux("R1","2512",5.95,1.265,3.415));
  if(!ipc.pitchCheck.ok||!ipc.spanCheck.ok)throw new Error("2512 IPC : "+ipc.pitchCheck.msg+" / "+ipc.spanCheck.msg);
  const k=pcbVerifierPinoutComposant({ref:"R1",pkg:"2512",npins:2},deux("R1","2512",4,1.2,3.4));
  if(k.spanCheck.ok)throw new Error("2512 à 4 mm accepté : "+k.spanCheck.msg);
  // trois pattes en ligne : rien à comparer, ni faux 0,00 mm
  const f=mkFp("Q1","","",3);f.pkg="TO-92";
  f.pads=[0,1,2].map(i=>({n:i+1,x:(i-1)*2.54,y:0,w:1.5,h:1.5,shape:"circ",drill:0.8}));
  const t=pcbVerifierPinoutComposant({ref:"Q1",pkg:"TO-92",npins:3},f);
  if(!t.spanCheck.ok||t.spanCheck.span!==null||/0\.00/.test(t.spanCheck.msg))throw new Error("TO-92 : "+t.spanCheck.msg);
});
T("pinout : une empreinte importée est mesurée sur ses pastilles, et le rapport ne liste que les fautifs",()=>{
  // SOT23-6 importé : pastilles au pas de 0,95, rangées à 2,5 mm ; pitch/span du générateur laissés aux défauts
  const pads=[];
  for(let k=0;k<3;k++){pads.push({n:k+1,x:-1.25,y:(k-1)*0.95,w:0.6,h:1.15,shape:"rect",drill:0});
                       pads.push({n:6-k,x:1.25,y:(k-1)*0.95,w:0.6,h:1.15,shape:"rect",drill:0});}
  const f=mkFp("U9","","",6);f.pkg="SOT23_6";f.pads=pads;f.pitch=2.54;f.span=7.62;
  const m=pcbGeomMesuree(f);
  if(m.pitch!==0.95||m.span!==2.5)throw new Error("mesure : "+JSON.stringify(m));
  const ok=pcbVerifierPinoutComposant({ref:"U9",pkg:"SOT23_6",npins:6},f);
  if(!ok.pitchCheck.ok||!ok.spanCheck.ok||ok.peutReposer)throw new Error("faux positif : "+ok.pitchCheck.msg+" / "+ok.spanCheck.msg);
  // le même au pas de 1,27 : fautif, et seul dans le rapport
  f.pads=pads.map(q=>Object.assign({},q,{y:q.y/0.95*1.27}));
  const ko=pcbVerifierPinoutComposant({ref:"U9",pkg:"SOT23_6",npins:6},f);
  if(ko.pitchCheck.ok)throw new Error("pas de 1,27 accepté pour un SOT23-6");
  const res={composants:[ko,{ref:"R1",conforme:true},{ref:"C2",statut:"NON_PLACE",conforme:false}],nbAnomalies:1};
  const g=pcbPinoutGroupes(res), txt=pcbRapportPinout(res);
  if(g.fautifs.length!==1||g.nonPlaces.length!==1||g.conformes.length!==1)throw new Error("groupes");
  if(!/U9/.test(txt)||/R1/.test(txt)||!/mesurée à 1\.27/.test(txt)||!/Non placés : C2/.test(txt))
    throw new Error("rapport : "+txt);
});
T("panneau Couches : tout, rien, cuivre seul",()=>{
  const vis=S.cuL.map(L=>L.vis), show=Object.assign({},S.show);
  couchesToutes(false);
  if(S.cuL.some(L=>L.vis)||S.show.silkT||S.show.edge||S.show.rats)throw new Error("Rien");
  couchesToutes(false,true);
  if(!S.cuL.every(L=>L.vis)||!S.show.edge||!S.show.plane||S.show.silkT||S.show.rats)
    throw new Error("Cuivre seul : "+JSON.stringify(S.show));
  couchesToutes(true);
  if(!S.cuL.every(L=>L.vis)||!S.show.silkB||!S.show.drc)throw new Error("Tout");
  S.cuL.forEach((L,i)=>L.vis=vis[i]);S.show=show;
});
T("Alt+clic sur une pastille : son net remonte dans la liste",()=>{
  /* Pendant du clic sur la liste : le canevas désigne un net, l'onglet Nets
     revient au premier plan et la ligne porte la mise en avant — même si le
     filtre « non routés » l'aurait masquée. */
  const saved=serialize();
  S.fps=[];S.tracks=[];S.vias=[];touch();
  const f=mkFp("J9","","",2);f.style="row";f.x=20;f.y=20;
  f.nets={1:"SIG_A",2:"SIG_B"};
  S.fps.push(f);touch();
  setMode("select");clearSel();S.hlNet=null;
  S.listTab="comps";S.onlyUnrouted=false;buildList();
  const q=padsWorld(f).find(x=>x.n===2);
  // repère posé sur la pastille (carte importée) : la pastille passe avant le texte
  const tp=fpTextPos(f).ref;f.refOffX=q.x-tp.x;f.refOffY=q.y-tp.y;
  const ht=hitTest(q.x,q.y);
  if(!ht||ht.fpText||!ht.fp)throw new Error("la pastille sous le repère doit prendre le boîtier");
  delete f.refOffX;delete f.refOffY;
  // clic simple : le boîtier seul, sans mise en avant
  S.hlNet="SIG_A";
  fire("pointerdown",sc(q.x,q.y));
  fire("pointerup",sc(q.x,q.y));
  if(S.hlNet!==null||!S.sel.fps.has(f.id))
    throw new Error("un clic sur la pastille prend le boîtier seul : "+S.hlNet);
  // Alt+clic : le net de la pastille
  fire("pointerdown",Object.assign(sc(q.x,q.y),{altKey:true}));
  fire("pointerup",Object.assign(sc(q.x,q.y),{altKey:true}));
  if(S.hlNet!=="SIG_B")
    throw new Error("le net de la pastille doit être mis en avant : "+S.hlNet);
  if(S.listTab!=="nets")
    throw new Error("la liste doit revenir sur l'onglet Nets : "+S.listTab);
  if(!/<tr data-net="SIG_B" class="on"/.test($("list").innerHTML))
    throw new Error("la ligne du net doit porter la mise en avant");
  S.onlyUnrouted=true;buildList();
  if(!/<tr data-net="SIG_B" class="on"/.test($("list").innerHTML))
    throw new Error("le filtre ne doit pas escamoter la ligne mise en avant");
  S.onlyUnrouted=false;S.hlNet=null;
  loadDoc(JSON.parse(saved),true);
  S.listTab="nets";buildList();
});
T("croisement de pistes",()=>{
  const keep=serialize();
  const a={x1:0,y1:10,x2:20,y2:10}, b={x1:10,y1:0,x2:10,y2:20};
  if(segSegDist(a,b)!==0)throw new Error("deux pistes qui se croisent sont à distance nulle");
  const c={x1:0,y1:0,x2:5,y2:0}, d={x1:0,y1:2,x2:5,y2:2};
  if(Math.abs(segSegDist(c,d)-2)>1e-9)throw new Error("deux parallèles gardent leur écart");
  S.fps=[];S.vias=[];S.zones=[];
  S.tracks=[{l:0,net:"A",w:0.3,x1:0,y1:10,x2:20,y2:10},
            {l:0,net:"B",w:0.3,x1:10,y1:0,x2:10,y2:20}];
  touch();
  if(!runDrc().some(e=>/piste\/piste/.test(e.msg)))
    throw new Error("le croisement devrait être signalé par le DRC");
  loadDoc(JSON.parse(keep),true);
});
T("DRC",()=>{
  const e=runDrc();
  if(!Array.isArray(e))throw new Error("pas de liste");
  if(!e.some(x=>x.info))throw new Error("les liaisons manquantes devraient être signalées");
});
T("panneaux",()=>{
  // l'essai fournit ses propres objets : les précédents ont pu les consommer
  if(!S.tracks.length)S.tracks.push({l:0,net:"GND",w:0.3,x1:2,y1:2,x2:9,y2:2});
  if(!S.vias.length)S.vias.push({x:5,y:5,d:0.8,drill:0.4,a:0,b:S.cu-1,net:"GND"});
  if(!S.zones.length)S.zones.push({id:S.nextId++,l:0,net:"GND",pts:boardZonePts()});
  touch();
  buildTabs();buildLayers();reSync();refreshPanels();
  clearSel();S.sel.tracks.add(S.tracks[0]);S.sel.tracks.add(S.tracks[0]);buildProps();
  clearSel();S.sel.zones.add(S.zones[0]);buildProps();
  S.listTab="comps";buildList();
  S.listTab="drc";buildList();
  S.listTab="nets";buildList();
  clearSel();S.sel.fps.add(S.fps[0].id);buildProps();
  clearSel();S.sel.tracks.add(S.tracks[0]);buildProps();
  clearSel();S.sel.vias.add(S.vias[0]);buildProps();
  clearSel();buildProps();
});
T("sélection et transformations",()=>{
  const fp=S.fps[0];
  clearSel();S.sel.fps.add(fp.id);
  const r=fp.rot;rotateSel();
  if(fp.rot===r)throw new Error("rotation sans effet");
  flipSel();
  if(!fp.side)throw new Error("retournement sans effet");
  const pads=padsWorld(fp);
  if(!pads.length)throw new Error("pastilles perdues");
});
T("annuler / rétablir",()=>{
  const n=S.tracks.length;
  push();S.tracks.push({l:0,net:"",w:.3,x1:0,y1:0,x2:5,y2:0});touch();
  undo();
  if(S.tracks.length!==n)throw new Error("annulation incorrecte : "+S.tracks.length+" ≠ "+n);
  redo();
  if(S.tracks.length!==n+1)throw new Error("rétablissement incorrect");
  undo();
});
T("dessin complet",()=>{draw();});
T("vue dessous + contraste",()=>{
  setFlip(true);draw();
  setContrast(2);draw();
  setContrast(0);setFlip(false);draw();
});
T("retourner la carte : la couche externe suit, la face opposée s'efface",()=>{
  setFlip(false);S.active=0;
  setFlip(true);
  if(S.active!==S.cu-1)throw new Error("vue dessous, couche active : "+S.active);
  setFlip(false);
  if(S.active!==0)throw new Error("vue dessus, couche active : "+S.active);
  setFaceOpp(2);
  if(faceAlpha(true)!==1||faceAlpha(false)!==0)throw new Error("vue dessus : le dessous doit être masqué");
  setFlip(true);
  if(faceAlpha(false)!==1||faceAlpha(true)!==0)throw new Error("vue dessous : le dessus doit être masqué");
  draw();
  setFaceOpp(1);
  if(!(faceAlpha(true)>0&&faceAlpha(true)<1))throw new Error("atténuée : "+faceAlpha(true));
  setFlip(false);setFaceOpp(1);
});
T("export png / json",()=>{
  exportPng();
  const d=JSON.parse(serialize());
  if(d.format!=="pcbedit-1")throw new Error("format faux");
  loadDoc(d,true);
});
T("réduction de l'empilage",()=>{
  setCuCount(2);
  for(const t of S.tracks)if(t.l>1)throw new Error("piste sur une couche disparue");
  for(const v of S.vias)if(v.b>1)throw new Error("via hors empilage");
});
T("clavier et souris",()=>{
  key("v");key("p");key("x");key("g");key("n");key("y");key("h");key("y");key("h");key("v");
  fire("pointerdown",{clientX:100,clientY:100});
  fire("pointermove",{clientX:140,clientY:120});
  fire("pointerup",{clientX:140,clientY:120});
  key("Escape");
});
T("placement auto",()=>{autoPlace(20);draw();});
T("réimport (fusion)",()=>{
  const before=S.fps.map(f=>({r:f.ref,x:f.x,y:f.y}));
  importNetlist(NET,false);
  if(S.fps.length!==4)throw new Error("doublons créés : "+S.fps.length);
  const u=S.fps.find(f=>f.ref==="U1"), b=before.find(f=>f.r==="U1");
  if(u.x!==b.x||u.y!==b.y)throw new Error("position perdue au réimport");
});
/* Satellites (28-placement-satellites.js) : le découplage contre la broche
   d'alimentation, le plus petit devant ; la résistance série contre la sortie,
   la LED derrière elle ; le point de test ne bouge pas. */
T("bouton Satellites : seuls les satellites bougent, une étape, et aucune quand rien ne change",()=>{
  const saved=serialize();
  try{
    S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.holes=[];touch();
    S.board={x:0,y:0,w:60,h:40};
    const mk=(ref,val,pkg,pins,nets,x,y)=>{const f=mkFp(ref,val,pkg,pins);f.x=x;f.y=y;f.nets=nets;S.fps.push(f);return f;};
    const u=mk("U1","NE555","SOIC-8",8,{1:"GND",3:"OUT",8:"VCC",4:"VCC"},30,20);
    const c=mk("C1","100n","0603",2,{1:"VCC",2:"GND"},5,5);
    touch();clearSel();S.undo.length=0;
    refreshPanels();
    document.getElementById("pAutoSat").onclick();
    if(u.x!==30||u.y!==20)throw new Error("le circuit a bougé");
    if(c.x===5&&c.y===5)throw new Error("le découplage n'a pas bougé");
    if(S.undo.length!==1)throw new Error("une étape attendue : "+S.undo.length);
    if(!/découplage/.test(document.getElementById("fHint").textContent))throw new Error("bilan : "+document.getElementById("fHint").textContent);
    document.getElementById("pAutoSat").onclick();
    if(S.undo.length!==1)throw new Error("rien de neuf : pas d'étape de plus, "+S.undo.length);
    undo();
    const c2=S.fps.find(f=>f.ref==="C1");
    if(c2.x!==5||c2.y!==5)throw new Error("Ctrl+Z ne rend pas le placement");
  }finally{loadDoc(JSON.parse(saved),true);}
});
T("placement auto : découplage et série contre leur broche",()=>{
  const saved=serialize();
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];S.holes=[];touch();
  S.board={x:0,y:0,w:60,h:40};
  const mk=(ref,val,pkg,pins,nets,x,y)=>{
    const f=mkFp(ref,val,pkg,pins);f.x=x;f.y=y;f.nets=nets;S.fps.push(f);return f;
  };
  /* tout part à côté de la carte, comme après un import de netlist */
  const u=mk("U1","NE555","SOIC-8",8,{1:"GND",3:"OUT",8:"VCC",4:"VCC"},70,5);
  const c10=mk("C2","10u","0603",2,{1:"VCC",2:"GND"},70,12);
  const c100=mk("C1","100n","0603",2,{1:"VCC",2:"GND"},70,15);
  const r=mk("R1","470R","0603",2,{1:"OUT",2:"LED_A"},70,18);
  const d=mk("D1","RED","0805",2,{1:"GND",2:"LED_A"},70,21);
  const j=mk("J1","CONN2","",2,{1:"VCC",2:"GND"},70,24);
  j.style="row";j.pitch=2.54;
  const tp=mk("TP1","TP","",1,{1:"OUT"},75,30);
  touch();
  const res=autoPlace(60);
  const pad=(f,n)=>padsWorld(f).find(q=>q.n===n);
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  if(!res||res.decouplage!==2)throw new Error("deux découplages attendus : "+JSON.stringify(res));
  if(tp.x!==75||tp.y!==30)throw new Error("le point de test a bougé");
  const d100=Math.min(dist(pad(c100,1),pad(u,8)),dist(pad(c100,1),pad(u,4)));
  const d10=Math.min(dist(pad(c10,1),pad(u,8)),dist(pad(c10,1),pad(u,4)));
  if(d100>3)throw new Error("100 n trop loin de sa broche : "+d100.toFixed(2));
  if(d10>4)throw new Error("10 µ trop loin : "+d10.toFixed(2));
  if(dist(pad(r,1),pad(u,3))>3)throw new Error("R1 loin de la sortie U1.3");
  if(dist(pad(d,2),pad(r,2))>4)throw new Error("D1 loin de R1");
  /* chaque satellite tourne sa pastille partagée vers la broche */
  if(dist(pad(r,1),pad(u,3))>dist(pad(r,2),pad(u,3)))throw new Error("R1 à l'envers");
  const surCarte=S.fps.filter(f=>f!==tp);
  for(const f of surCarte){
    const bb=fpBBox(f);
    if(!inBoard(bb.x1,bb.y1)||!inBoard(bb.x2,bb.y2))throw new Error(f.ref+" hors carte");
  }
  for(let a=0;a<surCarte.length;a++)for(let b=a+1;b<surCarte.length;b++){
    const p=fpBBox(surCarte[a]),q=fpBBox(surCarte[b]);
    if(p.x1<q.x2&&q.x1<p.x2&&p.y1<q.y2&&q.y1<p.y2)
      throw new Error(surCarte[a].ref+" et "+surCarte[b].ref+" se recouvrent");
  }
  /* un seul Ctrl+Z défait tout */
  undo();
  const u2=S.fps.find(f=>f.ref==="U1");
  if(u2.x!==70||u2.y!==5)throw new Error("Ctrl+Z n'a pas rendu le placement");
  if(Math.abs(satValeurF("4n7")-4.7e-9)>1e-15||Math.abs(satValeurF("4,7u")-4.7e-6)>1e-12)
    throw new Error("lecture des valeurs de condensateur");
  loadDoc(JSON.parse(saved),true);
});

if(require.main===module)require("./commun.js").fin();
