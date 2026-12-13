/* =============================================================================
   editeur-pcb/test/essais-regles.js
   Banc d'essai de l'éditeur PCB — ligne de transmission, matrice des natures
   de cuivre et fenêtre des règles.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-regles.js
   (ou node editeur-pcb/test/harness.js regles).
   ============================================================================= */
"use strict";
const {dom,firstDiff,NET,T,carte4c,carteRegles}=require("./commun.js");

/* =============================================================================
   Ligne de transmission : impédance, retard, C et L de la sélection
   ============================================================================= */
/* Le 6 couches est le premier empilage qui offre une couche de signal entre
   deux plans : sur un 4 couches, les deux internes sont les plans. C'est là
   qu'on éprouve la triplaque. */
function carte6c(){
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  setCuCount(6);applyPreset(presetsFor(6)[0]);
  S.board={x:0,y:0,w:60,h:40,pts:null};boardChanged();
  setLayerRole(0,"signal");setLayerRole(1,"gnd");setLayerRole(2,"signal");
  setLayerRole(3,"signal");setLayerRole(4,"pwr");setLayerRole(5,"signal");
  setActive(0);S.grid=0;touch();
}
function pisteLT(l,w,x1,x2,net){
  const t={l:l,net:net||"CLK",w:w,x1:x1,y1:10,x2:x2,y2:10};
  S.tracks.push(t);touch();
  return t;
}
T("εr effective : entre l'air et le stratifié, et d'autant plus haute que la piste est large",()=>{
  carte4c();
  const g=dpStripGeom(0);
  if(g.kind!=="micro")throw new Error("la couche extérieure est un microruban, pas "+g.kind);
  const bas=(g.er+1)/2, e1=ltEeff(g,0.1), e2=ltEeff(g,0.5);
  if(!(e1>bas&&e1<g.er))throw new Error("εeff hors de [ (εr+1)/2 , εr ] : "+e1);
  if(!(e2>e1))throw new Error("une piste large voit plus de stratifié : "+e1+" → "+e2);
  /* la triplaque est noyée : elle ne voit que le stratifié */
  carte6c();
  const s=dpStripGeom(2);
  if(s.kind!=="strip")throw new Error("la couche 2 du 6 couches est entre deux plans");
  if(Math.abs(ltEeff(s,0.2)-s.er)>1e-3)throw new Error("noyée, εeff vaut εr");
});
T("les deux branches de Wheeler se raccordent en w = h",()=>{
  carte4c();
  const g=dpStripGeom(0), h=g.h;
  const a=ltZ0(g,h*0.999), b=ltZ0(g,h*1.001);
  if(!(a>0&&b>0))throw new Error("impédance nulle au raccord");
  if(Math.abs(a-b)/a>0.01)
    throw new Error("marche de "+fmt(100*Math.abs(a-b)/a,2)+" % au passage d'une branche à l'autre");
});
T("Z₀ tombe quand la piste s'élargit, monte quand le plan s'éloigne",()=>{
  carte4c();
  const g=dpStripGeom(0);
  if(!(ltZ0(g,0.5)<ltZ0(g,0.2)))throw new Error("élargir une piste baisse son impédance");
  const loin=Object.assign({},g,{h:g.h*2});
  if(!(ltZ0(loin,0.2)>ltZ0(g,0.2)))throw new Error("éloigner le plan monte l'impédance");
});
T("l'empilage commande : doubler le diélectrique monte l'impédance",()=>{
  carte4c();
  const t=pisteLT(0,0.2,5,25);
  const avant=ltSeg(t).z0;
  S.stack.di[0].t=r4(S.stack.di[0].t*2);touch();
  const apres=ltSeg(t).z0;
  if(!(apres>avant+1))
    throw new Error("le panneau doit suivre l'empilage : "+avant+" → "+apres);
});
T("retard : de l'ordre de 6 ps/mm sur du FR-4, et C avec L le retrouve",()=>{
  carte4c();
  const t=pisteLT(0,0.2,5,25);                 // 20 mm de microruban
  const s=ltSeg(t);
  const psmm=s.tpd*1e12/s.len;
  if(!(psmm>4.5&&psmm<7.5))throw new Error(fmt(psmm,2)+" ps/mm : hors de tout FR-4 connu");
  /* C = t/Z₀ et L = t·Z₀ : le produit rend le retard au carré, le rapport rend
     l'impédance. C'est la définition même de la ligne. */
  if(Math.abs(Math.sqrt(s.ind*s.c)-s.tpd)/s.tpd>1e-9)throw new Error("√(L·C) doit rendre le retard");
  if(Math.abs(Math.sqrt(s.ind/s.c)-s.z0)/s.z0>1e-9)throw new Error("√(L/C) doit rendre Z₀");
});
T("la ligne somme ses tronçons et n'invente pas d'impédance unique",()=>{
  carte4c();
  const a=pisteLT(0,0.2,5,15), b=pisteLT(0,0.4,15,25);
  const e=ltLine([a,b],[]);
  const sa=ltSeg(a), sb=ltSeg(b);
  if(Math.abs(e.len-(sa.len+sb.len))>1e-9)throw new Error("la longueur est une somme");
  if(Math.abs(e.tpd-(sa.tpd+sb.tpd))>1e-18)throw new Error("le retard est une somme");
  if(Math.abs(e.c-(sa.c+sb.c))>1e-18)throw new Error("la capacité est une somme");
  if(Math.abs(e.ind-(sa.ind+sb.ind))>1e-18)throw new Error("l'inductance est une somme");
  if(e.uniform)throw new Error("deux largeurs : l'impédance n'est pas uniforme");
  if(e.groups.length!==2)throw new Error("2 tronçons attendus, "+e.groups.length);
  if(!(e.z0eq>Math.min(sa.z0,sb.z0)&&e.z0eq<Math.max(sa.z0,sb.z0)))
    throw new Error("l'équivalente √(L/C) tient entre les deux : "+e.z0eq);
  /* le plus long passe devant : c'est lui qui décide de la ligne */
  if(e.groups[0].len<e.groups[1].len)
    throw new Error("les tronçons se lisent du plus long au plus court");
});
T("un coude à 45° ne fait qu'un tronçon : même couche, même largeur",()=>{
  carte4c();
  const a=pisteLT(0,0.2,5,15);
  const b={l:0,net:"CLK",w:0.2,x1:15,y1:10,x2:18,y2:13};
  const c={l:0,net:"CLK",w:0.2,x1:18,y1:13,x2:28,y2:13};
  S.tracks.push(b,c);touch();
  const e=ltLine([a,b,c],[]);
  if(e.groups.length!==1)throw new Error("un seul tronçon attendu, "+e.groups.length);
  if(!e.uniform)throw new Error("rien n'a changé en chemin : l'impédance est uniforme");
  if(e.groups[0].n!==3)throw new Error("les 3 segments du coude sont dans ce tronçon");
  if(Math.abs(e.groups[0].len-e.len)>1e-9)throw new Error("et toute la longueur avec");
});
T("changer de couche change l'impédance : le tronçon suit la couche",()=>{
  carte6c();
  const a=pisteLT(0,0.25,5,15), b=pisteLT(2,0.25,15,25);
  const e=ltLine([a,b],[]);
  if(e.groups.length!==2)throw new Error("deux couches, deux tronçons");
  if(e.kinds.length!==2)throw new Error("microruban dessus, triplaque dedans : "+e.kinds.join("+"));
  if(Math.abs(ltSeg(a).z0-ltSeg(b).z0)<1)
    throw new Error("la même largeur ne donne pas la même impédance d'une topologie à l'autre");
});
T("un via ajoute self, capacité et retard, et le total les compte",()=>{
  carte4c();
  const a=pisteLT(0,0.2,5,15), b=pisteLT(3,0.2,15,25);
  const v={x:15,y:10,d:0.8,drill:0.4,a:0,b:3,net:"CLK"};
  S.vias.push(v);touch();
  const nu=ltLine([a,b],[]), avec=ltLine([a,b],[v]);
  const x=ltVia(v);
  if(!(x.ind>0.2e-9&&x.ind<3e-9))
    throw new Error("self de via hors du plausible : "+(x.ind*1e9)+" nH");
  if(!(x.cap>0.05e-12&&x.cap<2e-12))
    throw new Error("capacité de via hors du plausible : "+(x.cap*1e12)+" pF");
  if(Math.abs(avec.indAll-(nu.ind+x.ind))>1e-18)throw new Error("la self du via entre dans le total");
  if(Math.abs(avec.cAll-(nu.c+x.cap))>1e-18)throw new Error("la capacité du via entre dans le total");
  if(!(avec.tpdAll>nu.tpdAll))throw new Error("traverser le tube prend du temps");
  if(avec.vias.n!==1)throw new Error("un via compté");
  /* un via borgne perce moins loin : moins de self, moins de capacité */
  const court={x:15,y:10,d:0.8,drill:0.4,a:0,b:1,net:"CLK"};
  const y=ltVia(court);
  if(!(y.ind<x.ind&&y.cap<x.cap))throw new Error("un via borgne pèse moins qu'un traversant");
});
T("le panneau donne la ligne du segment seul comme de la piste entière",()=>{
  carte4c();
  const a=pisteLT(0,0.2,5,15), b=pisteLT(3,0.3,15,25);
  const v={x:15,y:10,d:0.8,drill:0.4,a:0,b:3,net:"CLK"};
  S.vias.push(v);touch();
  clearSel();S.sel.tracks.add(a);buildProps();
  const un=$("props").innerHTML;
  if(un.indexOf("Ligne de transmission")<0)throw new Error("un segment seul a déjà une impédance");
  if(un.indexOf("Vias franchis")>=0)throw new Error("aucun via dans cette sélection");
  /* Maj+clic : la piste entière d'une couche */
  clearSel();S.sel.tracks.add(a);S.sel.tracks.add(b);buildProps();
  const deux=$("props").innerHTML;
  if(deux.indexOf("Ligne de transmission")<0)throw new Error("la piste entière aussi");
  if(deux.indexOf("équivalente")<0)throw new Error("deux largeurs : l'équivalente doit paraître");
  /* Maj+double-clic : les vias de passage sont de la sélection */
  clearSel();S.sel.tracks.add(a);S.sel.tracks.add(b);S.sel.vias.add(v);buildProps();
  const tout=$("props").innerHTML;
  if(tout.indexOf("Vias franchis")<0)
    throw new Error("le doublé prend les vias : le panneau doit les compter");
  if(tout.indexOf("Retard total")<0)throw new Error("le retard annoncé comprend alors les vias");
});
T("Maj+double-clic sur une piste multicouche : le panneau reste celui de la piste",()=>{
  carte4c();
  const a=pisteLT(0,0.3,5,15), b=pisteLT(3,0.3,15,25);
  const v={x:15,y:10,d:0.8,drill:0.4,a:0,b:3,net:"CLK"};
  S.vias.push(v);touch();
  setMode("select");clearSel();
  const r=trackRun(a,true);
  r.tracks.forEach(t=>S.sel.tracks.add(t));
  r.vias.forEach(x=>S.sel.vias.add(x));
  if(!S.sel.vias.size)throw new Error("le doublé devait prendre le via");
  buildProps();
  const h=$("props").innerHTML;
  if(h.indexOf("Ligne de transmission")<0)
    throw new Error("une piste prise avec ses vias n'est pas un lasso : elle garde son panneau");
  if(h.indexOf("Dérouter ")>=0)throw new Error("ce n'est plus le panneau de sélection mêlée");
});
T("sans plan de référence, le panneau le dit plutôt que d'afficher un nombre net",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  setCuCount(2);                                  // deux couches signal, aucun plan
  setLayerRole(0,"signal");setLayerRole(1,"signal");
  S.board={x:0,y:0,w:60,h:40,pts:null};boardChanged();touch();
  const t=pisteLT(0,0.25,5,25);
  if(!ltLine([t],[]).noRef)throw new Error("aucune couche ne porte de plan : il faut le signaler");
  clearSel();S.sel.tracks.add(t);buildProps();
  if($("props").innerHTML.indexOf("Aucun plan de référence")<0)
    throw new Error("l'avertissement doit paraître dans le panneau");
  /* poser un plan de masse dessous suffit à rendre la mesure honnête */
  setLayerRole(1,"gnd");touch();
  if(ltLine([t],[]).noRef)throw new Error("le plan posé, l'avertissement tombe");
});
T("une zone pleine carte vaut plan de référence, comme pour le DRC",()=>{
  S.fps=[];S.tracks=[];S.vias=[];S.zones=[];clearSel();
  setCuCount(2);setLayerRole(0,"signal");setLayerRole(1,"signal");
  S.board={x:0,y:0,w:60,h:40,pts:null};boardChanged();touch();
  const t=pisteLT(0,0.25,5,25);
  if(!ltLine([t],[]).noRef)throw new Error("rien n'est encore posé");
  S.zones.push({l:1,net:"GND",pts:boardZonePts(),auto:true});touch();
  if(ltLine([t],[]).noRef)
    throw new Error("le cuivre réellement posé compte, pas seulement le rôle de couche");
});

