/* =============================================================================
   editeur-pcb/test/essais-sim-coplanaire.js
   Banc d'essai de l'éditeur PCB — simulation EM : la masse coplanaire, le
   chemin de retour, la fiche.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-sim-coplanaire.js
   (ou node editeur-pcb/test/harness.js sim-coplanaire).
   ============================================================================= */
"use strict";
const {T,carte4c,SIM_Y,SIM_X1,SIM_X2,SIM_W,simCarte,simZone,simCoupe,simCarteDesordre}=require("./commun.js");

/* ==========================================================================
   SIMULATION EM : LA MASSE COPLANAIRE
   --------------------------------------------------------------------------
   Trois hypothèses tacites sont tombées dans `19-simulation.js`, et ce sont
   elles qu'on éprouve ici — pas le solveur, qui a son propre banc
   (rust/ligne_mom/tests/banc) :

     · l'écart n'était mesuré QU'AU MILIEU de la piste ;
     · il était posé DES DEUX CÔTÉS, symétriquement ;
     · TOUT cuivre d'un autre net comptait comme masse.

   Chacune a son essai, plus un pour la découpe — que `zoneAt` ne voyait pas —
   et un pour la couture de vias. Ils partent tous de la même carte : un plan de
   masse ARROSÉ SUR LA COUCHE DE LA PISTE, ce qui est le cas ordinaire d'un
   tracé RF et le seul où la coplanaire existe.
   ========================================================================== */

T("masse de référence : GND est proposée, un net de signal ne l'est pas",()=>{
  simCarte();
  simZone("GND",5,10,55,30);
  simZone("N$2",5,32,55,38);
  const c=simRefCandidats();
  const gnd=c.find(o=>o.net==="GND"), n2=c.find(o=>o.net==="N$2");
  if(!gnd)throw new Error("GND devrait être candidate : "+c.map(o=>o.net));
  if(!gnd.defaut)throw new Error("GND devrait être proposée d'office");
  if(!n2)throw new Error("N$2 porte du cuivre plein : elle doit être candidate");
  if(n2.defaut)throw new Error("un net de signal ne doit pas être proposé");
  /* Le plan de couche 1 (rôle « gnd ») est proposé lui aussi : c'est ce que
     « plan de référence » veut dire dans cet outil. */
  if(!simRefSet().has("GND"))throw new Error("l'ensemble retenu doit porter GND");
  if(simRefSet().has("N$2"))throw new Error("N$2 ne doit pas y être");
});

T("une zone du même net élargit le conducteur au lieu d'annuler l'écart",()=>{
  /* Masse arrosée partout, puis une zone de N$1 posée sur la piste de x=20 à
     x=30 : 0,6 mm au-dessus de l'axe, 1,0 en dessous — 1,6 mm de cuivre. */
  simCarte();
  simZone("GND",2,2,58,38);
  simZone("N$1",20,SIM_Y-1.0,30,SIM_Y+0.6);
  const g=simSegments();
  const dans=g.envoi.find(o=>o.width>1);
  if(!dans)throw new Error("le tronçon dans la zone doit être élargi : "+
    g.envoi.map(o=>o.start[0]+"→"+o.end[0]+" w="+o.width).join(" ; "));
  if(Math.abs(dans.width-1.6)>0.02)throw new Error("largeur "+dans.width+" au lieu de 1,6");
  if(!(dans.gap_left>0&&dans.gap_right>0))
    throw new Error("la masse borde la zone : écarts "+dans.gap_left+" / "+dans.gap_right);
  if(!g.envoi.some(o=>o.width===SIM_W))
    throw new Error("hors de la zone, la piste garde sa largeur");
});

/* --------------------------------------------------------------------------
   LES COTES DU VIA PARTENT AVEC LA SÉLECTION
   --------------------------------------------------------------------------
   CE QUE LE SERVEUR FAISAIT SANS ELLES. `_cotes_via` l'écrivait en toutes
   lettres : « LES PAGES N'ENVOIENT PAS ENCORE LES VIAS ». Le modèle π L-C
   tournait donc sur 0,3 mm de perçage et 2,5 fois cela en pastille, alors que
   l'éditeur connaît les deux exactement — c'est lui qui perce l'Excellon.

   CE QUE CES CAS VERROUILLENT, et il en faut trois : que le via soit trouvé au
   raccord ; qu'il soit accroché au BON tronçon, celui que le serveur relit ;
   et qu'il ne soit PAS accroché quand rien ne le justifie, faute de quoi une
   rupture passerait pour une transition.
   -------------------------------------------------------------------------- */

/* Une liaison qui change de couche au milieu, et le via qui la réalise. */
function simCarteVia(drill,pad,a,b){
  carte4c();
  S.cuts=[]; S.vias=[];
  const xm=(SIM_X1+SIM_X2)/2;
  S.tracks.push({l:0, net:"N$1", w:SIM_W, x1:SIM_X1, y1:SIM_Y, x2:xm, y2:SIM_Y});
  S.tracks.push({l:3, net:"N$1", w:SIM_W, x1:xm, y1:SIM_Y, x2:SIM_X2, y2:SIM_Y});
  S.vias.push({x:xm, y:SIM_Y, d:pad, drill:drill,
               a:(a==null?0:a), b:(b==null?3:b), net:"N$1"});
  clearSel();
  S.sel.tracks.add(S.tracks[S.tracks.length-2]);
  S.sel.tracks.add(S.tracks[S.tracks.length-1]);
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  touch();
  return xm;
}


/* --------------------------------------------------------------------------
   LA SÉLECTION EST RANGÉE EN PARCOURS
   --------------------------------------------------------------------------
   CE QUE L'ÉDITEUR FAISAIT. `simSegments` parcourait `S.tracks` dans l'ordre du
   DOCUMENT — l'ordre de création. Tant qu'on route une liaison d'un bout à
   l'autre en une fois, c'est le bon par accident ; ça cesse dès qu'on retouche.

   ET LE PRODUIT ABCD N'EST PAS COMMUTATIF : les mêmes tronçons dans un autre
   ordre donnent un autre S₁₁. Le serveur voyait la sélection rompue et le
   disait, mais dire « rangez-la » sans la ranger laisse le travail à la seule
   personne qui ne peut pas le faire.
   -------------------------------------------------------------------------- */


T("la sélection part dans l'ordre du parcours, pas dans celui du document",()=>{
  const p=simCarteDesordre(false);
  const env=simSegments().envoi;
  if(env.length!==3)
    throw new Error("trois tronçons attendus, "+env.length);
  const xs=env.map(e=>[e.start[0],e.end[0]]);
  const attendu=[[SIM_X1,p.a],[p.a,p.b],[p.b,SIM_X2]];
  for(let i=0;i<3;i++)
    for(let k=0;k<2;k++)
      if(Math.abs(xs[i][k]-attendu[i][k])>1e-6)
        throw new Error("tronçon "+i+" : "+JSON.stringify(xs)+
                        " au lieu de "+JSON.stringify(attendu));
  /* ET LE PARCOURS EST CONTINU : chaque fin touche le début suivant. C'est
     exactement ce que `_ruptures` vérifie côté serveur, et le seul critère qui
     autorise la mise en cascade. */
  for(let i=1;i<3;i++)
    if(Math.abs(env[i-1].end[0]-env[i].start[0])>1e-6||
       Math.abs(env[i-1].end[1]-env[i].start[1])>1e-6)
      throw new Error("raccord manquant entre "+(i-1)+" et "+i);
});

T("une piste dessinée à l'envers est retournée, pas laissée telle quelle",()=>{
  /* LE CAS QUI FAIT LE PLUS DE DÉGÂTS. Une piste dont les points sont écrits
     dans l'autre sens ne casse pas seulement l'ordre : elle donne au serveur
     un coude de 168° — un demi-tour sur du cuivre parfaitement droit — et un
     raccord manquant de part et d'autre. Trois symptômes pour un défaut. */
  const p=simCarteDesordre(true);
  const env=simSegments().envoi;
  if(Math.abs(env[1].start[0]-p.a)>1e-6||Math.abs(env[1].end[0]-p.b)>1e-6)
    throw new Error("le tronçon du milieu part de "+env[1].start[0]+
                    " vers "+env[1].end[0]+" au lieu de "+p.a+"→"+p.b);
  for(let i=1;i<3;i++)
    if(Math.abs(env[i-1].end[0]-env[i].start[0])>1e-6)
      throw new Error("raccord manquant entre "+(i-1)+" et "+i);
});

T("le sens de dessin d'une piste ne change pas quel bord longe la masse",()=>{
  /* GAUCHE ET DROITE SE DÉFINISSENT PAR RAPPORT AU SENS DE MARCHE, et c'est
     tout l'objet de l'échange : le MÊME cuivre, avec la MÊME masse du MÊME
     côté, parcouru dans le MÊME sens, doit rendre les mêmes deux écarts —
     que la piste ait été dessinée dans un sens ou dans l'autre.

     `simEcartsA` mesure gauche et droite par rapport au sens propre de la
     piste (x1 → x2). Retourner la piste sans échanger ses écarts décrirait
     donc la section EN MIROIR. Ça ne change pas Z₀ — la géométrie est
     symétrique — mais la fiche mentirait sur quel bord longe quoi, et c'est
     cette fiche-là qu'on lit pour comprendre d'où viennent trois ohms. */
  const masse=()=>{simZone("GND",5,SIM_Y+1.2,55,SIM_Y+8); touch();};

  simCarteDesordre(false); masse();
  const droit=simSegments().envoi[1];
  if(!(droit.gap_left>0)||droit.gap_right>0)
    throw new Error("la carte d'essai n'est pas dissymétrique comme prévu : g="+
                    droit.gap_left+" d="+droit.gap_right);

  simCarteDesordre(true); masse();
  const envers=simSegments().envoi[1];
  if(Math.abs(envers.gap_left-droit.gap_left)>1e-6||
     Math.abs(envers.gap_right-droit.gap_right)>1e-6)
    throw new Error("la piste dessinée à l'envers décrit sa section en "+
                    "miroir : à l'endroit g="+droit.gap_left+" d="+
                    droit.gap_right+", à l'envers g="+envers.gap_left+
                    " d="+envers.gap_right);
});

T("la marche s'arrête à la dérivation, et le dit",()=>{
  /* ON NE TRANCHE PAS. Quatre tronçons sur un point : choisir une branche
     rendrait des paramètres S qui ont l'air justes en ignorant des moignons
     qui chargent réellement la ligne. On s'arrête, et on retient OÙ — de quoi
     le montrer sur la carte plutôt que de le décrire. */
  const xm=simCarteRamifiee();
  simSegments();
  if(!SIM_CHAINE_PCB.arrets.length)
    throw new Error("la dérivation n'a pas été retenue");
  const a=SIM_CHAINE_PCB.arrets[0];
  if(Math.abs(a.x-xm)>1e-6||Math.abs(a.y-SIM_Y)>1e-6)
    throw new Error("arrêt retenu en "+a.x+";"+a.y+" au lieu de "+xm+";"+SIM_Y);
  if(a.branches<3)
    throw new Error(a.branches+" branches comptées à la dérivation");
  /* LE REVERS : un parcours simple ne doit RIEN retenir, sans quoi la mention
     perdrait tout sens à force de s'afficher. */
  simCarteDesordre(false);
  simSegments();
  if(SIM_CHAINE_PCB.arrets.length)
    throw new Error("un parcours simple annonce une dérivation");
  if(SIM_CHAINE_PCB.orphelines)
    throw new Error("un parcours simple laisse "+SIM_CHAINE_PCB.orphelines+
                    " piste(s) hors chaîne");
});

/* Un net qui se RAMIFIE : trois pistes de couche extérieure aboutissent au
   même via, d'où une quatrième repart vers une couche interne. La sélection
   n'est plus un parcours, et c'est le cas ordinaire d'un bus. */
function simCarteRamifiee(){
  carte4c();
  S.cuts=[]; S.vias=[];
  const xm=(SIM_X1+SIM_X2)/2;
  const poser=(l,x1,y1)=>{
    S.tracks.push({l:l, net:"N$1", w:SIM_W, x1:x1, y1:y1, x2:xm, y2:SIM_Y});
    S.sel.tracks.add(S.tracks[S.tracks.length-1]);
  };
  clearSel();
  poser(0, SIM_X1, SIM_Y);
  poser(0, xm, SIM_Y-6);
  poser(0, xm, SIM_Y+6);
  poser(3, SIM_X2, SIM_Y);
  S.vias.push({x:xm, y:SIM_Y, d:0.55, drill:0.25, a:0, b:3, net:"N$1"});
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  touch();
  return xm;
}

T("un net ramifié envoie son via hors de tout parcours",()=>{
  /* MÊME BESOIN QUE CÔTÉ VISIONNEUSE, ET IL FAUT QUE CE SOIT LA MÊME CHOSE.
     Quatre tronçons aboutissent au via, dont un seul sur une autre couche : il
     n'y a pas d'ordre dans lequel les enchaîner, donc la détection par
     tronçons CONSÉCUTIFS ne peut rien garantir. Le via part quand même, dans
     la liste que le serveur analyse sans ordre. */
  const xm=simCarteRamifiee();
  const g=simSegments();
  const v=g.vias||[];
  if(v.length!==1)
    throw new Error(v.length+" via(s) envoyé(s) hors chaîne au lieu de 1");
  if(Math.abs(v[0].x-xm)>1e-9||Math.abs(v[0].y-SIM_Y)>1e-9)
    throw new Error("le via est envoyé en "+v[0].x+";"+v[0].y);
  if(Math.abs(v[0].drill_diameter-0.25)>1e-9)
    throw new Error("perçage "+v[0].drill_diameter+" au lieu de 0,25");
  /* LA PORTÉE EST CONNUE ICI, contrairement à la visionneuse : l'éditeur perce
     l'Excellon, il sait entre quelles couches court le via. */
  if(v[0].layer_from!==0||v[0].layer_to!==6)
    throw new Error("portée "+v[0].layer_from+"→"+v[0].layer_to+
                    " au lieu de 0→6");
  if(!("retours" in v[0]))
    throw new Error("le via part sans ses vias de masse voisins");
  /* ET IL ATTEINT LE DOCUMENT. */
  const p=SIM_PCB.probleme(simSaisie());
  if(!p.doc.vias||p.doc.vias.length!==1)
    throw new Error("le document n'emporte pas les vias : "+
                    JSON.stringify(p.doc.vias));
});

