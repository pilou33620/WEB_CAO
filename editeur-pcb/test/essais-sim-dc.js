/* =============================================================================
   editeur-pcb/test/essais-sim-dc.js
   Banc d'essai de l'éditeur PCB — chute continue : le cuivre envoyé au
   solveur, les bornes, les vias, les exports.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-sim-dc.js
   (ou node editeur-pcb/test/harness.js sim-dc).
   ============================================================================= */
"use strict";
const {T,carte4c,simZone,simCoupe,dcCarte,dcBorne,dcResFiche,dcSondeArmer}=require("./commun.js");

/* ==========================================================================
   LA CHUTE CONTINUE : le cuivre qui part au solveur, et les deux bornes
   --------------------------------------------------------------------------
   Le solveur resistif a ses propres essais (rust/dc_solver/tests/banc_dc.rs) et il est
   verifie contre rho L/(W t). Ce qui se joue ICI est l'autre moitie : ce que
   l'editeur LUI ENVOIE. Un solveur juste nourri d'un mauvais cuivre rend un
   mauvais chiffre, et rien dans le panneau ne le dirait.

   La carte des essais : deux pastilles traversantes du meme net, une piste sur
   la couche 0, un via, une piste sur la couche 3. Le courant DOIT changer de
   couche pour aller d'une pastille a l'autre -- c'est le cas qui interesse.
   ========================================================================== */

T("chute DC : sans les deux bornes, un refus qui dit quoi faire",()=>{
  dcCarte();
  const r=SIM_PCB.cuivreDC({courant:1});
  if(!r.erreur)throw new Error("aucun refus alors qu'aucune borne n'est posee");
  if(!/au moins une source et une charge/.test(r.erreur))
    throw new Error("refus muet : "+r.erreur);
  if(!r.conseil)throw new Error("un refus sans conseil laisse chercher");
});

T("chute DC : le clic prend la pastille, et la nomme",()=>{
  const c=dcCarte();
  const q=padsWorld(c.a)[0];
  dcBorne("source",q.x,q.y);
  const B=SIM_PCB.dcBornes();
  if(B.length!==1)throw new Error("aucune borne posee par le clic");
  if(B[0].nom!=="J1.1")throw new Error("nom faux : "+B[0].nom);
  if(B[0].net!=="VDD")throw new Error("net faux : "+B[0].net);
  if(B[0].role!=="source")throw new Error("role faux : "+B[0].role);
});

T("chute DC : un clic dans le vide ne pose rien",()=>{
  dcCarte();
  dcBorne("source",5,38);            // loin de toute pastille
  if(SIM_PCB.dcBornes().length)
    throw new Error("une borne a ete posee la ou il n'y a pas de pastille");
});

T("chute DC : deux nets differents, c'est un refus explicite",()=>{
  const c=dcCarte();
  c.b.nets={1:"GND",2:"GND"};touch();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:1});
  if(!r.erreur)throw new Error("deux nets differents ont ete acceptes");
  if(!/m..?me net/.test(r.erreur))throw new Error("refus hors sujet : "+r.erreur);
});

T("chute DC : le cuivre du net part, celui des autres reste",()=>{
  const c=dcCarte();
  S.tracks.push({l:0, net:"GND", w:2, x1:10, y1:30, x2:50, y2:30});
  simZone("GND",5,32,55,38);
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:1.2, tension:0});
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.net!=="VDD")throw new Error("net faux : "+r.net);
  for(const g of r.polygones)
    if(g.net!=="VDD")throw new Error("du cuivre d'un autre net est parti : "+g.net);
  /* Les deux couches doivent etre representees : sans cela le courant ne
     pourrait pas changer de couche, et le via ne servirait a rien. */
  const couches=new Set(r.polygones.map(g=>g.couche));
  if(!couches.has(0)||!couches.has(3))
    throw new Error("les deux couches ne sont pas la : "+[...couches]);
});

T("chute DC : le via part avec ses deux couches et sa hauteur",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:1});
  /* Le VIA proprement dit, distingue des tubes de pastille par son repere :
     les deux sont des percages metallises et partent par le meme canal. */
  const vs=r.vias.filter(v=>/^V1/.test(v.repere));
  if(vs.length!==1)throw new Error("1 via attendu, "+vs.length);
  const v=vs[0];
  if(v.couche_a!==0||v.couche_b!==3)
    throw new Error("couches du via fausses : "+v.couche_a+"→"+v.couche_b);
  if(v.percage!==0.4)throw new Error("percage faux : "+v.percage);
  /* La hauteur traversee, c'est le dielectrique ENTRE les deux couches plus le
     cuivre des couches intermediaires -- pas l'epaisseur de la carte. */
  const attendu=diAt(0).t+diAt(1).t+diAt(2).t+cuT(1)+cuT(2);
  if(Math.abs(v.hauteur-attendu)>1e-9)
    throw new Error("hauteur "+v.hauteur+" au lieu de "+attendu);
  if(v.net!=="VDD")throw new Error("le via a perdu son net");
  if(!v.repere)throw new Error("le via n'a pas de repere : le tableau ne "+
                               "pourra pas le nommer");
});

T("chute DC : un via d'un autre net ne part pas",()=>{
  const c=dcCarte();
  S.vias.push({id:S.nextId++, x:20, y:30, a:0, b:3, d:0.8, drill:0.4,
               net:"GND"});
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:1});
  const vs=r.vias.filter(v=>/^V\d/.test(v.repere));
  if(vs.length!==1)
    throw new Error("le via GND est parti avec : "+vs.length+" vias");
});

T("chute DC : une decoupe evide sa zone, pas la piste qui la traverse",()=>{
  const c=dcCarte();
  simZone("VDD",5,15,55,25);
  simCoupe(28,17,32,23);
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:1});
  /* Un seul polygone porte la decoupe : la zone. En polygone a part
     (`trou:true`), elle retirait aussi la piste posee dedans. */
  const avec=r.polygones.filter(g=>g.trous&&g.trous.length);
  if(avec.length!==1||avec[0].trous.length!==1||avec[0].trous[0].length!==4)
    throw new Error("une zone a un trou attendue : "+JSON.stringify(avec));
  if(Math.max(...avec[0].vertices.map(v=>v[0]))<50)throw new Error("le trou n'est pas sur la zone");
  if(r.polygones.some(g=>g.trou))throw new Error("une decoupe est encore partie a part");
});

T("chute DC : la thermique porte la distance au plan et le bord de la carte",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y); dcBorne("charge",qb.x,qb.y);
  S.zones=[];                      // dcCarte pose deux plans de masse
  const nu=SIM_PCB.cuivreDC({courant:1}).thermique;
  if(nu.distance_plan.length!==S.cu||nu.distance_plan.some(d=>d!=null))
    throw new Error("un plan invente : "+JSON.stringify(nu.distance_plan));
  if(nu.carte[2]-nu.carte[0]!==S.board.w||nu.carte[3]-nu.carte[1]!==S.board.h)
    throw new Error("bord de la carte faux : "+nu.carte);
  const b=S.board;
  S.zones.push({id:S.nextId++,l:1,net:"GND",clear:0.3,thermal:false,
    pts:[{x:b.x,y:b.y},{x:b.x+b.w,y:b.y},{x:b.x+b.w,y:b.y+b.h},{x:b.x,y:b.y+b.h}]});
  const d=SIM_PCB.cuivreDC({courant:1}).thermique.distance_plan;
  if(!(Math.abs(d[0]-simDCHauteurVia(0,1))<1e-9)||d[1]!=null)
    throw new Error("distances : "+JSON.stringify(d));
});

T("chute DC : la borne part en boite, pas en point",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  SIM_PCB.dcValeur(0,3.3);          // la source, en volts
  SIM_PCB.dcValeur(1,2.5);          // la charge, en amperes
  const r=SIM_PCB.cuivreDC();
  const charge=r.sources[0], alim=r.references[0];
  if(!charge.boite||charge.boite.length!==4)
    throw new Error("la charge n'a pas de boite : tout l'amperage sortirait "+
                    "par un seul noeud, et la constriction serait inventee");
  if(charge.courant!==-2.5)
    throw new Error("une charge TIRE : -2,5 A attendus, "+charge.courant);
  if(alim.tension!==3.3)throw new Error("tension fausse : "+alim.tension);
  const large=charge.boite[2]-charge.boite[0];
  if(!(large>=1.3))throw new Error("boite trop etroite : "+large);
});

T("chute DC : le percage d'une pastille traversante part comme un tube",()=>{
  /* LE DEFAUT QUE CE CAS GARDE. Une pastille traversante pose un anneau de
     cuivre sur CHAQUE couche. Ce qui les relie, c'est le tube metallise du
     percage -- et la premiere version ne l'envoyait pas. Les anneaux des
     couches intermediaires restaient donc electriquement flottants, et le
     solveur refusait TOUT le calcul : « 2016 noeuds n'atteignent aucune
     reference ». Rien dans l'editeur ne l'aurait montre : il a fallu envoyer
     le document au serveur pour le voir. */
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:2});
  const tubes=r.vias.filter(v=>/^J1\.1/.test(v.repere));
  if(tubes.length!==3)
    throw new Error("une pastille traversante sur 4 couches demande 3 "+
                    "liaisons, "+tubes.length+" envoyee(s)");
  /* Chaque liaison relie deux couches VOISINES, avec la hauteur de SON
     intervalle -- pas celle de la carte entiere. */
  for(const t of tubes){
    if(Math.abs(t.couche_b-t.couche_a)!==1)
      throw new Error("liaison non contigue : "+t.couche_a+"→"+t.couche_b);
    const attendu=simDCHauteurVia(t.couche_a,t.couche_b);
    if(Math.abs(t.hauteur-attendu)>1e-9)
      throw new Error("hauteur "+t.hauteur+" au lieu de "+attendu);
  }
  const pleine=simDCHauteurVia(0,3);
  if(tubes.some(t=>Math.abs(t.hauteur-pleine)<1e-9))
    throw new Error("une liaison porte l'epaisseur de toute la carte");
});

T("chute DC : aucun cuivre du net n'est laisse sans liaison verticale",()=>{
  /* L'INVARIANT QUI RESUME LE PRECEDENT, et qui tient quelle que soit la
     carte : toute couche ou le net pose du cuivre doit etre atteignable
     depuis la couche de la source en suivant les liaisons envoyees. Sans
     cela, le solveur a du cuivre flottant et refuse -- ce qui est le bon
     comportement, mais c'est ICI qu'il faut l'empecher. */
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:1});
  const couches=[...new Set(r.polygones.filter(g=>!g.trou).map(g=>g.couche))];
  const vus=new Set([r.sources[0].couche]);
  for(let passe=0;passe<couches.length+1;passe++)
    for(const v of r.vias){
      if(vus.has(v.couche_a))vus.add(v.couche_b);
      if(vus.has(v.couche_b))vus.add(v.couche_a);
    }
  const orphelines=couches.filter(l=>!vus.has(l));
  if(orphelines.length)
    throw new Error("cuivre sans chemin vertical sur la ou les couches "+
                    orphelines.map(l=>l+1).join(", "));
});

