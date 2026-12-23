/* =============================================================================
   editeur-pcb/test/essais-sim-couplage.js
   Banc d'essai de l'éditeur PCB — lots, voisinage, fiches de couplage et
   crosstalk.
   Lancé dans l'ordre par harness.js ; seul : node editeur-pcb/test/essais-sim-couplage.js
   (ou node editeur-pcb/test/harness.js sim-couplage).
   ============================================================================= */
"use strict";
const {T,carte4c,SIM_Y,SIM_X1,SIM_X2,SIM_W,simCarte,simCarteDesordre,xtDecorChaleur}=require("./commun.js");

/* --------------------------------------------------------------------------
   LES LOTS : PLUSIEURS MORCEAUX SÉLECTIONNÉS, UN RÉSULTAT CHACUN
   --------------------------------------------------------------------------
   LE CAS QUI L'A DEMANDÉ. Une ligne RF de 50 Ω coupée par trois condensateurs
   de liaison n'est pas un net mais quatre, bout à bout. Ctrl+clic prenait déjà
   les quatre morceaux — la sélection de l'éditeur est additive depuis toujours
   — mais ils partaient dans un SEUL document, où le serveur voyait une liaison
   rompue et refusait la cascade. À juste titre : entre deux morceaux il y a un
   boîtier, dont ce panneau ne sait rien. On les envoie donc séparément.

   CE QU'ON ÉPROUVE : que ce qui se touche reste ensemble, que ce qui ne se
   touche pas se sépare, et que chaque document ne porte que SES tronçons.
   -------------------------------------------------------------------------- */

/* Une ligne coupée en trois par deux condensateurs : trois nets, trois
   morceaux de 10 mm, séparés de 2 mm. */
function simLigneCoupee(){
  carte4c();
  S.cuts=[]; S.vias=[];
  clearSel();
  const t=[];
  [["RF1",10,20],["RF2",22,32],["RF3",34,44]].forEach(function(d){
    const p={l:0, net:d[0], w:SIM_W, x1:d[1], y1:SIM_Y, x2:d[2], y2:SIM_Y};
    S.tracks.push(p); S.sel.tracks.add(p); t.push(p);
  });
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  touch();
  return t;
}

T("ce qui ne se touche pas fait un lot chacun ; ce qui se touche, un seul lot",()=>{
  const t=simLigneCoupee();
  let lots=simLotsDeTracks(t);
  if(lots.length!==3)throw new Error("trois lots attendus, "+lots.length);
  if(lots.map(l=>l[0].net).join(",")!=="RF1,RF2,RF3")
    throw new Error("les lots suivent l'ordre de la sélection : "+
                    lots.map(l=>l[0].net).join(","));

  /* DEUX TRONÇONS BOUT À BOUT DU MÊME NET : un seul parcours, donc un seul lot.
     C'est ce qui garde intact le geste ordinaire — Maj+clic sur une piste de
     cinquante segments ne doit pas partir en cinquante requêtes. */
  carte4c(); S.cuts=[]; S.vias=[]; clearSel();
  const a={l:0, net:"N$1", w:SIM_W, x1:10, y1:SIM_Y, x2:20, y2:SIM_Y};
  const b={l:0, net:"N$1", w:SIM_W, x1:20, y1:SIM_Y, x2:30, y2:SIM_Y};
  for(const p of [a,b]){S.tracks.push(p);S.sel.tracks.add(p);}
  touch();
  lots=simLotsDeTracks([a,b]);
  if(lots.length!==1)throw new Error("un seul lot attendu, "+lots.length);

  /* MÊME POINT, NETS DIFFÉRENTS : deux lots. Deux pistes de nets distincts qui
     se rejoignent au même XY ne sont pas la même liaison — c'est le cas d'une
     piste qui passe au ras d'une pastille voisine. */
  b.net="N$2"; touch();
  lots=simLotsDeTracks([a,b]);
  if(lots.length!==2)
    throw new Error("nets différents au même point : deux lots, pas "+
                    lots.length);
});

T("un lot par morceau, et chaque document ne porte que ses tronçons",()=>{
  simLigneCoupee();
  const r=SIM_PCB.problemes(simSaisie());
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.lots.length!==3)throw new Error("trois lots attendus, "+r.lots.length);
  if(r.lots.map(p=>p.doc.net).join(",")!=="RF1,RF2,RF3")
    throw new Error("nets des lots : "+r.lots.map(p=>p.doc.net).join(","));
  for(const p of r.lots){
    const o=p.doc.geometry.objects;
    if(o.length!==1)
      throw new Error("un tronçon par lot, "+o.length+" pour "+p.doc.net);
    if(Math.abs(o[0].length-10)>1e-6)
      throw new Error("longueur "+o[0].length+" au lieu de 10");
    if(o[0].net!==p.doc.net)
      throw new Error("le tronçon d'un lot appartient à son net");
    if(!p.titre||p.titre.indexOf(p.doc.net)<0)
      throw new Error("le titre du lot doit nommer son net : "+p.titre);
  }
});

T("une liaison continue reste un seul lot, et le document est celui d'avant",()=>{
  /* LA NON-RÉGRESSION QUI COMPTE : trois tronçons colinéaires du même net —
     le geste de tous les jours — doivent rendre UN lot, et le même document
     que `probleme` rendait avant les lots. */
  simCarteDesordre(false);
  const r=SIM_PCB.problemes(simSaisie());
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.lots.length!==1)throw new Error("un seul lot attendu, "+r.lots.length);
  const seul=SIM_PCB.probleme(simSaisie());
  const a=JSON.stringify(r.lots[0].doc.geometry.objects);
  const b=JSON.stringify(seul.doc.geometry.objects);
  if(a!==b)throw new Error("les deux chemins doivent rendre le même document");
});

T("au-delà du plafond, tout part dans un seul document — et la note le dit",()=>{
  /* AUCUN PLAFOND SILENCIEUX. Un Ctrl+A sur une carte entière ne doit pas
     devenir dix-sept allers-retours au serveur : on retombe sur le
     comportement d'avant, en disant que la comparaison n'a pas eu lieu. */
  carte4c(); S.cuts=[]; S.vias=[]; clearSel();
  for(let i=0;i<SIM_LOTS_MAX+1;i++){
    const p={l:0, net:"RF"+i, w:SIM_W,
             x1:2+i*3, y1:SIM_Y, x2:4+i*3, y2:SIM_Y};
    S.tracks.push(p); S.sel.tracks.add(p);
  }
  touch();
  const r=SIM_PCB.problemes(simSaisie());
  if(r.erreur)throw new Error("refus inattendu : "+r.erreur);
  if(r.lots.length!==1)
    throw new Error("un seul document attendu au-delà du plafond, "+
                    r.lots.length);
  if(!r.lots[0].notes.some(n=>/morceaux qui ne se touchent pas/.test(n)))
    throw new Error("la note manque : "+JSON.stringify(r.lots[0].notes));
  if(r.lots[0].doc.geometry.objects.length!==SIM_LOTS_MAX+1)
    throw new Error("le document unique porte tous les tronçons, "+
                    r.lots[0].doc.geometry.objects.length);
});

T("chaque lot chaîne ses propres tronçons, sans regarder ceux du voisin",()=>{
  /* CE QUI SERAIT FAUX SANS LE DÉCOUPAGE : `simChainerPcb` cherche un bout
     LIBRE pour partir, et sur une sélection en trois morceaux il en trouve six.
     La marche s'arrêtait au premier morceau et les deux autres repartaient dans
     l'ordre du document, en « orphelines » — donc sans via accroché et sans
     cascade. Un lot par morceau, et chaque marche retrouve un parcours. */
  const t=simLigneCoupee();
  for(const p of simLotsDeTracks(t)){
    simChainerPcb(p);
    if(SIM_CHAINE_PCB.orphelines)
      throw new Error("un lot d'un seul parcours ne laisse pas d'orpheline : "+
                      SIM_CHAINE_PCB.orphelines);
    if(SIM_CHAINE_PCB.arrets.length)
      throw new Error("un lot d'un seul parcours ne se ramifie pas");
  }
});

/* --------------------------------------------------------------------------
   LE VOISINAGE — CE QUI PART POUR LA DIAPHONIE ET LA Z DIFFÉRENTIELLE
   --------------------------------------------------------------------------
   L'AGRESSEUR N'EST JAMAIS DANS LA SÉLECTION, et l'autre moitié d'une paire
   non plus : sans ce que la page joint au document, les deux onglets n'ont
   rien à calculer. Ce que ces cas verrouillent est le CONTRAT, pas la
   physique — le serveur apparie et chiffre, le banc de `rust/em` le
   mesure. Ici : ce qui part, ce qui ne part pas, et sous quel format.
   -------------------------------------------------------------------------- */

/* La piste d'essai, plus une voisine parallèle à `dy` millimètres d'axe. */
function simCarteVoisine(dy,net,couche){
  const t=simCarte();
  S.tracks.push({l:(couche==null?0:couche), net:net||"AGR", w:SIM_W,
                 x1:SIM_X1, y1:SIM_Y+dy, x2:SIM_X2, y2:SIM_Y+dy});
  touch();
  return t;
}

T("le cuivre qui longe la sélection part avec le problème",()=>{
  simCarteVoisine(0.65);
  const v=simVoisinagePcb();
  if(v.length!==1)
    throw new Error(v.length+" tronçon(s) de voisinage au lieu de 1");
  const o=v[0];
  if(o.net!=="AGR")throw new Error("net « "+o.net+" »");
  if(o.layer!==0)throw new Error("couche "+o.layer);
  if(Math.abs(o.width-SIM_W)>1e-9)throw new Error("largeur "+o.width);
  if(!(o.copper_thickness>0))
    throw new Error("le voisinage part sans épaisseur de cuivre");
  if(Math.abs(o.start[1]-(SIM_Y+0.65))>1e-6)
    throw new Error("la voisine est envoyée en y="+o.start[1]);
  /* ET IL ATTEINT LE DOCUMENT, avec les paires déclarées et le temps de
     montée : c'est ce que le serveur lit, et rien d'autre. */
  const d=SIM_PCB.probleme(simSaisie()).doc;
  if(!d.voisinage||d.voisinage.length!==1)
    throw new Error("le document n'emporte pas le voisinage : "+
                    JSON.stringify(d.voisinage));
  if(!("paires" in d))throw new Error("le document ne porte pas les paires");
  if(!("temps_montee" in d.analyse))
    throw new Error("l'analyse ne porte pas le temps de montée");
});

T("ce qui ne peut pas longer ne part pas",()=>{
  /* TROIS EXCLUSIONS, et elles sont toutes les trois du ressort de la page :
     la sélection elle-même — un conducteur ne s'agresse pas —, une autre
     couche de cuivre, et ce qui est hors de portée. Le reste (parallélisme,
     recouvrement, écart exact) est au serveur, qui le fait pour les deux
     outils à la fois. */
  simCarteVoisine(40.0);                       /* bien au-delà des 3 mm */
  if(simVoisinagePcb().length)
    throw new Error("une piste à 40 mm est envoyée comme voisine");

  simCarteVoisine(0.65,"AGR",2);               /* couche 1 de cuivre */
  if(simVoisinagePcb().length)
    throw new Error("une piste d'une autre couche est envoyée comme voisine");

  const t=simCarteVoisine(0.65);
  S.sel.tracks.add(S.tracks[S.tracks.length-1]);   /* les deux sélectionnées */
  touch();
  if(simVoisinagePcb().length)
    throw new Error("une piste sélectionnée est envoyée comme sa propre voisine");
  if(!t)throw new Error("la carte d'essai n'a pas été montée");
});

T("un arc voisin part en cordes, comme partout ailleurs",()=>{
  /* LE SERVEUR NE SAIT APPARIER QUE DES SEGMENTS DROITS. Une piste courbe qui
     partirait comme un seul segment de sa corde décrirait un longement qui
     n'existe pas — et `trkSegs` est déjà la conversion que tout le reste de
     l'éditeur emploie. */
  simCarte();
  S.tracks.push({l:0, net:"ARC", w:SIM_W, ca:Math.PI/2,
                 x1:SIM_X1+5, y1:SIM_Y+1.0, x2:SIM_X1+10, y2:SIM_Y+1.5});
  touch();
  const v=simVoisinagePcb();
  if(v.length<2)
    throw new Error("un arc voisin part en "+v.length+" tronçon(s)");
  for(const o of v)
    if(!(o.start&&o.end&&o.start.length===2))
      throw new Error("un tronçon de voisinage mal formé : "+JSON.stringify(o));
});

T("les paires déclarées dans l'éditeur partent avec le problème",()=>{
  /* LE SERVEUR SAIT RECONNAÎTRE _P/_N, mais une paire déclarée à la main ne
     suit pas forcément une convention de nommage. C'est la page qui détient
     cette vérité-là, et elle doit la joindre. */
  simCarteVoisine(0.65,"BETA");
  S.dpPairs=[{id:1,name:"P1",p:"N$1",n:"BETA"}];
  touch();
  const paires=simPairesPcb();
  if(paires.length!==1||paires[0][0]!=="N$1"||paires[0][1]!=="BETA")
    throw new Error("paires envoyées : "+JSON.stringify(paires));
  S.dpPairs=[];
});

/* --------------------------------------------------------------------------
   LES DEUX FICHES DE COUPLAGE
   --------------------------------------------------------------------------
   ELLES LISENT LA MÊME LISTE et n'en montrent pas les mêmes colonnes : c'est
   tout l'intérêt d'avoir résolu UNE section à deux conducteurs. Ce qu'on
   vérifie ici est ce qu'aucun banc Rust ne peut voir — que la fiche se monte
   sans lever sur un résultat réel, qu'elle juge dans le bon sens, et qu'elle
   distingue les trois silences possibles (pas de serveur, pas de voisinage,
   rien qui longe) au lieu d'afficher une page vide qui ressemble à « aucun
   problème ».
   -------------------------------------------------------------------------- */

/* Un résultat de serveur, réduit à ce que les deux fiches lisent. */
function simResCouplage(paires,voisinage){
  const sec=(paires||[]).length
    ? [{couche:0, net:"USB_DP", topo:"micro", h:0.2, er:4.3,
        ecart_g:1.5, ecart_d:0, gap_g:2, gap_d:0, gardes:0, ecartes:[],
        raison:"", z0_selection:57.1,
        conducteurs:[{net:"USB_DP", x:0, largeur:0.25, selection:true,
                      garde:false}].concat(
          (paires||[]).map((f,k)=>({net:f.net_voisin, x:-0.5*(k+1),
                                    largeur:0.25, selection:false,
                                    garde:false})))}]
    : [];
  return {f_centre:1e9, reference_nets:["GND"], segments:[],
          couplage:{paires:paires||[], sections:sec, temps_montee:70e-12,
                    temps_montee_source:"deduit de la bande (0,35 / f_max)",
                    voisinage:(voisinage==null?12:voisinage),
                    longements:(paires||[]).length,
                    hypotheses:["La section couplée est résolue SANS masse "+
                                "coplanaire."]}};
}
function simPaireEssai(sur){
  return Object.assign({
    couche:0, nom_couche:"Top", net:"USB_DP", net_voisin:"USB_DM",
    longueur:25, ecart:0.25, ecart_min:0.25, largeur:0.25,
    largeur_voisine:0.25, troncons:1, deux_cotes:false, differentielle:true,
    raison:"", topo:"micro", h:0.2, er:4.3,
    z_diff:99.3, z_commune:32.5, z_impair:49.7, z_pair:65.0,
    eps_eff_impair:3.17, eps_eff_pair:3.58, cote:"gauche",
    z0:57.1, z0_voisine:57.1, k_c:0.104, k_l:0.163,
    k_arriere:0.067, k_avant:-0.030, next:0.067, fext:-0.065,
    sature:true, longueur_saturation:5.7, retard:1.5e-10,
    /* LES DEUX SENS : le serveur les rend tous les deux depuis la MÊME
       matrice. `next`/`fext` en tête de fiche répètent le sens REÇU, qui est
       celui qui juge. */
    recu:{next:0.067, fext:-0.065, k_c:0.104, k_l:0.163, k_arriere:0.067,
          k_avant:-0.030, sature:true, longueur_saturation:5.7,
          retard:1.5e-10},
    emis:{next:0.066, fext:-0.068, k_c:0.101, k_l:0.161, k_arriere:0.066,
          k_avant:-0.030, sature:true, longueur_saturation:5.7,
          retard:1.5e-10}
  },sur||{});
}