/* ==========================================================================
   Matrice des natures de cuivre, et la fenêtre des règles qui l'édite
   ========================================================================== */
/* Deux pistes parallèles de nets étrangers, séparées de `gap` millimètres de
   cuivre à cuivre. */
function deuxPistes(gap,w){
  const e=w||0.25;
  S.tracks.push({l:0,net:"A",w:e,x1:5,y1:10,x2:40,y2:10});
  S.tracks.push({l:0,net:"B",w:e,x1:5,y1:10+e+gap,x2:40,y2:10+e+gap});
  touch();
}
T("matrice : une case relève l'isolation là où les classes se taisent",()=>{
  carteRegles();
  deuxPistes(0.30);
  if(runDrc().some(e=>/^Isolation piste\/piste/.test(e.msg)))
    throw new Error("0,30 mm passe la classe à 0,25 mm : rien à signaler");
  matSet("trk","trk",0.40);
  const e=runDrc().filter(x=>/^Isolation piste\/piste/.test(x.msg));
  if(e.length!==1)throw new Error("un défaut attendu, "+e.length);
  if(e[0].msg.indexOf("0.400 mm")<0)
    throw new Error("la cote exigée doit être dite : "+e[0].msg);
  if(e[0].msg.indexOf("0.300 mm")<0)
    throw new Error("la cote mesurée doit être dite : "+e[0].msg);
  /* la case rendue à zéro rend la carte saine, sans avoir touché la classe */
  matSet("trk","trk",0);
  if(runDrc().some(x=>/^Isolation piste\/piste/.test(x.msg)))
    throw new Error("case libre : la classe seule décide, et elle est tenue");
  if(defClass().clr!==0.25)throw new Error("la classe n'a pas à bouger");
});
T("matrice : chaque couple de natures a sa propre case",()=>{
  carteRegles();
  /* une piste et un via de nets étrangers, à 0,30 mm : la case piste/piste ne
     doit rien y changer, la case piste/via si */
  S.tracks.push({l:0,net:"A",w:0.25,x1:5,y1:10,x2:40,y2:10});
  S.vias.push({x:20,y:10+0.125+0.30+0.4,d:0.8,drill:0.4,a:0,b:1,net:"B"});
  touch();
  const vias=()=>runDrc().filter(e=>/^Isolation via\/piste/.test(e.msg)).length;
  if(vias())throw new Error("0,30 mm tient la classe : rien à signaler");
  matSet("trk","trk",0.40);
  if(vias())throw new Error("la case piste/piste ne juge pas un via");
  matSet("trk","trk",0);
  matSet("trk","via",0.40);
  if(vias()!==1)throw new Error("la case piste/via devait relever le défaut");
  /* et l'ordre des natures ne compte pas : c'est la même case */
  if(matGet("via","trk")!==0.40)throw new Error("la case doit se lire dans les deux sens");
  if(matKey("via","trk")!==matKey("trk","via"))throw new Error("deux noms pour une case");
});
T("matrice : une pastille percée n'est pas une pastille CMS",()=>{
  carteRegles();
  importNetlist(NET,true);
  const th=[], smd=[];
  for(const fp of S.fps)
    for(const q of padsWorld(fp))(q.drill>0?th:smd).push(q);
  if(!th.length||!smd.length)
    throw new Error("la netlist doit donner des deux sortes : "+th.length+" / "+smd.length);
  if(pnsKind({k:"P",q:th[0]})!=="th")throw new Error("une pastille percée est traversante");
  if(pnsKind({k:"P",q:smd[0]})!=="smd")throw new Error("une pastille pleine est CMS");
  if(pnsKind({k:"V"})!=="via"||pnsKind({k:"S"})!=="trk")
    throw new Error("via et piste mal reconnus");
});
T("matrice : la case trou/trou EST la règle de trou à trou",()=>{
  carteRegles();
  if(matGet("hole","hole")!==holeClr())
    throw new Error("la case doit lire la règle de perçage");
  matSet("hole","hole",0.31);
  if(S.rule.hole!==0.31)throw new Error("la case doit écrire dans S.rule.hole");
  if(Object.keys(S.rule.mat).length)
    throw new Error("elle n'a rien à ranger dans la matrice : "+JSON.stringify(S.rule.mat));
  /* le reste de la ligne « trou » n'existe pas : la rondelle s'occupe du cuivre */
  for(const [k] of DRC_KINDS){
    if(k==="hole")continue;
    if(matHas("hole",k))throw new Error("trou ↔ "+k+" ne devrait pas exister");
    matSet("hole",k,0.5);
    if(matGet("hole",k)!==0)throw new Error("trou ↔ "+k+" a pourtant retenu une valeur");
  }
  S.rule.hole=0.25;
});
T("matrice : elle ne peut pas relever l'écart d'une paire différentielle",()=>{
  carteRegles();
  const pair=dpMakePair("USB_DP","USB_DM",true);
  if(!pair)throw new Error("la paire n'a pas été créée");
  const g=dpMinGap(pair);
  matSet("trk","trk",Math.max(1,g*4));
  if(Math.abs(clrK("USB_DP","USB_DM","trk","trk")-g)>1e-9)
    throw new Error("l'écart de paire doit tenir contre la matrice : "+
      clrK("USB_DP","USB_DM","trk","trk")+" au lieu de "+g);
  /* contre un net tiers, en revanche, la case s'applique pleinement */
  if(clrK("USB_DP","GND","trk","trk")<1)
    throw new Error("hors de la paire, la case vaut : "+clrK("USB_DP","GND","trk","trk"));
  S.dpPairs=[];S.rule.mat={};touch();
});
T("matrice : le routeur juge au même seuil que le contrôle",()=>{
  carteRegles();
  S.tracks.push({l:0,net:"A",w:0.25,x1:5,y1:10,x2:40,y2:10});
  touch();
  const y=10+0.125+0.30+0.4;                 // 0,30 mm de cuivre à cuivre
  if(!placeVia(20,y,"B",0,1,false))
    throw new Error("0,30 mm tient la classe : le via devait passer");
  S.vias.length=0;touch();
  matSet("trk","via",0.40);
  if(placeVia(20,y,"B",0,1,false))
    throw new Error("la case relevée, le via devait être refusé");
  const gene=viaObstacle(mkVia(20,y,"B",0,1),null);
  if(gene.indexOf("0.400")<0)
    throw new Error("le refus doit dire la cote exigée : "+gene);
  /* la fenêtre d'interrogation doit s'élargir avec la matrice, sans quoi un
     obstacle dont l'isolation porte loin passerait inaperçu */
  if(pnsMaxClr()<0.40)throw new Error("la marge d'interrogation ignore la matrice");
  if(maxClr()<0.40)throw new Error("la résolution des zones ignore la matrice");
  S.rule.mat={};touch();
});
T("matrice : le dégagement d'un plan se prend sur la ligne « Cuivre »",()=>{
  carteRegles();
  if(clrK("GND","A","cu","trk")!==0.25)throw new Error("au départ, la classe décide");
  matSet("cu","trk",0.45);
  if(clrK("GND","A","cu","trk")!==0.45)
    throw new Error("la case cuivre/piste doit valoir : "+clrK("GND","A","cu","trk"));
  if(clrK("GND","A","trk","trk")!==0.25)
    throw new Error("elle ne doit pas déborder sur piste/piste");
  matSet("cu","via",0.6);
  if(clrK("GND","A","cu","via")!==0.6)throw new Error("cuivre/via doit valoir aussi");
  S.rule.mat={};touch();
});
T("document : la matrice se range, se relit, et l'aller-retour est neutre",()=>{
  carteRegles();
  matSet("trk","via",0.33);
  matSet("cu","th",0.42);
  matSet("smd","smd",0.18);
  S.rule.hole=0.3;
  touch();
  const a=docObj();
  loadDoc(JSON.parse(JSON.stringify(a)),true);
  const d=firstDiff(a,docObj(),"doc");
  if(d)throw new Error("l'aller-retour a changé le document : "+d);
  if(matGet("trk","via")!==0.33||matGet("cu","th")!==0.42)
    throw new Error("les cases ne sont pas revenues");
  if(holeClr()!==0.3)throw new Error("le trou à trou n'est pas revenu");
  /* un document hostile : clés inventées, valeurs absurdes, ligne « trou » */
  const sale=JSON.parse(JSON.stringify(a));
  sale.rule.mat={"trk|via":"0.5","piste|via":9,"trk|trk":-3,"hole|trk":1,
                 "hole|hole":7,"cu|cu":1e9};
  loadDoc(sale,true);
  const m=S.rule.mat;
  if(Math.abs(matGet("trk","via")-0.5)>1e-9)
    throw new Error("une valeur lisible devait passer : "+matGet("trk","via"));
  if(m["piste|via"]!==undefined)throw new Error("une nature inventée est entrée");
  if(m["trk|trk"]!==undefined)throw new Error("une valeur négative est entrée");
  if(m["hole|trk"]!==undefined||m["hole|hole"]!==undefined)
    throw new Error("la ligne « trou » n'a rien à faire dans la matrice");
  if(matGet("cu","cu")!==100)throw new Error("une valeur démesurée doit être bornée");
  carteRegles();
});
T("règles : l'arbre porte toutes les pages, et chaque page se construit",()=>{
  carteRegles();
  importNetlist(NET,true);
  reOpen();
  if(!reIsOpen())throw new Error("la fenêtre devait s'ouvrir");
  const arbre=$("reTree").innerHTML;
  for(const g of RE_TREE){
    if(arbre.indexOf(esc(g.cat))<0)throw new Error("famille absente de l'arbre : "+g.cat);
    for(const [id,t] of g.n){
      if(arbre.indexOf('data-page="'+id+'"')<0)
        throw new Error("règle absente de l'arbre : "+id);
      reGo(id);
      const h=$("rePage").innerHTML;
      if(!h||h.length<200)throw new Error("page vide : "+id);
      if(h.indexOf(esc(t))<0)throw new Error("la page ne se nomme pas : "+id);
      if(h.indexOf("DRC-"+id.toUpperCase())<0)
        throw new Error("identifiant absent de la page : "+id);
      if(h.indexOf("<svg")<0&&id!=="dp")throw new Error("page sans figure : "+id);
    }
  }
  reClose();
  if(reIsOpen())throw new Error("la fenêtre devait se fermer");
});
T("règles : les figures portent les cotes du document, pas des valeurs d'exemple",()=>{
  carteRegles();
  S.rule.hole=0.32;S.rule.edge=0.55;S.rule.thermal=0.44;S.rule.mask=0.07;
  S.classes[0].w=0.35;S.classes[0].via=0.9;S.classes[0].drill=0.45;
  touch();
  reOpen("hole");
  if($("rePage").innerHTML.indexOf("0.320")<0)
    throw new Error("la figure du trou à trou ignore la règle");
  reGo("edge");
  if($("rePage").innerHTML.indexOf("0.550")<0)
    throw new Error("la figure de la marge ignore la règle");
  reGo("therm");
  if($("rePage").innerHTML.indexOf("0.440")<0)
    throw new Error("la figure du bras thermique ignore la règle");
  reGo("width");
  if($("rePage").innerHTML.indexOf("0.350")<0)
    throw new Error("la figure de largeur ignore la classe");
  reGo("via");
  const h=$("rePage").innerHTML;
  if(h.indexOf("0.900")<0||h.indexOf("0.450")<0)
    throw new Error("la figure du via ignore la classe");
  if(h.indexOf("0.225")<0)throw new Error("la couronne doit être calculée : (0,9-0,45)/2");
  reClose();
  carteRegles();
});
T("règles : la figure d'isolation dessine la case choisie",()=>{
  carteRegles();
  matSet("trk","via",0.47);
  reOpen("clr");
  RE.mx={a:"trk",b:"trk"};
  let f=figClr();
  if(f.indexOf("0.250")<0)throw new Error("piste/piste : la classe décide encore");
  if(f.indexOf("0.470")>=0)throw new Error("la case du via n'a rien à faire ici");
  RE.mx={a:"trk",b:"via"};
  f=figClr();
  if(f.indexOf("0.470")<0)throw new Error("la figure doit porter la case choisie");
  if(f.indexOf(DRC_KIND_NAME.via)<0)throw new Error("la figure doit nommer les natures");
  /* la case libre se lit comme telle, et le dessin montre la classe */
  RE.mx={a:"smd",b:"smd"};
  if(figClr().indexOf("la case est libre")<0)
    throw new Error("une case libre doit le dire : "+figClr().slice(-200));
  reClose();
  S.rule.mat={};touch();
});
T("règles : chaque défaut se compte une fois, et sous la bonne règle",()=>{
  carteRegles();
  importNetlist(NET,true);
  S.avoid=false;
  deuxPistes(0.05);                                  // isolation
  S.tracks.push({l:0,net:"",w:0.25,x1:5,y1:20,x2:15,y2:20});     // piste sans net
  S.tracks.push({l:0,net:"A",w:0.05,x1:5,y1:25,x2:15,y2:25});    // sous la classe
  S.vias.push({x:-5,y:20,d:0.8,drill:0.4,a:0,b:1,net:"A"});      // hors contour
  S.zones.push({id:S.nextId++,l:1,net:"",pts:boardZonePts()});   // zone sans net
  touch();
  const drc=runDrc();
  if(!drc.length)throw new Error("le document devait produire des défauts");
  for(const e of drc){
    const vus=Object.keys(RE_MATCH).filter(k=>RE_MATCH[k].test(e.msg));
    if(vus.length>1)
      throw new Error("« "+e.msg+" » compté par "+vus.length+" règles : "+vus.join(", "));
  }
  const iso=reFindings("clr");
  if(!iso.length)throw new Error("l'isolation devait relever quelque chose");
  if(!reFindings("width").length)throw new Error("la largeur devait relever quelque chose");
  if(!reFindings("edge").length)throw new Error("la marge devait relever le via sorti");
  if(!reFindings("zone").length)throw new Error("la zone sans net devait remonter");
  /* une règle sans motif ne compte rien, et sa page le dit plutôt que de
     laisser croire à un contrôle réussi */
  if(reFindings("obst")!==null)throw new Error("« face à un obstacle » ne juge rien");
  reOpen("obst");
  if($("rePage").innerHTML.indexOf("ne produit pas de défaut")<0)
    throw new Error("la page doit dire qu'elle ne produit pas de défaut");
  reClose();
  S.avoid=true;carteRegles();
});
T("règles : les champs de la fenêtre écrivent dans le document, annulables",()=>{
  carteRegles();
  const av=holeClr();
  reOpen("hole");
  const el=$("reHole");
  el.value="0.42";
  if(el.onchange)el.onchange();
  if(Math.abs(holeClr()-0.42)>1e-9)
    throw new Error("le champ devait écrire la règle : "+holeClr());
  undo();
  if(Math.abs(holeClr()-av)>1e-9)
    throw new Error("Ctrl+Z devait rendre la règle d'avant : "+holeClr());
  // un champ vidé ne met pas la règle à 0
  const e2=$("reHole");e2.value="";
  if(e2.onchange)e2.onchange();
  if(Math.abs(holeClr()-av)>1e-9)throw new Error("champ vidé : la règle est passée à "+holeClr());
  reClose();
});