T("chute DC : un tube ne relie que les couches qui portent du cuivre",()=>{
  /* Relier une couche vide ne servirait a rien et ferait une ligne « hors
     calcul » de plus dans le tableau. Le via de la carte d'essai traverse
     quatre couches, mais le net n'a de cuivre que sur la premiere et la
     derniere : UNE seule liaison, pas trois. */
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC({courant:1});
  const v1=r.vias.filter(v=>/^V1/.test(v.repere));
  if(v1.length!==1)
    throw new Error("le via traverse du vide : "+v1.length+" liaisons");
  if(v1[0].couche_a!==0||v1[0].couche_b!==3)
    throw new Error("couches fausses : "+v1[0].couche_a+"→"+v1[0].couche_b);
});

T("chute DC : le tableau des bornes dit ce qui ARRIVE a chaque charge",()=>{
  /* C'EST LA QUESTION QU'ON POSE A CE CALCUL : « j'ai 3,3 V au regulateur,
     combien en reste-t-il la-bas ? ». La chute du net n'y repond pas des
     qu'il y a plus d'un consommateur. */
  const res={bornes:[
    {repere:"U1.3", role:"tension", consigne:3.3, tension:3.3,   chute:0},
    {repere:"U5.1", role:"courant", consigne:-1.0, tension:3.2928, chute:0.0072},
    {repere:"U9.2", role:"courant", consigne:-0.5, tension:3.2904, chute:0.0096}
  ]};
  const h=simTableauBornes(res);
  if(!/U1\.3/.test(h)||!/U5\.1/.test(h)||!/U9\.2/.test(h))
    throw new Error("une borne manque au tableau");
  if(!/3,300 V/.test(h))throw new Error("la consigne de la source manque");
  if(!/1,000 A/.test(h))
    throw new Error("le courant d'une charge doit s'ecrire en valeur "+
                    "absolue : « -1 A » fait douter");
  if(!/3,2904 V/.test(h))throw new Error("la tension arrivee manque");
  /* LA PIRE CHARGE, dite en une phrase : c'est la decision qu'on prend. */
  if(!/U9\.2/.test(h.split("</table>")[1]||""))
    throw new Error("la pire charge n'est pas nommee sous le tableau");
  if(simTableauBornes({})!=="")throw new Error("un tableau sans donnee");
});

T("chute DC : une source porte des VOLTS, une charge des AMPERES",()=>{
  /* LE VOCABULAIRE EST CELUI DU SCHEMA, et l'inverser rend le panneau
     illisible : une source est une alimentation, on lui regle sa TENSION ;
     une charge est un consommateur, on lui regle son COURANT. La premiere
     version les avait a l'envers. */
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const B=SIM_PCB.dcBornes();
  const src=B.find(b=>b.role==="source"), ch=B.find(b=>b.role==="charge");
  if(!src||!ch)throw new Error("roles : "+B.map(b=>b.role).join(","));
  if(src.valeur!==3.3)throw new Error("une source neuve doit valoir 3,3 V, "+
                                      "pas "+src.valeur);
  if(ch.valeur!==1)throw new Error("une charge neuve doit tirer 1 A, pas "+
                                   ch.valeur);
  const r=SIM_PCB.cuivreDC();
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  /* LA TRADUCTION vers le solveur : la source part en DIRICHLET (tension), la
     charge en NEUMANN avec un courant NEGATIF -- il SORT du cuivre. */
  if(r.references.length!==1||r.references[0].tension!==3.3)
    throw new Error("la source n'est pas passee en tension imposee");
  if(r.sources.length!==1||r.sources[0].courant!==-1)
    throw new Error("la charge doit tirer -1 A, elle porte "+
                    r.sources[0].courant);
});

T("chute DC : sans source, ou sans charge, le refus dit LEQUEL manque",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  let r=SIM_PCB.cuivreDC();
  if(!r.erreur||!/charge/.test(r.erreur+r.conseil))
    throw new Error("sans charge : "+r.erreur);
  SIM_PCB.dcOublier();
  dcBorne("charge",qb.x,qb.y);
  r=SIM_PCB.cuivreDC();
  if(!r.erreur||!/source/.test(r.erreur+r.conseil))
    throw new Error("sans source : "+r.erreur);
});

T("chute DC : plusieurs charges tirent, chacune son amperage",()=>{
  /* CE QUE CE CAS DEBLOQUE. Un rail nourrit plusieurs composants, et ce que
     chacun voit depend de ce que TIRENT LES AUTRES. La premiere version
     n'acceptait qu'un consommateur : il aurait fallu autant de calculs
     separes, dont aucun n'aurait ete juste. */
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  /* Une seconde charge, sur la pastille 2 de J2. */
  c.b.nets={1:"VDD",2:"VDD"};touch();
  const q2=padsWorld(c.b).find(q=>q.n===2);
  dcBorne("charge",q2.x,q2.y);
  const B=SIM_PCB.dcBornes();
  const chs=B.filter(b=>b.role==="charge");
  if(chs.length!==2)throw new Error("2 charges attendues, "+chs.length);
  SIM_PCB.dcValeur(B.indexOf(chs[0]),1.2);
  SIM_PCB.dcValeur(B.indexOf(chs[1]),0.3);
  const r=SIM_PCB.cuivreDC();
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.sources.length!==2)
    throw new Error("2 injections attendues, "+r.sources.length);
  /* Elles TIRENT : le courant est negatif, et la somme fait -1,5 A. */
  const tot=r.sources.reduce((x,o)=>x+o.courant,0);
  if(Math.abs(tot+1.5)>1e-9)throw new Error("total "+tot+" A au lieu de -1,5");
  for(const o of r.sources)
    if(!o.repere)throw new Error("une injection sans repere : le panneau ne "+
                                 "pourra pas dire laquelle");
});

T("chute DC : plusieurs sources sont acceptees",()=>{
  /* Deux regulateurs en parallele, ou un connecteur d'alimentation a deux
     broches : le solveur les tient toutes a leur tension et repartit le
     courant entre elles. */
  const c=dcCarte();
  c.a.nets={1:"VDD",2:"VDD"};touch();
  const qb=padsWorld(c.b)[0];
  const s1=padsWorld(c.a).find(q=>q.n===1), s2=padsWorld(c.a).find(q=>q.n===2);
  dcBorne("source",s1.x,s1.y);
  dcBorne("source",s2.x,s2.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC();
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.references.length!==2)
    throw new Error("2 sources attendues, "+r.references.length);
});

T("chute DC : recliquer la meme pastille corrige le tir, ne double pas",()=>{
  /* Cliquer deux fois la meme pastille est une correction de visee, pas une
     demande d'y injecter deux fois le courant -- ce qui doublerait le courant
     du net en silence. */
  const c=dcCarte();
  const qa=padsWorld(c.a)[0];
  dcBorne("source",qa.x,qa.y);
  SIM_PCB.dcValeur(0,2.5);
  dcBorne("source",qa.x,qa.y);
  const B=SIM_PCB.dcBornes();
  if(B.length!==1)throw new Error(B.length+" bornes pour une seule pastille");
  if(B[0].valeur!==2.5)
    throw new Error("l'amperage saisi a ete perdu : "+B[0].valeur);
});

T("chute DC : changer le role d'une pastille la remplace",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qa.x,qa.y);
  const B=SIM_PCB.dcBornes();
  if(B.length!==1)throw new Error(B.length+" bornes pour une seule pastille");
  if(B[0].role!=="charge")throw new Error("role non change : "+B[0].role);
});

T("chute DC : retirer une borne par son rang",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  SIM_PCB.dcOublier(0);
  const B=SIM_PCB.dcBornes();
  if(B.length!==1)throw new Error(B.length+" bornes apres retrait");
  if(B[0].role!=="charge")throw new Error("la mauvaise borne est partie");
  SIM_PCB.dcOublier();
  if(SIM_PCB.dcBornes().length)throw new Error("l'effacement n'a rien efface");
});

T("chute DC : une borne sans net est nommee dans le refus",()=>{
  const c=dcCarte();
  c.a.nets={};touch();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const r=SIM_PCB.cuivreDC();
  if(!r.erreur)throw new Error("une pastille sans net a ete acceptee");
  if(r.erreur.indexOf("J1.1")<0)
    throw new Error("le refus ne dit pas LAQUELLE : "+r.erreur);
});

T("chute DC : une droite fait un quadrilatere, un arc en fait plusieurs",()=>{
  dcCarte();
  const droite={l:0, net:"VDD", w:0.5, x1:0, y1:0, x2:10, y2:0};
  if(simDCPolysPiste(droite).length!==1)
    throw new Error("une droite ne doit faire qu'un quadrilatere");
  const arc={l:0, net:"VDD", w:0.5, x1:0, y1:0, x2:10, y2:0, ca:Math.PI/2};
  const n=simDCPolysPiste(arc).length;
  if(n<4)throw new Error("un quart de tour rendu en "+n+" morceaux : le "+
                         "contour serait un polygone, pas un arc");
});

T("chute DC : les bouts de piste sont allonges d'une demi-largeur",()=>{
  const q=simDCPolysPiste({l:0, net:"VDD", w:1, x1:0, y1:0, x2:10, y2:0})[0];
  const xs=q.map(p=>p[0]);
  if(Math.abs(Math.min.apply(null,xs)+0.5)>1e-9)
    throw new Error("le bout n'est pas allonge : x min = "+Math.min.apply(null,xs));
  const ys=q.map(p=>p[1]);
  if(Math.abs(Math.max.apply(null,ys)-0.5)>1e-9)
    throw new Error("largeur fausse : y max = "+Math.max.apply(null,ys));
});

/* --------------------------------------------------------------------------
   CE QUE LE PANNEAU ECRIT DU TABLEAU DES VIAS
   -------------------------------------------------------------------------- */
function dcVia(rep,a,b,i){
  return {repere:rep, couche_a:a, couche_b:b, x:0, y:0, net:"VDD",
          courant:i, chute:Math.abs(i)*1e-3, resistance:1e-3,
          puissance:i*i*1e-3, relie:true};
}

T("chute DC : sans via, le panneau dit que tout reste sur une couche",()=>{
  const h=simTableauVias({vias:[]});
  if(!/une seule couche/.test(h))throw new Error("silence sur l'absence de via");
});

T("chute DC : un via non relie est montre, et marque",()=>{
  const h=simTableauVias({vias:[{repere:"V9", couche_a:0, couche_b:3, x:0, y:0,
                                 net:"VDD", courant:0, chute:0, resistance:0,
                                 relie:false, motif:"aucun cuivre du net"}]});
  if(!/V9/.test(h))throw new Error("le via absent n'est pas montre");
  if(!/hors calcul/.test(h))
    throw new Error("rien ne dit qu'il est hors du calcul : on croirait qu'il "+
                    "porte zero ampere");
});