T("la fiche de Z différentielle juge contre la cible, et nomme la paire",()=>{
  SIM.res=simResCouplage([simPaireEssai()]);
  SIM.saisie.cibleDiff=100; SIM.saisie.tolDiffPct=10;
  let h=simFicheDiff();
  if(!/dans la tolérance/.test(h))
    throw new Error("99,3 Ω sur une cible de 100 ± 10 devrait passer : "+
                    h.slice(0,200));
  if(h.indexOf("USB_DP")<0||h.indexOf("USB_DM")<0)
    throw new Error("la fiche ne nomme pas les deux nets");
  if(h.indexOf("Top")<0)
    throw new Error("la fiche n'écrit pas le nom de couche");

  /* MÊME PAIRE, CIBLE DÉPLACÉE : le verdict doit basculer, sans recalcul. */
  SIM.saisie.cibleDiff=85;
  h=simFicheDiff();
  if(!/hors tolérance/.test(h))
    throw new Error("99,3 Ω sur une cible de 85 ± 8,5 devrait être refusée");
  SIM.saisie.cibleDiff=100;
  SIM.res=null;
});

T("un longement qui n'est pas une paire est rangé à part",()=>{
  SIM.res=simResCouplage([simPaireEssai({net_voisin:"CLK",
                                         differentielle:false})]);
  const h=simFicheDiff();
  if(!/Aucune paire différentielle reconnue/.test(h))
    throw new Error("le verdict devrait dire qu'aucune paire n'est reconnue");
  if(h.indexOf("ce ne sont pas des paires")<0)
    throw new Error("le longement devrait être rangé sous son propre titre");
  /* ET SON IMPÉDANCE RESTE ÉCRITE : deux pistes qui se longent ONT un mode
     impair, et le taire priverait d'un renseignement juste. */
  if(h.indexOf("99,3")<0&&h.indexOf("99.3")<0)
    throw new Error("Z_diff n'est plus écrite : "+h.slice(0,300));
  SIM.res=null;
});


/* ==========================================================================
   LE BALAYAGE — LA MÉTHODE DU CROSSTALK SCANNER
   --------------------------------------------------------------------------
   CE QUE CES CAS DÉFENDENT : que le mode par défaut ne demande RIEN. C'est la
   raison d'être du balayage — K_NEXT et K_FEXT sortent de la seule géométrie
   de la section —, et c'est aussi ce qui se perd le plus facilement : il
   suffit qu'un champ du mode budget reste dans le corps du panneau pour que
   la promesse tombe sans qu'aucun chiffre ne bouge.
   ========================================================================== */

/* Un résultat qui porte SON balayage, à côté de ce que le mode budget lit. */
function simResScan(classes){
  const paires=Object.keys(classes||{}).map((net,k)=>simPaireEssai({
    net_voisin:net, differentielle:false,
    scan:{k_next:classes[net].kn, k_fext:classes[net].kf,
          classe:classes[net].c, ecart:0.15+0.1*k, source:"serre"}}));
  const r=simResCouplage(paires);
  const cl=Object.values(classes||{});
  r.couplage.scan={
    seuils:{next_alerte:0.01, next_violation:0.025,
            fext_alerte:0.10, fext_violation:0.15},
    chiffrees:cl.length,
    violations:cl.filter(x=>x.c==="violation").length,
    alertes:cl.filter(x=>x.c==="alerte").length};
  return r;
}


/* ==========================================================================
   LES DEUX CARTES DE CHALEUR DU COUPLAGE, ET LA PAIRE CHOISIE A LA MAIN
   ========================================================================== */

/* Un resultat qui porte SA carte de chaleur, alignee sur les objets. */
function simResChaleur(chaleur,paires){
  const r=simResCouplage(paires||[simPaireEssai()]);
  r.segments=chaleur.map(()=>({z0:50, longueur:10, couche:0,
                               nom_couche:"Top"}));
  r.couplage.chaleur=chaleur;
  return r;
}
function simObjetsBidon(n){
  const out=[];
  for(let i=0;i<n;i++)out.push({trk:{w:0.25}, u1:0, u2:1, couche:"Top"});
  return out;
}
function simCh(sur){
  return Object.assign({net:"USB_DP", couche:0, bruit:0.01, pire:0.01,
                        agresseur:"USB_DM", ecart:0.25, longueur:10,
                        agresseurs:[], z_diff:100, z_diff_net:"USB_DM",
                        z_diff_declare:true},sur||{});
}

T("chaque analyse déclare CE qu'elle peint, et pas une autre grandeur",()=>{
  const attendu={impedance:"z", diff:"zdiff", retour:"", dc:""};
  /* L'ONGLET « DIAPHONIE » A DISPARU AVEC SA CARTE : le crosstalk répond seul
     au couplage, et deux verdicts concurrents sur le même cuivre — obtenus
     par deux physiques — ne s'arbitrent pas. */
  if(SIM_ANALYSES.diaphonie)
    throw new Error("l'analyse Diaphonie est encore au registre");
  for(const cle of Object.keys(attendu)){
    const a=SIM_ANALYSES[cle];
    if(!a)throw new Error("analyse absente : "+cle);
    if((a.carte||"")!==attendu[cle])
      throw new Error(cle+" peint « "+(a.carte||"")+" » au lieu de « "+
                      attendu[cle]+" »");
  }
  /* `peint` RESTE LA CARTE DES Z₀, ET ELLE SEULE : la mettre à vrai ailleurs
     ferait apparaître des ohms sous une fiche qui parle de pourcentages. */
  for(const cle of ["diff","retour","dc"])
    if(SIM_ANALYSES[cle].peint)
      throw new Error(cle+" repeint la carte des Z₀");
});

T("la paire choisie à la main part avec le document, comme une déclarée",()=>{
  /* LE CAS QUE LA DÉTECTION RATE, et il est courant : deux nets qui forment
     une paire sans en porter les suffixes. « N$1 » et « AGR » ne sont ni
     _P/_N, ni +/−, ni déclarés dans l'éditeur — la fiche les rangeait donc
     sous « ce ne sont pas des paires », avec des impédances pourtant justes. */
  simCarteVoisine(0.65);
  const soi=SIM_PCB.probleme(simSaisie()).doc.net;

  SIM.saisie.paireN="";
  let d=simDocFinir(SIM_PCB.probleme(simSaisie()).doc);
  if((d.paires||[]).some(c=>c.indexOf("AGR")>=0))
    throw new Error("une paire est déclarée alors que rien ne l'a demandée");

  /* AVEC LE CHOIX : le net désigné voyage dans `doc.paires`, au même endroit
     et au même format que ceux de l'éditeur — le serveur ne les distingue
     pas, et c'est ce qui fait de celle-ci LA paire, carte de chaleur
     comprise. */
  SIM.saisie.paireN="AGR";
  d=simDocFinir(SIM_PCB.probleme(simSaisie()).doc);
  if(!(d.paires||[]).some(c=>c[0]===soi&&c[1]==="AGR"))
    throw new Error("la paire choisie n'est pas dans le document : "+
                    JSON.stringify(d.paires));
  /* ELLE PASSE EN TÊTE : un choix explicite prime sur une convention. */
  if(d.paires[0][1]!=="AGR")
    throw new Error("le choix explicite ne passe pas devant");

  SIM.saisie.paireN="";
});


/* ==========================================================================
   LES TERMINAISONS, LE SEUIL EN MILLIVOLTS, ET LE BUDGET DE LA SÉLECTION
   --------------------------------------------------------------------------
   Trois choses que le tableau seul ne montre pas et qui décident pourtant :
     · c'est ce que chaque BOUT voit qui juge, pas l'amplitude engendrée ;
     · un seuil en millivolts REMPLACE le pourcentage, il ne s'y ajoute pas ;
     · la sélection, elle, cumule ce qu'elle prend — et c'est le seul total de
       cette fiche qui décrive une tension existant quelque part.
   ========================================================================== */

/* Un longement qui porte les deux bouts, comme le serveur les rend désormais. */
function simTermEssai(sur){
  const f=simPaireEssai(Object.assign({differentielle:false},sur||{}));
  f.emis=Object.assign({next:0.02, fext:-0.01, sature:true,
                        longueur_saturation:5.7,
                        bout_proche:0.021, bout_lointain:0.090,
                        proche_direct:0.021, proche_reflechi:0,
                        lointain_direct:-0.020, lointain_reflechi:-0.070,
                        resonne:false, pire:0.090},(sur&&sur.emis)||{});
  f.recu=Object.assign({next:0.02, fext:-0.01, sature:true,
                        longueur_saturation:5.7,
                        bout_proche:0.010, bout_lointain:0.030,
                        pire:0.030},(sur&&sur.recu)||{});
  return f;
}

/* ==========================================================================
   CROSSTALK — OÙ le couplage se fabrique
   --------------------------------------------------------------------------
   CE QUE CES CAS DÉFENDENT, ET C'EST TOUJOURS LA MÊME CHOSE : que rien ne se
   devine en silence. Toute la chaîne — matrice S, fenêtre, IFFT, axe de
   position — rend une carte lisse et colorée QUELLE QUE SOIT l'erreur qu'on y
   glisse. Un mapping de ports non confirmé, une liste de zones vide sous un
   contrôle qui n'a jamais eu lieu, un pourcentage envoyé là où le serveur
   attend une fraction : aucun ne lève, aucun ne se voit, et tous rendent une
   carte parfaitement crédible.
   ========================================================================== */

T("l'onglet Crosstalk est déclaré, et il ne peint pas le cuivre",()=>{
  const a=SIM_ANALYSES.crosstalk;
  if(!a)throw new Error("l'analyse n'est pas au registre");
  for(const cle of ["corps","brancher","rendre"])
    if(typeof a[cle]!=="function")
      throw new Error("l'analyse ne déclare pas "+cle);
  /* `peint` COMMANDE simZActif(), donc la carte de chaleur des IMPÉDANCES. Le
     mettre à vrai ferait apparaître des ohms sur le cuivre sous une fiche qui
     parle de positions. */
  if(a.peint)throw new Error("l'onglet Crosstalk ne peint pas les Z₀");
  /* ET IL N'A PAS DE `carte` NON PLUS : sa carte de chaleur est une figure du
     PANNEAU, une ligne par victime sur un axe commun. Deux victimes sur deux
     tracés différents ne se comparent qu'alignées. */
  if(a.carte)throw new Error("l'onglet Crosstalk ne peint aucune grandeur "+
                             "sur le cuivre : "+a.carte);
  const si=SIM_FAMILLES.find(f=>f.cle==="si");
  if(si.analyses.indexOf("crosstalk")<0)
    throw new Error("l'onglet doit être dans la famille SI");
  /* IL SUIT « Z DIFFÉRENTIELLE », ET IL A PRIS LA PLACE DE « DIAPHONIE » :
     les deux répondaient à la même question, la seconde sans dire où. */
  if(si.analyses.indexOf("crosstalk")!==si.analyses.indexOf("diff")+1)
    throw new Error("Crosstalk doit suivre Z différentielle : "+
                    si.analyses.join(","));
  if(si.analyses.indexOf("diaphonie")>=0)
    throw new Error("l'onglet Diaphonie est encore dans la famille SI");
});

T("le corps porte le front, les seuils DRC et la carte entière",()=>{
  const corps=simCorpsCrosstalk();
  /* NIVEAU 2 : le front de la piste (vide = classe du net), la confirmation,
     les deux seuils DRC, la présélection repliée, et le t_r global de toute
     la carte. Plus de bande, de fenêtre, de ports ni d'amplitude. */
  for(const id of ["simXtTr","simXtSeuil","simXtOrange","simXtRouge",
                   "simXtDist","simXtLong","simXtAdj","simXtRisque",
                   "simXtTrCarte"])
    if(corps.indexOf('id="'+id+'"')<0)
      throw new Error("réglage manquant : "+id);
  for(const id of ["simF2","simN","simXtFen","simXtPad","simSwing",
                   "simBruit","simMarge","simXtModeSimple","simXtModePrecis",
                   "simXtSnp","simXtVit"])
    if(corps.indexOf('id="'+id+'"')>=0)
      throw new Error("l'analyse électrique a laissé « "+id+" »");
  for(const id of ["simXtGo","simXtCarteGo","simXtCsv","simXtJson",
                   "simXtRapport","simXtCarteCsv"])
    if(corps.indexOf('id="'+id+'"')<0)
      throw new Error("commande manquante : "+id);
  if(/type="file"/.test(corps))
    throw new Error("aucun fichier ne s'importe ici");
});

T("les réglages partent dans les unités du serveur, jamais dans celles de l'écran",()=>{
  const garde=JSON.parse(JSON.stringify(SIM_XT.saisie));
  const gc=JSON.parse(JSON.stringify(SIM_CARTE.reglages));
  SIM_XT.saisie.tr=0; SIM_XT.saisie.seuil=-40; SIM_XT.saisie.risque=50;
  SIM_CARTE.reglages.xt_orange=3; SIM_CARTE.reglages.xt_rouge=7;
  let r=simXtReglages();
  /* LES POUR-CENT DEVIENNENT DES FRACTIONS, le front part en secondes, et
     vide veut dire « déduis-le de la classe » : zéro. */
  if(Math.abs(r.seuil_orange-0.03)>1e-12||Math.abs(r.seuil_rouge-0.07)>1e-12)
    throw new Error("3 % et 7 % doivent partir en 0,03 et 0,07 : "+
                    JSON.stringify(r));
  if(r.t_r!==0)throw new Error("un front vide part à zéro : "+r.t_r);
  if(r.seuil_db!==-40)throw new Error("le seuil part en décibels : "+r.seuil_db);
  if(Math.abs(r.risque-0.5)>1e-12)throw new Error("risque : "+r.risque);
  if(!r.tr_classes||!(r.tr_classes.Rapide>0))
    throw new Error("les fronts des classes doivent partir avec : "+
                    JSON.stringify(r.tr_classes));
  SIM_XT.saisie.tr=250e-12;
  r=simXtReglages();
  if(Math.abs(r.t_r-250e-12)>1e-18)throw new Error("front saisi : "+r.t_r);
  SIM_XT.saisie=garde;
  Object.assign(SIM_CARTE.reglages,gc);
});


T("la carte réduit par le MAXIMUM, jamais par la moyenne",()=>{
  /* C'EST LE PIC QU'ON EST VENU VOIR. Une moyenne l'effacerait exactement là
     où il compte : un couplage local sur un millimètre au milieu de quarante
     disparaîtrait dans la case, et la carte dirait que tout va bien. */
  const v=[0,0,0,1,0,0,0,0];
  const r=simXtReduire(v,2);
  if(r.length!==2)throw new Error("deux cases attendues : "+r.length);
  if(r[0]!==1)throw new Error("le pic doit survivre à la réduction : "+r);
  if(simXtReduire([1,2,3],9).length!==3)
    throw new Error("on n'invente pas de colonnes quand il y en a moins");
});


/* ==========================================================================
   LA SOURCE EST LE DESIGN, ET LE MAPPING N'EST PLUS UNE SAISIE
   --------------------------------------------------------------------------
   Rien dans un .s6p ne dit que le port 3 est le bout proche de la victime de
   gauche. C'était la seule chose de ce panneau qu'on ne pouvait pas déduire,
   et elle coûtait une table à composer, une case à cocher et un refus total.
   Elle a disparu avec l'import : le serveur pose les ports à partir de la
   géométrie. Ce qui reste est un COMPTE RENDU, et il doit rester AFFICHÉ —
   c'est ce qui permet de vérifier que la piste qu'on appelle « la victime de
   gauche » est bien celle que le calcul appelle ainsi.
   ========================================================================== */