T("un via borgne qui n'atteint pas le tronçon n'est pas un via de la liaison",()=>{
  /* LE REVERS. Un via posé au même endroit mais dont la portée ne couvre pas
     la couche du tronçon ne l'y raccorde pas — il passe dessous. Le compter
     rendrait une inductance de boucle pour une liaison qui n'existe pas. */
  simCarteRamifiee();
  S.vias[0].a=1; S.vias[0].b=2;      /* enterré : ne touche ni la 0 ni la 3 */
  touch();
  const g=simSegments();
  if((g.vias||[]).length)
    throw new Error("un via enterré hors portée a été envoyé comme via de la "+
                    "liaison");
});

T("le via du raccord part avec ses cotes, sur le bon tronçon",()=>{
  simCarteVia(0.25,0.55);
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux tronçons attendus, "+g.envoi.length);
  /* LE SERVEUR RANGE LA TRANSITION AU RANG DU SECOND TRONÇON : c'est
     `objets[trans["troncon"]]` qu'il relit, et `troncon` vaut l'indice du
     tronçon d'ARRIVÉE. Accrocher le via au premier serait invisible ici et
     silencieux là-bas. */
  if(g.envoi[0].via)
    throw new Error("le via ne doit pas être accroché au tronçon de départ");
  const v=g.envoi[1].via;
  if(!v)throw new Error("le via n'a pas été accroché au tronçon d'arrivée");
  if(Math.abs(v.drill_diameter-0.25)>1e-9)
    throw new Error("perçage "+v.drill_diameter+" au lieu de 0,25");
  if(Math.abs(v.pad_diameter-0.55)>1e-9)
    throw new Error("pastille "+v.pad_diameter+" au lieu de 0,55");
  /* LA HAUTEUR N'EST PAS ENVOYÉE, ET C'EST VOULU : le serveur la recalcule
     depuis l'empilage, par la même somme que `stackSpan`. Deux définitions de
     la même longueur, c'est deux chiffres le jour où l'une dérive. */
  if("height" in v)
    throw new Error("la hauteur ne doit pas être envoyée : le serveur la lit "+
                    "dans l'empilage");
});

T("pas de via au raccord : pas de cotes, mais le raccord part",()=>{
  /* CE QUE « PAS DE VIA RECONNU » VEUT DIRE, ET CE QUE ÇA NE VEUT PAS DIRE. Le
     changement de couche existe indépendamment du perçage qu'on sait nommer :
     ses deux tronçons se raccordent quelque part, et ce quelque part suffit à
     mesurer l'écart aux vias de masse. L'ancien contrat n'envoyait rien du
     tout, et le serveur en concluait « aucun via de masse ne referme la
     boucle » — une affirmation sur la carte là où on n'avait pas cherché. */
  simCarteVia(0.25,0.55);
  S.vias=[];                         /* la liaison change de couche sans via */
  touch();
  const g=simSegments();
  if(g.envoi.length!==2)throw new Error("deux tronçons attendus");
  const v=g.envoi[1].via;
  if(!v)throw new Error("le raccord doit partir même sans via reconnu");
  if(v.drill_diameter!==undefined||v.pad_diameter!==undefined)
    throw new Error("des cotes ont été inventées là où il n'y a pas de via");
  if(!Array.isArray(v.retours))
    throw new Error("les vias de masse voisins doivent être cherchés quand même");
});

T("un via qui ne couvre pas le saut ne donne pas ses cotes",()=>{
  /* Un via borgne 0→1 ne réalise pas une liaison 0→3. Reprendre son perçage
     donnerait un chiffre juste pour un via faux, ce qui est pire qu'un repli
     avoué. Le raccord, lui, part quand même. */
  simCarteVia(0.25,0.55,0,1);
  const v=simSegments().envoi[1].via;
  if(!v)throw new Error("le raccord doit partir");
  if(v.drill_diameter!==undefined)
    throw new Error("un via borgne 0→1 a été pris pour la liaison 0→3");
});

T("entre deux vias au même endroit, le plus court décrit la liaison",()=>{
  /* Deux vias au même endroit couvrent tous deux le saut : un traversant 0→3
     et un enterré 0→2. C'est le plus SPÉCIFIQUE qui décrit la liaison — un
     traversant retenu à la place d'un enterré donnerait une inductance presque
     double, et personne ne le verrait. */
  carte4c();
  S.cuts=[]; S.vias=[];
  const xm=(SIM_X1+SIM_X2)/2;
  S.tracks.push({l:0, net:"N$1", w:SIM_W, x1:SIM_X1, y1:SIM_Y, x2:xm, y2:SIM_Y});
  S.tracks.push({l:2, net:"N$1", w:SIM_W, x1:xm, y1:SIM_Y, x2:SIM_X2, y2:SIM_Y});
  S.vias.push({x:xm, y:SIM_Y, d:0.75, drill:0.30, a:0, b:3, net:"N$1"});
  S.vias.push({x:xm, y:SIM_Y, d:0.45, drill:0.15, a:0, b:2, net:"N$1"});
  clearSel();
  S.sel.tracks.add(S.tracks[S.tracks.length-2]);
  S.sel.tracks.add(S.tracks[S.tracks.length-1]);
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  touch();
  const v=simSegments().envoi[1].via;
  if(!v)throw new Error("aucun via accroché alors que deux conviennent");
  if(Math.abs(v.drill_diameter-0.15)>1e-9)
    throw new Error("perçage "+v.drill_diameter+" : c'est le traversant qui a "+
                    "été retenu au lieu de l'enterré");
});

T("un via loin du raccord ne donne pas ses cotes",()=>{
  const xm=simCarteVia(0.25,0.55);
  S.vias=[{x:xm+1.0, y:SIM_Y, d:0.55, drill:0.25, a:0, b:3, net:"N$1"}];
  touch();
  const v=simSegments().envoi[1].via;
  if(v.drill_diameter!==undefined)
    throw new Error("un via à 1 mm du raccord a été pris pour le via du raccord");
  /* ET IL N'EST PAS NON PLUS UN VIA DE RETOUR : il est sur le net du signal. */
  if(v.retours.length)
    throw new Error("un via de signal a été envoyé comme retour");
});


/* --------------------------------------------------------------------------
   LE CHEMIN DE RETOUR DU COURANT, ET LE CHEVELU QUI LE MONTRE
   --------------------------------------------------------------------------
   CE QUI ÉTAIT FAUX. Un via était chiffré par une inductance PARTIELLE PROPRE :
   celle d'un conducteur seul, sans dire par où le courant revient. Deux cartes
   identiques à ceci près que l'une a son via de masse à 0,4 mm et l'autre à
   3 mm rendaient donc le même résultat — alors qu'elles diffèrent d'un facteur
   deux, et que le placement de ce via est justement la décision qu'on prend
   en routant.

   CE QUE CES CAS VERROUILLENT :
     · que la physique JS rende EXACTEMENT ce que rend `ligne_mom` au serveur.
       C'est le seul essai qui tienne la duplication assumée : le chevelu doit
       répondre pendant qu'on déplace le via, donc sans serveur ;
     · que la référence qui change SANS être rejointe soit vue et nommée ;
     · que trois vias comptent pour trois, et pas pour le plus proche ;
     · que ce qui est envoyé au serveur porte tout cela.
   -------------------------------------------------------------------------- */

/* Une liaison TOP → BOT au milieu, l'empilage nommé, et de quoi poser des vias
   de masse autour. `netInterne` décide de tout : « GND » et le retour se
   referme, « PWR » et rien ne peut le refermer. */
function simCarteRetour(netInterne){
  carte4c();
  S.cuts=[]; S.vias=[];
  /* PAR `setLayerRole`, ET NON EN ÉCRIVANT `S.cuL[i].net`. Le net d'un plan
     n'est plus lu à la couche mais AU DROIT DU VIA, dans le cuivre : c'est
     `syncAutoZones` — que `setLayerRole` appelle — qui fait suivre la zone.
     Poser le net à la main laissait le cuivre sur son ancien net, et la carte
     d'essai ne décrivait plus la carte qu'elle prétendait décrire. */
  setLayerRole(1, "gnd", "GND");
  setLayerRole(2, "pwr", netInterne || "PWR");
  const xm=(SIM_X1+SIM_X2)/2;
  S.tracks.push({l:0, net:"N$1", w:SIM_W, x1:SIM_X1, y1:SIM_Y, x2:xm, y2:SIM_Y});
  S.tracks.push({l:3, net:"N$1", w:SIM_W, x1:xm, y1:SIM_Y, x2:SIM_X2, y2:SIM_Y});
  S.vias.push({x:xm, y:SIM_Y, d:0.55, drill:0.25, a:0, b:3, net:"N$1"});
  clearSel();
  S.sel.tracks.add(S.tracks[S.tracks.length-2]);
  S.sel.tracks.add(S.tracks[S.tracks.length-1]);
  /* La masse de référence est fixée à la main : `simRefSet` proposerait AUSSI
     le plan d'alimentation — au radiofréquence c'en est un, via le découplage
     — et l'essai perdrait ce qu'il veut mesurer. */
  SIM.refCle=null; SIM.refAuto=false; SIM.ref=new Set(["GND"]);
  touch();
  return {x:xm, via:S.vias[0]};
}
function simPoserMasse(x,y,a,b,net){
  const v={x:x, y:y, d:0.55, drill:0.25,
           a:(a==null?0:a), b:(b==null?3:b), net:net||"GND"};
  S.vias.push(v); touch();
  return v;
}

T("la physique du chevelu rend ce que rend ligne_mom",()=>{
  /* LE SEUL ESSAI QUI TIENNE LA DUPLICATION. `simBoucleVias` refait en JS ce
     que `ligne_mom.inductance_boucle_vias` fait au serveur — il le faut, un
     chevelu qui demande un aller-retour au serveur à chaque mouvement de
     souris n'est pas un chevelu. Les valeurs attendues viennent du banc
     du solveur, pas d'ici : `rust/ligne_mom/tests/banc`, mêmes géométries.
     Le jour où l'une des deux dérive, celui-ci tombe. */
  const h=1.54, sig={x:0, y:0, drill:0.25};
  const un=simBoucleVias(h, sig, [{x:0.6, y:0, drill:0.25}]);
  if(Math.abs(un.L*1e9-0.798207662)>1e-7)
    throw new Error("un retour à 0,6 mm : "+(un.L*1e9).toFixed(9)+
                    " nH au lieu de 0,798207662 (ligne_mom)");
  const trois=simBoucleVias(h, sig, [{x:0.5,y:0,drill:0.25},
                                     {x:-1.2,y:0,drill:0.25},
                                     {x:0,y:2.5,drill:0.25}]);
  if(Math.abs(trois.L*1e9-0.547383415)>1e-7)
    throw new Error("trois retours : "+(trois.L*1e9).toFixed(9)+
                    " nH au lieu de 0,547383415 (ligne_mom)");
  const att=[0.558882663,0.271646005,0.169471332];
  trois.parts.forEach((p,i)=>{
    if(Math.abs(p-att[i])>1e-7)
      throw new Error("part "+i+" : "+p.toFixed(9)+" au lieu de "+att[i]);
  });
  /* Et sans aucun retour, c'est la self partielle — le chiffre qui ne dépend
     pas du routage. */
  const seul=simBoucleVias(h, sig, []);
  if(!seul.seul||Math.abs(seul.L*1e9-0.703439422)>1e-7)
    throw new Error("sans retour : "+(seul.L*1e9).toFixed(9)+
                    " nH au lieu de 0,703439422");
});

T("rapprocher le via de masse fait baisser l'inductance, et ça se voit",()=>{
  const vus=[];
  for(const e of [0.4,0.6,1.0,2.0,3.0]){
    const c=simCarteRetour("GND");
    simPoserMasse(c.x+e, SIM_Y);
    vus.push(simVoisinageVia(c.via).L*1e9);
  }
  for(let i=1;i<vus.length;i++)
    if(!(vus[i]>vus[i-1]))
      throw new Error("l'inductance ne croît pas avec l'écartement : "+vus);
  /* L'AMPLEUR COMPTE AUTANT QUE LE SENS : si le chiffre bougeait de un pour
     cent, la question « faut-il le rapprocher ? » n'aurait pas de réponse. */
  if(!(vus[4]>1.9*vus[0]))
    throw new Error("0,4 mm contre 3 mm ne double pas l'inductance : "+
                    vus[0].toFixed(3)+" puis "+vus[4].toFixed(3));
});

T("une référence qui change écarte le via de masse, en disant pourquoi",()=>{
  /* LE DÉFAUT GRAVE, ET IL EST INVISIBLE SUR LE DESSIN. Sur TOP/GND/PWR/BOT,
     le retour doit passer de GND à PWR — et aucun via de masse ne sait faire
     cela : il joindrait de la masse à de la masse. Le via est là, bien placé,
     et il ne sert à rien. */
  const c=simCarteRetour("PWR");
  simPoserMasse(c.x+0.6, SIM_Y);
  const g=simVoisinageVia(c.via);
  if(!g.change)throw new Error("le changement de référence n'est pas vu");
  if(g.retenus.length)
    throw new Error("un via de masse a été cru capable de joindre GND à PWR");
  if(!g.seul)throw new Error("l'inductance devrait être celle d'un conducteur seul");
  if(!/ne rejoint pas/.test(g.voisins[0].raison))
    throw new Error("la raison ne nomme pas le plan non rejoint : « "+
                    g.voisins[0].raison+" »");

  /* LA MÊME CARTE, UN SEUL NET CHANGÉ : la boucle se referme. Le chiffre ne
     BAISSE pas pour autant — sans retour on affichait la self partielle, qui
     est un PLANCHER, et une boucle réelle vaut forcément davantage. Ce qui
     change, c'est que le chiffre dépend désormais du routage. */
  const c2=simCarteRetour("GND");
  simPoserMasse(c2.x+0.6, SIM_Y);
  const g2=simVoisinageVia(c2.via);
  if(g2.retenus.length!==1)throw new Error("le via n'a pas été retenu");
  if(g2.seul)throw new Error("la boucle n'est pas comptée comme refermée");
  if(!(g2.L>g.L))
    throw new Error("la boucle refermée passe SOUS le plancher : "+
                    (g2.L*1e9).toFixed(3)+" contre "+(g.L*1e9).toFixed(3));
});