T("via à via : la figure cote le cuivre, pas seulement le trou",()=>{
  carteRegles();
  /* La rondelle porte de la couronne de part et d'autre du trou : entre deux
     vias, c'est donc le cuivre qui se rencontre le premier, et la figure ne
     doit jamais les dessiner en recouvrement. */
  const q=reHoleCase();
  if(!q.cuiMene)
    throw new Error("Ø 0,8 percé à 0,4 : le cuivre doit décider, pas le foret");
  if(Math.abs(q.axe-(q.d+q.cu))>1e-9)
    throw new Error("l'axe en axe doit valoir Ø + cuivre : "+q.axe);
  if(q.gapCu<=0)throw new Error("les rondelles se recouvrent dans le dessin");
  if(q.gapTr<=q.gapCu)throw new Error("le trou a plus de mou que le cuivre, pas moins");
  reOpen("hole");
  const h=$("rePage").innerHTML;
  if(h.indexOf("cuivre à cuivre")<0)throw new Error("la page doit nommer le cuivre à cuivre");
  if(h.indexOf("le cuivre qui décide")<0)
    throw new Error("la figure doit dire quelle règle décide");
  /* la case Via ↔ Via s'édite sur cette page comme dans la matrice */
  const el=$("reV2V");
  el.value="0.55";
  if(el.onchange)el.onchange();
  if(matGet("via","via")!==0.55)
    throw new Error("le champ doit écrire la case de la matrice : "+matGet("via","via"));
  if(Math.abs(reHoleCase().axe-1.35)>1e-9)
    throw new Error("l'écart imposé doit suivre : "+reHoleCase().axe);
  undo();
  if(matGet("via","via")!==0)throw new Error("Ctrl+Z devait rendre la case libre");
  /* une règle de perçage démesurée reprend la main, et la figure le dit */
  S.rule.hole=0.9;touch();
  if(reHoleCase().cuiMene)throw new Error("0,9 mm de trou à trou passe devant le cuivre");
  reSync();
  if($("rePage").innerHTML.indexOf("le foret qui décide")<0)
    throw new Error("la figure doit dire que le foret décide");
  reClose();
  carteRegles();
});
T("via à via : les deux règles se contrôlent chacune de son côté",()=>{
  carteRegles();
  /* deux vias de nets ÉTRANGERS à 0,30 mm de cuivre : la classe tient à 0,25,
     rien à dire — puis la case Via ↔ Via relevée les condamne */
  S.vias.push({x:20,y:20,d:0.8,drill:0.4,a:0,b:1,net:"A"});
  S.vias.push({x:21.1,y:20,d:0.8,drill:0.4,a:0,b:1,net:"B"});
  touch();
  const iso=()=>runDrc().filter(e=>/^Isolation via\/via/.test(e.msg));
  const trou=()=>runDrc().filter(e=>/Trou à trou/.test(e.msg));
  if(iso().length)throw new Error("0,30 mm de cuivre tient la classe");
  if(trou().length)throw new Error("0,70 mm de trou à trou tient la règle");
  matSet("via","via",0.45);
  if(iso().length!==1)throw new Error("la case cuivre devait condamner : "+iso().length);
  if(iso()[0].msg.indexOf("0.450")<0)
    throw new Error("le message doit dire la cote de cuivre exigée : "+iso()[0].msg);
  if(trou().length)throw new Error("le foret n'a rien à redire : ses 0,70 mm tiennent");
  /* et l'inverse : deux vias du MÊME net, que le cuivre laisse passer, mais
     dont les trous se serrent — c'est le foret seul qui parle */
  matSet("via","via",0);
  S.vias[1].net="A";S.vias[1].x=20.5;touch();
  if(iso().length)throw new Error("même net : le cuivre n'a rien à isoler");
  if(trou().length!==1)throw new Error("0,10 mm de trou à trou devait être signalé");
  carteRegles();
});
T("court-circuit : la figure montre deux pistes qui se croisent",()=>{
  carteRegles();
  reOpen("short");
  const h=$("rePage").innerHTML;
  /* deux tracés de cuivre, pas deux plages superposées : une tache unique ne
     laissait voir ni les deux nets ni ce qui les relie */
  const pistes=(h.match(/<path d="M18 /g)||[]).length;
  if(pistes!==2)throw new Error("deux pistes attendues dans la figure, "+pistes);
  if(h.indexOf("<rect")>=0)throw new Error("plus de plages superposées dans cette figure");
  if(h.indexOf("le cuivre les relie")<0)throw new Error("le point de croisement doit se nommer");
  if(h.indexOf("défaut sans cote")<0)
    throw new Error("un court-circuit n'est pas une distance : la note doit le dire");
  reClose();
});

/* ==========================================================================
   La fenêtre est le seul éditeur de règles : les deux panneaux ont disparu
   ========================================================================== */
T("règles : tout ce qui ressemble à un champ s'écrit",()=>{
  carteRegles();
  importNetlist(NET,true);
  reOpen("cls");
  /* La promesse de la fenêtre : aucun champ grisé. Ce qui ne se règle pas se
     présente en valeur lue (`reFact`), pas en saisie bloquée — sans quoi on
     passe son temps à cliquer dans du vide. La page des paires est la seule
     exception admise : son profil d'impédance est désactivé par SA case à
     cocher, ce qui est un usage et non une valeur bloquée. */
  /* On ne compte que les CHAMPS : un bouton sans effet a le droit de se griser,
     c'est ainsi qu'il dit qu'il n'y a rien à faire. Le motif se vérifie d'abord
     sur des témoins — un motif qui ne reconnaît rien ferait passer l'essai pour
     de mauvaises raisons (ce fut le cas : un caractère parasite le rendait
     inerte, et l'essai passait sans rien juger). */
  const off=h=>(h.match(/<(?:input|select)\b[^>]*\sdisabled/g)||[]).length;
  if(off('<input value="x" disabled>')!==1||off('<select disabled></select>')!==1)
    throw new Error("le motif de champ grisé ne reconnaît rien : l'essai ne prouve rien");
  if(off('<button class="tb" disabled>x</button>'))
    throw new Error("le motif compte les boutons : il ne devrait pas");
  for(const g of RE_TREE)
    for(const [id] of g.n){
      reGo(id);
      if(id==="dp")continue;                 // son contenu vit dans #dpair
      const h=$("rePage").innerHTML;
      const n=off(h);
      if(n)throw new Error("page « "+id+" » : "+n+" champ(s) grisé(s)");
      if(h.indexOf('class="reval"')<0)
        throw new Error("page « "+id+"» : aucune valeur lue, l'entête en porte");
    }
  const nd=off($("dpair").innerHTML);
  if(nd>1)throw new Error("panneau des paires : "+nd+" champ(s) grisé(s), 1 admis");
  reClose();
  carteRegles();
});
T("règles : chaque champ de la fenêtre écrit dans le document",()=>{
  carteRegles();
  const set=(page,id,v)=>{
    reGo(page);
    const el=$(id);
    if(!el)throw new Error("champ absent : "+page+"/"+id);
    if(v===true||v===false)el.checked=v;else el.value=String(v);
    if(el.onchange)el.onchange();
  };
  reOpen("cls");
  set("cls","clsW",0.42);      set("cls","clsClr",0.31);
  set("cls","clsVia",0.95);    set("cls","clsDrill",0.5);
  set("board","reBW",120);     set("board","reBH",90);
  set("board","reOX",7.5);     set("board","reOY",3.25);
  set("aspect","reAspW",6);    set("aspect","reAspM",12);
  set("zone","reCuTrk",0.4);   set("zone","reCuVia",0.5);
  set("therm","reTh",0.6);     set("mask","reMask",0.08);
  set("mask","rePaste",0.02);  set("edge","reEdge",0.7);
  set("hole","reHole",0.3);    set("hole","reV2V",0.35);
  set("short","reShort",true);
  set("via","reFinish","filled");
  set("board","reFab","1");
  reClose();
  const c=S.classes[0];
  const veut={
    "classe.w":[c.w,0.42], "classe.clr":[c.clr,0.31],
    "classe.via":[c.via,0.95], "classe.drill":[c.drill,0.5],
    "carte.w":[S.board.w,120], "carte.h":[S.board.h,90],
    "origine.x":[S.origin.x,7.5], "origine.y":[S.origin.y,3.25],
    "aspWarn":[aspWarn(),6], "aspMax":[aspMax(),12],
    "cu/piste":[matGet("cu","trk"),0.4], "cu/via":[matGet("cu","via"),0.5],
    "thermal":[S.rule.thermal,0.6], "mask":[S.rule.mask,0.08],
    "paste":[S.rule.paste,0.02], "edge":[S.rule.edge,0.7],
    "hole":[S.rule.hole,0.3], "via/via":[matGet("via","via"),0.35]
  };
  for(const k in veut)
    if(Math.abs(veut[k][0]-veut[k][1])>1e-9)
      throw new Error(k+" : "+veut[k][0]+" au lieu de "+veut[k][1]);
  if(S.rule.short!==true)throw new Error("la case du court-circuit n'a pas écrit");
  if(S.rule.viaFinish!=="filled")throw new Error("le traitement des vias n'a pas écrit");
  if(S.fabOrigin!==true)throw new Error("le repère des fichiers n'a pas écrit");
  /* et tout cela s'annule : chaque champ prend son instantané */
  undo();
  if(S.fabOrigin!==false)throw new Error("Ctrl+Z devait rendre le repère d'avant");
  carteRegles();
});
T("règles : les seuils du rapport d'aspect sont ceux du document",()=>{
  carteRegles();
  if(aspWarn()!==ASPECT_WARN||aspMax()!==ASPECT_MAX)
    throw new Error("sans réglage, les valeurs d'usine");
  /* une pile de 1,6 mm percée à 0,2 mm fait 8 : 1 — sous le refus d'usine,
     au-dessus d'un refus resserré à 6 : 1 */
  S.vias.push({x:20,y:20,d:0.5,drill:0.2,a:0,b:1,net:"A"});touch();
  const dur=()=>runDrc().filter(e=>/Rapport d'aspect/.test(e.msg)&&!e.info).length;
  S.rule.aspWarn=8;S.rule.aspMax=10;touch();
  const avant=dur();
  S.rule.aspWarn=3;S.rule.aspMax=4;touch();
  if(dur()<=avant)throw new Error("un refus resserré doit condamner davantage");
  /* et le seuil de refus ne peut pas passer sous celui de l'alerte */
  S.rule.aspWarn=9;S.rule.aspMax=2;
  if(aspMax()<aspWarn())throw new Error("refus sous alerte : "+aspMax()+" < "+aspWarn());
  carteRegles();
});
T("règles : le court-circuit admis fait taire le contrôle, et lui seul",()=>{
  carteRegles();
  /* deux pastilles de nets différents superposées dans une même empreinte */
  const fp=mkFp("U9","","",2);
  fp.x=40;fp.y=30;fp.nets={1:"A",2:"B"};
  S.fps.push(fp);
  fpFreeze(fp);
  fpSetPad(fp,1,"x",padsOf(fp)[0].x);
  fpSetPad(fp,1,"y",padsOf(fp)[0].y);
  touch();
  const cc=()=>runDrc().filter(e=>/Pastilles superposées/.test(e.msg)).length;
  if(!cc())throw new Error("le recouvrement devait être signalé");
  S.rule.short=true;touch();
  if(cc())throw new Error("court-circuit admis : le contrôle doit se taire");
  /* mais il ne fait taire QUE cela : l'isolation continue de juger */
  S.tracks.push({l:0,net:"C",w:0.25,x1:5,y1:10,x2:40,y2:10});
  S.tracks.push({l:0,net:"D",w:0.25,x1:5,y1:10.3,x2:40,y2:10.3});
  touch();
  if(!runDrc().some(e=>/^Isolation piste\/piste/.test(e.msg)))
    throw new Error("l'isolation n'a pas à se taire pour autant");
  carteRegles();
});
T("document : court-circuit admis et seuils d'aspect font l'aller-retour",()=>{
  carteRegles();
  S.rule.short=true;S.rule.aspWarn=6.5;S.rule.aspMax=11;touch();
  const a=docObj();
  loadDoc(JSON.parse(JSON.stringify(a)),true);
  const d=firstDiff(a,docObj(),"doc");
  if(d)throw new Error("l'aller-retour a changé le document : "+d);
  if(S.rule.short!==true)throw new Error("le court-circuit admis n'est pas revenu");
  if(aspWarn()!==6.5||aspMax()!==11)throw new Error("les seuils ne sont pas revenus");
  /* un fichier hostile : seuils absurdes, drapeau qui n'est pas un booléen */
  const sale=JSON.parse(JSON.stringify(a));
  sale.rule.aspWarn="beaucoup";sale.rule.aspMax=-4;sale.rule.short="oui";
  loadDoc(sale,true);
  if(aspWarn()!==ASPECT_WARN)throw new Error("un seuil illisible reprend l'usine");
  if(aspMax()<aspWarn())throw new Error("un seuil négatif ne doit pas passer");
  if(S.rule.short!==true)throw new Error("« oui » est vrai, et reste un booléen");
  if(typeof S.rule.short!=="boolean")throw new Error("le drapeau doit être un booléen");
  carteRegles();
});
T("le dock ne garde que ce qu'on regarde en routant",()=>{
  /* Les règles de conception et les paires différentielles ont quitté le dock
     pour la fenêtre : leurs panneaux n'existent plus, et une disposition
     enregistrée avant le changement ne doit pas les ressusciter. */
  const d=wsDefault();
  if(d.panels.rules||d.panels.dpair)
    throw new Error("la disposition d'usine porte encore un panneau supprimé");
  if(JSON.stringify(d.order.dockL)!==JSON.stringify(["stack"]))
    throw new Error("dock gauche d'usine : "+d.order.dockL);
  if(JSON.stringify(d.order.dockR)!==JSON.stringify(["props","list","stackup"]))
    throw new Error("dock droit d'usine : "+d.order.dockR);
  const av=profLire(WS_SECTION);
  profEcrire(WS_SECTION,{
    docks:{dockL:212,dockR:330,dockB:200},
    order:{dockL:["stack","rules"],dockR:["props","list","stackup","dpair"],dockB:[]},
    panels:{rules:{grow:1.5,last:"dockL"},dpair:{grow:1.4,last:"dockR"}}});
  WS=wsDefault();wsLoad();wsApply(false);
  if(wsPlaceOf("rules")!=="hidden"||wsPlaceOf("dpair")!=="hidden")
    throw new Error("un panneau supprimé est revenu du stockage");
  if(JSON.stringify(dom.dockIds("dockL"))!==JSON.stringify(["stack"]))
    throw new Error("dock gauche après relecture : "+dom.dockIds("dockL"));
  if(wsMenuBuild().innerHTML.indexOf('data-tgl="dpair"')>=0)
    throw new Error("le menu propose encore un panneau supprimé");
  if(av==null)profOublier(WS_SECTION);else profEcrire(WS_SECTION,av);
  WS=wsDefault();wsApply(false);
});
T("règles : le panneau des paires vit dans la page qui le porte",()=>{
  carteRegles();
  importNetlist(NET,true);
  reOpen("dp");
  /* La page pose `#dpair`, `buildDiffPairs()` le remplit : le panneau est
     entier, cotes et figure comprises, et il s'édite de là. */
  if($("rePage").innerHTML.indexOf('id="dpair"')<0)
    throw new Error("la page doit poser l'élément que le panneau remplit");
  const h=$("dpair").innerHTML;
  if(h.indexOf("Règle de paire différentielle")<0)
    throw new Error("le panneau des paires n'est pas rempli");
  if(h.indexOf("<svg")<0)throw new Error("sa figure doit y être");
  const el=$("dpMinG");
  el.value="0.18";
  if(el.onchange)el.onchange();
  if(!S.dpRules.length)throw new Error("la retouche devait inscrire la règle d'usine");
  if(Math.abs(S.dpRules[0].minGap-0.18)>1e-9)
    throw new Error("l'écart mini n'a pas été écrit : "+S.dpRules[0].minGap);
  reClose();
  carteRegles();
});

if(require.main===module)require("./commun.js").fin();