T("le document envoyé ne porte aucune matrice, ni bande, ni volts",()=>{
  for(const cle of ["fichier","nomFichier","nPorts","ports","confirme","mode"])
    if(cle in SIM_XT)
      throw new Error("l'état porte encore « "+cle+" »");
  const r=simXtReglages();
  for(const cle of ["touchstone","ports","mapping_confirme","fenetre",
                    "zero_pad","bande_auto","resolution_cible","z0",
                    "vitesses","agreger_agresseurs"])
    if(cle in r)
      throw new Error("les réglages portent encore « "+cle+" »");
});


/* ==========================================================================
   LES DEUX TABLEAUX, ET LA CARTE
   ========================================================================== */

/* Un résultat de crosstalk complet, pour juger la fiche sans serveur. */
function simXtResEssai(sur){
  const r={
    format:"cao-crosstalk-resultat-1", carte:"essai",
    agresseurs:["CLK"], principal:"CLK", longueur:40,
    methode:"niveau 2",
    etape0:{regardes:12, retenus:["VIC_G","VIC_D"],
      seuils:{distance_max:0.75, source:"déduit", hauteur:0.2,
              longueur_min_source:"déduit", couches_adjacentes:true},
      /* LE PROFIL D'ESPACEMENT : cinq points comme l'axe de la carte, et un
         TROU au départ — la victime de gauche ne longe pas avant 10 mm. Un
         trou n'est pas un zéro, et c'est ce que la fiche doit montrer. */
      espacements:{VIC_G:{valeurs:[null,0.2,0.2,0.55,0.55], median:0.2,
                          min:0.2, max:0.55, couverture:0.8}},
      candidats:[
        {net:"VIC_G", couche:0, nom_couche:"Top", type:"latéral", cote:"gauche",
         distance:0.2, longueur:30, retenu:true, raison:"", paire:false,
         role:"victime"},
        {net:"VIC_D", couche:0, nom_couche:"Top", type:"latéral", cote:"droite",
         distance:0.35, longueur:40, retenu:true, raison:"", paire:false,
         role:"victime"},
        {net:"LOIN", couche:0, nom_couche:"Top", type:"latéral", cote:"droite",
         distance:1.4, longueur:20, retenu:false, paire:false, role:"victime",
         raison:"à 1.400 mm, au-delà du seuil de 0.750 mm : vue mais non simulée"}]},
    t_r:1e-9, source_tr:"déduit de la classe « Rapide »", classe:"Rapide",
    seuils:{orange:0.03, rouge:0.07, confirmation_db:-40},
    statut:"rouge",
    couples:[
      {agresseur:"CLK", victime:"VIC_G", role:"victime", paire:false,
       distance:0.2, longement:30, type:"latéral", cote:"gauche",
       nom_couche:"Top", k_total:0.2, kb:0.1, kb_max:0.1, kf:0.03,
       next:0.08, next_pc:8, next_db:-21.9, fext:0.012, fext_pc:1.2,
       fext_db:-38.4, td_ps:400, t_sature_ps:800, sature:false,
       statut_next:"rouge", statut_fext:"vert", statut:"rouge",
       pire_db:-21.9, confirmee:true, raison:"", rang:1,
       superposee:false, longueur_superposee:0, mesure_partielle:false,
       non_calcule:false, resolution_next:0.1},
      {agresseur:"CLK", victime:"VIC_D", role:"victime", paire:false,
       distance:0.35, longement:40, type:"latéral", cote:"droite",
       nom_couche:"Top", k_total:0.0004, kb:0.0002, kb_max:0.0002, kf:0.0001,
       next:0.0001, next_pc:0.01, next_db:-80, fext:0.00002, fext_pc:0.002,
       fext_db:-94, td_ps:500, t_sature_ps:1000, sature:false,
       statut_next:"vert", statut_fext:"vert", statut:"vert",
       pire_db:-80, confirmee:false, rang:2,
       raison:"NEXT et FEXT sous le seuil de confirmation de -40.0 dB.",
       superposee:false, longueur_superposee:0, mesure_partielle:false,
       non_calcule:false, resolution_next:0.1}],
    victimes:["VIC_G"],
    carte_chaleur:{
      axe:[0,10,20,30,40],
      /* LES DEUX VICTIMES ONT LEURS COURBES, ET UNE SEULE EST CONFIRMÉE.
         C'est le cas qui compte : une candidate sous le seuil garde sa courbe
         — sans quoi une figure vide se lirait « aucun couplage » — mais elle
         ne porte aucun verdict, et elle ne s'allume pas toute seule tant qu'il
         y a une confirmée à regarder. */
      lignes:[{agresseur:"CLK", victime:"VIC_G", sens:"next", confirmee:true,
               valeurs:[0.001,0.08,0.08,0.03,0.005], max:0.08, max_db:-21.9,
               echantillons:5, resolution:10},
              {agresseur:"CLK", victime:"VIC_D", sens:"next", confirmee:false,
               valeurs:[0.0001,0.0001,0.0001,0.0001,0.0001], max:0.0001,
               max_db:-80, echantillons:5, resolution:10}],
      max:0.08, zones:sur||[],
      espacements:{VIC_G:{valeurs:[null,0.2,0.2,0.55,0.55], median:0.2,
                          min:0.2, max:0.55, couverture:0.8}}},
    masse:{seuil:0.75, source:"λ/10 à 20 GHz", longueur:40,
           mesure:["6 via(s) de couture repérés le long du parcours"],
           zones:sur||[]},
    reglages:{seuil_db:-40, seuil_orange:0.03, seuil_rouge:0.07, t_r:0},
    avertissements:[], hypotheses:["une hypothèse"]};
  return r;
}










T("les deux étapes zéro restent DEUX tableaux, et chacune garde ses chiffres",()=>{
  const garde={r:SIM_XT.res, e:SIM_XT.err};
  SIM_XT.res=simXtResEssai(); SIM_XT.err="";
  const h=simRendreCrosstalk();
  const i0a=h.indexOf("Étape 0a"), i0b=h.indexOf("Étape 0b");
  if(i0a<0||i0b<0)throw new Error("les deux étapes doivent être nommées");
  if(!(i0b<i0a))throw new Error("0b, la réponse, doit précéder 0a, le diagnostic");
  const iDetails=h.indexOf('<details class="simXtHyp"');
  if(!(iDetails>0&&i0b<iDetails))
    throw new Error("le tableau des victimes doit être HORS des dépliants");
  if(!(i0a>iDetails))throw new Error("l'étape 0a reste repliée");
  const iSvg=h.indexOf("<svg");
  if(!(iSvg>i0b&&iSvg<iDetails))
    throw new Error("la carte doit suivre le tableau, et rester dépliée");
  if(h.indexOf("LOIN")<0||h.indexOf("1,400")<0)
    throw new Error("l'écartée de 0a doit garder son chiffre mesuré");
  /* L'ÉCARTÉE DE 0b GARDE SES NIVEAUX : NEXT en %, en dB. */
  if(h.indexOf("VIC_D")<0||h.indexOf("-80,0")<0)
    throw new Error("l'écartée de 0b doit garder son niveau");
  if(h.indexOf("sous le seuil")<0)
    throw new Error("l'écartée de 0b doit dire POURQUOI");
  /* LE TUPLE DE DIAGNOSTIC : k_total, NEXT, FEXT, statut. */
  for(const m of ["k<sub>total</sub>","NEXT","FEXT","statut",
                  "simXtSt-rouge","20,00 %","8,00 %","1,20 %"])
    if(h.indexOf(m)<0)throw new Error("le tableau niveau 2 doit porter "+m);
  if(h.indexOf("écart médian")<0)
    throw new Error("le tableau 0a doit porter l'écart médian mesuré");
  SIM_XT.res=garde.r; SIM_XT.err=garde.e;
});

/* ==========================================================================
   LE PROFIL D'ESPACEMENT, ET SON RECOUPEMENT AVEC LA CARTE
   --------------------------------------------------------------------------
   UNE COURBE DE COUPLAGE SEULE NE SE VÉRIFIE PAS : elle a des pics, ils sont
   quelque part, et rien à l'écran ne dit s'ils sont à leur place. Le profil
   d'espacement vient de la GÉOMÉTRIE et non du calcul électromagnétique : les
   deux ne peuvent pas se tromper de la même façon, et c'est tout l'intérêt de
   les superposer.
   ========================================================================== */

T("l'espacement se réduit par le MINIMUM, et un trou reste un trou",()=>{
  /* L'INVERSE DU COUPLAGE, ET C'EST LA MÊME RÈGLE VUE DES DEUX CÔTÉS : dans
     une case, ce qui compte est le PIRE — et le pire d'un espacement est le
     plus PETIT. */
  const r=simXtReduireEsp([0.9,0.2,0.8,0.85],2);
  if(r[0]!==0.2)
    throw new Error("le resserrement doit survivre à la réduction : "+r);
  /* ET UNE CASE OÙ RIEN NE LONGE RESTE VIDE, surtout pas à zéro : un zéro se
     lirait comme un contact, et un pic dans un trou du profil est justement
     le plus fort des désaccords. */
  const t=simXtReduireEsp([null,null,0.3,0.3],2);
  if(t[0]!==null)throw new Error("un trou ne vaut pas zéro : "+t);
  if(t[1]!==0.3)throw new Error("le reste doit passer : "+t);
});




T("aucune coordonnée SVG ne porte de virgule décimale",()=>{
  /* CE DÉFAUT NE SE VOIT PAS EN LISANT LE CODE, ET IL COÛTE LE DESSIN ENTIER.
     `simNb` écrit la virgule décimale française — ce qu'il faut dans une fiche,
     et ce qu'un SVG ne sait pas lire : `x="123,45"` est un attribut invalide,
     ramené à zéro sans un mot, et `points="12,3 45,6"` se relit comme QUATRE
     nombres au lieu de deux paires. La carte devient alors un éventail de
     traits partant du même point, ce qui ressemble à un défaut de calcul et
     n'en est pas un. Une lecture de code ne l'attrape pas ; cet invariant si. */
  const garde={r:SIM_XT.res, e:SIM_XT.err, s:SIM_XT.sens, v:SIM_XT.espacement};
  const r=simXtResEssai([{type:"fente", s0:18, s1:19.5, detail:"fente"}]);
  r.desaccords=[{victime:"VIC_G", agresseur:"CLK", sens:"next", s:30,
                 niveau:1, niveau_db:-30, espacement:0.55, median:0.2,
                 rapport:2.75, tolerance:5.9, verdict:"inexplique", zone:"",
                 detail:"d"}];
  SIM_XT.res=r; SIM_XT.err=""; SIM_XT.sens="next"; SIM_XT.espacement=true;
  const svg=simRendreCrosstalk();
  /* LA VIRGULE EST UN SÉPARATEUR LÉGITIME dans `points` et dans `d` : ce qu'on
     interdit n'est pas la virgule, c'est la virgule ENTRE DEUX CHIFFRES d'un
     même nombre — qui fait lire trois nombres là où il en faut deux. On
     découpe donc en jetons numériques et l'on refuse ceux qui en portent. */
  const attrs=/\s(?:x|y|x1|y1|x2|y2|cx|cy|r|width|height|points|d)="([^"]*)"/g;
  let m;
  while((m=attrs.exec(svg))!==null)
    for(const jeton of (m[1].match(/-?\d+(?:[.,]\d+)?/g)||[]))
      if(jeton.indexOf(",")>=0)
        throw new Error("nombre à virgule dans une géométrie SVG : "+m[0]);
  SIM_XT.res=garde.r; SIM_XT.err=garde.e; SIM_XT.sens=garde.s;
  SIM_XT.espacement=garde.v;
});



T("la réglette dit COMBIEN à l'endroit désigné, et ne relance rien",()=>{
  /* UNE CARTE DE CHALEUR MONTRE OÙ, JAMAIS COMBIEN : on lit « c'est rouge »,
     on ne lit pas « 3,00 % ». C'est la lecture chiffrée qui répond, et c'est
     la même correction que la sonde de la chute DC a reçue. */
  const garde={r:SIM_XT.res, e:SIM_XT.err, p:SIM_XT.pos};
  SIM_XT.res=simXtResEssai(); SIM_XT.err=""; SIM_XT.pos=0;
  const h=simRendreCrosstalk();
  if(h.indexOf('id="simXtPos"')<0||h.indexOf('id="simXtLect"')<0)
    throw new Error("la réglette et sa lecture doivent exister");
  if(h.indexOf('id="simXtCur"')<0||h.indexOf("simXtPt")<0)
    throw new Error("le trait et les points doivent désigner le même endroit "+
                    "sur la piste et sur les deux courbes");
  /* L'AXE DE L'ESSAI VA DE 0 À 40 mm EN CINQ POINTS : le deuxième cran vaut
     10 mm, et le NEXT local y vaut 0,08 — soit 8,00 % de l'agresseur. */
  const lu=simXtLectureLignes(1);
  if(lu.indexOf("VIC_G")<0||lu.indexOf("8,00 %")<0)
    throw new Error("la lecture doit chiffrer le point désigné : "+lu);
  if(lu.indexOf("écart 0,200 mm")<0)
    throw new Error("l'écart mesuré se rappelle à côté du chiffre : c'est lui "+
                    "qui l'explique, ou ne l'explique pas");
  /* ET LÀ OÙ LA VICTIME NE LONGE PAS, on le dit plutôt que d'écrire un écart
     nul, qui se lirait comme un contact. */
  if(simXtLectureLignes(0).indexOf("ne longe pas ici")<0)
    throw new Error("un trou du profil se dit, il ne vaut pas zéro");
  /* BOUGER LE CURSEUR NE JETTE RIEN ET NE RELANCE RIEN : le résultat porte
     déjà tous les points. */
  simXtCurseurPoser(4);
  if(SIM_XT.res===null)throw new Error("la réglette ne doit rien jeter");
  if(Math.abs(SIM_XT.pos-1)>1e-9)
    throw new Error("le dernier cran est le bout du parcours : "+SIM_XT.pos);
  SIM_XT.res=garde.r; SIM_XT.err=garde.e; SIM_XT.pos=garde.p;
});

T("décocher une victime l'éteint partout, sans rien relancer",()=>{
  /* CINQ VICTIMES SUR UNE FIGURE, c'est cinq pistes, dix courbes et cinq
     lignes de lecture : lisible tant qu'on les regarde toutes, illisible dès
     qu'on en suit UNE. La case est donc ce qui permet de comparer, pas un
     filtre de confort — et elle vaut aussi pour le cuivre, sans quoi la carte
     montrerait une victime que la figure vient d'éteindre. */
  const garde={r:SIM_XT.res, e:SIM_XT.err, c:SIM_XT.caches};
  SIM_XT.res=simXtResEssai(); SIM_XT.err=""; SIM_XT.caches={};
  const avant=simRendreCrosstalk();
  if(avant.indexOf('data-xtvic="VIC_G"')<0)
    throw new Error("chaque victime doit avoir sa case");
  if(avant.indexOf("simXtCourbe")<0)
    throw new Error("cochée, ses courbes se tracent");
  if(!simXtVictimesVues().length)
    throw new Error("cochée, elle est peinte sur le cuivre");
  SIM_XT.caches={VIC_G:true};
  const apres=simRendreCrosstalk();
  if(apres.indexOf("simXtCourbe")>=0)
    throw new Error("décochée, ses courbes s'éteignent");
  if(simXtVictimesVues().length)
    throw new Error("décochée, elle n'est plus peinte sur le cuivre non plus");
  if(apres.indexOf('data-xtvic="VIC_G"')<0)
    throw new Error("sa case doit rester, sinon on ne peut plus la rallumer");
  if(SIM_XT.res===null)
    throw new Error("éteindre une victime ne doit rien jeter : les deux sens "+
                    "sont déjà dans le résultat");
  /* SES PLAGES SUR LE CUIVRE S'ÉTEIGNENT AVEC ELLE : c'est éprouvé plus bas,
     là où la géométrie du cuivre existe pour de bon. */
  SIM_XT.res=garde.r; SIM_XT.err=garde.e; SIM_XT.caches=garde.c||{};
});