T("un via de masse au-delà de 5 mm n'est pas retenu mais sa distance est enregistrée",()=>{
  const c=simCarteRetour("GND");
  const dHors = SIM_RAYON_RETOUR + 1.2;
  simPoserMasse(c.x + dHors, SIM_Y);
  const g=simVoisinageVia(c.via);
  if(g.retenus.length)
    throw new Error("un via à " + dHors + " mm ne doit pas être retenu dans le rayon de " + SIM_RAYON_RETOUR + " mm");
  if(!g.seul)
    throw new Error("sans via à portée, l'inductance doit être un plancher");
  if(Math.abs((g.horsRayonDist || 0) - dHors) > 0.01)
    throw new Error("la distance du via hors rayon doit valoir " + dHors + " mm : " + g.horsRayonDist);
});

T("un via de masse en zone de vigilance (entre 1,8 et 5,0 mm) est retenu avec statut vigilance",()=>{
  const c=simCarteRetour("GND");
  simPoserMasse(c.x + 3.65, SIM_Y);
  const g=simVoisinageVia(c.via);
  if(g.retenus.length !== 1)
    throw new Error("le via à 3,65 mm doit être retenu");
  if(g.retenus[0].statut !== "vigilance")
    throw new Error("le statut doit être vigilance : " + g.retenus[0].statut);
});

T("trois vias de masse comptent pour trois, et disent lequel travaille",()=>{
  const c=simCarteRetour("GND");
  simPoserMasse(c.x+0.5, SIM_Y);
  simPoserMasse(c.x-1.2, SIM_Y);
  simPoserMasse(c.x, SIM_Y+2.5);
  const g=simVoisinageVia(c.via);
  if(g.retenus.length!==3)throw new Error("les trois n'ont pas été retenus");
  const somme=g.retenus.reduce((s,f)=>s+f.part,0);
  if(Math.abs(somme-1)>1e-9)
    throw new Error("les parts ne somment pas à un : "+somme);
  /* LE PLUS PROCHE PORTE LE PLUS, mais pas tout — et c'est le point : trois
     vias serrés ne divisent PAS l'inductance par trois, leur mutuelle les en
     empêche. */
  const tri=g.retenus.slice().sort((a,b)=>a.distance-b.distance);
  if(!(tri[0].part>tri[2].part))
    throw new Error("le plus proche ne porte pas la plus grosse part");
  const c1=simCarteRetour("GND");
  simPoserMasse(c1.x+0.5, SIM_Y);
  const seul=simVoisinageVia(c1.via).L;
  if(!(g.L<seul))throw new Error("trois retours ne valent pas mieux qu'un");
  if(!(g.L>seul/3))
    throw new Error("trois retours ont divisé l'inductance par trois ou plus :"+
                    " la mutuelle entre eux n'est pas comptée");
});

T("un via borgne est écarté en le disant, un via d'un autre net est ignoré",()=>{
  /* LES DEUX N'ONT PAS LE MÊME STATUT, et c'est tout le sujet. Un via de MASSE
     qui ne couvre pas la portée AURAIT PU refermer la boucle : il est listé,
     en rouge, avec sa raison — c'est une information de routage. Un via de
     SIGNAL n'est pas un candidat, il est hors sujet : le lister mettrait un
     trait rouge par via voisin sur une carte dense, et noierait les seuls qui
     comptent. */
  const c=simCarteRetour("GND");
  simPoserMasse(c.x+0.5, SIM_Y, 0, 1);         /* borgne : ne couvre pas 0→3 */
  simPoserMasse(c.x+0.7, SIM_Y, 0, 3, "D+");   /* pas une référence          */
  const g=simVoisinageVia(c.via);
  if(g.retenus.length)throw new Error("un via inutilisable a été retenu");
  if(g.voisins.length!==1)
    throw new Error("seul le via de masse borgne doit être listé, "+
                    g.voisins.length+" le sont");
  if(!/ne couvre pas/.test(g.voisins[0].raison))
    throw new Error("le borgne n'est pas écarté pour sa portée : « "+
                    g.voisins[0].raison+" »");
});

T("le chevelu ne s'ouvre que sur un via de signal sélectionné",()=>{
  const c=simCarteRetour("GND");
  const m=simPoserMasse(c.x+0.6, SIM_Y);
  SIM.ouvert=true; SIM.analyse="retour";
  clearSel();
  if(simChevelu().length)throw new Error("chevelu sans via sélectionné");
  S.sel.vias.add(m);
  if(simChevelu().length)
    throw new Error("un via de MASSE a ouvert un chevelu : il n'a pas de "+
                    "boucle à lui, il EST le retour de quelqu'un d'autre");
  clearSel(); S.sel.vias.add(c.via);
  if(simChevelu().length!==1)throw new Error("le via de signal n'ouvre rien");
  SIM.analyse="dc";
  if(simChevelu().length)throw new Error("le chevelu survit à l'onglet DC");
  /* ET IL NE SURVIT PAS DAVANTAGE À L'ONGLET IMPÉDANCE, d'où il vient. Le
     chevelu y montrait un défaut dont la fiche d'à côté ne parlait pas ; il
     est maintenant le sujet de « Current Return Path », et l'y laisser
     paraître aussi rendrait le déménagement sans effet. */
  SIM.analyse="impedance";
  if(simChevelu().length)
    throw new Error("le chevelu paraît encore sous l'onglet Impédance");
  SIM.analyse="retour"; SIM.ouvert=false;
  if(simChevelu().length)throw new Error("le chevelu survit au panneau fermé");
  SIM.ouvert=false; SIM.analyse="";
});

T("le chevelu de l'éditeur passe par le peintre commun",()=>{
  /* simRetourTrace est dans commun/simulation-em.js ; l'éditeur lui donne son
     chevelu, calculé sur place, à la forme de celui du résultat
     (simCheveluPcb). Un trait vers le via de masse, partant du via de signal,
     et l'inductance écrite sous le via. */
  const toile=()=>{
    const t={traits:[], txt:[], _p:null};
    const rien=()=>{};
    t.ctx={save:rien, restore:rien, setTransform:rien, scale:rien, fill:rien,
      rect:rien, roundRect:rien, setLineDash:rien, arc:rien,
      beginPath(){t._p=null;}, moveTo(x,y){t._p=[x,y,x,y];},
      lineTo(x,y){if(t._p){t._p[2]=x;t._p[3]=y;}},
      stroke(){if(t._p)t.traits.push(t._p);t._p=null;},
      fillText(s){t.txt.push(s);}, measureText(s){return {width:6*String(s).length};}};
    return t;
  };
  const peindre=via=>{
    const t=toile();
    SIM.ouvert=true; SIM.analyse="retour";
    clearSel(); S.sel.vias.add(via);
    try{ simRetourTrace(t.ctx,1); }
    finally{ SIM.ouvert=false; SIM.analyse=""; clearSel(); }
    return t;
  };
  const c=simCarteRetour("GND");
  const m=simPoserMasse(c.x+0.6, SIM_Y);
  const t=peindre(c.via);
  if(t.traits.length!==1)throw new Error("un trait attendu, "+t.traits.length);
  const [x1,y1,x2,y2]=t.traits[0];
  if(Math.hypot(x1-c.via.x,y1-c.via.y)>1e-9||Math.hypot(x2-m.x,y2-m.y)>1e-9)
    throw new Error("le trait ne joint pas le via de signal à son via de masse");
  const L=simVoisinageVia(c.via).L;
  if(t.txt.indexOf("L = "+simNb(L*1e9,2)+" nH")<0)
    throw new Error("l'inductance n'est pas écrite : "+JSON.stringify(t.txt));
  /* Une référence qui change : le via de masse est barré et la page le dit. */
  const c2=simCarteRetour("PWR");
  simPoserMasse(c2.x+0.6, SIM_Y);
  const dit=t=>t.txt.some(s=>/^référence .+ → .+ : aucun via ne peut joindre les deux$/.test(s)), m0=S.mouse;
  S.mouse={x:-1e3,y:-1e3};
  if(dit(peindre(c2.via)))throw new Error("le détail sort sans survol");
  S.mouse={x:c2.via.x,y:c2.via.y};             // le détail sort au survol du via
  const t2=peindre(c2.via);
  S.mouse=m0;
  if(!dit(t2))
    throw new Error("le changement de référence n'est pas écrit : "+JSON.stringify(t2.txt));
});

T("le via envoyé porte sa position, son antipad et ses retours",()=>{
  const c=simCarteRetour("GND");
  simPoserMasse(c.x+0.6, SIM_Y);
  const g=simSegments();
  const v=g.envoi[1].via;
  if(!v)throw new Error("aucun via accroché");
  /* LA POSITION DÉBLOQUE TOUT LE RESTE : sans elle le serveur ne peut pas
     mesurer l'écart aux vias de masse. */
  if(Math.abs(v.x-c.x)>1e-6||Math.abs(v.y-SIM_Y)>1e-6)
    throw new Error("la position du via n'est pas envoyée");
  if(!v.retours||v.retours.length!==1)
    throw new Error("les vias de masse voisins ne sont pas envoyés");
  const r=v.retours[0];
  if(r.layer_from!==0||r.layer_to!==6)
    throw new Error("la portée du retour est envoyée en couches de CUIVRE au "+
                    "lieu d'indices d'EMPILAGE : "+r.layer_from+"→"+r.layer_to);
  if(r.net!=="GND")throw new Error("le net du retour manque");
  /* L'ANTIPAD EST CELUI DU GERBER, pas une estimation : `04-fabrication.js`
     écrit `v.d + 2*clrK(...)`, et c'est la même formule. */
  const att=r3(0.55+2*clrK(S.cuL[1].net,"N$1","cu","via"));
  if(Math.abs(v.antipad_diameter-att)>1e-6)
    throw new Error("antipad "+v.antipad_diameter+" au lieu de "+att);
  /* ET TOUJOURS PAS LA HAUTEUR : le serveur la lit dans l'empilage. */
  if("height" in v)throw new Error("la hauteur ne doit pas être envoyée");
});

T("un via de masse hors de portée n'est ni retenu ni envoyé",()=>{
  const c=simCarteRetour("GND");
  const dHors = SIM_RAYON_RETOUR + 1.0;
  simPoserMasse(c.x + dHors, SIM_Y);      /* au-delà du rayon maximal */
  const g=simVoisinageVia(c.via);
  if(g.voisins.length)
    throw new Error("un via à " + dHors + " mm a été ramassé");
  if(!g.seul)throw new Error("sans retour à portée, ce n'est pas une boucle");
  const env=simSegments().envoi[1].via;
  if(env.retours.length)throw new Error("un via hors de portée a été envoyé");
});


/* --------------------------------------------------------------------------
   LE DÉFAUT, LE DOUTE, ET CE QUI LES SÉPARE
   --------------------------------------------------------------------------
   CE QUI A ÉTÉ FAUX, ET QUI CRIAIT SUR LES CARTES SAINES. Deux plans de NOMS
   différents ne sont pas deux plans de NETS différents. Sur une carte quatre
   couches, une piste sur TOP se réfère au plan interne du haut et la même
   piste sur BOT à celui du bas : les noms diffèrent TOUJOURS. La première
   version en concluait « aucun via de masse ne joint les deux » — y compris
   quand les deux plans sont de la masse et qu'un via de masse les joint
   parfaitement, ce qui est le cas ordinaire.

   TROIS ÉTATS, DONC, ET LE TROISIÈME EST LE DOUTE : sans le net des plans, on
   ne peut PAS trancher, et le dire vaut mieux que de choisir.
   -------------------------------------------------------------------------- */

T("le chevelu distingue le défaut, le doute et le cas ordinaire",()=>{
  /* 1. Deux plans de MASSE : le plan change, ce n'est pas grave, et le via de
        masse referme la boucle. */
  const a=simCarteRetour("GND");
  simPoserMasse(a.x+0.6, SIM_Y);
  const ga=simVoisinageVia(a.via);
  if(!ga.planChange)throw new Error("le plan change bel et bien");
  if(ga.netsDiff!==false)
    throw new Error("deux plans de net GND ne sont pas de nets différents");
  if(ga.change||ga.doute)
    throw new Error("le défaut a été levé sur deux plans de masse");
  if(ga.retenus.length!==1)throw new Error("le via de masse devrait servir");

  /* 2. Un plan de MASSE et un d'ALIMENTATION : rien ne peut refermer. */
  const b=simCarteRetour("PWR");
  simPoserMasse(b.x+0.6, SIM_Y);
  const gb=simVoisinageVia(b.via);
  if(gb.netsDiff!==true)throw new Error("GND et PWR sont bien deux nets");
  if(!gb.change)throw new Error("le défaut grave n'est pas vu");
  if(gb.retenus.length)throw new Error("un via de masse a joint GND à PWR");

  /* 3. Les mêmes plans, sans net déclaré : on ne peut pas trancher. */
  const c=simCarteRetour("GND");
  /* SANS NET DÉCLARÉ, NI SUR LA COUCHE NI SUR SON CUIVRE. Le net d'un plan se
     lit maintenant DANS LE CUIVRE au droit du via, et la couche n'est plus
     qu'un repli : vider l'un sans l'autre décrirait une carte impossible —
     du cuivre qui porte un net sur une couche qui n'en déclare aucun. C'est le
     cas d'un fichier antérieur aux rôles, où rien ne dit ce que le plan porte. */
  S.cuL[1].net=""; S.cuL[2].net="";
  for(const z of S.zones)if(z.l===1||z.l===2)z.net="";
  touch();
  simPoserMasse(c.x+0.6, SIM_Y);
  const gc=simVoisinageVia(c.via);
  if(gc.netsDiff!==null)
    throw new Error("sans net déclaré, on ne peut conclure ni oui ni non");
  if(gc.change)throw new Error("le défaut grave exige la certitude");
  if(!gc.doute)throw new Error("le doute n'est pas signalé");
});