T("chute DC : des vias EN SERIE ne se comparent pas entre eux",()=>{
  /* LE DEFAUT QUE CE CAS GARDE. Le tube d'une pastille traversante est une
     CHAINE : trois liaisons entre couches voisines, qui portent toutes le
     meme courant l'une apres l'autre. La premiere version les sommait comme
     si elles etaient en parallele et annoncait « le plus charge porte 25 % »
     la ou un seul chemin portait la TOTALITE. Un chiffre rassurant, et faux. */
  const h=simTableauVias({vias:[dcVia("J1.1 1→2",0,1,2), dcVia("J1.1 2→3",1,2,2),
                                dcVia("J1.1 3→4",2,3,2)]});
  // la colonne « Tenue » porte son propre % : c'est la PART qu'on garde ici
  if(/en prend|parts égales/.test(h))
    throw new Error("une part est annoncee alors qu'aucun via n'est en "+
                    "parallele : "+h.replace(/<[^>]*>/g," "));
});

T("chute DC : des vias EN PARALLELE se comparent, et le chiffre est juste",()=>{
  /* Quatre vias entre les MEMES couches : la somme vaut le courant qui change
     de couche, et la part du plus charge se lit directement. */
  const h=simDesequilibreVias([dcVia("V1",0,3,0.5), dcVia("V2",0,3,0.2),
                               dcVia("V3",0,3,0.2), dcVia("V4",0,3,0.1)]);
  if(!/50,0 %/.test(h))
    throw new Error("part fausse : "+h.replace(/<[^>]*>/g," "));
  if(!/25,0 %/.test(h))
    throw new Error("la part a parts egales manque : "+h.replace(/<[^>]*>/g," "));
  if(!/couches 1 et 4/.test(h))
    throw new Error("le couple de couches n'est pas nomme : "+
                    h.replace(/<[^>]*>/g," "));
});

T("chute DC : la tenue d'un via, IPC-2221 sur son tube ou imposée, et le verdict",()=>{
  const ancien=Object.assign({},SIM.dcBudget);
  try{
    SIM.dcBudget.via=null; SIM.dcBudget.dt=10;
    // 0,3 mm percé, 25 µm de placage, +10 °C : 0,95 A à la main
    const t=simDCTenueVia({percage:0.3, placage:0.025});
    if(Math.abs(t-0.95)>0.01)throw new Error("tenue "+t+" au lieu de 0,95 A");
    const res={vias:[dcVia("V1",0,1,0.5), Object.assign(dcVia("V2",0,1,1.2),{percage:0.3,placage:0.025})],
               bornes:[], pire_par_net:{}};
    let m=simDCMesures(res);
    if(m.viasKO.length!==1||m.viasKO[0].repere!=="V2")
      throw new Error("V2 (1,2 A) seul doit dépasser : "+m.viasKO.map(v=>v.repere));
    if(!/Hors budget[^<]*1 via/.test(simVerdictDC(res)))throw new Error("le verdict ne nomme pas le via");
    if(!/au-delà de\s+leur tenue/.test(simTableauVias(res)))throw new Error("pas de résumé des vias en défaut");
    SIM.dcBudget.via=2;
    if(simDCMesures(res).viasKO.length)throw new Error("2 A imposés : aucun via ne dépasse");
    // la densité n'est jugée que si on la donne, et ne passe qu'en ambre
    res.pire_par_net={VDD:{densite:80, echauffement:0}};
    if(simDCMesures(res).densKO.length)throw new Error("densité jugée sans budget");
    SIM.dcBudget.densite=50;
    if(!/simVerdict limite/.test(simVerdictDC(res)))throw new Error("la densité doit mettre en ambre");
  }finally{ SIM.dcBudget=ancien; }
});

T("chute DC : un tableau trop long est coupe, et le dit",()=>{
  const vias=[];
  for(let k=0;k<SIM_DC_VIAS_MAX+7;k++)vias.push(dcVia("V"+k,0,3,1/(k+1)));
  const h=simTableauVias({vias:vias});
  if(!/7 via\(s\) de plus/.test(h))
    throw new Error("la coupe est silencieuse : on croirait avoir tout vu");
});

/* --------------------------------------------------------------------------
   LA FINESSE DE LA TRAME
   -------------------------------------------------------------------------- */
function dcQuad(x0,y0,x1,y1,couche){
  return {couche:(couche||0), net:"VDD", epaisseur:0.035,
          vertices:[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]};
}

T("trame : elle se deduit de la forme la plus ETROITE, pas de la plus grande",()=>{
  /* CE QUE LE REGLAGE COUTAIT. Une valeur d'usine de 0,2 mm donne DEUX
     carreaux dans une piste de 0,4 -- le mailleur refuse en dessous de
     quatre, et entre les deux la resistance sort de la position de deux
     points au lieu de la geometrie. La regle est donc : quatre carreaux dans
     la plus etroite, et c'est elle qui commande, pas le plan de 40 mm. */
  /* Un plan MODESTE : a huit carreaux dans 0,3 mm, un plan de 40 x 30
     demanderait 857 000 noeuds et le budget elargirait la trame -- ce qui est
     juste, et fait l'objet du cas « elle s'elargit plutot que de faire
     crouler le calcul ». Ici on eprouve la REGLE, pas le garde-fou. */
  const f=simDCFinesse([dcQuad(0,0,10,8),           // un plan modeste
                        dcQuad(0,0,8,0.3)]);        // une piste de 0,3 mm
  if(!f)throw new Error("aucune finesse rendue");
  if(Math.abs(f.mini-0.3)>1e-9)
    throw new Error("la forme la plus etroite vue : "+f.mini);
  if(Math.abs(f.pas-0.3/SIM_DC_CARREAUX_MINI)>1e-9)
    throw new Error("pas "+f.pas+" au lieu de "+(0.3/SIM_DC_CARREAUX_MINI));
  if(f.mini/f.pas<SIM_DC_CARREAUX_MINI-1e-9)
    throw new Error("moins de "+SIM_DC_CARREAUX_MINI+" carreaux dans la "+
                    "piste la plus fine");
});

T("trame : une piste oblique garde sa largeur, pas le petit cote de sa boite",()=>{
  /* Une piste de 0,2 x 20 mm a 45 degres tient dans une boite de 14 mm : prise
     pour sa largeur, elle donnait une trame plus large que la piste, coupee en
     morceaux (« cuivre flottant »). */
  for(const deg of [0,20,45,90]){
    const c=Math.cos(deg*Math.PI/180), s=Math.sin(deg*Math.PI/180);
    const g={couche:0, vertices:[[0,-0.1],[20,-0.1],[20,0.1],[0,0.1]].map(p=>[p[0]*c-p[1]*s, p[0]*s+p[1]*c])};
    const f=simDCFinesse([g]);
    if(Math.abs(f.mini-0.2)>1e-9)throw new Error(deg+" degres : largeur "+f.mini+" au lieu de 0,2");
  }
});

T("rendement : les lineaires courants a 1, leurs voisins a decoupage a 0,85",()=>{
  const eta=m=>simDCRendement({mpn:m});
  for(const m of ["L7805","L78M05","78L05","LM7912","ME6211C33","RT9013-33","AMS1117-3.3","MIC5205","HT7333","SPX3819",
                  "LP5907","LM2937","MCP1700","LT1763","ADP151","TPS7A4700","TLV70033","AP2112K","LDK120","NCP718"])
    if(eta(m)!==1)throw new Error(m+" est un regulateur lineaire");
  for(const m of ["TPS54331","TPS61085","TLV62569","LM2596","LM2678","MP1584","AP63203","MCP16331","RT8059","XL4015",
                  "LT1765","LTC7801","LTC7890","ADP1613","NCP3170"])
    if(eta(m)!==0.85)throw new Error(m+" est un regulateur a decoupage");
});

T("chute DC : une pastille etroite injecte sur sa vraie boite, pas sur un carre",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const cote=b=>[b[2]-b[0],b[3]-b[1]].map(v=>+v.toFixed(6)).join("x");
  const B=SIM_DCB.bornes[1];
  Object.assign(B,{w:0.3,h:1.5,shape:"rect",rot:0});
  const boite=()=>cote(SIM_PCB.cuivreDC.call({dcBornes:()=>SIM_DCB.bornes}).sources[0].boite);
  if(boite()!=="0.3x1.5")throw new Error("0,3 x 1,5 attendu, obtenu "+boite());
  B.rot=Math.PI/2;
  if(boite()!=="1.5x0.3")throw new Error("tournee d'un quart : "+boite());
  Object.assign(B,{w:1,h:1,shape:"circ",rot:0});
  if(boite()!=="1x1")throw new Error("un rond garde son carre : "+boite());
});

T("trame : un plan seul n'impose aucune finesse",()=>{
  /* Un plan de cinquante millimetres n'a pas besoin d'etre decoupe finement :
     s'il commandait, le calcul ramperait pour rien. */
  const plan=simDCFinesse([dcQuad(0,0,50,40)]);
  const avec=simDCFinesse([dcQuad(0,0,50,40), dcQuad(0,0,10,0.2)]);
  if(!(plan.pas>avec.pas*5))
    throw new Error("le plan devrait autoriser une trame bien plus large : "+
                    plan.pas+" contre "+avec.pas);
});

T("trame : une decoupe ne compte pas comme une forme etroite",()=>{
  /* Une decoupe RETIRE du cuivre : elle ne porte pas de courant, et sa
     largeur n'a donc rien a imposer. */
  const sans=simDCFinesse([dcQuad(0,0,40,30)]);
  const avecTrou=simDCFinesse([dcQuad(0,0,40,30),
                               Object.assign(dcQuad(5,5,6,5.05),{trou:true})]);
  if(Math.abs(sans.pas-avecTrou.pas)>1e-12)
    throw new Error("une decoupe a resserre la trame : "+avecTrou.pas+
                    " contre "+sans.pas);
  if(avecTrou.trous!==1)throw new Error("les decoupes ne sont pas comptees");
});