T("une candidate sous le seuil garde ses courbes, et ne compte nulle part",()=>{
  /* UNE FIGURE VIDE EST LA PIRE DES RÉPONSES. « Aucun couple confirmé » avec
     rien à regarder se lit « aucun couplage », alors que le fait est « du
     couplage, sous le seuil que VOUS avez posé » — et le seuil, lui, ne se
     voit pas. Les courbes sont donc tracées dans tous les cas ; ce qui reste
     réservé aux confirmées est ce qui PORTE UN VERDICT. */
  const garde={r:SIM_XT.res, e:SIM_XT.err, c:SIM_XT.caches};
  SIM_XT.res=simXtResEssai(); SIM_XT.err=""; SIM_XT.caches={};
  const parNet={};
  for(const f of simXtFiches(SIM_XT.res))parNet[f.net]=f;
  if(!parNet.VIC_D)
    throw new Error("la candidate sous le seuil doit avoir sa fiche");
  if(parNet.VIC_D.confirmee||!parNet.VIC_G.confirmee)
    throw new Error("l'étiquette vient de la ligne tracée, pas d'ailleurs");
  /* ELLE ATTEND SA CASE, ET C'EST LA DEUXIÈME MOITIÉ DE LA RÈGLE : neuf
     candidates allumées d'office pour une seule qui compte donnent une figure
     illisible, ce qui n'est pas mieux qu'une figure vide. */
  if(!parNet.VIC_G.visible)
    throw new Error("une confirmée s'allume toute seule");
  if(parNet.VIC_D.visible)
    throw new Error("tant qu'il y a une confirmée à regarder, la candidate "+
                    "sous le seuil attend qu'on la coche");
  const h=simRendreCrosstalk();
  if(h.indexOf('data-xtvic="VIC_D"')<0)
    throw new Error("sa case doit exister, sinon on ne peut pas l'allumer");
  if(h.indexOf("sous le seuil")<0)
    throw new Error("sa case doit dire pourquoi elle est éteinte");
  /* ET SON CHIFFRE NE S'ARRONDIT PAS À ZÉRO. Son NEXT vaut 0,01 % : écrit
     « 0,00 % » à deux décimales, il se lirait « rien » — exactement le
     contresens que ces courbes-là sont venues corriger. */
  if(simXtPct(0.0006)!=="0,0600")
    throw new Error("le pour-cent doit suivre l'ordre de grandeur : "+
                    simXtPct(0.0006));
  if(h.indexOf("0,0100 %")<0)
    throw new Error("la case doit chiffrer ce qu'elle prend, pas un zéro");
  /* COCHÉE À LA MAIN, elle se trace ET se peint : la figure et le cuivre
     parlent des mêmes victimes, confirmées ou non. */
  SIM_XT.caches={VIC_D:false};
  const h2=simRendreCrosstalk();
  const svg=h2.slice(h2.indexOf("<svg"),h2.indexOf("</svg>"));
  if(svg.indexOf("VIC_D")<0)
    throw new Error("cochée, sa courbe se trace");
  if(simXtVictimesVues().indexOf("VIC_D")<0)
    throw new Error("cochée, son cuivre se peint comme les autres");
  /* AUCUNE CONFIRMÉE : TOUT S'ALLUME. C'est le cas qui a motivé tout ceci —
     une bande trop basse, neuf candidates sous le seuil, et un écran qui ne
     montrait rien. */
  const r2=simXtResEssai();
  for(const l of r2.carte_chaleur.lignes)l.confirmee=false;
  for(const c of r2.couples)c.confirmee=false;
  r2.victimes=[]; r2.risques=[];
  SIM_XT.res=r2; SIM_XT.caches={};
  if(!simXtFiches(r2).every(f=>f.visible))
    throw new Error("aucune confirmée : tout s'allume, sans quoi la figure "+
                    "serait vide et se lirait « aucun couplage »");
  const h3=simRendreCrosstalk();
  if((h3.match(/class="simXtCourbe"/g)||[]).length!==2)
    throw new Error("la courbe de NEXT local des deux candidates doit être "+
                    "tracée");
  if(h3.indexOf("AUCUNE VICTIME CONFIRMÉE")<0)
    throw new Error("le verdict reste ce qu'il est : aucune n'est confirmée");
  /* ET LE RÉSUMÉ NOMME LA PLUS COUPLÉE AVEC SON NIVEAU, à côté du seuil qui
     l'a écartée : les deux ensemble disent d'un coup d'œil si l'on est à trois
     décibels du seuil ou à trente. */
  if(h3.indexOf("La plus bruitée est")<0||h3.indexOf("-21,9")<0)
    throw new Error("le résumé doit nommer la plus couplée et la chiffrer");
  if(h3.indexOf("-40,0 dB")<0)
    throw new Error("le seuil qui l'a écartée se lit à côté d'elle");
  SIM_XT.res=garde.r; SIM_XT.err=garde.e; SIM_XT.caches=garde.c||{};
});

T("les réglages se replient, et la rangée qui lance reste",()=>{
  /* LES RÉGLAGES DU CROSSTALK FONT UNE PLEINE HAUTEUR D'ÉCRAN, et l'on passe
     son temps à faire défiler entre la réglette et les courbes qu'elle
     commande. Les replier est un geste de mise en page — RIEN ne doit
     disparaître avec eux, et surtout pas le bouton qui relance : on aurait
     troqué de la place contre une impasse. */
  /* L'ONGLET DOIT ÊTRE UNE ANALYSE QUI EXISTE : le bouton de repli ne paraît
     que sous une analyse calculable, et un banc qui laisserait `SIM.analyse`
     sur un onglet retiré verrait disparaître un bouton qui va très bien. */
  const garde={p:SIM.plie, a:SIM.analyse};
  SIM.plie=false; SIM.analyse="crosstalk";
  const ouvert=simOnglets();
  if(ouvert.indexOf('id="simPlier"')<0)
    throw new Error("le bouton de repli doit être au bout des onglets, où il "+
                    "vaut pour toutes les analyses");
  if(ouvert.indexOf("▾ réglages")<0)
    throw new Error("déplié, le bouton doit le montrer");
  SIM.plie=true;
  if(simOnglets().indexOf("▸ réglages")<0)
    throw new Error("replié aussi");
  /* LA CLASSE EST POSÉE À UN SEUL ENDROIT, et c'est la feuille de style qui
     décide ensuite ce qui disparaît. */
  const ctl=document.getElementById("simCtl");
  simPlierAppliquer();
  if(!ctl.classList.contains("simPlie"))
    throw new Error("replié, le corps des réglages doit porter la marque");
  SIM.plie=false;
  simPlierAppliquer();
  if(ctl.classList.contains("simPlie"))
    throw new Error("déplié, elle s'en va");
  /* CHAQUE ANALYSE GARDE UNE RANGÉE QUI PORTE SON BOUTON D'ACTION. Prendre
     « la dernière rangée » aurait caché le « Calculer » de la chute DC, qui
     vit au milieu de ses réglages : c'est la rangée qui se marque elle-même,
     là où elle s'écrit. */
  const rangees=(txt)=>{
    const out=[];
    let i=txt.indexOf('<div class="pnl-bar');
    while(i>=0){
      const j=txt.indexOf('<div class="pnl-bar',i+1);
      out.push(txt.slice(i,j<0?txt.length:j));
      i=j;
    }
    return out;
  };
  for(const cle of Object.keys(SIM_ANALYSES)){
    const a=SIM_ANALYSES[cle];
    if(!a||!a.corps)continue;
    const fixes=rangees(a.corps()).filter(b=>b.indexOf("simBarFixe")>=0);
    if(!fixes.length)
      throw new Error("« "+cle+" » : aucune rangée ne survit au repli");
    if(!fixes.some(b=>/id="sim\w*Go"/.test(b)))
      throw new Error("« "+cle+" » : la rangée qui survit doit être celle qui "+
                      "porte le bouton d'action, sinon on ne peut plus "+
                      "relancer sans déplier");
  }
  SIM.analyse=garde.a;
  SIM.plie=garde.p;
});

T("les zones du plan se superposent à la carte sans se confondre avec elle",()=>{
  const garde={r:SIM_XT.res, e:SIM_XT.err};
  const zones=[{type:"couture", s0:4, s1:30, pas:26, cote:"gauche",
                detail:"pas de couture de 26.00 mm"},
               {type:"fente", s0:18, s1:19.5,
                detail:"fente du plan de référence"}];
  SIM_XT.res=simXtResEssai(zones); SIM_XT.err="";
  const h=simRendreCrosstalk();
  /* HACHURÉES ET NON COLORÉES : elles ne sortent pas de la matrice S, et un
     aplat par-dessus une cellule donnerait une troisième couleur qu'on lirait
     comme une amplitude. */
  if(h.indexOf("simXtH-couture")<0||h.indexOf("simXtH-fente")<0)
    throw new Error("chaque type de zone a son motif");
  if(h.indexOf("<pattern")<0)
    throw new Error("les zones doivent être hachurées, pas peintes en aplat");
  /* ET LE DÉTAIL EST LISIBLE AILLEURS QUE SUR LA CARTE : un survol ne se
     recopie pas dans un compte rendu. */
  if(h.indexOf("Plan de référence")<0||h.indexOf("pas de couture")<0)
    throw new Error("le tableau du plan doit reprendre les zones");
  if(h.indexOf("fente du plan")<0)
    throw new Error("la fente doit y figurer aussi, avec son abscisse");
  SIM_XT.res=garde.r; SIM_XT.err=garde.e;
});


T("un plan qu'on n'a pas pu sonder ne se lit pas « rien à signaler »",()=>{
  const garde={r:SIM_XT.res, e:SIM_XT.err};
  const r=simXtResEssai();
  r.masse={seuil:0.75, source:"λ/10", zones:[], mesure:[], longueur:40};
  SIM_XT.res=r; SIM_XT.err="";
  const h=simRendreCrosstalk();
  if(h.indexOf("Rien n'a pu être examiné")<0)
    throw new Error("l'absence d'examen doit être dite : une liste vide se "+
                    "lit « rien à signaler », ce qui est le contraire");
  SIM_XT.res=garde.r; SIM_XT.err=garde.e;
});

/* ==========================================================================
   CE QUE SEULE LA PAGE PEUT MESURER
   --------------------------------------------------------------------------
   Trois choses que le serveur ne peut pas deviner et sans lesquelles les
   contrôles de plan de référence ne diraient RIEN : les positions des vias de
   couture le long du parcours, les fentes du plan, et les vias de masse.
   ========================================================================== */

/* Une liaison droite de 40 mm sur la couche 0, cousue de vias de masse. */
function simXtBancCarte(coudre){
  carte4c();
  S.cuts=[]; S.vias=[]; S.zones=[];
  const t={l:0, net:"CLK", w:SIM_W, x1:SIM_X1, y1:SIM_Y, x2:SIM_X2, y2:SIM_Y};
  S.tracks.push(t);
  clearSel(); S.sel.tracks.add(t);
  if(coudre)
    for(const x of coudre)
      S.vias.push({x:x, y:SIM_Y+1.0, d:0.6, drill:0.3, a:0, b:3, net:"GND"});
  SIM.refCle=null; SIM.refAuto=true; SIM.ref=null;
  touch();
  return t;
}

/* ==========================================================================
   LES ZONES À RISQUE, POSÉES SUR LE CUIVRE DE LA VICTIME
   --------------------------------------------------------------------------
   LA CARTE DU PANNEAU RÉPOND À « LAQUELLE PREND LE PLUS » ; ces zones-là
   répondent à « quel millimètre de CELLE-CI reprendre », et c'est le même
   chiffre posé là où l'on corrige. Ce qui doit être défendu est la GÉOMÉTRIE :
   une plage peinte au mauvais endroit, ou sur la mauvaise piste, est le pire
   des résultats — visiblement précis, et faux.
   ========================================================================== */

T("une zone à risque se pose sur le cuivre de SA victime, et nulle part ailleurs",()=>{
  const garde={r:SIM_XT.res, a:SIM.analyse, o:SIM.ouvert, z:SIM_XT.risques};
  simXtBancCarte([]);
  /* Une victime qui longe l'agresseur de bout en bout, 0,5 mm plus haut, et
     une piste LOINTAINE qui ne longe rien : la seconde ne doit jamais être
     peinte, quoi qu'il arrive. */
  const vic={l:0, net:"VIC", w:SIM_W,
             x1:SIM_X1, y1:SIM_Y+0.5, x2:SIM_X2, y2:SIM_Y+0.5};
  const loin={l:0, net:"VIC", w:SIM_W,
              x1:SIM_X1, y1:SIM_Y+20, x2:SIM_X2, y2:SIM_Y+20};
  S.tracks.push(vic,loin);
  touch();

  SIM.ouvert=true; SIM.analyse="crosstalk"; SIM_XT.risques=true;
  SIM_XT.res={etape0:{candidats:[], seuils:{distance_max:0.75},
                      retenus:["VIC"], espacements:{}},
              couples:[], carte_chaleur:null, masse:{zones:[], mesure:[]},
              agresseurs:["CLK"], principal:"CLK", longueur:40,
              reglages:{}, avertissements:[], hypotheses:[],
              risques:[{victime:"VIC", agresseur:"CLK", s0:10, s1:20,
                        niveau:1, niveau_db:-30, justifie:true, zone:""}]};
  const zones=simXtRisqueGeom();
  if(zones.length!==1)
    throw new Error("une zone attendue, "+zones.length);
  const traits=zones[0].traits;
  if(!traits.length)throw new Error("la zone ne porte aucun trait");
  const xs=[], ys=[];
  for(const m of traits)
    for(let i=0;i+1<m.length;i+=2){xs.push(m[i]);ys.push(m[i+1]);}
  /* ELLE TOMBE SUR LA VICTIME, pas sur l'agresseur : l'ordonnée le dit. */
  if(Math.min(...ys)<SIM_Y+0.4||Math.max(...ys)>SIM_Y+0.6)
    throw new Error("le trait n'est pas sur la victime : y de "+
                    Math.min(...ys)+" à "+Math.max(...ys));
  /* ET DANS LA PLAGE, à un pas d'échantillonnage près. L'agresseur commence à
     SIM_X1, donc l'abscisse 10 mm est en SIM_X1+10. */
  const tol=SIM_XT_PAS_TRAIT+0.01;
  if(Math.min(...xs)<SIM_X1+10-tol||Math.max(...xs)>SIM_X1+20+tol)
    throw new Error("le trait déborde la plage : x de "+Math.min(...xs)+
                    " à "+Math.max(...xs));
  if(Math.min(...xs)>SIM_X1+10+1||Math.max(...xs)<SIM_X1+20-1)
    throw new Error("le trait ne couvre pas la plage : x de "+
                    Math.min(...xs)+" à "+Math.max(...xs));
  /* LA PISTE LOINTAINE PORTE LE MÊME NET et ne doit rien recevoir : c'est le
     couloir qui l'écarte, et sans lui on peindrait du cuivre qui ne longe
     rien. */
  if(Math.max(...ys)>SIM_Y+1)
    throw new Error("une piste hors du couloir a été peinte");

  /* UNE VICTIME DÉCOCHÉE DANS LA FIGURE NE SE PEINT PLUS ICI : la figure du
     panneau et le cuivre doivent parler des MÊMES victimes, sinon on va
     reprendre une piste qu'on vient d'éteindre à l'écran. */
  const gardeC=SIM_XT.caches;
  SIM_XT.caches={VIC:true};
  if(simXtRisqueGeom().length)
    throw new Error("une victime éteinte ne se peint plus sur le cuivre");
  SIM_XT.caches=gardeC||{};
  if(simXtRisqueGeom().length!==1)
    throw new Error("rallumée, elle revient — et sans que la géométrie ait "+
                    "été recalculée : le filtre est posé à la sortie");

  /* ÉTEINDRE LA SURIMPRESSION N'EFFACE PAS LE RÉSULTAT : c'est un geste
     d'affichage, comme le sens peint. */
  SIM_XT.risques=false;
  if(simXtRisques().length)
    throw new Error("éteinte, la surimpression ne rend plus rien");
  if(!SIM_XT.res)throw new Error("l'éteindre ne doit rien jeter");
  /* ET ELLE SUIT SON ONGLET : elle désignerait sinon du cuivre sous une fiche
     qui n'en parle pas. */
  SIM_XT.risques=true; SIM.analyse="impedance";
  if(simXtRisques().length)
    throw new Error("la surimpression ne survit pas au changement d'onglet");

  SIM_XT.res=garde.r; SIM.analyse=garde.a; SIM.ouvert=garde.o;
  SIM_XT.risques=garde.z;
});