T("un via de masse hors de l'îlot ne referme pas le retour de l'îlot", ()=>{
  /* LE MÊME PLAN N'EST PAS LE MÊME CUIVRE, et c'était le dernier endroit où
     l'hypothèse « un net par couche » survivait. `simPlansJoints` mesure le
     cuivre au droit du VIA DE MASSE ; le retour circule dans le cuivre au
     droit du VIA DE SIGNAL. Les deux mesures étaient bonnes, et on les
     comparait par INDICE DE COUCHE — ce qui les réconcilie à tort dès que la
     frontière du versement passe entre les deux vias.

     LE CAS VIENT D'UNE CARTE RÉELLE. Via de signal DANS l'îlot d'alimentation,
     vias de masse à deux millimètres mais HORS de l'îlot : les indices
     concordaient, les vias étaient retenus, et l'inductance sortait comme une
     MESURE de boucle au lieu d'un plancher. C'est le sens qui flatte. */
  const c = simCarteRetour("GND");            /* les deux plans internes en GND */
  /* L'Îlot d'alimentation entoure le via de signal (x = 30) et s'arrête à 32. */
  S.zones.push({id:S.nextId++, l:2, net:"+3V3", auto:false,
                pts:[{x:26,y:14},{x:32,y:14},{x:32,y:26},{x:26,y:26}]});
  /* Le via de masse est À PORTÉE (2,6 mm < SIM_RAYON_RETOUR) mais DEHORS : sous
     LUI, la couche 2 est bien de la masse. Sa propre mesure ne peut donc pas
     l'écarter — c'est la comparaison avec le point du via de signal qui doit
     le faire. */
  const gnd = simPoserMasse(32.6, SIM_Y);
  touch();

  if(simNetPlanEn(2, gnd.x, SIM_Y) !== "GND")
    throw new Error("sous le via de masse, la couche 2 doit être de la masse : "
                    + simNetPlanEn(2, gnd.x, SIM_Y));
  if(simNetPlanEn(2, c.x, SIM_Y) !== "+3V3")
    throw new Error("sous le via de signal, la couche 2 doit être l'îlot : "
                    + simNetPlanEn(2, c.x, SIM_Y));
  if(simPlansJoints(gnd, true).indexOf(2) < 0)
    throw new Error("le via de masse touche bien la couche 2 : c'est ce qui"
                    + " rendait le défaut invisible");

  const g = simVoisinageVia(c.via);
  const f = g.voisins.find(x => x.via === gnd);
  if(!f) throw new Error("le via de masse doit être listé comme candidat");
  if(f.retenu)
    throw new Error("un via de masse hors de l'îlot ne porte pas ce retour");
  if(!/autre versement/.test(f.raison) || !/\+3V3/.test(f.raison)
     || !/Inner 2/.test(f.raison) || f.raison.length > 40)
    throw new Error("la raison doit envoyer regarder la DÉCOUPE du plan, et"
                    + " nommer le net croisé : " + f.raison);
  if(g.retenus.length)
    throw new Error("aucun retour retenu, or " + g.retenus.length);
  if(!g.seul)
    throw new Error("sans retour retenu, l'inductance est un PLANCHER");

  /* ET LE MÊME VIA REDEVIENT UTILE dès que le via de signal sort de l'îlot :
     ce n'est pas le via qu'on condamne, c'est le couple. */
  const dehors = {x:34, y:SIM_Y, d:0.55, drill:0.25, a:0, b:3, net:"N$3"};
  S.vias.push(dehors); touch();
  const h = simVoisinageVia(dehors);
  const fb = h.voisins.find(x => x.via === gnd);
  if(!fb || !fb.retenu)
    throw new Error("hors de l'îlot, ce même via referme la boucle : "
                    + (fb ? fb.raison : "absent"));
  if(h.seul) throw new Error("l'inductance doit y être une MESURE");
});

T("un plan n'est pas d'un seul net : l'éditeur lit le cuivre SOUS le via", ()=>{
  /* CE QUE L'HYPOTHÈSE « UN NET PAR COUCHE » COÛTAIT, ET C'EST LE MÊME DÉFAUT
     QUE CÔTÉ VISIONNEUSE. Une couche de plan est PARTITIONNÉE : un versement
     d'alimentation ici, de la masse tout autour. Lire `S.cuL[i].net`, c'est
     appliquer à TOUTE la surface le net que l'empilage donne à la couche.

     Les deux erreurs sont symétriques, et les deux sont graves :
       · un via posé là où le plan est de la MASSE sortait « la référence change
         de net, aucun via de masse ne peut refermer » — faux, et ses vias de
         retour, qui travaillent, étaient écartés ;
       · un via posé DANS l'îlot d'alimentation d'une couche par ailleurs
         majoritairement de masse passait pour sain — alors qu'il traverse
         vraiment GND → PWR. C'est le sens dangereux, celui qui part en
         production. */
  const c = simCarteRetour("GND");          /* les deux plans internes en GND */
  /* On pose un ÎLOT +3V3 sur la couche 2, à gauche, comme un versement d'alim
     au milieu d'un plan de masse. Une zone NON auto : elle ne suit pas le rôle
     de la couche, exactement comme un versement dessiné à la main. */
  S.zones.push({id:S.nextId++, l:2, net:"+3V3", auto:false,
                pts:[{x:2,y:12},{x:14,y:12},{x:14,y:28},{x:2,y:28}]});
  touch();

  /* 1. LE VIA DE LA CARTE est à x=30 : hors de l'îlot, sur la masse. Rien ne
     change — les deux plans sont de la masse ICI. */
  simPoserMasse(c.x + 0.6, SIM_Y);
  const loin = simVoisinageVia(c.via);
  if(loin.netsDiff !== false)
    throw new Error("à x=30 les deux plans sont de la masse : netsDiff=" + loin.netsDiff);
  if(loin.change) throw new Error("aucun défaut ici : le retour reste dans le cuivre");
  if(loin.retenus.length !== 1)
    throw new Error("le via de masse doit refermer la boucle, obtenu " +
                    loin.retenus.length);
  if(loin.seul) throw new Error("l'inductance doit être une MESURE, pas un plancher");

  /* 2. LE MÊME DESSIN, un via posé DANS l'îlot. La référence change pour de
     bon, et le via de masse à côté ne peut plus rien : il ne touche pas le
     cuivre +3V3 sous lui. */
  const dans = {x:8, y:SIM_Y, d:0.55, drill:0.25, a:0, b:3, net:"N$2"};
  S.vias.push(dans);
  simPoserMasse(8.6, SIM_Y);
  touch();
  const ilot = simVoisinageVia(dans);
  if(ilot.netsDiff !== true)
    throw new Error("dans l'îlot, GND et +3V3 sont deux nets : netsDiff=" +
                    ilot.netsDiff);
  if(!ilot.change) throw new Error("le défaut grave doit être vu DANS l'îlot");
  if(ilot.retenus.length)
    throw new Error("un via de masse ne joint pas GND à +3V3, or " +
                    ilot.retenus.length + " est retenu");
  if(!ilot.seul)
    throw new Error("sans retour retenu, l'inductance est un PLANCHER");
  if(!/ne rejoint pas/.test(ilot.voisins[0].raison))
    throw new Error("la raison doit nommer le plan : " + ilot.voisins[0].raison);

  /* 3. ET LA RECHERCHE DE PONTS SUIT LE MÊME NET LOCAL : rien à ponter hors de
     l'îlot, quelque chose à ponter dedans. */
  if(simPontsPlans(0, 3, c.via.x, SIM_Y) !== null)
    throw new Error("hors de l'îlot, les deux plans sont de la masse : rien à ponter");
  const dedans = simPontsPlans(0, 3, 8, SIM_Y);
  if(dedans === null)
    throw new Error("dans l'îlot, les nets diffèrent : il faut chercher un pont");
  /* 4. L'AIRE EN REGARD est celle de l'îlot (12 × 16 mm), pas celle de la carte. */
  const aire = simAireEnRegard(0, 3, 8, SIM_Y);
  if(!(Math.abs(aire.aire - 192) < 1) || Math.abs(aire.x2 - aire.x1 - 12) > 0.3)
    throw new Error("aire en regard dans l'îlot : " + JSON.stringify(aire) + ", attendu 192 mm², 12 mm de large");
});

T("plan PWR avec plan de masse GND : simCotesVia transmet plans_nets et plans_joints", ()=>{
  /* Quand la couche 2 a le rôle 'pwr' (+3V3 dans l'empilage), mais qu'une zone
     de masse GND la remplit autour du via, simCotesVia doit envoyer
     plans_nets: { "Inner 2": "GND" } et plans_joints: ["Inner 1", "Inner 2"]. */
  const c = simCarteRetour("PWR");   /* couche 2 déclarée PWR */
  /* On verse un plan de masse GND sur toute la zone entourant les vias */
  S.zones.push({id:S.nextId++, l:2, net:"GND", auto:false,
                pts:[{x:10,y:5},{x:50,y:5},{x:50,y:35},{x:10,y:35}]});
  const gnd = simPoserMasse(c.x + 0.8, SIM_Y);
  touch();

  const cotes = simCotesVia(c.via, c.x, SIM_Y, 0, 3);
  if(!cotes.plans_nets || cotes.plans_nets["Inner 2"] !== "GND")
    throw new Error("plans_nets doit attester de la masse sur Inner 2 : " + JSON.stringify(cotes.plans_nets));
  if(!cotes.retours || !cotes.retours.length)
    throw new Error("un via de masse doit être présent dans retours");
  const r0 = cotes.retours[0];
  if(!r0.plans_joints || r0.plans_joints.indexOf("Inner 2") < 0)
    throw new Error("plans_joints du via de masse doit inclure Inner 2 : " + JSON.stringify(r0.plans_joints));
  if(r0.plans_joints.indexOf("Inner 1") < 0)
    throw new Error("plans_joints du via de masse doit inclure Inner 1 : " + JSON.stringify(r0.plans_joints));
});

T("les découplages qui joignent les deux plans partent avec le via",()=>{
  /* SANS EUX, LE COÛT DU RETOUR EST INCHIFFRABLE. Deux plans de nets
     différents ne sont joints que par ce qui les joint volontairement : un
     condensateur de découplage. C'est lui qui porte le retour, et sa distance
     qui en fixe le prix. */
  const v=simCarteRetour("PWR");
  const C=mkFp("C1","","",2);
  C.style="row"; C.pitch=0.8; C.x=v.x+2.0; C.y=SIM_Y;
  C.nets={1:"GND", 2:"PWR"};
  /* Un composant à VINGT pattes qui touche les deux nets est un régulateur :
     il ne joint rien en alternatif, et le compter inventerait un chemin de
     retour. Le filtre est le nombre de bornes. */
  const U=mkFp("U1","","",20);
  U.style="row"; U.pitch=0.5; U.x=v.x+1.0; U.y=SIM_Y+1.0;
  U.nets={1:"GND", 2:"PWR"};
  S.fps.push(C,U); touch();

  const env=simSegments().envoi[1].via;
  if(!env.ponts)throw new Error("les ponts ne sont pas envoyés");
  if(env.ponts.length!==1)
    throw new Error("un seul pont attendu — le régulateur n'en est pas un — "+
                    env.ponts.length+" envoyé(s)");
  if(env.ponts[0].repere!=="C1")
    throw new Error("le mauvais composant a été pris : "+env.ponts[0].repere);
  if(!(env.ponts_rayon_mm>0))
    throw new Error("le rayon de recherche doit partir : sans lui, « aucun "+
                    "pont » ne veut rien dire");
});

T("entre deux plans de masse, aucun pont n'est envoyé",()=>{
  /* IL N'Y A RIEN À TRAVERSER : le retour passe par le premier via de masse
     venu, ce dont la boucle rend déjà compte. Envoyer des ponts ferait
     compter deux fois le même chemin. */
  const v=simCarteRetour("GND");
  const C=mkFp("C1","","",2);
  C.style="row"; C.pitch=0.8; C.x=v.x+2.0; C.y=SIM_Y;
  C.nets={1:"GND", 2:"GND"};
  S.fps.push(C); touch();
  const env=simSegments().envoi[1].via;
  if(env.ponts)
    throw new Error("des ponts ont été envoyés entre deux plans de masse");
});

T("la portée percée du via part, c'est elle qui donne le moignon",()=>{
  /* LE MOIGNON SE SOUSTRAIT : ce qui est percé moins ce qui est emprunté.
     Sans la portée, un via traversant et un via enterré bien ajusté ont
     exactement la même apparence, et conclure « pas de moignon » serait
     retenir le cas le plus flatteur par défaut. */
  const v=simCarteRetour("GND");
  const env=simSegments().envoi[1].via;
  if(env.layer_from!==0||env.layer_to!==6)
    throw new Error("la portée percée n'est pas envoyée en indices "+
                    "d'EMPILAGE : "+env.layer_from+"→"+env.layer_to);
});

/* --------------------------------------------------------------------------
   LA FICHE DIT CE QUI A ÉTÉ CASCADÉ
   --------------------------------------------------------------------------
   CE QUI MANQUAIT, ET QUI NE SE VOYAIT PAS. Le serveur cascade les coudes et
   les vias depuis le lot 3b — la courbe S les porte —, mais `discontinuites`
   arrivait dans le résultat et n'était lu NULLE PART. Devant un |S₂₁| qui
   plonge, personne ne pouvait savoir si un via y était compté ; devant une
   liaison qui change de couche, personne ne pouvait vérifier qu'il avait
   seulement été vu.

   ON ÉPROUVE LES TROIS ÉTATS, parce qu'ils disent trois choses différentes :
   rien à signaler, quelque chose de chiffré, et quelque chose de SUPPOSÉ.
   -------------------------------------------------------------------------- */

function simResDisc(disc,troncons){
  return {ligne:{troncons:troncons==null?2:troncons}, discontinuites:disc};
}

/* LA FICHE DU CHEMIN DE RETOUR, sur le meme resultat que la fiche des
   discontinuites.

   POURQUOI CE HELPER EXISTE. Le chemin de retour se lisait sous l'onglet
   « Impedance », en marge d'un tableau qui parle d'autre chose : une colonne,
   quelques notes en bas de page. Il a desormais son propre onglet — « Current
   Return Path » —, et c'est LUI qu'il faut interroger. Les cas ci-dessous
   n'ont pas change d'un mot : ils posaient deja les bonnes questions, ils les
   posaient au mauvais endroit.

   `simFicheRetour` lit `SIM.res` et non un argument : on le pose, on le rend. */
function simFicheRet(res){
  const garde=[SIM.res, SIM.portee];
  try{
    SIM.res=Object.assign({reference_nets:["GND"], f_centre:1e9, duree:0.05},
                          res);
    SIM.portee="essai";
    return simFicheRetour();
  }finally{[SIM.res, SIM.portee]=garde;}
}