T("trame : elle s'elargit plutot que de faire crouler le calcul, et le DIT",()=>{
  /* Quatre carreaux dans une piste de 0,05 mm sur une carte de 100 x 100
     demanderaient des milliards de noeuds. On elargit -- et on previent, parce
     qu'a partir de la les retrecissements les plus fins ne sont plus decrits. */
  const f=simDCFinesse([dcQuad(0,0,100,100), dcQuad(0,0,50,0.05)]);
  const cellules=(100*100)/(f.pas*f.pas);
  if(cellules>SIM_DC_NOEUDS_CIBLE*1.05)
    throw new Error("la trame laisse "+Math.round(cellules)+" carreaux");
  if(!f.note)throw new Error("l'elargissement est silencieux : on croirait "+
                             "la piste fine decrite");
  if(!/n'y re/.test(f.note))throw new Error("la note ne dit pas ce qu'on perd");
});

T("trame : les couches multiplient le cout, et la finesse en tient compte",()=>{
  const une=simDCFinesse([dcQuad(0,0,100,100), dcQuad(0,0,50,0.05)]);
  const six=simDCFinesse([dcQuad(0,0,100,100), dcQuad(0,0,50,0.05),
                          dcQuad(0,0,100,100,1), dcQuad(0,0,100,100,2),
                          dcQuad(0,0,100,100,3), dcQuad(0,0,100,100,4),
                          dcQuad(0,0,100,100,5)]);
  if(!(six.pas>une.pas))
    throw new Error("six couches n'ont pas elargi la trame : "+six.pas+
                    " contre "+une.pas);
  if(six.couches!==6)throw new Error("couches comptees : "+six.couches);
});

T("trame : la GRILLE borne aussi, et c'est elle qui refusait le calcul",()=>{
  /* LE DEFAUT, ET IL RENDAIT LE CALCUL IMPOSSIBLE SANS RECOURS. `mailler()`
     refuse sur DEUX criteres et cette fonction n'en connaissait qu'un :

       · le nombre de NOEUDS, c'est-a-dire de carreaux DE CUIVRE (400 000) ;
       · la taille de la GRILLE, nx*ny*couches (1 600 000), sur la BOITE
         ENGLOBANTE de tout le cuivre envoye -- cuivre ou pas.

     Les deux quantites n'ont rien a voir sur une carte reelle. Un rail
     d'alimentation couvre une grande boite avec PEU de cuivre : une piste fine
     d'un bout a l'autre, deux plages. La forme la plus etroite fait 0,32 mm,
     donc le pas tombait a 0,04 ; l'aire de cuivre ne faisait que 45 mm2, donc
     le budget des noeuds passait haut la main -- 28 000 sur 250 000 -- et la
     page laissait partir le document. La grille, elle, faisait 875 x 1177 sur
     4 couches, soit 4,1 MILLIONS de carreaux, et le serveur repondait :

         « Trame trop fine : 875 x 1177 carreaux sur 4 couche(s). »

     Un refus que personne ne pouvait corriger en connaissance de cause,
     puisque le pas qui l'avait produit venait de l'outil. */
  const polys=[];
  for(const c of [0,1,2,3])
    polys.push(dcQuad(0,0,35,0.32,c));            // la piste fine, 4 couches
  polys.push(dcQuad(0,46,35,47));                 // une plage a l'autre bout
  const f=simDCFinesse(polys);
  /* CE QUE LA GRILLE COUTERAIT, compte comme `mailler` le compte. */
  const nx=Math.ceil(35/f.pas)+1, ny=Math.ceil(47/f.pas)+1;
  if(nx*ny*f.couches>SIM_DC_CARREAUX_MAX)
    throw new Error("la grille compte "+(nx*ny*f.couches)+" carreaux : le "+
                    "solveur refuserait, exactement comme avant");
  /* ET LE BUDGET DES NOEUDS RESTE TENU : on n'a pas echange un refus contre
     l'autre. */
  const cellules=(35*0.32*4+35*1)/(f.pas*f.pas);   // l'aire de cuivre
  if(cellules>SIM_DC_NOEUDS_CIBLE*1.05)
    throw new Error("la trame laisse "+Math.round(cellules)+" noeuds");
  /* LA NOTE DIT LAQUELLE DES DEUX A BORNE, et c'est ce qui la rend
     actionnable : sur une grande carte peu remplie la reponse est de
     restreindre la portee, sur un plan dense de decouper le calcul. Deux
     causes, deux gestes. */
  if(!f.note)throw new Error("l'elargissement est silencieux");
  if(!/bo[iî]te englobante/.test(f.note))
    throw new Error("la note n'accuse pas la grille : "+f.note);
  if(!/35,0 × 47,0 mm/.test(f.note))
    throw new Error("la note ne donne pas la boite : "+f.note);
  /* ET LE CAS INVERSE : un plan dense, ou c'est le nombre de NOEUDS qui borne.
     La note ne doit pas accuser la grille -- une cause fausse envoie corriger
     ce qui n'est pas en cause. */
  const dense=simDCFinesse([dcQuad(0,0,100,100), dcQuad(0,0,50,0.05)]);
  if(!(dense.parNoeuds>dense.parGrille))
    throw new Error("sur un plan plein, ce sont les noeuds qui doivent borner");
  if(/bo[iî]te englobante/.test(dense.note))
    throw new Error("un plan dense est mis sur le dos de la grille : "+
                    dense.note);
  if(!/plus de n/.test(dense.note))
    throw new Error("la note n'accuse pas les noeuds : "+dense.note);
});

T("trame : rien a mailler rend null, pas une valeur inventee",()=>{
  if(simDCFinesse([])!==null)throw new Error("une finesse sans cuivre");
  if(simDCFinesse(null)!==null)throw new Error("une finesse sans polygones");
  if(simDCFinesse([{couche:0,net:"V",vertices:[[0,0],[1,1]]}])!==null)
    throw new Error("une forme a deux sommets a ete maillee");
});

T("trame : le panneau dit ce qu'il a pris, et pourquoi cette finesse",()=>{
  /* On ne peut pas verifier un chiffre dont on ignore l'assiette. Le panneau
     doit donc dire combien de formes, sur combien de couches, et d'ou vient
     la trame -- « 0,075 parce que ta piste la plus fine fait 0,3 » se
     discute, « trame 0,2 » ne se discute pas. */
  const garde=SIM.dcFinesse;
  try{
    SIM.dcFinesse={pas:0.075, mini:0.3, couches:3, formes:128, trous:2,
                   choisi:0.075, impose:false, note:""};
    const h=simDCCuivrePris({pas:0.075, n_noeuds:12000, n_aretes:23000,
                             n_vias:7});
    if(!/128 forme/.test(h))throw new Error("le nombre de formes manque");
    if(!/3 couche/.test(h))throw new Error("le nombre de couches manque");
    if(!/plans compris/.test(h))
      throw new Error("rien ne dit que les plans sont dedans");
    if(!/2 d..?coupe/.test(h))throw new Error("les decoupes ne sont pas dites");
    if(!/0,300 mm/.test(h))
      throw new Error("la forme la plus etroite n'est pas nommee : "+h);
    SIM.dcFinesse.impose=true;
    if(!/impos/.test(simDCCuivrePris({pas:0.5,n_noeuds:1,n_aretes:1,n_vias:0})))
      throw new Error("une trame saisie a la main doit se distinguer");
  }finally{SIM.dcFinesse=garde;}
});

T("panneau : toute analyse du registre REND une chaine",()=>{
  /* LE CONTRAT DU REGISTRE, et ce qu'il en coutait de ne pas le verifier.

     `simRendre` fait `box.innerHTML = a.rendre()`. Une analyse qui ecrit dans
     un <div> a elle et ne rend RIEN pose donc `undefined` dans la zone de
     sortie -- et le mot s'affiche, en toutes lettres, sous le panneau. C'est
     arrive a « Chute DC », et aucun essai ne l'a vu : ils appelaient
     `rendre()` directement, ou la valeur de retour ne gene personne.

     On eprouve donc le CONTRAT, pas l'affichage : chaque analyse, dans chacun
     de ses etats, doit rendre une chaine. */
  const etats=[
    ()=>{SIM.res=null;SIM.err="";SIM.occupe=false;
         SIM.resDC=null;SIM.erreurDC="";SIM.occupeDC=false;},
    ()=>{SIM.err="un refus";SIM.erreurDC="un refus";},
    ()=>{SIM.err="";SIM.erreurDC="";SIM.occupe=true;SIM.occupeDC=true;}
  ];
  const garde={res:SIM.res,err:SIM.err,occupe:SIM.occupe,
               resDC:SIM.resDC,erreurDC:SIM.erreurDC,occupeDC:SIM.occupeDC};
  try{
    for(const cle of Object.keys(SIM_ANALYSES)){
      const a=SIM_ANALYSES[cle];
      if(!a.rendre)continue;
      for(let k=0;k<etats.length;k++){
        etats[k]();
        const sortie=a.rendre();
        if(typeof sortie!=="string")
          throw new Error("l'analyse « "+cle+" » rend "+
                          (sortie===undefined?"undefined":typeof sortie)+
                          " dans l'etat "+k+" : « undefined » s'afficherait "+
                          "sous le panneau");
      }
    }
  }finally{Object.assign(SIM,garde);}
});

T("panneau : la chute DC n'ecrit plus dans un div a elle",()=>{
  /* Le corps du panneau ne doit plus porter de zone de resultat : la sortie
     est celle du registre, une seule pour toutes les analyses. En laisser une
     seconde ferait deux endroits ou lire la meme chose, qui divergeraient. */
  if(simCorpsDC().indexOf('id="simDCResultat"')>=0)
    throw new Error("le corps porte encore sa propre zone de resultat");
  const src=simRendreDC.toString();
  if(/\bsimDCResultat\b/.test(src))
    throw new Error("simRendreDC ecrit encore dans son div");
});

T("chute DC : tout ce que le panneau cable existe dans son HTML",()=>{
  /* LE DEFAUT QUE CE CAS GARDE, et il est de ceux qui ne se voient jamais en
     relisant : `simBrancherDC` accroche ses gestionnaires par identifiant. Un
     champ renomme dans `simCorpsDC` et pas dans `simBrancherDC` ne produit ni
     erreur ni message -- juste un bouton qui ne fait rien. On verifie donc que
     CHAQUE identifiant cherche par le cablage est bel et bien pose par le
     corps du panneau.

     Le controle est statique : il lit le texte des deux fonctions. C'est
     grossier, et c'est ce qui le rend possible sans navigateur. */
  const corps=simCorpsDC();
  /* `simDCLancer` EN FAIT PARTIE, et c'est ce qui manquait. Elle lisait encore
     `simDCI` et `simDCU`, deux champs disparus du panneau le jour ou les
     bornes sont devenues une liste. `parseFloat(undefined)` rend NaN, donc le
     bouton « Calculer » refusait TOUJOURS -- et rien ne l'a vu, parce que ce
     controle ne lisait que le cablage et l'affichage, jamais le lancement. */
  const src=[simBrancherDC,simRendreDC,simDCLancer,simRendreBornes]
              .map(f=>f.toString()).join("\n");
  const cherches=new Set();
  const re=/simEl\("([A-Za-z0-9_]+)"\)/g;
  let m;
  while((m=re.exec(src)))cherches.add(m[1]);
  if(cherches.size<5)
    throw new Error("le controle ne trouve presque rien a verifier ("+
                    cherches.size+" identifiant(s)) : il ne mesure plus rien");
  const manquants=[...cherches].filter(id=>corps.indexOf('id="'+id+'"')<0);
  if(manquants.length)
    throw new Error("cable mais jamais pose dans le panneau : "+
                    manquants.join(", "));
});

T("chute DC : une borne neuve arrive avec une valeur utilisable",()=>{
  /* Un champ vide au premier calcul, c'est un refus au premier clic. Une
     source neuve porte donc 3,3 V et une charge un ampere -- de quoi calculer
     tout de suite, quitte a corriger ensuite. */
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const B=SIM_PCB.dcBornes();
  if(B[0].valeur!==3.3)throw new Error("source a "+B[0].valeur+" V");
  if(B[1].valeur!==1)throw new Error("charge a "+B[1].valeur+" A");
  if(simBrancherDC.toString().indexOf("simDCPas")<0)
    throw new Error("la trame ne recoit pas de valeur d'usine");
});

/* --------------------------------------------------------------------------
   LES UNITES DES BORNES
   --------------------------------------------------------------------------
   « 0,00025 A » NE S'ECRIT PAS ET NE SE RELIT PAS. Les deux champs etaient en
   volts et en amperes, fermes : un consommateur en veille tire 250 µA, et il
   fallait taper 0,00025 puis compter les zeros a l'ecran. C'est la faute qui
   ne se voit pas -- ni refus, ni champ vide, seulement un facteur dix.

   CE QUE CES CAS TIENNENT : la valeur STOCKEE reste en volts et en amperes
   (c'est ce que `cuivreDC()` met dans le document, et le solveur ne connait
   que le SI), et changer d'unite CONVERTIT ce qui est ecrit sans toucher a la
   grandeur physique -- la meme regle que les unites de frequence du panneau.
   Deux regles opposees dans le meme panneau feraient de chaque changement
   d'unite un pari.
   -------------------------------------------------------------------------- */
T("bornes DC : une source se regle en V ou en mV, une charge en A, mA ou µA",()=>{
  if(SIM_DC_UNITES_V.map(u=>u.cle).join()!=="V,mV")
    throw new Error("unites d'une source : "+SIM_DC_UNITES_V.map(u=>u.cle));
  if(SIM_DC_UNITES_A.map(u=>u.cle).join()!=="A,mA,µA")
    throw new Error("unites d'une charge : "+SIM_DC_UNITES_A.map(u=>u.cle));
  /* LA LISTE SUIT LE ROLE : proposer des ampheres a une alimentation serait
     proposer de se tromper. */
  if(simDCUnites({role:"source"})!==SIM_DC_UNITES_V)
    throw new Error("une source recoit les unites d'une charge");
  if(simDCUnites({role:"charge"})!==SIM_DC_UNITES_A)
    throw new Error("une charge recoit les unites d'une source");
  /* SANS UNITE POSEE, on retombe sur le SI -- jamais sur un prefixe : une
     borne d'avant ce changement porte des volts, et la relire en millivolts
     diviserait sa tension par mille en silence. */
  if(simDCUnite({role:"source"}).f!==1)throw new Error("repli d'une source");
  if(simDCUnite({role:"charge"}).f!==1)throw new Error("repli d'une charge");
  if(simDCUnite({role:"charge",unite:"nA"}).f!==1)
    throw new Error("une unite inconnue n'est pas ecartee");
  if(simDCUnite({role:"charge",unite:"µA"}).f!==1e-6)
    throw new Error("µA mal converti");
});

T("bornes DC : la valeur stockee reste en SI, seule son ecriture change",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  const B=SIM_PCB.dcBornes();
  B[1].valeur=0.00025;                  // 250 µA, tapes en amperes
  B[1].unite="µA";
  simRendreBornes();
  const ch=simEl("simDCV1");
  if(!ch)throw new Error("le champ de la charge n'est pas pose");
  /* CE QUI EST ECRIT est en µA ; ce qui est GARDE est en amperes. */
  if(ch.value.replace(",",".")!=="250")
    throw new Error("le champ affiche « "+ch.value+" » au lieu de 250");
  if(B[1].valeur!==0.00025)
    throw new Error("la valeur stockee a bouge : "+B[1].valeur);
  /* Et une saisie repart en amperes : 500 µA -> 0,0005 A. */
  ch.value="500";
  ch.onchange();
  if(Math.abs(SIM_PCB.dcBornes()[1].valeur-5e-4)>1e-12)
    throw new Error("la saisie n'est pas convertie : "+
                    SIM_PCB.dcBornes()[1].valeur);
  /* LA LISTE PORTE L'UNITE COURANTE, sinon on ne sait pas ce qu'on lit. */
  const su=simEl("simDCU1");
  if(!su)throw new Error("la liste d'unites n'est pas posee");
  if(su.value!=="µA")throw new Error("la liste affiche "+su.value);
});