T("le point de la réglette se pose sur le cuivre de la VRAIE victime",()=>{
  /* C'EST LUI QUI RECOUD LA FIGURE ET LE DESSIN. « Ce pic-ci, c'est CE
     millimètre-là de CETTE piste » ne se lit nulle part ailleurs : la figure
     donne une abscisse le long du parcours, et une abscisse ne se retrouve sur
     le cuivre qu'à la règle. Ce qui doit être défendu est donc la GÉOMÉTRIE —
     un point posé au mauvais endroit, ou sur la mauvaise piste, est le pire
     des résultats : visiblement précis, et faux. */
  const garde={r:SIM_XT.res, a:SIM.analyse, o:SIM.ouvert, p:SIM_XT.pos,
               c:SIM_XT.caches};
  simXtBancCarte([]);
  const vic={l:0, net:"VIC", w:SIM_W,
             x1:SIM_X1, y1:SIM_Y+0.5, x2:SIM_X2, y2:SIM_Y+0.5};
  const loin={l:0, net:"LOIN", w:SIM_W,
              x1:SIM_X1, y1:SIM_Y+20, x2:SIM_X2, y2:SIM_Y+20};
  S.tracks.push(vic,loin);
  touch();
  SIM.ouvert=true; SIM.analyse="crosstalk"; SIM_XT.caches={};
  SIM_XT.res={etape0:{candidats:[], seuils:{distance_max:0.75},
                      retenus:["VIC"], espacements:{}},
              couples:[{agresseur:"CLK", victime:"VIC", confirmee:true,
                        cote:"gauche", pire_db:-20}],
              victimes:["VIC"], risques:[], reglages:{},
              carte_chaleur:{axe:[0,10,20,30,40], max:0.03, zones:[],
                espacements:{},
                lignes:[{agresseur:"CLK", victime:"VIC", sens:"next",
                         valeurs:[0.001,0.03,0.02,0.01,0.005], max:0.03,
                         resolution:2}]},
              masse:{zones:[], mesure:[]}, agresseurs:["CLK"],
              principal:"CLK", longueur:40, avertissements:[], hypotheses:[]};
  /* LE DEUXIÈME CRAN SUR CINQ : 10 mm le long du parcours, et le parcours
     commence en SIM_X1. Le point doit donc tomber en x = SIM_X1 + 10, SUR la
     victime — pas sur l'agresseur, qui est 0,5 mm plus bas. */
  SIM_XT.pos=0.25;
  const pts=simXtCurseurPoints();
  if(pts.length!==1)
    throw new Error("un point attendu sur la seule victime affichée, "+
                    pts.length);
  if(pts[0].net!=="VIC")
    throw new Error("le point est sur la mauvaise piste : "+pts[0].net);
  if(Math.abs(pts[0].x-(SIM_X1+10))>SIM_XT_PAS_TRAIT+0.01)
    throw new Error("le point n'est pas à l'abscisse demandée : x="+pts[0].x);
  if(Math.abs(pts[0].y-(SIM_Y+0.5))>0.01)
    throw new Error("le point n'est pas sur le cuivre de la victime : y="+
                    pts[0].y);
  /* ET L'AGRESSEUR PORTE LE SIEN, à la même abscisse : c'est de son parcours
     que l'abscisse se compte, et deux points sur des victimes sans origine ne
     disent pas d'où ils se mesurent. */
  const agr=simXtCurseurAgresseur();
  if(!agr||Math.abs(agr.x-(SIM_X1+10))>0.01||Math.abs(agr.y-SIM_Y)>0.01)
    throw new Error("le point de l'agresseur doit suivre son parcours : "+
                    JSON.stringify(agr));
  /* LA PISTE LOINTAINE N'EN PORTE JAMAIS : elle ne longe rien, le serveur ne
     l'a pas retenue, et un point sur elle désignerait un couplage qui
     n'existe pas. */
  if(pts.some(q=>q.net==="LOIN"))
    throw new Error("une piste hors du couloir a reçu un point");
  /* DÉCOCHÉE, LA VICTIME N'EN PORTE PLUS : la figure et le cuivre parlent des
     mêmes victimes. */
  SIM_XT.caches={VIC:true};
  if(simXtCurseurPoints().length)
    throw new Error("une victime éteinte ne porte pas de point");
  /* ET LE POINT SUIT SON ONGLET : il désignerait sinon du cuivre sous une
     fiche qui n'en parle pas. */
  SIM_XT.caches={}; SIM.analyse="impedance";
  if(simXtCurseurPoints().length)
    throw new Error("le point ne survit pas au changement d'onglet");
  SIM_XT.res=garde.r; SIM.analyse=garde.a; SIM.ouvert=garde.o;
  SIM_XT.pos=garde.p; SIM_XT.caches=garde.c||{};
});