T("la fiche nomme ce qui a été cascadé, et ce qu'il pèse",()=>{
  const h=simDiscontinuites(simResDisc({
    coudes:[{troncon:1, angle_deg:90,
             modelise:{inductance_pH:120, capacite_fF:21.3, phase_deg:0.42}}],
    transitions:[{troncon:3, nom_depart:"TOP", nom_arrivee:"BOT",
                  cotes_supposees:false,
                  cotes:{hauteur_mm:1.34, hauteur_source:"empilage",
                         percage_mm:0.25, percage_source:"page",
                         pastille_mm:0.55, pastille_source:"page"},
                  modelise:{inductance_nH:1.041, capacite_fF:9.81,
                            phase_deg:1.55}}]
  },4));
  if(!/1 coude, 1 via/.test(h))
    throw new Error("le décompte n'est pas annoncé : "+h.slice(0,200));
  if(!/TOP → BOT/.test(h))throw new Error("les couches du via ne sont pas dites");
  if(!/1,041 nH/.test(h))throw new Error("l'inductance du via n'est pas affichée");
  if(!/1,55°/.test(h))throw new Error("la phase du via n'est pas affichée");
  if(!/1,340 mm/.test(h))throw new Error("la hauteur du via n'est pas affichée");
  /* Les cotes viennent de la page : rien ne doit être annoncé comme supposé. */
  if(/valeurs par défaut/.test(h))
    throw new Error("les cotes viennent de la page et sont dites supposées");
});

T("un chiffre supposé est affiché comme supposé",()=>{
  const h=simDiscontinuites(simResDisc({
    coudes:[],
    transitions:[{troncon:1, nom_depart:"TOP", nom_arrivee:"BOT",
                  cotes_supposees:true,
                  cotes:{hauteur_mm:1.34, hauteur_source:"empilage",
                         percage_mm:0.30, percage_source:"repli",
                         pastille_mm:0.75, pastille_source:"repli"},
                  modelise:{inductance_nH:1.041, capacite_fF:9.81,
                            phase_deg:1.55}}]
  }));
  if(!/valeurs par défaut/.test(h))
    throw new Error("le repli n'est pas signalé");
  if(!/perçage 0,30 mm/.test(h))throw new Error("le perçage supposé n'est pas nommé");
  if(!/pastille 0,75 mm/.test(h))throw new Error("la pastille supposée n'est pas nommée");
  /* LA HAUTEUR, ELLE, N'EST PAS SUPPOSÉE, et il faut que ça se lise : la dire
     supposée avec le reste ferait douter d'un chiffre exact. */
  if(!/n'est pas supposée/.test(h))
    throw new Error("la fiche ne dit pas que la hauteur, elle, est exacte");
});

T("sans discontinuité, la fiche le dit — mais seulement s'il y a de quoi",()=>{
  /* Plusieurs tronçons et rien entre eux : c'est une information. */
  const h=simDiscontinuites(simResDisc({coudes:[],transitions:[]},3));
  if(!/Aucune discontinuité/.test(h))
    throw new Error("le silence n'est pas expliqué");
  /* Un seul tronçon : il n'y a pas d'« entre », donc rien à dire. */
  const h1=simDiscontinuites(simResDisc({coudes:[],transitions:[]},1));
  if(h1!=="")throw new Error("une liaison d'un seul tronçon n'a pas d'entre-deux");
});

T("une discontinuité qui ne pèse rien est marquée comme telle",()=>{
  const h=simDiscontinuites(simResDisc({
    coudes:[{troncon:1, angle_deg:5,
             modelise:{inductance_pH:7, capacite_fF:1.2, phase_deg:0.02}}],
    transitions:[]
  }));
  if(!/z0ok/.test(h))
    throw new Error("une phase sous le dixième de degré devrait être marquée");
});

/* --------------------------------------------------------------------------
   LA FICHE DIT AUSSI PAR OÙ LE COURANT REVIENT
   --------------------------------------------------------------------------
   POURQUOI UNE COLONNE ENTIÈRE. « 1,29 nH » ne dit pas d'où le chiffre sort.
   Il peut décrire une boucle mesurée sur le routage — et alors le rapprocher
   fera baisser — ou la self d'un conducteur seul, qui ne bougera jamais quoi
   qu'on route. Le même nombre, deux significations opposées, dans un tableau
   dont tout l'objet est de juger le routage.

   ET UN AVERTISSEMENT QUI NE CRIE PAS SUR LE CAS ORDINAIRE. Une référence qui
   change ET qu'un via rejoint est banal ; une référence qui change sans que
   rien ne la rejoigne est le défaut grave. Les confondre sous un seul drapeau
   ferait cesser de le lire — et emporterait avec lui celui qui comptait.
   -------------------------------------------------------------------------- */

function simTransRetour(retour,cotes){
  return {troncon:1, nom_depart:"TOP", nom_arrivee:"BOT",
          cotes_supposees:false,
          cotes:Object.assign({hauteur_mm:1.34, hauteur_source:"empilage",
                               percage_mm:0.25, percage_source:"page",
                               pastille_mm:0.55, pastille_source:"page",
                               antipad_mm:0.80, antipad_source:"page"},
                              cotes||{}),
          modelise:{inductance_nH:0.7982, capacite_fF:86.8, phase_deg:1.20,
                    inductance_source:retour&&retour.raccorde?"boucle":"self"},
          capacite:{totale_fF:86.8, antipad_fF:14.4,
                    pastille_depart_fF:36.2, pastille_arrivee_fF:36.2,
                    plans_traverses:["GND","PWR"]},
          retour:retour};
}

T("la fiche dit combien de vias referment la boucle, et à quelle distance",()=>{
  const h=simFicheRet(simResDisc({coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["IN2"],
                    nets_depart:["GND"], nets_arrivee:["GND"],
                    plan_change:true, nets_differents:false,
                    reference_change:false, raccorde:true, retenus:2,
                    trouves:2, source:"boucle",
                    vias:[{distance_mm:0.60, part:0.62, retenu:true, net:"GND"},
                          {distance_mm:1.40, part:0.38, retenu:true, net:"GND"}]})
  ]}));
  if(!/Retour/.test(h))throw new Error("la colonne « Retour » manque");
  if(!/2 vias/.test(h))throw new Error("le nombre de retours n'est pas dit");
  if(!/0,60 mm/.test(h))
    throw new Error("la distance du plus proche n'est pas dite : "+h);
  /* LA RÉFÉRENCE CHANGE ET ELLE EST REJOINTE : pas d'alerte. */
  if(/simAlerte/.test(h))
    throw new Error("l'alerte grave crie sur une liaison saine");
  /* LA RÉPARTITION EST DITE : c'est elle qui désigne le via qui ne sert à rien. */
  if(!/62 %/.test(h)||!/38 %/.test(h))
    throw new Error("le partage du courant n'est pas montré");
  /* ET L'ANTIPAD EST ENTRÉ DANS LES COTES — mais dans LE TABLEAU DES
     DISCONTINUITÉS, et plus dans cette fiche-ci. C'est une cote du via, elle
     entre dans sa capacité, et sa place est sous le chiffre qu'elle explique.
     Le chemin de retour n'en dit rien : il parle de ce qui referme la boucle. */
  const hd=simDiscontinuites(simResDisc({coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["IN2"],
                    nets_depart:["GND"], nets_arrivee:["GND"],
                    plan_change:true, nets_differents:false,
                    reference_change:false, raccorde:true, retenus:2,
                    trouves:2, source:"boucle",
                    vias:[{distance_mm:0.60, part:0.62, retenu:true, net:"GND"},
                          {distance_mm:1.40, part:0.38, retenu:true, net:"GND"}]})
  ]}));
  if(!/anti. 0,80/.test(hd))throw new Error("l'antipad n'est pas affiché");
  /* ET IL N'EST PLUS DANS LA FICHE DU RETOUR : une cote montrée aux deux
     endroits redevient une colonne en marge, ce qu'on vient de défaire. */
  if(/anti. 0,80/.test(h))
    throw new Error("l'antipad reparaît dans la fiche du chemin de retour");
});

T("une référence qui change sans être rejointe lève l'alerte",()=>{
  const h=simFicheRet(simResDisc({coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["PWR"],
                    nets_depart:["GND"], nets_arrivee:["PWR"],
                    plan_change:true, nets_differents:true,
                    reference_change:true, raccorde:false, retenus:0,
                    trouves:1, source:"self",
                    vias:[{distance_mm:0.60, part:0, retenu:false, net:"GND",
                           raison:"ne rejoint pas PWR, le plan d'arrivée"}]})
  ]}));
  if(!/simAlerte/.test(h))
    throw new Error("le défaut grave ne lève pas d'alerte");
  if(!/GND/.test(h)||!/PWR/.test(h))
    throw new Error("l'alerte ne nomme pas les deux plans");
  /* CE QU'ELLE DOIT DIRE, ET QU'AUCUNE AUTRE NOTE NE DIT : que la réponse
     n'est pas un via de plus. */
  if(!/masse à de la masse/.test(h))
    throw new Error("l'alerte ne dit pas qu'un via de masse n'y peut rien");
  /* Et la cellule porte le verdict, pas un compte. */
  if(!/⚠/.test(h))throw new Error("la cellule ne porte pas le verdict");
});

T("sans retour, la fiche annonce un plancher et non une mesure",()=>{
  const h=simFicheRet(simResDisc({coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["GND"],
                    plan_change:false, nets_differents:false,
                    reference_change:false, raccorde:false, retenus:0,
                    trouves:0, source:"self", vias:[]})
  ]}));
  if(!/plancher/.test(h))
    throw new Error("le chiffre sans retour n'est pas annoncé comme un plancher");
  if(!/ne dépend pas du routage/.test(h))
    throw new Error("la fiche ne dit pas que le chiffre ignore le routage");
  if(/simAlerte/.test(h))
    throw new Error("l'alerte grave sort alors que la référence ne change pas");
});

T("une page muette et une carte sans via ne se confondent pas",()=>{
  /* L'ABSENCE D'INFORMATION N'EST PAS UN DÉFAUT DE LA CARTE. Les deux donnent
     la même inductance ; dans un cas c'est le routage qu'on juge, dans l'autre
     l'outil. */
  const muet=simFicheRet(simResDisc({coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["GND"],
                    plan_change:false, nets_differents:false,
                    reference_change:false, raccorde:false, retenus:0,
                    trouves:0, source:"absent", vias:[]})
  ]}));
  if(!/ne sont pas envoyés par/.test(muet))
    throw new Error("le silence de la page n'est pas distingué");
  if(!/non envoyé/.test(muet))
    throw new Error("la cellule ne distingue pas « non envoyé » de « aucun »");
});

T("la fiche montre le moignon, sa résonance et ce qu'il pèse",()=>{
  /* LE MOIGNON EST UNE COTE DU VIA — celle qu'on ne voit pas sur le dessin.
     Un via traversant utilisé jusqu'à une couche interne laisse pendre le
     reste du perçage : il charge la liaison sous sa résonance, et la
     COURT-CIRCUITE à sa résonance quart d'onde. C'est le seul défaut de cette
     fiche qui efface un lien au lieu de le dégrader. */
  const t=simTransRetour({plans_depart:["GND"], plans_arrivee:["GND"],
                          plan_change:false, nets_differents:false,
                          reference_change:false, raccorde:true, retenus:1,
                          trouves:1, source:"boucle",
                          vias:[{distance_mm:0.6, part:1, retenu:true,
                                 net:"GND"}]});
  t.moignons={connu:true, depart:null,
              arrivee:{longueur_mm:0.620, er:4.3, resonance_hz:58.3e9,
                       capacite_fF:127.7, impedance_ohm:415,
                       couches:[4,8]}};
  t.modelise.capacite_totale_fF=200.5;
  const h=simDiscontinuites(simResDisc({coudes:[], transitions:[t]}));
  if(!/moignon 0,620 mm/.test(h))
    throw new Error("la longueur du moignon n'est pas affichée");
  if(!/58,3 GHz/.test(h))
    throw new Error("la résonance n'est pas affichée : c'est LE chiffre qui "+
                    "dit s'il faut s'en soucier");
  if(!/court-circuite/.test(h))
    throw new Error("la fiche ne dit pas ce qui se passe à la résonance");
  /* LA CAPACITÉ AFFICHÉE EST CELLE QUI EST CASCADÉE — via PLUS moignons —,
     sans quoi la colonne C et la colonne Phase ne parleraient pas de la même
     chose. */
  if(!/200,50 fF/.test(h))
    throw new Error("la colonne C montre le via seul, pas ce qui est cascadé");
});

T("une portée percée inconnue ne s'affiche pas comme un moignon nul",()=>{
  const t=simTransRetour({plans_depart:["GND"], plans_arrivee:["GND"],
                          plan_change:false, nets_differents:false,
                          reference_change:false, raccorde:false, retenus:0,
                          trouves:0, source:"self", vias:[]});
  t.moignons={connu:false, depart:null, arrivee:null};
  const h=simDiscontinuites(simResDisc({coudes:[], transitions:[t]}));
  if(!/moignon inconnu/.test(h))
    throw new Error("l'inconnu doit se lire dans la ligne du via");
  if(!/portée percée/.test(h))
    throw new Error("la fiche n'explique pas pourquoi on ne sait pas");
});