T("bornes DC : l'unite survit a un re-clic sur la meme pastille",()=>{
  /* RECLIQUER LA MEME PASTILLE CORRIGE LE TIR : on remplace la borne, et on
     garde ce que l'utilisateur avait pose dessus. L'unite oubliee la, un
     « 500 mA » corrige d'un clic redevenait « 0,5 A » affiche en amperes --
     un champ qui change tout seul. */
  const c=dcCarte();
  const qb=padsWorld(c.b)[0];
  dcBorne("charge",qb.x,qb.y);
  const B=SIM_PCB.dcBornes();
  B[0].valeur=0.5; B[0].unite="mA";
  dcBorne("charge",qb.x,qb.y);          // le meme clic, une seconde fois
  const C=SIM_PCB.dcBornes();
  if(C.length!==1)throw new Error(C.length+" bornes apres un re-clic");
  if(C[0].valeur!==0.5)throw new Error("la valeur est perdue : "+C[0].valeur);
  if(C[0].unite!=="mA")throw new Error("l'unite est perdue : "+C[0].unite);
});

/* --------------------------------------------------------------------------
   RENOMMER UNE BORNE
   --------------------------------------------------------------------------
   « pastille 32.1 ; 72.34 » est ce que le fichier sait dire, pas ce que la
   carte veut dire. Sur cinq bornes, deux couples de coordonnees ne se
   distinguent plus a l'oeil -- et le tableau du resultat les reprend telles
   quelles, si bien que « la charge la plus mal servie » s'appelait
   « pastille 32.1 ; 72.34 » au lieu de « U7 VDD ».
   -------------------------------------------------------------------------- */
T("bornes DC : le nom se renomme, et il voyage jusqu'au document",()=>{
  const c=dcCarte();
  const qa=padsWorld(c.a)[0], qb=padsWorld(c.b)[0];
  dcBorne("source",qa.x,qa.y);
  dcBorne("charge",qb.x,qb.y);
  simRendreBornes();
  const nm=simEl("simDCNom1");
  if(!nm)throw new Error("le champ du nom n'est pas pose");
  const auto=SIM_PCB.dcBornes()[1].nom;
  if(nm.value!==auto)throw new Error("le champ n'affiche pas le nom courant");
  nm.value="U7 VDD"; nm.onchange();
  const B=SIM_PCB.dcBornes();
  if(B[1].nom!=="U7 VDD")throw new Error("le nom n'est pas retenu : "+B[1].nom);
  /* IL VOYAGE JUSQU'AU DOCUMENT, sous `repere` : c'est ce qui le fait
     apparaitre dans le tableau du resultat et dans l'export. Un nom qui
     s'arrete au panneau ne sert a rien. */
  const r=SIM_PCB.cuivreDC();
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(!r.sources.some(s=>s.repere==="U7 VDD"))
    throw new Error("le nom ne part pas dans le document : "+
                    JSON.stringify(r.sources.map(s=>s.repere)));
  /* VIDE, ON RETOMBE SUR LE NOM QUE LA CARTE PROPOSE : c'est la sortie de
     secours d'un nom rate, et sans elle un champ efface laisserait une borne
     sans identite. */
  nm.value="   "; nm.onchange();
  if(SIM_PCB.dcBornes()[1].renomme)
    throw new Error("un champ vide compte encore comme un nom");
});

T("bornes DC : recliquer une borne RENOMMEE ne la double pas",()=>{
  /* L'IDENTITE D'UNE BORNE EST SA POSITION, PAS SON NOM. Elle se comparait par
     `nom`, ce qui marchait tant que le nom etait fabrique a partir de la
     pastille ; depuis qu'il se renomme, recliquer une pastille renommee posait
     une SECONDE borne au meme endroit -- donc deux injections au meme point,
     donc deux fois le courant, sans un mot. */
  const c=dcCarte();
  const qb=padsWorld(c.b)[0];
  dcBorne("charge",qb.x,qb.y);
  const B=SIM_PCB.dcBornes();
  B[0].nom="U7 VDD"; B[0].renomme=true; B[0].valeur=2.5; B[0].unite="mA";
  dcBorne("charge",qb.x,qb.y);            // le meme clic, une seconde fois
  const C=SIM_PCB.dcBornes();
  if(C.length!==1)
    throw new Error(C.length+" bornes apres un re-clic : le courant compterait "+
                    "deux fois");
  if(C[0].nom!=="U7 VDD")throw new Error("le nom est perdu : "+C[0].nom);
  if(C[0].valeur!==2.5)throw new Error("la valeur est perdue");
  if(C[0].unite!=="mA")throw new Error("l'unite est perdue");
});

/* --------------------------------------------------------------------------
   LA PROGRESSION
   --------------------------------------------------------------------------
   CE QU'IL Y AVAIT : « Le solveur travaille... », une fois, et plus rien. Sur
   un calcul de dix secondes la page est identique a la seconde 1 et a la
   seconde 30 : rien ne distingue un solveur qui avance d'un solveur bloque.
   -------------------------------------------------------------------------- */
T("progression : indeterminee par defaut, DETERMINEE quand elle sait compter",()=>{
  const garde=[SIM.depuis,SIM.taille];
  try{
    SIM.depuis=Date.now()-4200;
    SIM.taille="";
    /* SANS COMPTE CONNU : une bande qui glisse, et surtout AUCUN
       pourcentage -- le solveur ne rend rien avant d'avoir fini, et une barre
       qui monterait en devinant serait un mensonge qu'on croit. */
    const ind=simProgres("des etapes");
    if(!/simProgInd/.test(ind))
      throw new Error("la barre pretend mesurer ce qu'elle ne sait pas : "+ind);
    if(!/4 s/.test(ind))
      throw new Error("le temps ecoule n'est pas affiche : "+ind);
    if(!/terminal/.test(ind))
      throw new Error("le panneau ne renvoie pas au terminal : "+ind);
    /* AVEC DES LOTS, la progression est REELLE : chaque lot est un
       aller-retour, et on sait combien il en reste. */
    const det=simProgres("des etapes",2,6);
    if(/simProgInd/.test(det))
      throw new Error("une progression connue reste indeterminee");
    if(!/lot 3 sur 6/.test(det))throw new Error("le compte manque : "+det);
    if(!/width:33/.test(det))throw new Error("la barre ne suit pas : "+det);
  }finally{[SIM.depuis,SIM.taille]=garde;}
});

T("progression : la duree s'ecrit en minutes passe la minute",()=>{
  /* « 214 s » se compte, « 3 min 34 s » se lit -- et c'est justement quand
     c'est long qu'on regarde ce chiffre. */
  if(simDuree(4200)!=="4 s")throw new Error(simDuree(4200));
  if(simDuree(59400)!=="59 s")throw new Error(simDuree(59400));
  if(simDuree(214000)!=="3 min 34 s")throw new Error(simDuree(214000));
  if(simDuree(0)!=="0 s")throw new Error(simDuree(0));
});