T("une victime qui s'écarte au milieu donne DEUX morceaux, jamais un trait qui traverse",()=>{
  /* UN TROU RESTE UN TROU, et c'est la même règle que le profil d'espacement :
     une victime qui contourne un composant ne couple pas dans le détour, et un
     trait continu ferait croire le contraire — sur le dessin, à l'endroit
     exact où l'on regarde. */
  const garde={r:SIM_XT.res, a:SIM.analyse, o:SIM.ouvert};
  simXtBancCarte([]);
  const pres=y=>({l:0, net:"VIC", w:SIM_W,
                  x1:SIM_X1, y1:y, x2:SIM_X2, y2:y});
  /* Deux morceaux proches, séparés par un troisième qui s'éloigne. */
  S.tracks.push({l:0, net:"VIC", w:SIM_W, x1:SIM_X1+8, y1:SIM_Y+0.5,
                 x2:SIM_X1+13, y2:SIM_Y+0.5});
  S.tracks.push({l:0, net:"VIC", w:SIM_W, x1:SIM_X1+13, y1:SIM_Y+0.5,
                 x2:SIM_X1+16, y2:SIM_Y+9});
  S.tracks.push({l:0, net:"VIC", w:SIM_W, x1:SIM_X1+17, y1:SIM_Y+0.5,
                 x2:SIM_X1+22, y2:SIM_Y+0.5});
  touch();
  SIM.ouvert=true; SIM.analyse="crosstalk"; SIM_XT.risques=true;
  SIM_XT.res={etape0:{candidats:[], seuils:{distance_max:0.75},
                      retenus:["VIC"], espacements:{}},
              couples:[], carte_chaleur:null, masse:{zones:[], mesure:[]},
              agresseurs:["CLK"], principal:"CLK", longueur:40,
              reglages:{}, avertissements:[], hypotheses:[],
              risques:[{victime:"VIC", agresseur:"CLK", s0:5, s1:25,
                        niveau:1, niveau_db:-30, justifie:false, zone:""}]};
  const zones=simXtRisqueGeom();
  if(!zones.length)throw new Error("la zone doit exister");
  if(zones[0].traits.length<2)
    throw new Error("le détour doit couper le trait en deux : "+
                    zones[0].traits.length+" morceau(x)");
  /* ET LA COULEUR DIT LE VERDICT AVANT LE NIVEAU : non justifiée, donc rouge. */
  const c=simXtRisqueCouleur(zones[0]);
  if(!/^rgba\(232,68,58/.test(c))
    throw new Error("une zone non justifiée se peint en rouge : "+c);
  const vert=simXtRisqueCouleur({justifie:true, niveau:1});
  if(!/^rgba\(232,164,58/.test(vert))
    throw new Error("une zone justifiée se peint en ambre : "+vert);
  SIM_XT.res=garde.r; SIM.analyse=garde.a; SIM.ouvert=garde.o;
});

T("les vias de couture sont projetés sur l'abscisse du parcours",()=>{
  simXtBancCarte([SIM_X1+5, SIM_X1+20]);
  const refs=simRefSet();
  const par=simXtParcours(simSegments(null));
  if(Math.abs(par.total-(SIM_X2-SIM_X1))>0.01)
    throw new Error("le parcours doit faire 40 mm : "+par.total);
  const pos=simXtCouture(par,refs);
  if(pos.length!==2)
    throw new Error("deux vias de couture attendus, "+pos.length);
  /* L'ABSCISSE EST CELLE DU PARCOURS, pas la coordonnée de la carte : c'est
     elle qui met un via de couture et un pic de couplage au même endroit sur
     la carte, et c'est toute la raison d'être de cette projection. */
  if(Math.abs(pos[0].s-5)>0.05||Math.abs(pos[1].s-20)>0.05)
    throw new Error("abscisses attendues 5 et 20 mm : "+JSON.stringify(pos));
  /* ET LE CÔTÉ SUIT : les deux vias sont du même bord, donc du même signe. */
  if(pos[0].cote!==pos[1].cote)
    throw new Error("deux vias du même bord doivent avoir le même côté");
});

T("un via de masse hors couloir n'est pas une couture",()=>{
  simXtBancCarte([]);
  S.vias.push({x:SIM_X1+10, y:SIM_Y+8, d:0.6, drill:0.3, a:0, b:3, net:"GND"});
  touch();
  const par=simXtParcours(simSegments(null));
  const pos=simXtCouture(par,simRefSet());
  if(pos.length)
    throw new Error("un via à 8 mm de la piste ne la coud pas : "+
                    JSON.stringify(pos));
});

T("un plan qu'on ne sait pas sonder rend null, jamais une liste vide",()=>{
  simXtBancCarte([]);
  /* AUCUNE ZONE SUR LES COUCHES DE PLAN : on ne SAIT pas où le cuivre est, ce
     qui n'est pas la même chose que savoir qu'il est partout. Rendre une liste
     vide ferait écrire « aucune zone de vigilance » sous un contrôle qui n'a
     jamais eu lieu. */
  S.zones=[]; touch();
  const par=simXtParcours(simSegments(null));
  if(simXtFentes(par,simRefSet())!==null)
    throw new Error("sans zone de plan, on ne sait pas sonder : il faut null");
});

T("une fente du plan sous le parcours est trouvée et localisée",()=>{
  simXtBancCarte([]);
  /* LE PLAN, EN DEUX MORCEAUX : il s'arrête à 10 mm du départ et reprend
     10 mm plus loin. C'est exactement ce que fait une découpe de plan sous une
     piste, et c'est ce qui produit un pic de couplage là où le plan paraît
     continu partout ailleurs. */
  const plan=1;
  const bande=(x1,x2)=>({l:plan, net:"GND",
    pts:[{x:x1,y:SIM_Y-5},{x:x2,y:SIM_Y-5},{x:x2,y:SIM_Y+5},{x:x1,y:SIM_Y+5}]});
  S.zones=[bande(0,SIM_X1+10), bande(SIM_X1+20,60)];
  touch();
  const par=simXtParcours(simSegments(null));
  const f=simXtFentes(par,simRefSet());
  if(!f||!f.length)
    throw new Error("la fente doit être trouvée : "+JSON.stringify(f));
  const t=f[0];
  if(Math.abs(t.s-10)>1.0)
    throw new Error("la fente commence vers 10 mm : "+JSON.stringify(t));
  if(Math.abs(t.longueur-10)>1.5)
    throw new Error("elle dure une dizaine de millimètres : "+
                    JSON.stringify(t));
  if(!t.quoi)throw new Error("une zone doit dire ce qui a été vu");
  /* ET UN PLAN CONTINU N'EN A PAS. */
  S.zones=[bande(0,60)]; touch();
  const rien=simXtFentes(simXtParcours(simSegments(null)),simRefSet());
  if(rien===null||rien.length)
    throw new Error("un plan continu n'a pas de fente : "+
                    JSON.stringify(rien));
});

T("une fente FINE du plan (0,3 mm) est vue, avec sa largeur et sa position",()=>{
  simXtBancCarte([]);
  /* LA FENTE DU CAS 4 DE LA CARTE D'ESSAI DU BANC CROSSTALK, en plus fin :
     0,3 mm, soit moins d'un pas de sonde (0,5 mm). La sonde à pas seule la
     manquait une fois sur deux, et la jetait toujours (« moins de 1,5 pas ») ;
     ses deux arêtes la bornent maintenant exactement. */
  const plan=1;
  const bande=(x1,x2)=>({l:plan, net:"GND",
    pts:[{x:x1,y:SIM_Y-5},{x:x2,y:SIM_Y-5},{x:x2,y:SIM_Y+5},{x:x1,y:SIM_Y+5}]});
  S.zones=[bande(0,SIM_X1+10), bande(SIM_X1+10.3,60)];
  touch();
  const f=simXtFentes(simXtParcours(simSegments(null)),simRefSet());
  if(!f||f.length!==1)
    throw new Error("une fente de 0,3 mm doit être vue, une seule : "+
                    JSON.stringify(f));
  if(Math.abs(f[0].s-10)>0.01)
    throw new Error("elle commence à 10 mm, au bord du plan : "+
                    JSON.stringify(f[0]));
  if(Math.abs(f[0].longueur-0.3)>0.01)
    throw new Error("elle fait 0,3 mm, mesurée sur ses bords : "+
                    JSON.stringify(f[0]));
  /* Le plan de repli (Inner 2, sans zone sur cette carte) est nommé lui
     aussi : c'est la règle de « sous une découpe, le plan de repli est sondé ». */
  if(!f[0].plans||f[0].plans.indexOf("Inner 1")<0||!f[0].quoi)
    throw new Error("la fente nomme son plan : "+JSON.stringify(f[0]));
  /* ET LA FENTE LARGE GARDE SES BORDS EXACTS : 10 mm pile, et non « à un pas
     près ». */
  S.zones=[bande(0,SIM_X1+10), bande(SIM_X1+20,60)]; touch();
  const g=simXtFentes(simXtParcours(simSegments(null)),simRefSet());
  if(!g||g.length!==1||Math.abs(g[0].s-10)>0.01||Math.abs(g[0].longueur-10)>0.01)
    throw new Error("la fente de 10 mm est bornée par ses arêtes : "+
                    JSON.stringify(g));
  /* UNE DÉCOUPE (S.cuts) DE 0,2 MM dans un plan plein est une fente aussi. */
  S.zones=[bande(0,60)];
  S.cuts=[{l:plan, pts:[{x:SIM_X1+25,y:SIM_Y-5},{x:SIM_X1+25.2,y:SIM_Y-5},
                        {x:SIM_X1+25.2,y:SIM_Y+5},{x:SIM_X1+25,y:SIM_Y+5}]}];
  touch();
  const c=simXtFentes(simXtParcours(simSegments(null)),simRefSet());
  if(!c||c.length!==1||Math.abs(c[0].s-25)>0.01||Math.abs(c[0].longueur-0.2)>0.01)
    throw new Error("une découpe de 0,2 mm est une fente : "+JSON.stringify(c));
  S.cuts=[]; touch();
});

T("la fente part avec ses détours d1 / d2, sa largeur et les plans qui ferment le retour",()=>{
  simXtBancCarte([]);
  /* UN PLAN PLEIN, FENDU EN TRAVERS DE LA PISTE : 2 mm de large (x de 29 à
     31), de 8 mm sous la piste à 12 mm au-dessus. Le courant de retour la
     contourne par le haut — 12 mm, à GAUCHE du sens de marche (+y pour une
     piste qui va vers +x) : c'est d1 — ou par le bas, 8 mm : d2. C'est la
     mesure dont le serveur a besoin pour chiffrer l'impédance commune (Ott,
     crosstalk 4.5.0), et il ne peut pas la faire lui-même. */
  const plan=1;
  const z=(x1,y1,x2,y2)=>({l:plan, net:"GND",
    pts:[{x:x1,y:y1},{x:x2,y:y1},{x:x2,y:y2},{x:x1,y:y2}]});
  const morceaux=[z(0,0,SIM_X1+19,40), z(SIM_X1+21,0,60,40),
                  z(SIM_X1+19,0,SIM_X1+21,SIM_Y-8), z(SIM_X1+19,SIM_Y+12,SIM_X1+21,40)];
  S.zones=morceaux.slice(); touch();
  let f=simXtFentes(simXtParcours(simSegments(null)),simRefSet());
  if(!f||f.length!==1)
    throw new Error("une fente attendue : "+JSON.stringify(f));
  let t=f[0];
  if(Math.abs(t.s-19)>1.0)
    throw new Error("la fente commence vers 19 mm : "+JSON.stringify(t));
  if(!(Math.abs(t.d1-12)<=1.0))
    throw new Error("d1 — à gauche du sens de marche, vers +y — vaut 12 mm : "+
                    JSON.stringify(t));
  if(!(Math.abs(t.d2-8)<=1.0))
    throw new Error("d2 — à droite, vers −y — vaut 8 mm : "+JSON.stringify(t));
  if(!(t.largeur>=1.5&&t.largeur<=3.0))
    throw new Error("la fente fait 2 mm de large, au pas de sonde près : "+
                    JSON.stringify(t));
  if(t.borne)throw new Error("le plan se referme des deux côtés : pas de plafond");
  if(!Array.isArray(t.retour)||t.retour.length)
    throw new Error("aucun plan ne ferme le retour sous la fente : "+
                    JSON.stringify(t.retour));
  if(Math.abs(t.x-(SIM_X1+20))>1.0||Math.abs(t.y-SIM_Y)>0.1)
    throw new Error("le franchissement est au milieu de la fente : "+
                    JSON.stringify(t));
  /* ET L'IMAGE DU PLAN (option B du serveur, crosstalk 4.6.0) : une fenêtre
     de max(d1, d2) + 5 mm de demi-côté autour du franchissement, des lignes à
     v constant coupées aux arêtes exactes. Sur l'axe de la piste, la fente
     fait un trou de 2 mm centré ; à v = +14 mm, au-delà de son bout (+12),
     le plan est plein. */
  const im=t.maillage;
  if(!im||!im.plans||im.plans.length!==1||im.plans[0].nom!=="Inner 1")
    throw new Error("l'image porte le plan fendu : "+JSON.stringify(im&&im.plans&&im.plans.map(p=>p.nom)));
  if(Math.abs(im.V-17)>1.1||im.U!==im.V||Math.abs(im.ux-1)>1e-9)
    throw new Error("fenêtre de 17 mm, le long de la piste : "+JSON.stringify([im.U,im.V,im.ux,im.uy]));
  const ligne=v=>im.plans[0].lignes[Math.round((v-im.v0)/im.pas)];
  const axe=ligne(0);
  if(axe.length!==4||Math.abs(axe[1]+1)>0.01||Math.abs(axe[2]-1)>0.01||
     Math.abs(axe[0]+im.U)>0.01||Math.abs(axe[3]-im.U)>0.01)
    throw new Error("sur l'axe, du cuivre de part et d'autre d'un trou de 2 mm exact : "+
                    JSON.stringify(axe));
  const haut=ligne(14);
  if(haut.length!==2)
    throw new Error("au-delà du bout de la fente, le plan est plein : "+JSON.stringify(haut));
  /* UN SECOND PLAN PLEIN DERRIÈRE : il FERME le retour, et `retour` le
     nomme — le serveur n'appliquera pas le terme (le cas 4b du banc : fente
     sur L2 seule, L3 intact). Seul le plan fendu manque. */
  S.zones.push({l:2, net:"GND",
                pts:[{x:0,y:0},{x:60,y:0},{x:60,y:40},{x:0,y:40}]});
  touch();
  f=simXtFentes(simXtParcours(simSegments(null)),simRefSet());
  if(!f||f.length!==1)throw new Error("la fente doit rester vue");
  if(f[0].retour.length!==1||f[0].retour[0]!==cuLabel(2,S.cu))
    throw new Error("le plan plein du dessous ferme le retour : "+
                    JSON.stringify(f[0].retour));
  if(f[0].plans.length!==1)
    throw new Error("seul le plan fendu manque : "+JSON.stringify(f[0].plans));
  if(!(Math.abs(f[0].d1-12)<=1.0&&Math.abs(f[0].d2-8)<=1.0))
    throw new Error("les détours ne changent pas : "+JSON.stringify(f[0]));
  /* L'IMAGE PORTE LES DEUX PLANS : le fendu, et le plein qui ferme le
     retour — c'est par lui que le serveur fera passer une part du courant. */
  const im2=f[0].maillage;
  if(!im2||im2.plans.map(p=>p.nom).join("|")!=="Inner 1|"+cuLabel(2,S.cu)||
     im2.plans[1].lignes.some(l=>l.length!==2))
    throw new Error("le plan fendu puis le plan plein : "+
                    JSON.stringify(im2&&im2.plans.map(p=>[p.nom,p.lignes[0]])));
  /* ET LE SENS DE MARCHE : la même piste dessinée à rebours échange d1 et
     d2 — gauche et droite se définissent dans le sens du parcours, comme le
     côté de la couture que le serveur lit. */
  S.zones=morceaux.slice();
  const trk=S.tracks[S.tracks.length-1];
  trk.x1=SIM_X2; trk.x2=SIM_X1; touch();
  f=simXtFentes(simXtParcours(simSegments(null)),simRefSet());
  if(!f||f.length!==1)throw new Error("la fente doit être vue à rebours aussi");
  if(!(Math.abs(f[0].d1-8)<=1.0&&Math.abs(f[0].d2-12)<=1.0))
    throw new Error("à rebours, d1 et d2 s'échangent : "+JSON.stringify(f[0]));
});

T("le voisinage du crosstalk voit les couches adjacentes, pas celui de la diaphonie",()=>{
  simXtBancCarte([]);
  /* UNE VOISINE SUR LA COUCHE D'À CÔTÉ. La section droite de l'onglet
     Diaphonie n'a qu'un plan de conducteurs et ne sait pas la décrire ; la
     présélection du crosstalk, elle, doit la VOIR — deux pistes superposées
     couplent souvent plus que les mêmes côte à côte, et les écarter d'office
     se lirait comme un couplage nul. */
  S.tracks.push({l:1, net:"DESSOUS", w:SIM_W,
                 x1:SIM_X1, y1:SIM_Y, x2:SIM_X2, y2:SIM_Y});
  touch();
  const plat=simVoisinagePcb(null,false).map(v=>v.net);
  const large=simVoisinagePcb(null,true).map(v=>v.net);
  if(plat.indexOf("DESSOUS")>=0)
    throw new Error("sans les couches adjacentes, elle n'a rien à faire là");
  if(large.indexOf("DESSOUS")<0)
    throw new Error("le crosstalk doit la voir : "+large.join(","));
});

T("le problème de crosstalk porte ce que seule la page peut mesurer",()=>{
  simXtBancCarte([SIM_X1+5, SIM_X1+20]);
  S.tracks.push({l:0, net:"VIC", w:SIM_W,
                 x1:SIM_X1, y1:SIM_Y+0.8, x2:SIM_X2, y2:SIM_Y+0.8});
  const plan=1;
  S.zones=[{l:plan, net:"GND",
            pts:[{x:0,y:0},{x:60,y:0},{x:60,y:40},{x:0,y:40}]}];
  touch();
  /* ON PASSE PAR LE CHEMIN REEL — `simXtProbleme` du module commun, qui
     estampille le format et pose les réglages, exactement comme `simDocFinir`
     le fait pour la simulation. Interroger l'adaptateur seul sauterait la
     moitié du contrat. */
  const p=simXtProbleme();
  if(!p)throw new Error("refus inattendu : "+SIM_XT.err);
  const d=p.doc;
  if(d.format!=="cao-crosstalk-1")
    throw new Error("format : "+d.format);
  if(!d.agresseurs||d.agresseurs[0]!=="CLK")
    throw new Error("l'agresseur est la sélection : "+
                    JSON.stringify(d.agresseurs));
  if(!d.couture||!d.couture.positions.length)
    throw new Error("les positions de couture doivent partir");
  if(!d.vias_masse||!d.vias_masse.length)
    throw new Error("les vias de masse doivent partir");
  /* LE PLAN EST PLEIN : on a su sonder, et il n'y a pas de fente. Le champ
     doit donc être là ET vide — c'est la différence entre « rien vu » et
     « pas regardé ». */
  if(!("fentes" in d))
    throw new Error("un plan sondable doit poser le champ, même vide");
  if(d.fentes.length)
    throw new Error("un plan plein n'a pas de fente : "+
                    JSON.stringify(d.fentes));
  /* ET LE VOISINAGE EST CELUI DES COUCHES ADJACENTES. */
  if(!d.voisinage.some(v=>v.net==="VIC"))
    throw new Error("la voisine doit être dans le voisinage");
  /* LES RÉGLAGES AUSSI : ils sont le contrat entre le panneau et le serveur. */
  if(!d.reglages||!("seuil_db" in d.reglages))
    throw new Error("les réglages doivent partir avec le document");
  /* NIVEAU 2 : le front, les seuils, et la CLASSE de l'agresseur — c'est
     d'elle que le serveur déduit t_r quand le champ est vide. Ni bande ni
     amplitude ne partent plus. */
  for(const cle of ["t_r","tr_classes","seuil_orange","seuil_rouge"])
    if(!(cle in d.reglages))throw new Error("réglage niveau 2 absent : "+cle);
  if(!d.natures||!d.natures.CLK)
    throw new Error("la classe de l'agresseur doit partir : "+
                    JSON.stringify(d.natures));
  if("analyse" in d||"mode" in d)
    throw new Error("ni bande ni mode ne partent plus");
});

T("les seuils DRC re-jugent la fiche sans relancer le calcul",()=>{
  const garde={r:SIM_XT.res, e:SIM_XT.err, c:JSON.parse(JSON.stringify(SIM_CARTE.reglages))};
  SIM_XT.res=simXtResEssai(); SIM_XT.err="";
  SIM_CARTE.reglages.xt_orange=3; SIM_CARTE.reglages.xt_rouge=7;
  /* VIC_G : NEXT 8 % → rouge, FEXT 1,2 % → vert ; la paire est rouge. */
  let st=simXtStatuts(SIM_XT.res.couples[0]);
  if(st.next!=="rouge"||st.fext!=="vert"||st.paire!=="rouge")
    throw new Error("statuts : "+JSON.stringify(st));
  let h=simRendreCrosstalk();
  if(h.indexOf("STATUT ROUGE")<0||h.indexOf("simXtN-rouge")<0)
    throw new Error("la fiche doit porter le statut rouge");
  /* DES SEUILS PLUS LARGES : le même résultat passe orange, sans relance. */
  SIM_CARTE.reglages.xt_orange=5; SIM_CARTE.reglages.xt_rouge=10;
  st=simXtStatuts(SIM_XT.res.couples[0]);
  if(st.next!=="orange"||st.paire!=="orange")
    throw new Error("re-jugé : "+JSON.stringify(st));
  h=simRendreCrosstalk();
  if(h.indexOf("STATUT ORANGE")<0)throw new Error("la fiche doit suivre");
  if(SIM_XT.res===null)throw new Error("un seuil ne jette pas le résultat");
  /* LES BORNES : vert < orange ≤ … ≤ rouge < … */
  SIM_CARTE.reglages.xt_orange=3; SIM_CARTE.reglages.xt_rouge=7;
  if(simXtStatut(0.0299)!=="vert"||simXtStatut(0.03)!=="orange"||
     simXtStatut(0.07)!=="orange"||simXtStatut(0.0701)!=="rouge")
    throw new Error("bornes des statuts");
  SIM_XT.res=garde.r; SIM_XT.err=garde.e;
  Object.assign(SIM_CARTE.reglages,garde.c);
});

T("toute la carte : le tableau des paires, jugé aux mêmes seuils",()=>{
  const garde={c:SIM_XT.carte, g:JSON.parse(JSON.stringify(SIM_CARTE.reglages))};
  SIM_CARTE.reglages.xt_orange=3; SIM_CARTE.reglages.xt_rouge=7;
  const paire=(v,a,nx,fx)=>({victime:v, agresseur:a, couche:"Top",
    superposee:false, longueur:20, ecart:0.2, x:10, y:5, k_total:2*nx,
    next:nx, next_db:20*Math.log10(nx), fext:fx, fext_db:20*Math.log10(fx),
    sature:false, td_ps:120, statut:"?"});
  SIM_XT.carte={res:{bilan:{diaphonie:{t_r:1e-9, paires_total:3,
                 paires:[paire("A","B",0.09,0.01),paire("C","D",0.04,0.001),
                         paire("E","F",0.005,0.0001)]}}, notes:[]},
                err:"", occupe:false, unite:1, tout:false};
  let h=simXtCarteFiche();
  if(h.indexOf("Toute la carte")<0||h.indexOf("1 ns")<0)
    throw new Error("le bloc doit dire le t_r global : "+h.slice(0,200));
  if(h.indexOf("<b>1</b> rouge(s), <b>1</b> orange(s), 1 verte(s)")<0)
    throw new Error("le compte par statut : "+h);
  /* D'OFFICE, SEULES LES PAIRES ORANGE OU ROUGES. */
  if(h.indexOf("<b>E</b>")>=0)throw new Error("une paire verte est cachée d'office");
  if(h.indexOf("<b>A</b>")<0||h.indexOf("<b>C</b>")<0)
    throw new Error("les paires orange et rouge se lisent");
  SIM_XT.carte.tout=true;
  h=simXtCarteFiche();
  if(h.indexOf("<b>E</b>")<0)throw new Error("la case montre aussi les vertes");
  if(h.indexOf('data-xtpaire="0"')<0)
    throw new Error("une ligne se clique pour centrer la vue");
  /* BUDGET ÉPUISÉ : « rien au tableau » ne se lit pas « tout est vert ». */
  if(h.indexOf("partiel")>=0)throw new Error("un résultat complet ne s'annonce pas partiel");
  Object.assign(SIM_XT.carte.res.bilan.diaphonie,
    {paires:[paire("E","F",0.005,0.0001)],partiel:{longements:12,ecart_min:0.4}});
  SIM_XT.carte.tout=false;
  h=simXtCarteFiche();
  if(h.indexOf("<b>partiel</b>")<0||h.indexOf("12 longement(s)")<0||h.indexOf("tout est vert")>=0)
    throw new Error("le résultat partiel se dit : "+h);
  /* UNE VICTIME DU SEUL SECOND AGRESSEUR porte le nom de celui-ci. */
  const c=paire("V","B",0.09,0.01);
  if(simXtTableauCouples({principal:"A",couples:[c]}).indexOf("<b>V</b> ← B")<0||
     simXtTableauCouples({principal:"B",couples:[c]}).indexOf("← B")>=0)
    throw new Error("l'agresseur d'une ligne à part se lit");
  SIM_XT.carte=garde.c;
  Object.assign(SIM_CARTE.reglages,garde.g);
});

T("pertes et somme des agresseurs : réglages partagés, envoyés aux deux routes",()=>{
  const garde=JSON.parse(JSON.stringify(SIM_CARTE.reglages));
  try{
    /* D'OFFICE : sans pertes (le pire cas normalisé), agresseurs en phase. */
    let r=simXtReglages(), d=simCarteReglagesDoc();
    if(r.pertes!==false||r.somme!=="pire"||d.xt_pertes!==false||d.xt_somme!=="pire")
      throw new Error("défauts : "+JSON.stringify([r.pertes,r.somme,d.xt_pertes,d.xt_somme]));
    SIM_CARTE.reglages.xt_pertes=true; SIM_CARTE.reglages.xt_somme="rss";
    r=simXtReglages(); d=simCarteReglagesDoc();
    if(r.pertes!==true||r.somme!=="rss"||d.xt_pertes!==true||d.xt_somme!=="rss")
      throw new Error("la piste et la carte lisent les mêmes réglages");
    /* UNE VALEUR ABÎMÉE RETOMBE SUR « en phase » — le pire cas. */
    SIM_CARTE.reglages.xt_somme="n'importe";
    if(simXtReglages().somme!=="pire"||simCarteReglagesDoc().xt_somme!=="pire")
      throw new Error("une somme inconnue retombe sur le pire cas");
    /* LES COMMANDES : une case et une liste, dans les deux panneaux. */
    const h=simXtCtrlPertesSomme("simXt");
    if(h.indexOf('id="simXtPertes"')<0||h.indexOf('id="simXtSomme"')<0||
       h.indexOf('value="rss"')<0)
      throw new Error("commandes : "+h);
    if(simCorpsCrosstalk().indexOf('id="simXtSomme"')<0)
      throw new Error("le panneau Crosstalk porte la somme");
  }finally{
    Object.assign(SIM_CARTE.reglages,garde);
  }
});

T("la somme des agresseurs compte dans le statut de la paire",()=>{
  const garde=JSON.parse(JSON.stringify(SIM_CARTE.reglages));
  SIM_CARTE.reglages.xt_orange=3; SIM_CARTE.reglages.xt_rouge=7;
  try{
    /* Seule, la paire est verte ; avec ses autres agresseurs, la victime
       passe rouge : la paire le porte. */
    const c={victime:"V", next:0.02, fext:0.01,
             somme:{mode:"rss", next:0.08, fext:0.012,
                    agresseurs:[{agresseur:"A"},{agresseur:"B"}]}};
    const st=simXtStatuts(c);
    if(st.next!=="vert"||st.somme!=="rouge"||st.paire!=="rouge")
      throw new Error("statuts : "+JSON.stringify(st));
    if(simXtStatuts({next:0.02,fext:0.01}).somme!==null)
      throw new Error("sans somme, pas de statut de somme");
    if(simXtSommeNom("rss")!=="quadratique"||simXtSommeNom("pire")!=="en phase")
      throw new Error("noms des sommes");
    if(simXtCalculDit({reglages:{pertes:true,somme:"rss"}}).indexOf("quadratique")<0)
      throw new Error("la fiche dit la somme prise par le calcul");
    /* TOUTE LA CARTE : les victimes sommées ont leur tableau. */
    const t=simXtCarteSommes({somme_mode:"rss",
      sommes:[{victime:"V", agresseurs:["A","B"], next:0.05, fext:0.001}]});
    if(t.indexOf("quadratique")<0||t.indexOf("<b>V</b>")<0||
       t.indexOf("simXtSt-orange")<0)
      throw new Error("tableau des sommes : "+t);
  }finally{
    Object.assign(SIM_CARTE.reglages,garde);
  }
});

T("coloration : la chaleur se peint aux couleurs du statut DRC, bornée par la paire",()=>{
  const garde=JSON.parse(JSON.stringify(SIM_CARTE.reglages));
  SIM_CARTE.reglages.xt_orange=3; SIM_CARTE.reglages.xt_rouge=7;
  xtDecorChaleur(0.4);
  const canevas=()=>{const vu={couleurs:new Set()};
    let cour=null;
    vu.c={save(){},restore(){},beginPath(){},moveTo(){},lineTo(){},
          arc(){},fill(){},closePath(){},
          stroke(){vu.couleurs.add(cour);},
          set strokeStyle(v){cour=v;}, set lineCap(v){}, set lineJoin(v){},
          set lineWidth(v){}};
    return vu;};
  try{
    /* UNE CARTE LOCALE DE 12 % À 0 : les trois couleurs, pas de rampe. */
    const L=SIM_XT.res.carte_chaleur.lignes[0];
    L.valeurs=L.valeurs.map((_,i)=>0.12*(1-i/399));
    SIM_XT.res.couples[0].next=0.12;
    let v=canevas(); simXtPeindreChaleur(v.c,(x,y)=>[x,y],0.5);
    for(const s of ["vert","orange","rouge"])
      if(!v.couleurs.has(SIM_XT_COULEUR_STATUT[s]))
        throw new Error("couleur "+s+" absente : "+[...v.couleurs]);
    /* BORNÉE PAR LE NEXT DE LA PAIRE : une crête locale ne peint pas en
       rouge une paire que le niveau 2 juge orange. */
    SIM_XT.res.couples[0].next=0.05;
    v=canevas(); simXtPeindreChaleur(v.c,(x,y)=>[x,y],0.5);
    if(v.couleurs.has(SIM_XT_COULEUR_STATUT.rouge))
      throw new Error("la crête locale ne dépasse pas la paire");
    if(!v.couleurs.has(SIM_XT_COULEUR_STATUT.orange))
      throw new Error("l'orange de la paire se peint");
    /* LES SEUILS RE-PEIGNENT SANS RELANCE. */
    SIM_CARTE.reglages.xt_orange=6; SIM_CARTE.reglages.xt_rouge=9;
    v=canevas(); simXtPeindreChaleur(v.c,(x,y)=>[x,y],0.5);
    if(v.couleurs.has(SIM_XT_COULEUR_STATUT.orange))
      throw new Error("à 6 %, une paire de 5 % est verte partout");
  }finally{
    SIM.ouvert=false; SIM.analyse="impedance"; SIM_XT.res=null;
    Object.assign(SIM_CARTE.reglages,garde);
  }
});

T("coloration : toute la carte peint ses paires sur le layout, au statut",()=>{
  const garde={c:SIM_XT.carte, g:JSON.parse(JSON.stringify(SIM_CARTE.reglages)),
               o:SIM.ouvert, a:SIM.analyse, r:SIM_CARTE.res};
  SIM_CARTE.reglages.xt_orange=3; SIM_CARTE.reglages.xt_rouge=7;
  const paire=(v,nx,traits)=>({victime:v, agresseur:"AG", couche:"Top",
    longueur:10, ecart:0.2, x:1, y:1, k_total:2*nx, next:nx, fext:0.001,
    next_db:0, fext_db:-60, sature:false, td_ps:60, traits:traits});
  SIM_XT.carte={res:{bilan:{diaphonie:{t_r:1e-9, paires_total:3,
                 paires:[paire("R",0.09,[[0,0,10,0]]),
                         paire("O",0.04,[[0,1,10,1],[12,1,14,1]]),
                         paire("V",0.01,[[0,2,10,2]])]}}, notes:[]},
                err:"", occupe:false, unite:1, tout:false, peindre:true};
  SIM_CARTE.res=null;
  const pinceau=()=>{const vu={traits:[], cour:null};
    vu.c={save(){},restore(){},setTransform(){},beginPath(){},stroke(){},
          arc(){},moveTo(x,y){vu.traits.push([vu.cour,x,y]);},lineTo(){},
          set strokeStyle(v){vu.cour=v;}, set lineWidth(v){},
          set lineCap(v){}, set globalAlpha(v){}};
    return vu;};
  try{
    SIM.ouvert=true; SIM.analyse="crosstalk";
    let p=pinceau(); simCarteTrace(p.c,1,(x,y)=>({x,y}));
    const de=s=>p.traits.filter(t=>t[0]===SIM_XT_COULEUR_STATUT[s]).length;
    if(de("rouge")!==1||de("orange")!==2||de("vert")!==0)
      throw new Error("traits : "+JSON.stringify(p.traits));
    /* LE ROUGE PASSE PAR-DESSUS : il est peint en dernier. */
    if(p.traits[p.traits.length-1][0]!==SIM_XT_COULEUR_STATUT.rouge)
      throw new Error("le rouge doit être peint en dernier");
    SIM_XT.carte.tout=true;
    p=pinceau(); simCarteTrace(p.c,1,(x,y)=>({x,y}));
    if(de("vert")!==1)throw new Error("« montrer les vertes » les peint aussi");
    SIM_XT.carte.peindre=false;
    p=pinceau(); simCarteTrace(p.c,1,(x,y)=>({x,y}));
    if(p.traits.length)throw new Error("la case éteint la coloration");
    SIM_XT.carte.peindre=true; SIM.analyse="verif";
    if(simXtCartePeinture().length)
      throw new Error("hors de l'onglet Crosstalk, rien ne se peint");
  }finally{
    SIM_XT.carte=garde.c; SIM.ouvert=garde.o; SIM.analyse=garde.a;
    SIM_CARTE.res=garde.r; Object.assign(SIM_CARTE.reglages,garde.g);
  }
});

T("sans masse déclarée, le problème le DIT plutôt que de se taire",()=>{
  simXtBancCarte([SIM_X1+5]);
  S.zones=[];
  /* On force la masse à vide : sans elle, ni couture, ni fente, ni via de
     retour ne peuvent être examinés — et c'est exactement le silence qui rend
     une carte trompeuse. */
  /* `simRefSet` REMET LA PROPOSITION EN VIGUEUR quand la carte change : il
     faut donc l'appeler AVANT de vider, sans quoi le vidage est effacé par le
     rattrapage automatique. */
  simRefSet(); SIM.ref=new Set(); SIM.refAuto=false; touch();
  const p=simXtProbleme();
  if(!p)throw new Error("refus inattendu : "+SIM_XT.err);
  if(!p.notes.some(n=>/masse/i.test(n)))
    throw new Error("l'absence de masse doit être notée : "+
                    JSON.stringify(p.notes));
  if("fentes" in p.doc)
    throw new Error("sans masse ni zone, on n'a rien sondé : le champ ne "+
                    "doit pas être posé");
  SIM.ref=null; SIM.refAuto=true; SIM.refCle=null;
});

T("l'onglet Crosstalk oublie SON résultat et relance SON calcul",()=>{
  const a=SIM_ANALYSES.crosstalk;
  /* SANS CES DEUX CROCHETS, changer de sélection sous cet onglet laissait sa
     carte à l'écran — donc le couplage d'une piste peint sous le nom d'une
     autre —, et relançait par-dessus un calcul d'impédance dont personne
     n'avait besoin. C'est exactement ce que `simRafraichir` existe pour
     empêcher, et les quatre autres analyses l'obtiennent gratuitement parce
     qu'elles partagent `SIM.res`. */
  if(typeof a.oublier!=="function"||typeof a.relancer!=="function")
    throw new Error("l'analyse doit déclarer son oubli et sa relance");
  const garde={r:SIM_XT.res, f:SIM_XT.fichier, n:SIM_XT.nomFichier,
               p:SIM_XT.ports};
  SIM_XT.res=simXtResEssai();
  SIM_XT.fichier="# HZ S RI R 50\n"; SIM_XT.nomFichier="m.s4p";
  SIM_XT.ports=[{index:1,net:"CLK",bout:"proche"}];
  if(a.oublier()!==true)
    throw new Error("l'oubli doit dire qu'il y avait quelque chose");
  if(SIM_XT.res!==null)
    throw new Error("la carte d'une autre sélection ne doit pas rester");
  /* MAIS LE FICHIER ET SON MAPPING SURVIVENT : ils appartiennent à
     l'utilisateur, pas à la sélection. Les jeter obligerait à recharger un
     fichier de plusieurs mégaoctets à chaque clic sur la carte. */
  if(!SIM_XT.fichier||!SIM_XT.ports.length)
    throw new Error("le fichier importé n'appartient pas à la sélection");
  if(a.oublier()!==false)
    throw new Error("oublier deux fois ne trouve rien la seconde");
  SIM_XT.res=garde.r; SIM_XT.fichier=garde.f;
  SIM_XT.nomFichier=garde.n; SIM_XT.ports=garde.p;
});

T("un outil qui ne sait pas décrire de crosstalk le dit, et dit quoi lui manque",()=>{
  const vrai=SIM_PCB.problemeCrosstalk;
  delete SIM_PCB.problemeCrosstalk;
  try{
    SIM_XT.err="";
    if(simXtProbleme()!==null)
      throw new Error("sans la méthode, il ne peut pas y avoir de problème");
    /* ET LE REFUS NOMME CE QUI MANQUE. « Cet outil ne sait pas » laisse
       chercher ; la liste des trois mesures dit quoi écrire. */
    for(const mot of ["couture","plan de référence","vias de masse"])
      if(SIM_XT.err.indexOf(mot)<0)
        throw new Error("le refus doit nommer « "+mot+" » : "+SIM_XT.err);
  }finally{
    SIM_PCB.problemeCrosstalk=vrai;
    SIM_XT.err="";
  }
});

T("simulation : un résultat de toute la carte part quand la carte change",()=>{
  if(simRevision()===undefined)throw new Error("l'éditeur doit donner une révision de la carte");
  SIM_RF.res={essai:1}; SIM_RF.rev=simRevision(); SIM_RF.err="";
  simOublierPerimes();
  if(!SIM_RF.res)throw new Error("carte inchangée : le résultat reste");
  touch();
  simOublierPerimes();
  if(SIM_RF.res)throw new Error("carte modifiée : l'ancien résultat RF ne doit plus se peindre");
  if(!/relancez/.test(SIM_RF.err))throw new Error("le panneau doit dire pourquoi : "+SIM_RF.err);
  SIM_RF.err="";
});
T("lancer une analyse de crosstalk redemande un dessin du cuivre",()=>{
  /* CE QUI ÉTAIT FAUX, ET QUI SE LISAIT COMME UN RÉSULTAT. `simRendre` réécrit
     la FICHE ; la chaleur peinte le long des victimes, les plages à risque et
     le point de la réglette sont sur le CANEVAS, et n'y arrivent qu'au
     redessin suivant. `simXtGo` n'en demandait aucun : on lançait, la fiche
     paraissait, le cuivre restait gris — jusqu'au prochain déplacement ou
     coup de molette. Une carte grise sous une fiche qui annonce un couplage se
     lit « il n'a rien trouvé ».

     ON ÉPROUVE LE CHEMIN SYNCHRONE — celui du refus, où `simXtProbleme` ne
     rend rien —, parce que ce banc d'essai est synchrone : une promesse
     attendue nulle part passerait ses échecs sous silence. C'est le MÊME
     appel, dans la MÊME fonction, que celui de la fin du calcul, et c'est ce
     bout-là qui efface la chaleur de la sélection précédente. */
  const vrai=SIM_PCB.problemeCrosstalk;
  const vraiDessin=SIM_PCB.redessiner;
  let dessins=0;
  delete SIM_PCB.problemeCrosstalk;
  SIM_PCB.redessiner=function(){dessins++;};
  try{
    SIM_XT.err=""; SIM_XT.occupe=false;
    simXtGo();
    /* DEUX : celui qui efface en tête, celui du refus. Zéro était le défaut. */
    if(dessins<2)
      throw new Error("le canevas doit être redemandé à l'effacement ET au "+
                      "verdict, pas seulement la fiche : "+dessins);
  }finally{
    SIM_PCB.problemeCrosstalk=vrai;
    if(vraiDessin)SIM_PCB.redessiner=vraiDessin; else delete SIM_PCB.redessiner;
    SIM_XT.err="";
  }
});

/* ==========================================================================
   LES BOUTONS DE LA FICHE
   --------------------------------------------------------------------------
   ILS NE VIVENT PAS DANS LE PANNEAU, mais dans la SORTIE — celle que
   `simRendre` réécrit d'un bloc à chaque rafraîchissement. Les brancher au
   montage du panneau, comme ceux des réglages, les laisse muets : au moment
   où le panneau s'écrit, la carte n'existe pas encore, et le branchement ne
   trouve rien à brancher. La panne ne se voit pas en relisant, et ne se voit
   pas à l'écran — les boutons sont là, armés du bon état, et le clic ne fait
   rien. Il faut CLIQUER pour la voir ; ces deux essais cliquent.
   ========================================================================== */

T("les boutons de la carte sont branchés à CHAQUE rendu, pas au montage",()=>{
  const garde={a:SIM.analyse, r:SIM_XT.res, s:SIM_XT.sens};
  let box=document.getElementById("simSortie");
  let posee=false;
  if(!box){
    box=document.createElement("div");
    box.id="simSortie";
    document.body.appendChild(box);
    posee=true;
  }
  try{
    const a=SIM_ANALYSES.crosstalk;
    if(typeof a.apres!=="function")
      throw new Error("l'analyse crosstalk ne déclare pas de crochet « apres »");
    /* ET `simRendre` L'APPELLE : c'est le fil exact qui manquait. */
    let vu=0;
    const vrai=a.apres;
    a.apres=function(){vu++; return vrai.apply(this,arguments);};
    try{
      SIM.analyse="crosstalk";
      SIM_XT.res=null;          // la fiche d'attente suffit : on teste le fil
      simRendre();
      if(vu!==1)
        throw new Error("simRendre n'appelle pas le crochet de l'analyse ("+
                        vu+" appel(s))");
    }finally{ a.apres=vrai; }
  }finally{
    SIM.analyse=garde.a; SIM_XT.res=garde.r; SIM_XT.sens=garde.s;
    if(posee&&box.parentNode)box.parentNode.removeChild(box);
  }
});

T("un bouton de la carte, une fois branché, agit quand on clique dessus",()=>{
  const garde={z:SIM_XT.risques, c:SIM_XT.chaleur};
  const faits=[];
  for(const id of ["simXtVoirRisques","simXtVoirChaleur"]){
    const b=document.getElementById(id);
    faits.push(b);
  }
  try{
    simXtSensBrancher();
    for(const b of faits)
      if(typeof b.onclick!=="function")
        throw new Error("un bouton de la carte est resté muet");
    const z=SIM_XT.risques, c=SIM_XT.chaleur;
    faits[0].onclick.call(faits[0]);
    if(SIM_XT.risques===z)throw new Error("le clic ne bascule pas les zones");
    faits[1].onclick.call(faits[1]);
    if(SIM_XT.chaleur===c)throw new Error("le clic ne bascule pas la chaleur");
  }finally{
    for(const b of faits)b.onclick=null;
    SIM_XT.risques=garde.z; SIM_XT.chaleur=garde.c;
  }
});

T("les zones de vigilance se fondent par type, et jamais entre types",()=>{
  /* Le serveur rend un intervalle par trou ET PAR CÔTÉ du parcours : sur un
     plan mal cousu, quatorze rectangles hachurés se recouvrent et la carte
     disparaît dessous. On les fond pour la DESSINER — jamais pour le tableau,
     où deux côtés cousus inégalement restent deux faits. */
  const zones=[{type:"couture",s0:0,s1:1.2,detail:"a"},
               {type:"couture",s0:0,s1:1.2,detail:"a"},
               {type:"couture",s0:1.2,s1:3.0,detail:"b"},
               {type:"couture",s0:4.3,s1:9.05,detail:"c"},
               {type:"fente",  s0:2.0,s1:2.5,detail:"f"}];
  const f=simXtZonesFondues(zones,10);
  const cout=f.filter(z=>z.type==="couture");
  const fent=f.filter(z=>z.type==="fente");
  if(cout.length!==2)
    throw new Error("deux bandes de couture attendues, "+cout.length);
  if(cout[0].s0!==0||cout[0].s1!==3.0)
    throw new Error("la fusion n'a pas soudé 0→1.2 et 1.2→3 : "+
                    cout[0].s0+"→"+cout[0].s1);
  if(cout[0].n!==3)throw new Error("le compte des mesures fondues est faux");
  if(cout[0].detail.indexOf("3 mesures")<0)
    throw new Error("l'infobulle doit dire combien de mesures elle recouvre");
  /* LA FENTE TOMBE DANS L'INTERVALLE DE COUTURE ET RESTE SÉPARÉE : les deux
     ne demandent pas le même geste. */
  if(fent.length!==1||fent[0].s0!==2.0||fent[0].s1!==2.5)
    throw new Error("la fente a été fondue avec la couture");
  if(simXtZonesFondues([],10).length!==0||simXtZonesFondues(null,10).length!==0)
    throw new Error("rien à fondre doit rendre une liste vide, pas une erreur");
});

T("le tableau du plan nomme le côté, et dit ce que l'union couvre",()=>{
  /* DEUX LIGNES IDENTIQUES À L'ŒIL SONT LES DEUX CÔTÉS du parcours. Sans la
     colonne, elles se lisent comme un doublon — donc comme un bug — et l'on
     cherche dans le calcul ce qui est dans le dessin. */
  const html=simXtMasse({masse:{seuil:0.15, source:"λ/10 à 100 GHz",
    ecarte:"la règle du front (front) donnerait 4.05 mm",
    mesure:["13 via(s) de couture repérés"], couvert:1, vain:true,
    zones:[{type:"couture",s0:0,s1:1.2,cote:"gauche",detail:"x"},
           {type:"couture",s0:0,s1:1.2,cote:"droite",detail:"x"}]}});
  for(const mot of ["côté","gauche","droite"])
    if(html.indexOf(mot)<0)
      throw new Error("le tableau doit nommer « "+mot+" » : sinon deux "+
                      "mesures distinctes passent pour un doublon");
  if(html.indexOf("100 %")<0)
    throw new Error("la part du parcours couverte doit être écrite");
  if(html.indexOf("INDÉCIDABLES")<0)
    throw new Error("quand les zones couvrent tout, la fiche doit dire que "+
                    "« expliqué par le plan » ne vaut plus rien");
  /* ET D'OÙ SORT LE SEUIL : c'est un réglage du panneau qui le fixe, pas le
     cuivre. */
  if(html.indexOf("donnerait 4.05 mm")<0)
    throw new Error("la règle écartée doit être écrite");
});



T("un avis ordinaire se replie, une réserve passe devant la carte",()=>{
  /* LA FICHE EST DEVENUE COURTE, et c'est exactement là qu'un avertissement
     peut disparaître sans que personne s'en aperçoive. La règle : ce que le
     SERVEUR a marqué grave se lit avant la carte, le reste se déplie. La page
     ne classe rien elle-même — reconnaître un avertissement à son texte aurait
     fini par en manquer un. */
  const garde={r:SIM_XT.res, e:SIM_XT.err};
  const r=simXtResEssai();
  r.avertissements=["RÉSERVE QUI COMPTE : la fenêtre replie sur elle-même et "+
                    "ce qui se couple au-delà revient se poser au début.",
                    "avis ordinaire sur une vitesse de 0,3 %"];
  r.graves=[{titre:"RÉSERVE QUI COMPTE",texte:r.avertissements[0]}];
  SIM_XT.res=r; SIM_XT.err="";
  const h=simRendreCrosstalk();
  const iCarte=h.indexOf("Carte locale");
  if(!(h.indexOf("RÉSERVE QUI COMPTE")<iCarte))
    throw new Error("une réserve doit se lire AVANT la carte");
  if(h.indexOf("avis ordinaire")<iCarte)
    throw new Error("un avis ordinaire n'a pas à occuper le haut de la fiche");
  if(h.indexOf("avis ordinaire")<0)
    throw new Error("il doit rester lisible, replié — pas disparaître");
  /* ET SANS RÉSERVE, PAS DE BANDEAU VIDE. */
  r.graves=[];
  if(simRendreCrosstalk().indexOf("change la lecture")>=0)
    throw new Error("sans réserve, le bandeau ne s'affiche pas");
  SIM_XT.res=garde.r; SIM_XT.err=garde.e;
});


T("le rapport texte garde TOUT ce que la fiche replie",()=>{
  /* LE RAPPORT EST LE CONTREPOIDS DE LA FICHE COURTE : ce qui n'est plus à
     l'écran doit s'y trouver, avec le front et les seuils qui l'ont produit. */
  const garde=SIM_XT.res;
  const r=simXtResEssai();
  r.graves=[{titre:"RÉSERVE QUI COMPTE",
             texte:"RÉSERVE QUI COMPTE : le plan manque sous le longement."}];
  r.avertissements=[r.graves[0].texte,"avis ordinaire"];
  r.actions=[{quoi:"écarter",cible:"VIC",ou:"de 10,00 à 14,00 mm",
              pourquoi:"le profil d'espacement l'explique"}];
  SIM_XT.res=r;
  const txt=simXtRapportTexte(r);
  for(const mot of ["CROSSTALK — NIVEAU 2","STATUT","PAIRE PAR PAIRE",
                    "À FAIRE","RÉSERVES","ÉTAPE 0a","PLAN DE RÉFÉRENCE",
                    "AVERTISSEMENTS","HYPOTHÈSES","Temps de montée",
                    "Seuils DRC","échelon unitaire"])
    if(txt.indexOf(mot)<0)
      throw new Error("le rapport doit porter « "+mot+" »");
  if(txt.indexOf("RÉSERVE QUI COMPTE")<0||txt.indexOf("avis ordinaire")<0)
    throw new Error("les deux sortes d'avertissement doivent y être");
  /* LE TUPLE DE CHAQUE PAIRE, chiffré et jugé. */
  if(txt.indexOf("k_total 20,00 %")<0||txt.indexOf("NEXT 8,00 %")<0||
     txt.indexOf("rouge")<0)
    throw new Error("chaque paire porte k_total, NEXT, FEXT et statut");
  if(txt.indexOf("\r\n")<0)throw new Error("le texte doit être en CRLF");
  SIM_XT.res=garde;
});

T("le rapport ne s'exporte pas quand il n'y a rien à rapporter",()=>{
  const garde={r:SIM_XT.res, e:SIM_XT.err};
  SIM_XT.res=null; SIM_XT.err="";
  simXtExportRapport();
  if(!SIM_XT.err)
    throw new Error("un bouton qui ne fait rien sans le dire se clique trois "+
                    "fois avant qu'on comprenne");
  SIM_XT.res=garde.r; SIM_XT.err=garde.e;
});

T("une réserve tient sur une ligne, sa version longue attend dessous",()=>{
  /* UNE RÉSERVE EN SOIXANTE MOTS N'EST PAS LUE, et une réserve non lue vaut
     une réserve absente — le défaut même que toute cette section cherche à ne
     jamais produire. Le titre s'affiche, le texte se déplie, et le fichier
     exporté garde les deux. */
  const garde=SIM_XT.res;
  const r=simXtResEssai();
  const long="TEXTE LONG : "+new Array(40).join("mot ");
  r.graves=[{titre:"titre court",texte:long}];
  r.avertissements=[long];
  SIM_XT.res=r;
  const h=simRendreCrosstalk();
  const iCarte=h.indexOf("Carte locale");
  if(!(h.indexOf("titre court")<iCarte))
    throw new Error("le titre se lit avant la carte");
  const iLong=h.indexOf("TEXTE LONG");
  if(iLong<0)
    throw new Error("la version longue ne disparaît pas : elle se déplie");
  const iDet=h.indexOf('<details class="simXtPourquoi"');
  if(!(iDet>=0&&h.indexOf("titre court")<iDet&&iDet<iLong))
    throw new Error("le texte long doit être DANS le dépliant, pas à côté");
  if(h.indexOf("1 réserve")<0)
    throw new Error("le compte des réserves doit être écrit");
  /* ET LE RAPPORT GARDE LES DEUX : c'est là qu'on relit six mois plus tard. */
  const txt=simXtRapportTexte(r);
  if(txt.indexOf("titre court")<0||txt.indexOf("TEXTE LONG")<0)
    throw new Error("le fichier garde le titre ET le texte");
  SIM_XT.res=garde;
});

T("la fiche dit ce qu'il y a à faire, avant même la carte",()=>{
  const garde=SIM_XT.res;
  const r=simXtResEssai();
  r.graves=[];
  r.actions=[{quoi:"écarter",cible:"VIC",ou:"de 10,00 à 14,00 mm",
              pourquoi:"le couplage y atteint -14,0 dB et le profil "+
                       "d'espacement l'explique"},
             {quoi:"coudre le plan",cible:"masse",ou:"de 5,00 à 9,00 mm",
              pourquoi:"le plus grand pas vaut 4,00 mm"}];
  SIM_XT.res=r;
  const h=simRendreCrosstalk();
  const iFaire=h.indexOf("À faire");
  const iCarte=h.indexOf("Carte locale");
  if(iFaire<0)throw new Error("le bloc « à faire » doit exister");
  if(!(iFaire<iCarte))
    throw new Error("la consigne se lit avant la figure : c'est elle qu'on "+
                    "emporte devant le layout");
  if(h.indexOf("de 10,00 à 14,00 mm")<0)
    throw new Error("un geste sans endroit n'est pas un geste");
  /* LE POURQUOI EST REPLIÉ : la consigne tient sur une ligne. */
  const iDet=h.indexOf('<details class="simXtPourquoi"');
  if(!(iDet>iFaire&&iDet<h.indexOf("le couplage y atteint")))
    throw new Error("le pourquoi doit être dans le dépliant");
  /* RIEN À FAIRE N'EST PAS UN BLOC VIDE : il n'y a pas de bloc. */
  r.actions=[];
  if(simRendreCrosstalk().indexOf("À faire")>=0)
    throw new Error("sans geste, le bloc ne s'affiche pas");
  SIM_XT.res=garde;
});


T("les gestes coupés de la liste se disent, à l'écran comme dans le fichier",()=>{
  /* CE QUI ÉTAIT MUET. Le serveur borne la liste à six gestes — au-delà on la
     lit comme un inventaire et l'on n'en fait aucun —, mais il la coupait
     SANS LE DIRE : un dessin à huit gestes en montrait six, et les deux
     autres n'existaient nulle part, ni ici ni dans le rapport exporté, qui
     est pourtant le fichier qu'on emporte devant le layout. */
  const garde=SIM_XT.res;
  const r=simXtResEssai();
  r.graves=[];
  r.actions=[{quoi:"coudre la garde",cible:"GND_GUARD",
              ou:"sur 12,00 mm des 30,00 mm qu'elle longe",
              pourquoi:"elle est posée FLOTTANTE : elle TRANSFÈRE"}];
  r.actions_omises={nombre:3,natures:["écarter","aller voir"],
                    detail:"3 geste(s) de plus ne sont pas listés ici — "+
                           "écarter, aller voir."};
  SIM_XT.res=r;
  const h=simRendreCrosstalk();
  if(h.indexOf("3 geste(s) de plus")<0)
    throw new Error("la coupe doit se dire sous la liste");
  /* ET LE FICHIER DIT LA MÊME CHOSE : deux listes écrites à deux endroits
     finissent par diverger, c'est la règle de tout ce module. */
  if(simXtRapportTexte(r).indexOf("3 geste(s) de plus")<0)
    throw new Error("le rapport exporté doit porter la coupe aussi");
  /* UNE LISTE QUI TIENT N'ANNONCE PAS D'OMISSION : une note « 0 geste de
     plus » sous chaque fiche cesserait d'être lue, et avec elle les vraies. */
  r.actions_omises=null;
  if(simRendreCrosstalk().indexOf("geste(s) de plus")>=0)
    throw new Error("sans coupe, pas de note");
  SIM_XT.res=garde;
});

T("le rapport s'ouvre sur ce qui se lit seul, les pièces viennent après",()=>{
  const garde=SIM_XT.res;
  const r=simXtResEssai();
  r.graves=[{titre:"court",texte:"long"}];
  r.avertissements=["long"];
  r.actions=[{quoi:"écarter",cible:"VIC",ou:"de 10,00 à 14,00 mm",
              pourquoi:"resserrement réel"}];
  SIM_XT.res=r;
  const txt=simXtRapportTexte(r);
  const i=m=>txt.indexOf(m);
  /* LE STATUT, LE TABLEAU, LES GESTES, LES RÉSERVES — puis les pièces. */
  if(!(i("STATUT")<i("PAIRE PAR PAIRE")))
    throw new Error("le statut ouvre le rapport");
  if(!(i("PAIRE PAR PAIRE")<i("À FAIRE")))
    throw new Error("le tableau vient avant les gestes");
  if(!(i("À FAIRE")<i("RÉSERVES")))
    throw new Error("les gestes viennent avant les réserves");
  if(!(i("RÉSERVES")<i("ÉTAPE 0a")))
    throw new Error("les pièces viennent en dernier");
  SIM_XT.res=garde;
});

if(require.main===module)require("./commun.js").fin();