T("la traversée de cavité est chiffrée, et son détail avec",()=>{
  /* CE QUI ÉTAIT UN CONSEIL DEVIENT UN CHIFFRE. La fiche disait « ne changez
     pas de référence » et rendait un plancher ; elle peut dire combien cela
     coûte, donc si l'on peut se le permettre. */
  const t=simTransRetour({plans_depart:["GND"], plans_arrivee:["PWR"],
                          nets_depart:["GND"], nets_arrivee:["PWR"],
                          plan_change:true, nets_differents:true,
                          reference_change:true, raccorde:false, retenus:0,
                          trouves:0, source:"self", vias:[]});
  t.cavite={plan_haut:"GND", plan_bas:"PWR", hauteur_mm:1.0, cherche:true,
            ponts:1, pont:{x:12, y:0, distance_mm:2.0, repere:"C12"},
            capacite_plans_pF:95.0, aire_source:"page",
            impedance_plans_ohm:3.64, impedance_fc_ohm:6.65,
            etalement_nH:1.7192, esl_nH:1.0, esl_source:"repli",
            borne:false};
  const h=simFicheRet(simResDisc({coudes:[], transitions:[t]}));
  if(!/C12/.test(h))throw new Error("le découplage retenu n'est pas nommé");
  /* LE COÛT EST EN OHMS, ET NON EN NANOHENRYS : la cavité n'est pas une
     inductance, elle résonne. La capacité répartie des plans et l'inductance
     du découplage forment une résonance parallèle où l'impédance culmine ;
     une inductance équivalente figée manquerait exactement cela. */
  if(!/6,65 Ω/.test(h))throw new Error("le coût en ohms n'est pas affiché");
  if(!/95 pF/.test(h))
    throw new Error("la capacité des plans n'est pas dite : c'est par elle que "+
                    "le retour passe");
  /* LA DÉDUCTION RESTE : aucun via de masse ne peut joindre deux nets. */
  if(!/masse à de la masse/.test(h))
    throw new Error("la fiche ne dit plus qu'un via de masse n'y peut rien");
  /* LE DÉTAIL COMPTE : étalement et montage ne se corrigent pas de la même
     façon — l'un en rapprochant le condensateur, l'autre en le changeant. */
  if(!/1,72/.test(h)||!/1,00/.test(h))
    throw new Error("le détail étalement/montage n'est pas donné");
  if(!/supposés/.test(h))
    throw new Error("l'ESL est un repli et doit être annoncée comme telle");
  /* ET LE CONSEIL QUI N'EST PAS CELUI QU'ON ATTEND. */
  if(!/amincir le diélectrique/.test(h))
    throw new Error("la fiche ne dit pas que l'écart entre plans commande "+
                    "davantage que la distance au condensateur");
  /* ET L'ALERTE GRAVE NE SORT PLUS : le coût est connu, ce n'est plus une
     alarme mais une information de conception. */
  if(/simAlerte/.test(h))
    throw new Error("l'alerte crie alors que le coût est chiffré");
});

T("sans le net des plans, la fiche affiche le doute et non le défaut",()=>{
  /* LE DÉFAUT EXACT QUI CRIAIT SUR LES CARTES SAINES. Deux plans de noms
     différents dont on ignore les nets peuvent être deux masses — cas
     ordinaire — ou une masse et une alimentation — défaut grave. Trancher
     faisait sortir l'alerte sur toute carte quatre couches dont l'empilage ne
     nomme pas ses nets, c'est-à-dire presque toutes. */
  const t=simTransRetour({plans_depart:["Conductor-2"],
                          plans_arrivee:["Conductor-3"],
                          plan_change:true, nets_differents:null,
                          reference_change:false, raccorde:false, retenus:0,
                          trouves:0, source:"absent", vias:[]});
  const h=simFicheRet(simResDisc({coudes:[], transitions:[t]}));
  if(/simAlerte/.test(h))
    throw new Error("l'alerte grave est sortie sans preuve");
  if(!/on ne peut pas dire si c'est grave/.test(h))
    throw new Error("le doute n'est pas dit");
  if(!/Renseigner le net des plans/.test(h))
    throw new Error("la fiche ne dit pas comment lever le doute");
  /* La cellule porte le doute, pas un verdict. */
  if(!/\? Conductor-2→Conductor-3/.test(h))
    throw new Error("la cellule ne montre pas le doute");
});


/* --------------------------------------------------------------------------
   « CURRENT RETURN PATH » EST UNE SECTION, ET PLUS UNE COLONNE
   --------------------------------------------------------------------------
   OÙ IL VIVAIT. Le chemin de retour était éparpillé sous l'onglet
   « Impédance » : une colonne du tableau des discontinuités, quelques notes en
   bas de fiche, et un chevelu sur la carte. Trois endroits, aucun qui réponde
   à « par où revient le courant de ce via, et est-ce que ça se ferme ».

   CE QUE CES CAS VERROUILLENT : que la section existe et soit dans la famille
   SI ; qu'elle dise quelque chose quand il n'y a rien à dire ; et — le revers,
   qui est le vrai sujet — que la fiche d'impédance ne la redise PLUS. Un
   déménagement qui laisse une copie derrière lui n'est pas un déménagement.
   -------------------------------------------------------------------------- */

T("« Current Return Path » est une analyse de la famille SI",()=>{
  const a=SIM_ANALYSES.retour;
  if(!a)throw new Error("l'analyse n'est pas au catalogue");
  if(a.nom!=="Current Return Path")
    throw new Error("elle s'appelle « "+a.nom+" »");
  if(typeof a.corps!=="function"||typeof a.rendre!=="function"||
     typeof a.brancher!=="function")
    throw new Error("l'analyse n'est pas complète : un onglet qui ne sait ni "+
                    "se poser ni se rendre ne s'ouvrira pas");
  /* ELLE NE PEINT PAS LES Z0. `peint` commande la carte de chaleur des
     impédances ; la mettre à vrai ferait apparaître des couleurs sous une
     fiche qui n'en parle pas. */
  if(a.peint)
    throw new Error("l'onglet du retour repeint la carte de chaleur des Z0");
  const si=SIM_FAMILLES.find(f=>f.cle==="si");
  if(!si||si.analyses.indexOf("retour")<0)
    throw new Error("l'analyse n'est pas dans la famille SI : "+
                    JSON.stringify(si&&si.analyses));
  /* ET ELLE NE REMPLACE PAS L'IMPÉDANCE : les deux répondent à deux
     questions, et la seconde reste la première qu'on ouvre. */
  if(si.analyses[0]!=="impedance")
    throw new Error("l'impédance n'est plus l'analyse d'accueil de SI");
});

T("sans via, la fiche du retour répond au lieu de rester vide",()=>{
  /* UNE PAGE VIDE SE LIT COMME UN CALCUL QUI N'A PAS ABOUTI. Une liaison qui
     ne change pas de couche n'a pas de courant de retour VERTICAL à chiffrer,
     et c'est une réponse. */
  const h=simFicheRet(simResDisc({coudes:[], transitions:[]},3));
  if(!/Aucun via/.test(h))
    throw new Error("la fiche ne dit pas qu'il n'y a pas de via : "+h);
  if(!/plan de référence/.test(h))
    throw new Error("elle ne dit pas par où le courant revient quand même");
});

T("la fiche d'impédance ne parle PLUS du chemin de retour",()=>{
  /* LE REVERS, ET C'EST LE VRAI SUJET. Un déménagement qui laisse une copie
     derrière lui n'en est pas un : on lirait deux fois la même chose, dont une
     en marge d'un tableau qui parle d'autre chose. */
  const disc={coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["PWR"],
                    nets_depart:["GND"], nets_arrivee:["PWR"],
                    plan_change:true, nets_differents:true,
                    reference_change:true, raccorde:false, retenus:0,
                    trouves:1, source:"self",
                    vias:[{distance_mm:0.60, part:0, retenu:false, net:"GND",
                           raison:"ne rejoint pas PWR"}]})
  ]};
  const hd=simDiscontinuites(simResDisc(disc));
  if(/<th>Retour<\/th>/.test(hd))
    throw new Error("la colonne « Retour » est encore dans le tableau des "+
                    "discontinuités");
  if(/masse à de la masse/.test(hd))
    throw new Error("l'alerte du plan de référence est encore sous l'impédance");
  if(/plancher/.test(hd))
    throw new Error("la note du plancher est encore sous l'impédance");

  /* ET ELLE EST BIEN QUELQUE PART : le retirer d'un côté sans le poser de
     l'autre serait une perte, pas un rangement. */
  const h=simFicheRet(simResDisc(disc));
  if(!/masse à de la masse/.test(h))
    throw new Error("l'alerte a disparu au lieu de déménager");
});

T("le chevelu ne se dessine que sous l'onglet du retour",()=>{
  /* LE CHEVELU SUIT SON SUJET. Il montrait, sous « Impédance », un défaut dont
     la fiche d'à côté ne parlait pas — et c'est précisément ce qui le rendait
     illisible : on voyait un trait rouge sans savoir où lire pourquoi. */
  const garde=[SIM.ouvert, SIM.analyse, SIM.res];
  try{
    SIM.ouvert=true; SIM.res={discontinuites:{transitions:[
      {retour:{x:1, y:2, retenus:1, vias:[{distance_mm:0.6, part:1,
                                           retenu:true, net:"GND"}]},
       modelise:{inductance_nH:0.8, inductance_source:"boucle"},
       cotes:{pastille_mm:0.55}}]}};
    SIM.analyse="retour";
    if(simCheveluRes().length!==1)
      throw new Error("le chevelu ne sort pas sous son propre onglet");
    SIM.analyse="impedance";
    if(simCheveluRes().length)
      throw new Error("le chevelu sort encore sous l'onglet Impédance");
    SIM.analyse="dc";
    if(simCheveluRes().length)
      throw new Error("le chevelu sort sous l'onglet DC");
  }finally{[SIM.ouvert, SIM.analyse, SIM.res]=garde;}
});
T("la portée supposée et l'antipad incertain sont nommés",()=>{
  const h=simFicheRet(simResDisc({coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["GND"],
                    plan_change:false, nets_differents:false,
                    reference_change:false, raccorde:true, retenus:1,
                    trouves:1, source:"boucle", portee_supposee:true,
                    plans_incertains:true,
                    vias:[{distance_mm:0.60, part:1, retenu:true, net:"GND",
                           portee_supposee:true}]},
                   {antipad_max:1.05})
  ]}));
  if(!/supposée traversante/.test(h))
    throw new Error("la portée supposée n'est pas dite");
  if(!/ne déclare pas le net de ses plans/.test(h))
    throw new Error("l'empilage sans net de plan n'est pas signalé");
  /* LA FOURCHETTE D'ANTIPAD EST UNE COTE DU VIA : elle se lit sous le tableau
     des discontinuités, avec la capacité qu'elle explique. */
  const hd=simDiscontinuites(simResDisc({coudes:[], transitions:[
    simTransRetour({plans_depart:["GND"], plans_arrivee:["GND"],
                    plan_change:false, nets_differents:false,
                    reference_change:false, raccorde:true, retenus:1,
                    trouves:1, source:"boucle", portee_supposee:true,
                    plans_incertains:true,
                    vias:[{distance_mm:0.60, part:1, retenu:true, net:"GND",
                           portee_supposee:true}]},
                   {antipad_max:1.05})
  ]}));
  if(!/0,80 à 1,05 mm/.test(hd))
    throw new Error("la fourchette d'antipad n'est pas nommée : "+hd);
  if(!/au plus capacitif/.test(hd))
    throw new Error("la fiche ne dit pas de quel côté la fourchette est prise");
});

/* --------------------------------------------------------------------------
   LA BANDE S A SON UNITÉ, INDÉPENDANTE DE CELLE DE f₀
   --------------------------------------------------------------------------
   POURQUOI DEUX ET NON UNE. Une seule liste servait les trois champs. Une carte
   qui travaille à 250 MHz sur une bande de 100 MHz à 1 GHz devait donc écrire
   « 0,25 » et « 0,1 → 1 » en gigahertz — trois ordres de grandeur dans une
   seule unité, et des zéros à compter à chaque saisie.

   CE QUE CES CAS VERROUILLENT : que les deux unités soient vraiment
   indépendantes, que changer l'une CONVERTISSE sans toucher aux hertz, et que
   le repli rende exactement l'ancien comportement pour un état qui ne porte pas
   encore la seconde.
   -------------------------------------------------------------------------- */

function simAvecSaisie(f,etat){
  const garde=JSON.parse(JSON.stringify(SIM.saisie));
  Object.assign(SIM.saisie,etat||{});
  try{ f(); } finally { SIM.saisie=garde; }
}

T("la bande S et f₀ s'écrivent chacune dans SON unité",()=>{
  simAvecSaisie(()=>{
    simSaisieEcrire();
    /* f₀ en gigahertz, la bande en mégahertz : ce sont les mêmes hertz. */
    if(simEl("simFc").value!=="0,25")
      throw new Error("f₀ écrite « "+simEl("simFc").value+" » au lieu de 0,25");
    if(simEl("simF1").value!=="100")
      throw new Error("f₁ écrite « "+simEl("simF1").value+" » au lieu de 100");
    /* f₂ VAUT 1 EN GIGAHERTZ, et c'est tout l'objet de la séparation : les
       mêmes 1000 MHz s'écrivent « 1 » dès que la borne haute porte son unité à
       elle. Attendre « 1000 » ici revenait à demander que le champ ignore la
       liste posée juste à côté. */
    if(simEl("simF2").value!=="1")
      throw new Error("f₂ écrite « "+simEl("simF2").value+" » au lieu de 1");
    /* Et les deux listes montrent chacune la sienne. */
    if(simEl("simFUnite").value!=="GHz")
      throw new Error("la liste de f₀ montre "+simEl("simFUnite").value);
    if(simEl("simFUniteBande1").value!=="MHz")
      throw new Error("la liste de bande 1 montre "+simEl("simFUniteBande1").value);
    if(simEl("simFUniteBande2").value!=="GHz")
      throw new Error("la liste de bande 2 montre "+simEl("simFUniteBande2").value);
  },{fc:250e6, f1:100e6, f2:1000e6, unite:"GHz", uniteBande1:"MHz", uniteBande2:"GHz"});
});

T("relire rend les mêmes hertz, chaque champ dans son unité",()=>{
  simAvecSaisie(()=>{
    simSaisieEcrire();
    const s=simSaisie();
    if(Math.abs(s.fc-250e6)>1)throw new Error("f₀ relue "+s.fc);
    if(Math.abs(s.f1-100e6)>1)throw new Error("f₁ relue "+s.f1);
    if(Math.abs(s.f2-1000e6)>1)throw new Error("f₂ relue "+s.f2);
  },{fc:250e6, f1:100e6, f2:1000e6, unite:"GHz", uniteBande1:"MHz", uniteBande2:"GHz"});
});

T("le port 2 a son impédance ; vide, il suit le port 1",()=>{
  const garde=SIM.saisie.z02;
  try{
    simCarteRamifiee();
    SIM.saisie.z02=0; simSaisieEcrire();
    if(simEl("simZ02").value!=="")throw new Error("champ non vide : "+simEl("simZ02").value);
    simEl("simZ02").value="75";
    let p=SIM_PCB.probleme(simSaisie()).doc.ports;
    if(p[1].impedance!==75||p[0].impedance!==SIM.saisie.z0)throw new Error("ports "+JSON.stringify(p));
    simEl("simZ02").value="";
    p=SIM_PCB.probleme(simSaisie()).doc.ports;
    if(p[1].impedance!==p[0].impedance)throw new Error("vidé, le port 2 garde "+p[1].impedance);
  }finally{SIM.saisie.z02=garde; simSaisieEcrire();}
});