T("progression : les CINQ analyses la montrent, pas seulement une",()=>{
  /* Le defaut n'etait pas propre a PI : les cinq etats « occupe » etaient cinq
     phrases figees. Un compteur dans un seul onglet aurait laisse les quatre
     autres identiques a la seconde 1 et a la seconde 30. */
  const g=[SIM.occupe,SIM.occupeDC,SIM.res,SIM.resDC,SIM.err,SIM.depuis,
           SIM_XT.occupe,SIM_XT.res];
  try{
    SIM.depuis=Date.now()-2000;
    SIM.res=null; SIM.resDC=null; SIM.err="";
    SIM.occupe=true; SIM.occupeDC=true; SIM_XT.occupe=true;
    for(const [nom,fn] of [["impedance",simRendreImpedance],
                           ["diff",simRendreDiff],
                           ["retour",simRendreRetour],
                           ["crosstalk",simRendreCrosstalk],
                           ["dc",simRendreDC]]){
      const h=fn();
      if(!/simProgBar/.test(h))
        throw new Error(nom+" n'a pas de barre de progression");
      if(!/2 s/.test(h))
        throw new Error(nom+" n'affiche pas le temps ecoule");
    }
  }finally{[SIM.occupe,SIM.occupeDC,SIM.res,SIM.resDC,SIM.err,SIM.depuis,
            SIM_XT.occupe,SIM_XT.res]=g;}
});

/* --------------------------------------------------------------------------
   UN PERCAGE SUPPOSE EST MARQUE
   --------------------------------------------------------------------------
   R va comme 1/A : un diametre devine a cinquante pour cent pres se paie
   DOUBLE sur l'ohm. Sans marque, « 0,076 mOhm » deduit d'une pastille et
   « 0,295 mOhm » lu dans le fichier se lisaient avec le meme aplomb.
   -------------------------------------------------------------------------- */
T("vias DC : un percage suppose est marque, dans le tableau et sous la sonde",()=>{
  const res={vias:[
    {x:1,y:1,couche_a:0,couche_b:1,net:"V",repere:"T1",percage:0.3,
     resistance:2.95e-4,courant:0.5,chute:1.5e-4,relie:true},
    {x:2,y:2,couche_a:0,couche_b:1,net:"V",repere:"T2",percage:1.1,
     resistance:7.6e-5,courant:0.5,chute:3.8e-5,relie:true,
     percage_suppose:true}
  ]};
  const h=simTableauVias(res);
  const lignes=h.split("<tr>");
  const l1=lignes.find(t=>/T1</.test(t)||/T1 /.test(t))||"";
  const l2=lignes.find(t=>/T2/.test(t))||"";
  if(/simFaible/.test(l1))
    throw new Error("un percage LU est marque suppose : "+l1);
  if(!/simFaible/.test(l2))
    throw new Error("un percage SUPPOSE n'est pas marque : "+l2);
  if(!/SUPPOS/.test(l2))
    throw new Error("la ligne ne dit pas pourquoi elle est marquee : "+l2);
  /* ET SOUS LA SONDE : c'est le seul endroit ou l'on regarde UN via, donc
     celui ou il faut savoir si son ohm repose sur une cote. */
  if(/suppos/.test(simDCTexteVia(res.vias[0])))
    throw new Error("la sonde marque un percage lu");
  if(!/suppos/.test(simDCTexteVia(res.vias[1])))
    throw new Error("la sonde ne marque pas un percage suppose");
});

/* --------------------------------------------------------------------------
   EXPORTER LE RESULTAT PI
   -------------------------------------------------------------------------- */
T("export DC : le .csv porte les REGLAGES avec les chiffres",()=>{
  /* Un tableau de chiffres sans son lambda, son ambiante et sa trame ne se
     verifie pas six mois plus tard : le .csv se detache de la page ou il a ete
     produit. */
  const garde=[SIM.resDC,SIM.dcNotes,SIM.dcAmbiante];
  try{
    SIM.resDC=dcResFiche();
    SIM.resDC.vias=[{x:30,y:20,couche_a:0,couche_b:1,net:"VDD",repere:"T1",
                     percage:0.3,resistance:2.95e-4,courant:0.52,
                     chute:1.5e-4,relie:true}];
    SIM.dcNotes=["3 trou(s) pris pour TRAVERSANTS"];
    SIM.dcAmbiante=25;
    /* ON LIT LA FONCTION PURE, pas le telechargement : `simDCCsvTexte` rend le
       texte, `simDCExportCsv` ne fait que l'envoyer au navigateur. Un export
       qu'on ne peut controler qu'en cliquant n'est pas controle. */
    const t=simDCCsvTexte();
    if(!t)throw new Error("aucun texte produit");
    const nom=simDCNomFichier("-dc.csv");
    if(!/\.csv$/.test(nom))throw new Error("nom : "+nom);
    if(!/VDD/.test(nom))
      throw new Error("le net n'est pas dans le nom : "+nom);
    for(const attendu of [/lambda strat/, /ambiante \(°C\);25,0/,
                          /budget de chute/, /trame \(mm\)/,
                          /Bornes/, /Nets/, /Pire point/, /Vias/,
                          /R[ée]serves/, /TRAVERSANTS/, /U5\.1/, /T1/])
      if(!attendu.test(t))throw new Error(attendu+" manque du .csv");
    /* LE SEPARATEUR EST LE POINT-VIRGULE, parce que les nombres portent la
       VIRGULE decimale : la virgule comme separateur couperait chaque nombre
       en deux colonnes dans un tableur francais. */
    if(!/;/.test(t))throw new Error("pas de separateur");
    if(!/6,06/.test(t))throw new Error("les nombres ne sont pas en virgule");
    /* ET L'ABSOLU SUIT L'AMBIANTE POSEE : 25 + 6,06 = 31,1. */
    if(!/31,06/.test(t))throw new Error("l'absolu ne suit pas l'ambiante");
    /* RIEN A EXPORTER NE PRODUIT RIEN : un fichier vide se telechargerait
       quand meme et s'ouvrirait sur une page blanche. */
    SIM.resDC=null;
    if(simDCCsvTexte()!=="")throw new Error("un .csv sans resultat");
  }finally{[SIM.resDC,SIM.dcNotes,SIM.dcAmbiante]=garde;}
});

T("export DC : le .json porte le probleme ET le resultat",()=>{
  /* C'est ce qu'on garde avant de changer une piste, pour savoir ensuite ce
     que le changement a coute -- et ce qu'on joint a un rapport de bug, parce
     qu'il suffit a rejouer le calcul sans la carte. */
  const garde=[SIM.resDC,SIM.dcNotes];
  try{
    SIM.resDC=dcResFiche();
    const txt=simDCJsonTexte();
    if(!txt)throw new Error("aucun texte produit");
    const d=JSON.parse(txt);
    if(d.format!=="cao-sim-dc-export-1")throw new Error("format : "+d.format);
    for(const cle of ["reglages","bornes","resultat"])
      if(!(cle in d))throw new Error(cle+" manque du .json");
    if(d.reglages.ambiante!==SIM.dcAmbiante)
      throw new Error("l'ambiante n'est pas dans les reglages");
    if(!d.resultat.pire_par_net||!d.resultat.vias)
      throw new Error("le resultat est incomplet");
    /* LE POTENTIEL PAR NOEUD N'Y EST PAS, et c'est delibere : soixante mille
       nombres pesent plus que tout le reste du fichier et ne se lisent pas. */
    if("potentiel" in d.resultat)
      throw new Error("le potentiel par noeud alourdit le fichier pour rien");
    if(!/\.json$/.test(simDCNomFichier("-dc.json")))
      throw new Error("nom : "+simDCNomFichier("-dc.json"));
    SIM.resDC=null;
    if(simDCJsonTexte()!=="")throw new Error("un .json sans resultat");
  }finally{[SIM.resDC,SIM.dcNotes]=garde;}
});

T("export DC : les deux boutons sont dans le panneau et branches",()=>{
  const corps=simCorpsDC();
  for(const id of ["simDCCsv","simDCJson"])
    if(corps.indexOf('id="'+id+'"')<0)
      throw new Error(id+" n'est pas dans le panneau");
  /* ET ILS SONT SUR LA RANGEE QUI RESTE quand les reglages se replient : on
     exporte le resultat qu'on regarde, sans avoir a deplier. */
  const bloc=corps.split('class="pnl-bar simBarFixe"')[1]||"";
  if(bloc.indexOf('id="simDCCsv"')<0)
    throw new Error("l'export se replie avec les reglages");
});

T("panneau : tout champ de saisie porte le style du panneau, pas celui du navigateur",()=>{
  /* CE QUE CE CAS FERME. La feuille de style nommait les SEPT champs de
     l'onglet Impedance un par un. Tous ceux ajoutes depuis -- Crosstalk,
     Chute DC -- sortent de la MEME fonction (`simChamp`) sans etre dans
     aucune liste : ils tombaient sur le style par defaut du navigateur, donc
     police sans empattement au lieu de la monospace du panneau, et largeur
     elastique, donc un champ qui mange toute la rangee. Le panneau PI avait
     l'air d'un autre outil que le panneau SI -- ce qui etait exact.

     La classe vient de `simChamp`, seul endroit ou ces champs naissent. */
  if(simChamp("x","t").indexOf('class="simChamp"')<0)
    throw new Error("simChamp ne pose pas sa classe : "+simChamp("x","t"));
  if(simChamp("x","t",true).indexOf('class="simChamp large"')<0)
    throw new Error("le drapeau `large` est perdu : "+simChamp("x","t",true));
  /* ET AUCUN CHAMP ECRIT A LA MAIN : un `<input>` pose ailleurs echapperait a
     la classe, et c'est exactement ce qui etait arrive a la liste des bornes.
     On lit le corps de chaque fonction qui ecrit du HTML de panneau. */
  for(const f of [simCorpsDC,simCorpsImpedance,simCorpsDiff,simCorpsCrosstalk,
                  simCorpsRetour,simRendreBornes]){
    const src=f.toString();
    /* AU MOINS UN ATTRIBUT : `<input>` nu n'est jamais ecrit par ce code, et
       le chercher ferait mordre le regard sur les COMMENTAIRES qui parlent de
       la balise. Les cases a cocher sont ecartees : elles n'ont ni police ni
       largeur a partager avec un champ de nombre. */
    const re=/<input\s+(?![^>]*type="checkbox")[^>]*>/g;
    let m;
    while((m=re.exec(src)))
      throw new Error(f.name+" ecrit un <input> a la main au lieu de passer "+
                      "par simChamp : "+m[0].slice(0,60));
  }
});

T("voile : il se coupe, et il n'a pas la meme valeur d'usine des deux cotes",()=>{
  /* CE QUE CE CAS FERME, ET C'ETAIT UNE IMPASSE. Le voile s'allumait des
     qu'une carte de chaleur existait, SANS INTERRUPTEUR : sur l'onglet Chute
     DC toute la carte passait au sombre, et le seul moyen de retrouver des
     couleurs normales etait de CHANGER D'ONGLET. Un affichage dont on ne peut
     pas sortir n'est pas un affichage.

     ET LES DEUX CARTES NE COUVRENT PAS LA MEME SURFACE : celle des impedances
     peint TOUT le cuivre selectionne -- ce qui reste dessous est etranger, et
     l'estomper est ce qu'on veut. Celle de la chute ne peint qu'UN net sur UNE
     couche, et le voile y efface le contexte qui sert a lire le resultat. */
  const garde=[SIM.voile.z,SIM.voile.dc,SIM.resDC,SIM.dcImages,SIM.ouvert,
               SIM.analyse];
  try{
    /* LES VALEURS D'USINE : allume en impedance, eteint en chute DC. */
    if(SIM.voile.z!==true)throw new Error("le voile de SI n'est pas d'usine");
    if(SIM.voile.dc!==false)
      throw new Error("le voile de PI est allume d'office : c'est le defaut "+
                      "qu'on corrige");
    /* SOUS L'ONGLET DC AVEC UN RESULTAT : la carte est active, donc le voile
       ne depend plus que de la case. */
    dcSondeArmer("echauffement");
    if(!simDCActif())throw new Error("la carte DC n'est pas active");
    if(simVoileActif())throw new Error("le voile s'allume tout seul sous PI");
    SIM.voile.dc=true;
    if(!simVoileActif())throw new Error("la case ne rallume pas le voile");
    SIM.voile.dc=false;
    if(simVoileActif())throw new Error("la case ne l'eteint pas");
    /* ET LA CASE EST DANS LE PANNEAU, branchee : un drapeau sans controle est
       exactement le defaut d'avant, deplace d'un cran. */
    if(simCorpsDC().indexOf('id="simDCVoile"')<0)
      throw new Error("la case du voile n'est pas dans le panneau PI");
    if(simCorpsImpedance().indexOf('id="simVoile"')<0)
      throw new Error("la case du voile n'est pas dans le panneau SI");
    for(const [id,cle] of [["simDCVoile","dc"],["simVoile","z"]]){
      SIM.voile[cle]=false;
      simBrancherVoile(id,cle);
      const e=simEl(id);
      if(!e)throw new Error(id+" absent du DOM");
      if(e.checked)throw new Error(id+" coche alors que le drapeau est faux");
      e.checked=true; e.onchange();
      if(SIM.voile[cle]!==true)
        throw new Error(id+" ne pose pas son drapeau");
    }
  }finally{[SIM.voile.z,SIM.voile.dc,SIM.resDC,SIM.dcImages,SIM.ouvert,
            SIM.analyse]=garde;}
});

T("chute DC : un rail qui plonge et remonte envoie TOUS ses vias",()=>{
  /* LA TOPOLOGIE REELLE D'UN RAIL, et la question qu'elle pose : « est-ce que
     le changement de couche et les vias sont pris en compte ? ». Un plan en
     couche 1, trois vias qui plongent, un plan en couche 3, trois vias qui
     remontent, et le composant en couche 1. Le solveur a son propre etalon
     pour le CALCUL (rust/dc_solver/tests/banc_dc.rs, la loi des noeuds a chaque etage
     a 0,00 %) ; ce qui se joue ici est ce que la PAGE lui envoie.

     DEUX ILOTS EN COUCHE 1 ET NON UN PLAN CONTINU : c'est ce qui force le
     courant a la verticale, et c'est la topologie decrite. */
  carte4c();
  S.fps=[]; S.cuts=[]; SIM_PCB.dcOublier();
  S.board={x:0,y:0,w:60,h:30,pts:null}; boardChanged();
  /* Deux plages en couche 0, un plan en couche 2, et six vias. */
  S.zones.length=0; S.tracks.length=0; S.vias.length=0;
  S.zones.push({id:S.nextId++, l:0, net:"VDD",
                pts:[{x:0,y:0},{x:12,y:0},{x:12,y:30},{x:0,y:30}]});
  S.zones.push({id:S.nextId++, l:0, net:"VDD",
                pts:[{x:46,y:0},{x:60,y:0},{x:60,y:30},{x:46,y:30}]});
  S.zones.push({id:S.nextId++, l:2, net:"VDD",
                pts:[{x:0,y:0},{x:60,y:0},{x:60,y:30},{x:0,y:30}]});
  for(let i=0;i<3;i++)
    S.vias.push({id:S.nextId++, x:5, y:8+5*i, a:0, b:2, d:0.6, drill:0.3,
                 net:"VDD"});
  for(let i=0;i<3;i++)
    S.vias.push({id:S.nextId++, x:52, y:8+5*i, a:0, b:2, d:0.6, drill:0.3,
                 net:"VDD"});
  SIM_DCB.bornes=[
    {role:"source", nom:"J1.1", x:2, y:15, couche:0, net:"VDD", w:2, h:2,
     valeur:3.3},
    {role:"charge", nom:"U1.1", x:58, y:15, couche:0, net:"VDD", w:2, h:2,
     valeur:3}
  ];
  const r=SIM_PCB.cuivreDC.call({dcBornes:()=>SIM_DCB.bornes});
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  /* LES SIX VIAS PARTENT, chacun sur les couches QU'IL TRAVERSE : la couche 1
     ne porte aucun cuivre du net, donc la chaine se reduit d'elle-meme a
     0→2 et n'invente pas d'accroche sur une couche vide. */
  if(r.vias.length!==6)
    throw new Error(r.vias.length+" via(s) envoyes au lieu de 6");
  for(const v of r.vias){
    if(v.couche_a!==0||v.couche_b!==2)
      throw new Error("un via relie "+v.couche_a+"→"+v.couche_b+
                      " : il s'accroche a une couche sans cuivre");
    if(!(v.hauteur>0))throw new Error("hauteur nulle");
  }
  /* ET LE CUIVRE DES DEUX ETAGES : deux ilots en 0, un plan en 2. */
  const couches=[...new Set(r.polygones.filter(g=>!g.trou)
                                       .map(g=>g.couche))].sort();
  if(couches.join()!=="0,2")throw new Error("couches envoyees : "+couches);
  return;
});

T("chute DC : un via de couture SANS NET est compte et dit, pas avale",()=>{
  /* LE DEFAUT, ET IL COUTAIT LE CALCUL ENTIER. On pose les vias de couture en
     mode « via », sans net actif : ils ressortent avec un net vide. Le filtre
     `v.net!==net` les ecartait SANS UN MOT, le cuivre de la couche d'arrivee
     devenait flottant, et le solveur refusait tout en parlant de « noeuds qui
     n'atteignent aucune reference » -- un message juste dont la CAUSE etait
     ailleurs.

     ON NE LES MONTE PAS POUR AUTANT : un via sans net relierait le premier
     cuivre venu, celui d'un autre net compris, et un court-circuit invente est
     pire qu'un chemin manquant. On les COMPTE. */
  carte4c();
  S.fps=[]; S.cuts=[]; SIM_PCB.dcOublier();
  S.board={x:0,y:0,w:60,h:30,pts:null}; boardChanged();
  S.zones.length=0; S.tracks.length=0; S.vias.length=0;
  S.zones.push({id:S.nextId++, l:0, net:"VDD",
                pts:[{x:0,y:0},{x:60,y:0},{x:60,y:30},{x:0,y:30}]});
  S.zones.push({id:S.nextId++, l:2, net:"VDD",
                pts:[{x:0,y:0},{x:60,y:0},{x:60,y:30},{x:0,y:30}]});
  /* Un via du net, et deux coutures nues au MEME endroit utile. */
  S.vias.push({id:S.nextId++, x:5, y:15, a:0, b:2, d:0.6, drill:0.3,
               net:"VDD"});
  S.vias.push({id:S.nextId++, x:30, y:15, a:0, b:2, d:0.6, drill:0.3, net:""});
  S.vias.push({id:S.nextId++, x:40, y:15, a:0, b:2, d:0.6, drill:0.3, net:""});
  SIM_DCB.bornes=[
    {role:"source", nom:"J1.1", x:2, y:15, couche:0, net:"VDD", w:2, h:2,
     valeur:3.3},
    {role:"charge", nom:"U1.1", x:58, y:15, couche:0, net:"VDD", w:2, h:2,
     valeur:3}
  ];
  const r=SIM_PCB.cuivreDC.call({dcBornes:()=>SIM_DCB.bornes});
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.vias.length!==1)
    throw new Error(r.vias.length+" via(s) montes : un via sans net a ete "+
                    "raccorde, ce qui inventerait un court-circuit");
  const notes=(r.notes||[]).join(" | ");
  if(!/n'ont PAS de net/.test(notes))
    throw new Error("les coutures nues ne sont pas signalees : "+notes);
  if(!/^2 via/.test(notes.split(" | ").find(t=>/PAS de net/.test(t))||""))
    throw new Error("le compte est faux : "+notes);
  /* ET RIEN N'EST DIT QUAND IL N'Y A RIEN A DIRE : une note qui s'affiche
     toujours ne se lit plus. */
  S.vias=S.vias.filter(v=>v.net==="VDD");
  const r2=SIM_PCB.cuivreDC.call({dcBornes:()=>SIM_DCB.bornes});
  if((r2.notes||[]).some(t=>/PAS de net/.test(t)))
    throw new Error("la note s'affiche sans couture nue");
});

/* --------------------------------------------------------------------------
   TROIS NOTES QUI DISAIENT FAUX
   -------------------------------------------------------------------------- */
T("vias DC : un via SEUL sur le chemin n'est pas un desequilibre",()=>{
  /* CE QUE LA PHRASE D'AVANT FAISAIT CROIRE. Sur un plan cousu, vingt vias
     d'un meme couple de couches ne sont sur AUCUN chemin -- ils joignent du
     cuivre qui ne demande pas de courant. La phrase les comptait quand meme
     comme des paralleles et annoncait « 21 vias se partagent le passage : le
     plus charge en prend 100,0 %, contre 4,8 % a parts egales », ce qui se lit
     comme une alarme et envoie corriger ce qui n'est pas en cause. */
  const un=[{couche_a:2,couche_b:3,courant:0.0061,relie:true}];
  for(let i=0;i<20;i++)un.push({couche_a:2,couche_b:3,courant:0,relie:true});
  const h=simDesequilibreVias(un);
  if(!/UN SEUL/.test(h))throw new Error("le chemin unique n'est pas nomme : "+h);
  if(/desequilibre|déséquilibre/i.test(h.replace(/pas un d/i,"")))
    throw new Error("la phrase parle encore de desequilibre : "+h);
  if(!/6,1 mA/.test(h))throw new Error("le passage n'est pas chiffre : "+h);
  if(!/21 via/.test(h))throw new Error("le compte total manque : "+h);
  if(/100,0 %/.test(h))
    throw new Error("la part de 100 % est encore annoncee comme un ecart : "+h);
});