T("changer l'unité de la bande garde le nombre écrit, et pas f₀",()=>{
  simAvecSaisie(()=>{
    simSaisieEcrire();
    simUniteChanger("kHz","bande1");
    /* LE NOMBRE NE BOUGE PAS : 100 en MHz passé en kHz vaut 100 kHz. */
    if(Math.abs(SIM.saisie.f1-100e3)>1e-6)
      throw new Error("f₁ devrait valoir 100 kHz : "+SIM.saisie.f1);
    if(simEl("simF1").value!=="100")
      throw new Error("f₁ devrait rester écrite 100, pas « "+
                      simEl("simF1").value+" »");
    /* ET f₀ N'A PAS SUIVI : c'est l'autre moitié de l'indépendance. */
    if(SIM.saisie.unite!=="GHz")
      throw new Error("l'unité de f₀ a changé avec celle de la bande");
    if(simEl("simFc").value!=="0,25")
      throw new Error("f₀ s'est réécrite : « "+simEl("simFc").value+" »");
  },{fc:250e6, f1:100e6, f2:1000e6, unite:"GHz", uniteBande1:"MHz", uniteBande2:"GHz"});
});

T("changer l'unité de f₀ ne touche pas la bande",()=>{
  simAvecSaisie(()=>{
    simSaisieEcrire();
    simUniteChanger("MHz","fc");
    if(SIM.saisie.uniteBande1!=="MHz")
      throw new Error("l'unité de bande a suivi celle de f₀");
    if(Math.abs(SIM.saisie.f2-1000e6)>1)
      throw new Error("f₂ a bougé : "+SIM.saisie.f2);
    if(simEl("simFc").value!=="0,25")
      throw new Error("f₀ devrait rester écrite 0,25, pas « "+
                      simEl("simFc").value+" »");
    if(Math.abs(SIM.saisie.fc-0.25e6)>1e-6)
      throw new Error("f₀ devrait valoir 0,25 MHz : "+SIM.saisie.fc);
  },{fc:250e6, f1:100e6, f2:1000e6, unite:"GHz", uniteBande1:"MHz", uniteBande2:"GHz"});
});

T("un état sans unité de bande retombe sur celle de f₀",()=>{
  /* LE REPLI N'EST PAS UNE CONSTANTE, ET C'EST LE POINT. Un état enregistré
     avant la séparation ne porte pas `uniteBande1` ; lui donner du gigahertz
     par défaut ferait sauter la bande d'un facteur mille sous les yeux de qui
     rouvre le panneau. Retomber sur `unite` rend exactement l'ancien
     comportement. */
  simAvecSaisie(()=>{
    delete SIM.saisie.uniteBande1;
    delete SIM.saisie.uniteBande2;
    delete SIM.saisie.uniteBande;
    if(simUniteBande1().cle!=="MHz")
      throw new Error("le repli 1 donne "+simUniteBande1().cle+" au lieu de MHz");
    simSaisieEcrire();
    if(simEl("simF1").value!=="100")
      throw new Error("f₁ écrite « "+simEl("simF1").value+" » : le repli n'a "+
                      "pas pris l'unité de f₀");
  },{fc:250e6, f1:100e6, f2:1000e6, unite:"MHz", uniteBande1:"MHz", uniteBande2:"GHz"});
});

T("une unité inconnue ne change rien",()=>{
  simAvecSaisie(()=>{
    simUniteChanger("THz","bande1");
    if(SIM.saisie.uniteBande1!=="MHz")
      throw new Error("une unité hors liste a été acceptée");
  },{fc:250e6, f1:100e6, f2:1000e6, unite:"GHz", uniteBande1:"MHz", uniteBande2:"GHz"});
});

T("les commandes portent trois listes d'unité distinctes",()=>{
  const h=simCorpsImpedance();
  if(!/id="simFUnite"/.test(h))throw new Error("la liste de f₀ manque");
  if(!/id="simFUniteBande1"/.test(h))throw new Error("la liste de bande 1 manque");
  if(!/id="simFUniteBande2"/.test(h))throw new Error("la liste de bande 2 manque");
  /* L'ANCIENNE ÉTIQUETTE FIGÉE DOIT AVOIR DISPARU : la laisser afficherait une
     unité qui ne serait plus celle de la bande. */
  if(/id="simUBande"/.test(h))
    throw new Error("l'étiquette figée de la bande est encore là");
});

T("écart symétrique : c'est la règle d'isolation, des deux côtés",()=>{
  const t=simCarte();
  simZone("GND",5,10,55,30);
  const regle=r3(clrK("GND","N$1","cu","trk"));
  const g=simSegments();
  if(g.envoi.length!==1)
    throw new Error("un plan uniforme donne UNE plage, pas "+g.envoi.length);
  const o=g.envoi[0];
  if(Math.abs(o.gap_left-regle)>1e-6||Math.abs(o.gap_right-regle)>1e-6)
    throw new Error("les deux écarts devraient valoir la règle "+regle+
                    " : "+o.gap_left+" / "+o.gap_right);
  if(Math.abs(o.length-(SIM_X2-SIM_X1))>1e-6)
    throw new Error("longueur "+o.length+" au lieu de "+(SIM_X2-SIM_X1));
  if(!g.voisins.length===false)throw new Error("aucun voisin hors masse attendu");
});

T("masse d'un seul côté : l'autre reste à zéro, il n'est pas recopié",()=>{
  simCarte();
  /* Le plan ne couvre que le dessus de la piste, à trois dixièmes de son axe.
     C'EST LE CAS QUI ÉTAIT FAUX : l'écart mesuré d'un côté était posé des deux,
     et Z0 tombait deux fois trop. */
  simZone("GND",5,SIM_Y+0.5,55,30);
  const g=simSegments();
  const o=g.envoi[0];
  const plein=Math.max(o.gap_left,o.gap_right);
  const vide=Math.min(o.gap_left,o.gap_right);
  if(!(plein>0))throw new Error("le côté qui porte le plan doit avoir un écart");
  if(vide!==0)
    throw new Error("le côté sans plan doit rester à zéro, pas "+vide);
  /* 0,5 mm de l'axe moins 0,2 mm de demi-piste : trois dixièmes, et la règle
     d'isolation est plus serrée que cela — c'est donc la mesure qui commande. */
  if(Math.abs(plein-0.3)>0.02)
    throw new Error("écart mesuré "+plein+" au lieu de 0,30 mm environ");
  /* Et c'est bien le côté du plan : la normale gauche pointe vers les y
     croissants, là où on a posé le cuivre. */
  if(!(o.gap_left>0)||o.gap_right!==0)
    throw new Error("le plan est en +y, donc à gauche du sens de parcours : "+
                    o.gap_left+" / "+o.gap_right);
});

T("une découpe ôte la masse de son côté : zoneAt seule ne la voyait pas",()=>{
  simCarte();
  simZone("GND",5,10,55,30);
  simCoupe(5,SIM_Y+0.21,55,30);          // le cuivre du dessus est évidé
  const g=simSegments();
  const o=g.envoi[0];
  if(o.gap_left!==0)
    throw new Error("la découpe est en +y : ce côté ne doit plus porter de "+
                    "masse, écart "+o.gap_left);
  if(!(o.gap_right>0))
    throw new Error("le côté intact doit garder son écart");
});

T("un îlot d'un autre signal n'est pas de la masse, et il est signalé",()=>{
  simCarte();
  simZone("N$2",5,SIM_Y+0.5,55,30);      // du cuivre serré, mais pas une masse
  const g=simSegments();
  const o=g.envoi[0];
  if(o.gap_left!==0||o.gap_right!==0)
    throw new Error("un net de signal ne doit pas entrer dans l'écart : "+
                    o.gap_left+" / "+o.gap_right);
  const v=g.voisins.find(x=>x.net==="N$2");
  if(!v)throw new Error("le cuivre écarté doit être signalé comme couplage");
  if(Math.abs(v.ecart-0.3)>0.05)
    throw new Error("le couplage devrait être relevé à 0,30 mm, pas "+v.ecart);
  if(Math.abs(v.longueur-(SIM_X2-SIM_X1))>1)
    throw new Error("il longe toute la piste : "+v.longueur+" mm relevés");
});

T("le plan qui s'arrête à mi-parcours découpe la piste en deux plages",()=>{
  simCarte();
  /* LE CAS QUE LE MINIMUM SUR TOUTE LA LONGUEUR ÉCRASAIT : la moitié serrée
     donnait son écart aux quarante millimètres. */
  simZone("GND",5,10,30,30);
  const g=simSegments();
  if(g.envoi.length!==2)
    throw new Error("deux plages attendues, pas "+g.envoi.length+
                    " ("+g.envoi.map(o=>o.gap_left+"/"+o.gap_right).join(" ")+")");
  const a=g.envoi[0], b=g.envoi[1];
  if(!(a.gap_left>0&&a.gap_right>0))
    throw new Error("la première moitié est dans le plan : "+a.gap_left);
  if(b.gap_left!==0||b.gap_right!==0)
    throw new Error("la seconde n'a plus de plan : "+b.gap_left+"/"+b.gap_right);
  const som=a.length+b.length;
  if(Math.abs(som-(SIM_X2-SIM_X1))>1e-6)
    throw new Error("les plages doivent couvrir toute la piste : "+som);
  if(Math.abs(a.length-20)>0.5)
    throw new Error("la rupture est à mi-parcours : "+a.length+" mm");
  /* Les deux plages sont bout à bout : sans cela la mise en cascade
     signalerait une rupture de parcours. */
  if(Math.abs(a.end[0]-b.start[0])>1e-6||Math.abs(a.end[1]-b.start[1])>1e-6)
    throw new Error("les plages doivent se toucher");
});

T("une plage plus courte qu'un demi-millimètre rejoint sa voisine",()=>{
  simCarte();
  simZone("GND",5,10,55,30);
  /* Une encoche de deux dixièmes : c'est une discontinuité, pas une section.
     Le modèle de ligne ne sait pas traiter une discontinuité — elle doit donc
     disparaître dans sa voisine plutôt que d'entrer comme une ligne. */
  simCoupe(29.9,SIM_Y+0.21,30.1,30);
  const g=simSegments();
  if(g.envoi.length!==1)
    throw new Error("l'encoche ne doit pas créer de tronçon : "+
                    g.envoi.length+" envoyés");
});

T("couture d'un seul côté : l'autre côté pèse, et c'est voulu",()=>{
  simCarte();
  simZone("GND",5,10,55,30);             // du plan des DEUX côtés de la piste
  for(let x=11;x<=49;x+=4)
    S.vias.push({x:x, y:SIM_Y+1, d:0.8, drill:0.4, a:0, b:3, net:"GND"});
  touch();
  const c=simSegments().couture;
  if(!c)throw new Error("la couture devrait être mesurée");
  if(c.n<10)throw new Error("dix vias au moins dans le couloir, "+c.n+" vus");
  /* LE CONTRÔLE EST PAR CÔTÉ, et c'est le sens de la mesure : le plan du côté
     −y porte du cuivre et AUCUNE couture. Son trou vaut donc la piste entière,
     et c'est bien ce qu'il faut annoncer — ce cuivre-là n'est ramené à la masse
     nulle part, et le solveur le tient pourtant à zéro volt. */
  if(Math.abs(c.ecartMax-(SIM_X2-SIM_X1))>1e-6)
    throw new Error("le côté non cousu doit ressortir avec ses 40 mm, pas "+
                    c.ecartMax);
});

T("couture des deux côtés : l'espacement mesuré est celui des vias",()=>{
  simCarte();
  simZone("GND",5,10,55,30);
  for(let x=11;x<=49;x+=4){
    S.vias.push({x:x, y:SIM_Y+1, d:0.8, drill:0.4, a:0, b:3, net:"GND"});
    S.vias.push({x:x, y:SIM_Y-1, d:0.8, drill:0.4, a:0, b:3, net:"GND"});
  }
  touch();
  const c=simSegments().couture;
  if(!c)throw new Error("la couture devrait être mesurée");
  if(c.n<20)throw new Error("vingt vias attendus dans le couloir, "+c.n);
  /* Un via tous les 4 mm, le premier à 1 mm du bout et le dernier à 1 mm de
     l'autre : le plus grand trou est de 4 mm, bouts compris. */
  if(c.ecartMax>4.05)
    throw new Error("espacement max attendu 4 mm, mesuré "+c.ecartMax);
  /* Un via HORS du couloir ne compte pas : il ne coud pas le cuivre qui borde
     la piste, il coud le plan trois millimètres plus loin. */
  S.vias.push({x:30, y:SIM_Y+9, d:0.8, drill:0.4, a:0, b:3, net:"GND"});
  touch();
  if(simSegments().couture.n!==c.n)
    throw new Error("un via à 9 mm de l'axe est hors du couloir de 2 mm");
});

T("aucun via de masse : le trou vaut toute la longueur de la piste",()=>{
  simCarte();
  simZone("GND",5,10,55,30);
  S.vias=[]; touch();
  const c=simSegments().couture;
  if(!c)throw new Error("la couture devrait être mesurée");
  if(c.n!==0)throw new Error("aucun via attendu, "+c.n+" comptés");
  if(Math.abs(c.ecartMax-(SIM_X2-SIM_X1))>1e-6)
    throw new Error("le trou devrait valoir les 40 mm de la piste, pas "+
                    c.ecartMax);
});

T("un arc part avec la longueur de son CUIVRE, pas celle de ses cordes",()=>{
  simCarte();
  S.tracks.length=0;
  const t={l:0, net:"N$1", w:SIM_W, x1:10, y1:20, x2:30, y2:20,
           ca:Math.PI};
  S.tracks.push(t);
  clearSel(); S.sel.tracks.add(t);
  simZone("GND",0,0,60,40);
  const attendu=trkLen(t);                 // r·|ca| = 10·π ≈ 31,42 mm
  const g=simSegments();
  const som=g.envoi.reduce((a,o)=>a+o.length,0);
  if(Math.abs(som-attendu)>0.05)
    throw new Error("longueur envoyée "+som.toFixed(3)+" au lieu de "+
                    attendu.toFixed(3)+" (la corde ne vaut que 20 mm)");
});