T("vias DC : un VRAI desequilibre est toujours dit, et sur les seuls actifs",()=>{
  /* LE REVERS, ET C'EST LUI QUI DONNE SON SENS A L'AUTRE PHRASE. Quatre vias
     de retour cote a cote, dont un qui prend la moitie : ca, c'est la question
     qu'on se pose, et la reponse doit tomber. Les parts se comptent sur les
     vias ACTIFS -- diviser par le nombre de vias du couple de couches, coutures
     comprises, rendait un « a parts egales » qui ne veut rien dire. */
  const v=[{couche_a:0,couche_b:1,courant:0.5,relie:true},
           {couche_a:0,couche_b:1,courant:0.2,relie:true},
           {couche_a:0,couche_b:1,courant:0.2,relie:true},
           {couche_a:0,couche_b:1,courant:0.1,relie:true},
           /* deux coutures ailleurs, sur le meme couple, qui ne portent rien */
           {couche_a:0,couche_b:1,courant:0,relie:true},
           {couche_a:0,couche_b:1,courant:0,relie:true}];
  const h=simDesequilibreVias(v);
  if(!/4 via\(s\) sur 6/.test(h))
    throw new Error("les actifs ne sont pas separes du total : "+h);
  if(!/50,0 %/.test(h))throw new Error("la part du plus charge manque : "+h);
  /* A PARTS EGALES SUR QUATRE, PAS SUR SIX : 25 %, et non 16,7. */
  if(!/25,0 %/.test(h))
    throw new Error("les parts egales se comptent sur le total : "+h);
  if(!/2 autres/.test(h))throw new Error("les inactifs ne sont pas dits : "+h);
});

T("trame DC : la fiche ne se contredit plus a deux lignes d'ecart",()=>{
  /* CE QU'ELLE DISAIT. « Trame : 0,0906 mm, choisie pour que la forme la plus
     etroite (0,210 mm) recoive 2,3 carreaux » -- puis, deux lignes plus bas,
     « Trame elargie a 0,091 mm pour tenir le calcul ». Les deux ne peuvent pas
     etre vraies : ou la trame vient de la forme la plus etroite, ou elle vient
     d'un budget. Trois cas, trois phrases. */
  const res={pas:0.0906, n_noeuds:61256, n_aretes:117937, n_vias:75};
  const garde=[SIM.dcFinesse,SIM.dcNotes];
  try{
    SIM.dcNotes=[];
    /* (a) ELARGIE PAR UN BUDGET : elle ne doit PAS se dire choisie pour la
       forme la plus etroite. */
    SIM.dcFinesse={pas:0.0906, mini:0.21, couches:4, formes:257, trous:26,
                   impose:false, note:"Trame élargie à 0,091 mm pour tenir le "+
                   "calcul : la boîte englobante…"};
    let h=simDCCuivrePris(res);
    if(/choisie pour que la forme/.test(h))
      throw new Error("elle se dit encore choisie pour la forme etroite : "+h);
    if(!/élargie pour tenir le calcul/.test(h))
      throw new Error("elle ne dit pas d'ou elle vient : "+h);
    /* ET SOUS QUATRE CARREAUX, LA FORME N'EST PAS DECRITE : 2,3 carreaux
       echantillonnent, ils ne maillent pas. La note d'elargissement disait
       « les retrecissements plus fins qu'elle ne sont pas decrits », ce qui
       laissait croire qu'ELLE l'etait. */
    if(!/ÉCHANTILLONN/.test(h))
      throw new Error("2,3 carreaux passent pour un maillage : "+h);
    if(!/simAlerte/.test(h))
      throw new Error("l'echantillonnage ne passe pas en alerte : "+h);
    /* (b) IMPOSEE A LA MAIN. */
    SIM.dcFinesse={pas:0.2, mini:2.0, couches:2, formes:3, trous:0,
                   impose:true, note:""};
    h=simDCCuivrePris({pas:0.2,n_noeuds:10,n_aretes:10,n_vias:0});
    if(!/imposée/.test(h))throw new Error("une trame imposee ne le dit pas");
    if(/ÉCHANTILLONN/.test(h))
      throw new Error("dix carreaux dans la forme, et on crie a "+
                      "l'echantillonnage");
    /* (c) DEDUITE DE LA FORME LA PLUS ETROITE, sans budget : c'est le seul cas
       ou la phrase d'origine etait vraie. */
    SIM.dcFinesse={pas:0.25, mini:2.0, couches:2, formes:3, trous:0,
                   impose:false, note:""};
    h=simDCCuivrePris({pas:0.25,n_noeuds:10,n_aretes:10,n_vias:0});
    if(!/choisie pour que la forme/.test(h))
      throw new Error("le cas nominal a disparu : "+h);
  }finally{[SIM.dcFinesse,SIM.dcNotes]=garde;}
});

T("vias DC : la part du courant qui repose sur une portee SUPPOSEE est chiffree",()=>{
  /* C'EST LA SEULE FACON DONT CE CALCUL PEUT INVENTER DU COURANT. Un percage
     dont le fichier ne declare pas les couches est pris TRAVERSANT -- la bonne
     hypothese par defaut, celle qui ne perd aucun chemin. Mais si le trou est
     en realite borgne, la liaison verticale n'existe pas : le solveur y fait
     passer du courant, et ce courant-la n'est dans aucun cuivre reel.

     « 21 trous pris pour traversants » ne disait pas si ca COMPTE. Un via
     suppose qui porte 0,01 mA ne change rien ; le meme qui porte le tiers du
     rail change tout, et il faut alors aller verifier CE trou dans le fichier
     de percage. C'est donc une PART DU COURANT qu'on rend. */
  const lourd=[{couche_a:0,couche_b:1,courant:0.6,relie:true},
               {couche_a:0,couche_b:1,courant:0.3,relie:true,
                portee_supposee:true,repere:"T7"},
               {couche_a:0,couche_b:1,courant:0.1,relie:true}];
  const h=simPorteesSupposees(lourd);
  if(!/30,0 %/.test(h))throw new Error("la part n'est pas chiffree : "+h);
  if(!/300,0 mA/.test(h))throw new Error("le courant manque : "+h);
  if(!/T7/.test(h))throw new Error("le pire via n'est pas nomme : "+h);
  if(!/simAlerte/.test(h))throw new Error("30 % ne passe pas en alerte : "+h);
  if(!/N.EXISTENT PAS/.test(h))
    throw new Error("la note ne dit pas ce que ca voudrait dire : "+h);

  /* SOUS UN POUR CENT, L'HYPOTHESE NE PORTE RIEN : on le dit sans alarmer.
     Une alerte qui s'allume toujours n'est plus une alerte. */
  const leger=[{couche_a:0,couche_b:1,courant:1.0,relie:true},
               {couche_a:0,couche_b:1,courant:0.002,relie:true,
                portee_supposee:true}];
  const l=simPorteesSupposees(leger);
  if(/simAlerte/.test(l))throw new Error("0,2 % declenche une alerte : "+l);
  if(!/ne p[eè]se rien/.test(l))throw new Error("le cas benin est muet : "+l);

  /* ET RIEN A DIRE QUAND TOUT EST DECLARE : c'est le cas d'un fichier complet
     et de l'editeur PCB, qui connait la portee de ses vias. */
  if(simPorteesSupposees([{couche_a:0,couche_b:1,courant:1,relie:true}])!=="")
    throw new Error("une note sans portee supposee");
});

T("vias DC : le tableau marque la PORTEE supposee sur les couches",()=>{
  /* DEUX HYPOTHESES, DEUX MARQUES, ET ELLES NE COUTENT PAS LA MEME CHOSE. Un
     PERCAGE suppose fausse la resistance -- le chemin existe, son ohm est
     incertain. Une PORTEE supposee met en cause la LIAISON ELLE-MEME. La
     seconde se marque donc sur les COUCHES, la ou on la lit. */
  const res={vias:[
    {x:1,y:1,couche_a:0,couche_b:3,net:"V",repere:"T1",percage:0.3,
     resistance:9e-4,courant:0.5,chute:4.5e-4,relie:true,
     portee_supposee:true},
    {x:2,y:2,couche_a:0,couche_b:1,net:"V",repere:"T2",percage:0.3,
     resistance:3e-4,courant:0.5,chute:1.5e-4,relie:true}
  ]};
  const h=simTableauVias(res);
  const l1=h.split("<tr>").find(t=>/T1/.test(t))||"";
  const l2=h.split("<tr>").find(t=>/T2/.test(t))||"";
  if(!/z0limite/.test(l1))
    throw new Error("une portee supposee n'est pas marquee : "+l1);
  if(!/1→4 \?/.test(l1))
    throw new Error("la marque n'est pas sur les couches : "+l1);
  if(/z0limite/.test(l2))
    throw new Error("une portee LUE est marquee supposee : "+l2);
});

T("vias DC : la fiche montre que les culs-de-sac portent ZERO",()=>{
  /* C'EST LA REPONSE A « pourquoi ce via porte-t-il du courant vers une
     pastille ou je n'ai regle aucune charge ? », et l'objection est juste : un
     morceau de cuivre sans issue ne peut porter aucun courant.

     Le solveur le verifie lui-meme (`_culs_de_sac` dans dc_solver, cas en
     dur dans rust/dc_solver/tests/banc_dc.rs : 2e-10 A sur un rail de 3 A). Cette note le rend
     VISIBLE, et c'est ce qui permet de conclure sur sa propre carte : les
     culs-de-sac portent zero, donc un via qui porte du courant n'en est pas
     un -- le cuivre continue au-dela de sa pastille. */
  const zero={culs_de_sac:{morceaux:3, noeuds:180, pire_courant:2.1e-10,
                           pire_via:"V_cul"}};
  const h=simCulsDeSac(zero);
  if(!/3 morceau/.test(h))throw new Error("le compte manque : "+h);
  if(!/180 nœuds/.test(h))throw new Error("la taille manque : "+h);
  if(!/z[ée]ro [aà] la pr[ée]cision/.test(h))
    throw new Error("2e-10 A n'est pas annonce nul : "+h);
  if(/0,000 µA/.test(h))
    throw new Error("une fausse precision est affichee : "+h);
  if(!/continue au-del/.test(h))
    throw new Error("la note ne repond pas a la question posee : "+h);

  /* AU-DESSUS DU BRUIT DU SOLVEUR, on affiche le chiffre plutot que « zero » :
     un microampere n'est pas zero, et l'ecrire zero serait un mensonge. */
  const petit=simCulsDeSac({culs_de_sac:{morceaux:1, noeuds:40,
                                         pire_courant:4e-8, pire_via:"V1"}});
  if(!/0,040 µA/.test(petit))throw new Error("le chiffre manque : "+petit);
  if(/pr[ée]cision du calcul/.test(petit))
    throw new Error("4e-8 A annonce nul : "+petit);

  /* ET AU-DELA DU SEUIL, CETTE NOTE SE TAIT : c'est un DEFAUT, et le solveur
     l'a deja mis dans ses avertissements, qui passent en rouge. Le repeter en
     gris a cote ferait lire deux fois la meme chose avec deux gravites. */
  if(simCulsDeSac({culs_de_sac:{morceaux:1, noeuds:40, pire_courant:0.3,
                                pire_via:"V1"}})!=="")
    throw new Error("un defaut est rendu comme une information");
  /* RIEN A DIRE QUAND IL N'Y A PAS DE CUL-DE-SAC. */
  if(simCulsDeSac({culs_de_sac:{morceaux:0,noeuds:0,pire_courant:0}})!=="")
    throw new Error("une note sans cul-de-sac");
  if(simCulsDeSac({})!=="")throw new Error("une note sans donnee");
});

if(require.main===module)require("./commun.js").fin();