T("aucune masse retenue : l'écart tombe à zéro et le panneau le dit",()=>{
  simCarte();
  simZone("GND",5,10,55,30);
  /* Le panneau a d'abord affiché la proposition — c'est ce premier appel qui
     retient la carte —, puis l'utilisateur a tout décoché. Sans lui, la
     vérification « est-ce une autre carte ? » reprendrait la main juste après
     et reproposerait GND. */
  simRefSet();
  SIM.refAuto=false; SIM.ref=new Set();
  const g=simSegments();
  if(g.envoi[0].gap_left!==0||g.envoi[0].gap_right!==0)
    throw new Error("sans masse retenue, il n'y a pas d'écart coplanaire");
  const p=SIM_PCB.probleme({z0:50,f1:1e8,f2:5e9,points:11,fc:1e9});
  if(!p.notes.some(n=>/Aucun net de masse/.test(n)))
    throw new Error("le panneau doit signaler qu'aucune masse n'est retenue");
  SIM.refAuto=true; SIM.ref=null;
});

T("paire différentielle : le document part des deux nets, et dit ce qui manque",()=>{
  /* simDocDiff est dans commun/simulation-em.js ; SIM_PCB.diff lui donne les
     pistes de l'éditeur. */
  const opts={z0:50,f1:1e8,f2:5e9,points:11,fc:1e9};
  const tP=simCarte();
  const tN={l:0, net:"N$2", w:SIM_W, x1:SIM_X1, y1:SIM_Y+0.6, x2:SIM_X2, y2:SIM_Y+0.6};
  S.tracks.push(tN); touch();
  simZone("GND",5,24,55,30);
  const p=simDocDiff("N$1","N$2",opts);
  if(p.erreur)throw new Error("refus inattendu : "+p.erreur);
  if(JSON.stringify(p.doc.paires)!=='[["N$1","N$2"]]'||p.doc.net!=="N$1")
    throw new Error("paire mal nommée : "+JSON.stringify(p.doc.paires));
  const n2=simSegments([tN]).envoi.length;
  if(p.doc.voisinage.length<n2)
    throw new Error("la Piste 2 doit être dans le voisinage : "+p.doc.voisinage.length);
  if(!p.doc.geometry.objects.length||p.objets.length!==p.doc.geometry.objects.length)
    throw new Error("la Piste 1 doit être envoyée, objet par objet");
  /* La sélection suffit quand aucun nom n'est donné : un net par piste. */
  clearSel(); S.sel.tracks.add(tP); S.sel.tracks.add(tN);
  const q=simDocDiff("","",opts);
  if(q.erreur||JSON.stringify(q.doc.paires)!=='[["N$1","N$2"]]')
    throw new Error("la sélection ne donne pas la paire : "+JSON.stringify(q.erreur||q.doc.paires));
  /* Les refus, et ce qu'ils disent. */
  if(!/même net/.test(simDocDiff("N$1","n$1",opts).erreur||""))
    throw new Error("deux fois le même net doit être refusé");
  clearSel();
  if(!/Piste 2 introuvable/.test(simDocDiff("N$1","ABSENT",opts).erreur||""))
    throw new Error("un net absent doit être refusé");
});

T("les plages : dix pour cent d'écart les sépare, un demi-millimètre les fond",()=>{
  /* `simPlagesDe` est dans commun/simulation-em.js : c'est un choix de
     MODÉLISATION, partagé par les deux outils, et il vaut d'être éprouvé seul. */
  if(!simMemeEcart(0.20,0.21))throw new Error("0,20 et 0,21 : même plage");
  if(simMemeEcart(0.20,0.30))throw new Error("0,20 et 0,30 : plages distinctes");
  if(simMemeEcart(0,0.20))throw new Error("l'absence de masse est sa propre classe");
  if(!simMemeEcart(0,0))throw new Error("deux absences vont ensemble");
  /* Une piste de 10 mm dont le millimètre central est serré : le serré fait
     moins d'un demi-millimètre ? non, un millimètre — il tient. */
  const r=simPlagesDe(10,u=>({g:(u>0.45&&u<0.55)?0.1:0.4, d:0.4}));
  if(r.plages.length!==3)
    throw new Error("trois plages attendues, "+r.plages.length);
  if(Math.abs(r.plages.reduce((a,p)=>a+p.longueur,0)-10)>1e-9)
    throw new Error("les plages doivent couvrir toute la longueur");
  /* Le même creux réduit à deux dixièmes de millimètre disparaît. */
  const r2=simPlagesDe(10,u=>({g:(u>0.49&&u<0.51)?0.1:0.4, d:0.4}));
  if(r2.plages.length!==1)
    throw new Error("un creux de 0,2 mm n'est pas une section : "+
                    r2.plages.length+" plages");
});

/* --------------------------------------------------------------------------
   LES RÉFÉRENCES, LES DÉGAGEMENTS, LES T ET LES RÉSULTATS PÉRIMÉS
   -------------------------------------------------------------------------- */
const grandeZone=(l,net,x1,x2)=>S.zones.push({id:S.nextId++,l:l,net:net,
  pts:[{x:x1,y:1},{x:x2,y:1},{x:x2,y:39},{x:x1,y:39}]});
const rolesEnvoyes=doc=>doc.stackup.layers.filter(c=>c.type==="copper").map(c=>c.role).join();

T("JS-1 : un coulage n'est un plan que sous les tronçons où son cuivre est",()=>{
  simCarte(); setLayerRole(1,"signal"); setLayerRole(2,"gnd");
  S.zones=[]; grandeZone(2,"GND",1,59); touch();
  const doc=()=>SIM_PCB.probleme(simSaisie()).doc;
  if(rolesEnvoyes(doc())!=="signal,signal,plane,signal")throw new Error("départ : "+rolesEnvoyes(doc()));
  /* 4 × 4 mm d'alimentation à 14 mm de la piste : rien ne change */
  S.zones.push({id:S.nextId++,l:1,net:"VCC",pts:[{x:2,y:2},{x:6,y:2},{x:6,y:6},{x:2,y:6}]}); touch();
  if(rolesEnvoyes(doc())!=="signal,signal,plane,signal")throw new Error("zone lointaine : "+rolesEnvoyes(doc()));
  /* un coulage qui s'arrête à x = 30, sous la moitié de la piste (10 → 50) */
  S.zones.pop(); grandeZone(1,"VCC",1,30); touch();
  const d=doc(), o=d.geometry.objects;
  if(rolesEnvoyes(d)!=="signal,plane,plane,signal")throw new Error("demi-coulage : "+rolesEnvoyes(d));
  if(o.length!==2)throw new Error("deux tronçons attendus, "+o.length);
  if(o[0].plans_absents||String(o[1].plans_absents)!=="Inner 1")
    throw new Error("plans absents : "+JSON.stringify(o.map(x=>x.plans_absents)));
  if(Math.abs(o[0].length-20)>0.26||Math.abs(o[1].length-20)>0.26)
    throw new Error("20 mm de chaque côté, "+o.map(x=>x.length));
  /* le cuivre du net de la piste n'est pas une référence, un plan déclaré le reste */
  S.zones.pop(); grandeZone(1,"N$1",1,59); touch();
  if(rolesEnvoyes(doc())!=="signal,signal,plane,signal")throw new Error("coulage du même net : "+rolesEnvoyes(doc()));
  S.zones=[]; touch();
  if(rolesEnvoyes(doc())!=="signal,signal,plane,signal")throw new Error("un plan déclaré garde son rôle");
});

T("JS-1 : une fente plus courte que 2 mm ne découpe pas la piste",()=>{
  const nus=(a,b)=>simPlagesDe(20,u=>({g:0,d:0,nus:u*20>a&&u*20<b?["L2"]:[]})).plages;
  if(nus(10,11).length!==1)throw new Error("fente de 1 mm : "+nus(10,11).length);
  const p=nus(10,15);
  if(p.length!==3||String(p[1].nus)!=="L2"||Math.abs(p[1].longueur-5)>0.26)throw new Error("5 mm : "+JSON.stringify(p));
});

T("JS-4 : un écart qui se resserre se découpe dans les deux sens",()=>{
  /* 0,25 → 1,25 mm : à 10 % près il faut ln(5)/ln(1,1) ≈ 17 plages, quel que soit le sens */
  const e=v=>({g:v,d:v});
  const aller=simPlagesDe(20,u=>e(0.25+u)).plages, retour=simPlagesDe(20,u=>e(1.25-u)).plages;
  for(const [nom,p,g] of [["aller",aller,u=>0.25+u],["retour",retour,u=>1.25-u]]){
    if(p.length<12)throw new Error(nom+" : "+p.length+" plage(s)");
    for(const q of p){
      const r=Math.max(g(q.u1),g(q.u2))/q.g;
      if(r>1.2)throw new Error(nom+" : une plage couvre des écarts d'un rapport "+r.toFixed(2));
    }
  }
});

T("JS-5 : l'arrosage s'écarte de la piste voisine, l'écart se mesure au-delà",()=>{
  simCarte(); S.zones=[]; simZone("GND",1,1,59,39);
  S.tracks.push({l:0,net:"N$2",w:0.4,x1:SIM_X1,y1:SIM_Y+0.6,x2:SIM_X2,y2:SIM_Y+0.6}); touch();
  const o=simSegments().envoi;
  /* l'isolation d'un côté ; de l'autre 0,2 mm jusqu'à la voisine + 0,4 de cuivre + la même isolation */
  const e=[o[0].gap_left,o[0].gap_right].sort();
  if(o.length!==1||!(e[0]>0.1&&e[0]<0.4)||Math.abs(e[1]-e[0]-0.6)>0.01)throw new Error("écarts "+e+" sur "+o.length+" tronçon(s)");
});

T("JS-6 : un moignon posé sur le corps d'un segment est une dérivation",()=>{
  simCarte();
  S.tracks.push({l:0,net:"N$1",w:0.4,x1:30,y1:SIM_Y,x2:30,y2:SIM_Y+8});
  S.sel.tracks.add(S.tracks[S.tracks.length-1]); touch();
  if(simLotsDeTracks([...S.sel.tracks]).length!==1)throw new Error("un seul lot attendu");
  const env=simSegments().envoi;
  if(SIM_CHAINE_PCB.arrets.length!==1||SIM_CHAINE_PCB.arrets[0].branches!==3)
    throw new Error("dérivation non vue : "+JSON.stringify(SIM_CHAINE_PCB));
  if(env.length!==3||Math.abs(env.reduce((a,x)=>a+x.length,0)-48)>1e-3)
    throw new Error("trois tronçons, 48 mm : "+env.map(x=>x.length));
});

T("JS-10 : la cavité reçoit la permittivité du diélectrique entre ses deux plans",()=>{
  simCarte(); S.zones=[]; grandeZone(1,"GND",1,59); grandeZone(2,"VCC",1,59);
  S.tracks[0].x2=30; S.tracks.push({l:3,net:"N$1",w:0.4,x1:30,y1:SIM_Y,x2:50,y2:SIM_Y});
  S.vias=[{x:30,y:SIM_Y,d:0.6,drill:0.3,a:0,b:3,net:"N$1"}];
  S.sel.tracks.add(S.tracks[1]); touch();
  const er=[0,1,2].map(i=>diAt(i).er), v=simDocPcb([...S.sel.tracks],simSaisie()).doc.vias[0];
  if(er[0]===er[1])throw new Error("le cas ne distingue rien : "+er);
  if(v.er_plans!==er[1])throw new Error("εr "+v.er_plans+" envoyé, "+er[1]+" entre Inner 1 et Inner 2");
});

T("JS-8 : 50 Ω vers la masse n'est pas une terminaison série",()=>{
  simCarte();
  const r=mkFp("R9","50","0805",2); r.nets={1:"N$1",2:"GND"}; S.fps.push(r); touch();
  if(SIM_PCB.schemaInfosNet("N$1").rTerm!=null)throw new Error("terminaison série annoncée vers GND");
  r.nets={1:"N$1",2:"N$1_IN"}; touch();
  if(SIM_PCB.schemaInfosNet("N$1").rTerm!==50)throw new Error("la vraie résistance série est perdue");
});

T("JS-2, PI-7 : un résultat ne survit pas à une modification faite depuis un autre onglet",()=>{
  simCarte();
  const g={a:SIM.analyse,f:SIM.famille,o:SIM.ouvert,b:SIM_BUS.result,p:SIM_PDN.result,pr:SIM_PDN.rail,x:SIM_XT.res,s:SIM.suivre};
  try{
    SIM.ouvert=true; SIM.suivre=false; SIM.famille="si"; SIM.analyse="bus";
    SIM.res={segments:[]}; SIM_BUS.result=null; SIM_XT.res={}; SIM_PDN.result={};
    simRendre();
    simRafraichir(true);
    if(!SIM_XT.res||!SIM_PDN.result)throw new Error("un résultat valable a été jeté");
    SIM.res={segments:[]}; simRendre();
    S.tracks[0].w=1.2; touch(); simRafraichir(true);
    if(SIM.res||SIM_XT.res||SIM_PDN.result)
      throw new Error("encore là : "+[SIM.res&&"impédance",SIM_XT.res&&"crosstalk",SIM_PDN.result&&"PDN"].filter(Boolean));
    /* onglet PDN ouvert, « suivre » décoché : la fiche dit le résultat périmé */
    SIM.famille="pi"; SIM.analyse="pdn"; SIM_PDN.rail="+3V3"; simCalculerPDN(); simRendre();
    if(!SIM_PDN.result)throw new Error("le calcul PDN n'a rien rendu : "+SIM_PDN.erreur);
    simRafraichir(true);
    if(!SIM_PDN.result)throw new Error("PDN jeté sans que la carte change");
    S.tracks[0].w=0.9; touch(); simRafraichir(true);
    const fiche=$("simSortie").innerHTML;
    if(SIM_PDN.result||!/La carte a changé/.test(fiche)||/Sélectionnez un rail/.test(fiche))
      throw new Error("fiche PDN périmée : "+fiche.slice(0,120));
  }finally{
    SIM.res=null; SIM.err=""; SIM.analyse=g.a; SIM.famille=g.f; SIM.ouvert=g.o; SIM.suivre=g.s;
    SIM_BUS.result=g.b; SIM_PDN.result=g.p; SIM_PDN.rail=g.pr; SIM_PDN.erreur=null; SIM_XT.res=g.x; SIM_XT.err="";
  }
});

if(require.main===module)require("./commun.js").fin();
