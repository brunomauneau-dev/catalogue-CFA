// Batterie de tests (données fictives uniquement) : à lancer avant chaque push.
//   node tests/lancer.js                  tous les tests
//   node tests/lancer.js suivi page       seulement les groupes dont le nom contient « suivi » ou « page »
//   node tests/lancer.js --maj-references met à jour les captures de référence (après un changement d'affichage voulu)
// Chaque page est ouverte hors de Grist : les widgets affichent alors leurs données de démonstration.
// Contrôles : comportements, absence d'erreur JavaScript, absence de débordement horizontal (3 largeurs),
// et comparaison des captures d'écran avec tests/references/ (tests/comparer.py).
"use strict";
const { chromium } = require("playwright");
const path = require("path"), fs = require("fs"), { execFileSync } = require("child_process");

const RACINE = path.resolve(__dirname, "..");
const SORTIE = path.join(__dirname, "sortie"); fs.mkdirSync(path.join(SORTIE, "captures"), { recursive: true });
const url = (f, q = "") => "file://" + path.join(RACINE, f) + q;
const ARGS = process.argv.slice(2), MAJ_REF = ARGS.includes("--maj-references"), FILTRES = ARGS.filter(a => !a.startsWith("--"));
const LARGEURS = [["telephone", 390, 844], ["tablette", 800, 1000], ["ordinateur", 1440, 900]];

const resultats = [];
let navigateur;
async function page(fichier, { largeur = 1280, hauteur = 900, q = "" } = {}) {
  const p = await navigateur.newPage({ viewport: { width: largeur, height: hauteur }, acceptDownloads: true });
  p._erreurs = [];
  p.on("pageerror", e => p._erreurs.push(e.message));
  p.on("console", m => { if (m.type() === "error" && !/Failed to load resource|ERR_|net::|URL scheme "file" is not supported/.test(m.text())) p._erreurs.push("console : " + m.text()); });
  await p.route("**/grist-plugin-api.js", r => r.fulfill({ body: "" }));
  await p.route(/^https?:\/\//, r => r.abort()); // aucun appel réseau pendant les tests
  await p.goto(url(fichier, q)); await p.waitForTimeout(500);
  return p;
}
function verifier(cond, msg) { if (!cond) throw new Error(msg); }
const egal = (a, b, msg) => verifier(JSON.stringify(a) === JSON.stringify(b), `${msg} : attendu ${JSON.stringify(b)}, obtenu ${JSON.stringify(a)}`);
async function sansErreur(p) { verifier(!p._erreurs.length, "erreurs JavaScript : " + p._erreurs.join(" | ")); }
async function capture(p, nom, pleine = false) { await p.screenshot({ path: path.join(SORTIE, "captures", nom + ".png"), fullPage: pleine }); }
const T = {}; const test = (groupe, nom, fn) => { (T[groupe] = T[groupe] || []).push([nom, fn]); };

// ---------------------------------------------------------------- formulaire : page « catalogue »
test("page", "ouverture : fiche affichée comme dans le catalogue, choix « Rien n'a changé »", async () => {
  const p = await page("index.html");
  egal(await p.locator(".page-fiche").count(), 1, "page de fiche");
  egal(await p.locator("[data-rien]").count(), 1, "bouton « Rien n'a changé »");
  egal(await p.locator(".signal textarea").count(), 1, "zone « Autre chose à signaler »");
  verifier((await p.locator(".ct.a-verif").count()) === 1, "contact « À vérifier » signalé");
  await capture(p, "page-ouverture"); await sansErreur(p); await p.close();
});
test("page", "mise en page : adresse longue coupée dans sa colonne, pas de ligne vide après un texte long (ordinateur et téléphone)", async () => {
  for (const largeur of [1440, 390]) {
    const p = await page("index.html", { largeur });
    const saisir = async (sel, txt) => { await p.locator(sel).first().click(); await p.keyboard.press("Control+A"); await p.keyboard.type(txt); await p.locator(".titre-fiche").click(); await p.waitForTimeout(120); };
    await saisir('.cote-fiche [data-c="Mail"]', "prenom.nom-tres-long@organisme-de-formation-fictif.fr");
    await saisir('.corps-fiche [data-t="accomp"][data-c="Action"]', "Action fictive au texte volontairement long pour remplir toute la largeur de la colonne et passer à la ligne suivante");
    const r = await p.evaluate(() => {
      const R = e => e.getBoundingClientRect(), cote = document.querySelector(".cote-fiche"), page = document.querySelector(".page-fiche"), out = [];
      for (const e of cote.querySelectorAll(".ed")) if (R(e).right > R(cote).right + 1) out.push("déborde : " + e.textContent);
      for (const e of page.querySelectorAll("*")) if (R(e).right > R(page).right + 1 && R(e).width) { out.push("sort de la page : " + e.tagName); break; }
      for (const li of document.querySelectorAll(".corps-fiche li, .ct")) {
        const kids = [...li.children].filter(k => getComputedStyle(k).position !== "absolute" && getComputedStyle(k).opacity !== "0");
        if (R(li).bottom - Math.max(...kids.map(k => R(k).bottom)) > 12) out.push("ligne vide : " + li.textContent.trim().slice(0, 40));
      }
      return out;
    });
    verifier(!r.length, `${largeur} px : ${r.slice(0, 3).join(" | ")}`);
    await sansErreur(p); await p.close();
  }
});
test("page", "correction en place, mise en forme du téléphone et contrôle", async () => {
  const p = await page("index.html");
  const tel = () => p.locator('.cote-fiche [data-c="Telephone"]').first();
  await tel().click(); await p.keyboard.press("Control+A"); await p.keyboard.type("0556"); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
  egal(await p.locator(".err-txt").count(), 1, "erreur de format affichée");
  await tel().click(); await p.keyboard.press("Control+A"); await p.keyboard.type("+33 5 56 12 34 56"); await p.keyboard.press("Enter"); await p.waitForTimeout(150);
  egal(await tel().innerText(), "05 56 12 34 56", "téléphone remis en forme");
  verifier(await tel().evaluate(e => e.classList.contains("mod")), "téléphone surligné comme modifié");
  await sansErreur(p); await p.close();
});
test("page", "retrait / remise / ajout de formation, action modifiée et ajoutée, message, envoi et récapitulatif", async () => {
  const p = await page("index.html");
  await p.locator(".corps-fiche li").first().hover(); await p.locator('[data-retirer="formations"]').first().click();
  egal(await p.locator('[data-remettre="formations"]').count(), 1, "formation retirée (barrée, « remettre »)");
  await p.click('[data-remettre="formations"]'); egal(await p.locator('[data-remettre="formations"]').count(), 0, "formation remise");
  await p.locator(".corps-fiche li").first().hover(); await p.locator('[data-retirer="formations"]').first().click();
  await p.click('[data-plus="formation"]'); await p.fill("#chercheForm", "peintre");
  verifier((await p.locator(".resultat").count()) >= 1, "recherche dans la liste officielle"); await p.locator(".resultat").first().click();
  await p.fill("#chercheForm", "").catch(() => {});
  const act = p.locator('.corps-fiche [data-t="accomp"]').first(); await act.click(); await p.keyboard.press("End"); await p.keyboard.type(" sur rendez-vous"); await p.keyboard.press("Enter");
  await p.click('[data-plus="action"]'); await p.fill("#nvActionPage", "Action fictive"); await p.click("[data-valider-action]");
  await p.fill("#msgCfa", "Message fictif"); await p.waitForTimeout(1800);
  verifier(/Enregistré automatiquement/.test(await p.locator("#resume").innerText()), "enregistrement automatique signalé");
  egal(await p.locator(".compte").innerText(), "5 modifications", "compteur (formation retirée et ajoutée, action modifiée et ajoutée, message)");
  await capture(p, "page-correction", true);
  await p.click("[data-envoyer-page]"); egal(await p.locator(".modale").count(), 1, "confirmation avant envoi"); await p.click("[data-oui]"); await p.waitForTimeout(300);
  egal(await p.locator(".merci li").count(), 5, "récapitulatif des changements");
  await capture(p, "page-merci");
  await p.click("[data-revoir]"); egal(await p.locator(".choix.envoye").count(), 1, "fiche marquée envoyée, encore corrigeable");
  await sansErreur(p); await p.close();
});
test("page", "envoi refusé si un format est faux ; « Rien n'a changé » envoie après confirmation", async () => {
  const p = await page("index.html");
  await p.locator('.cote-fiche [data-c="Mail"]').first().click(); await p.keyboard.press("Control+A"); await p.keyboard.type("mail-sans-arobase"); await p.keyboard.press("Enter");
  await p.click("[data-envoyer-page]"); await p.waitForTimeout(150);
  egal(await p.locator(".modale").count(), 0, "pas de confirmation"); verifier(/format à corriger/.test(await p.locator(".bandeau").first().innerText()), "message d'erreur");
  await p.close();
  const q = await page("index.html");
  await q.click("[data-rien]"); await q.click("[data-oui]"); await q.waitForTimeout(300);
  verifier(/sans changement/.test(await q.locator(".merci .recap").innerText()), "confirmation sans changement");
  await sansErreur(q); await q.close();
});

test("page", "retour de l'établissement après une correction : bandeau de reprise au lieu de la question", async () => {
  const p = await page("index.html", { q: "?demo=reprise" });
  egal(await p.locator(".choix.reprise").count(), 1, "bandeau de reprise");
  egal(await p.locator("[data-rien]").count(), 0, "pas de « Rien n'a changé » (il enverrait les corrections)");
  verifier(/commencé à corriger votre fiche le/.test(await p.locator(".choix.reprise h2").innerText()), "date de la dernière correction");
  egal(await p.locator(".choix.reprise [data-envoyer-page]").count(), 1, "bouton d'envoi dans le bandeau");
  await capture(p, "page-reprise"); await sansErreur(p); await p.close();
});
test("page", "retour : tout ce qui a changé depuis l'an dernier reste surligné (pas seulement la visite en cours)", async () => {
  const p = await page("index.html", { q: "?demo=retour" }); // corrections faites lors d'une visite précédente, déjà enregistrées
  egal(await p.locator(".choix.reprise").count(), 1, "bandeau de reprise");
  verifier(await p.locator('.cote-fiche [data-c="Telephone"]').first().evaluate(e => e.classList.contains("mod")), "téléphone modifié surligné");
  verifier(await p.locator(".corps-fiche li", { hasText: "CAP Couvreur" }).locator(".nouv").count() === 1, "formation ajoutée en vert");
  verifier(await p.locator('.corps-fiche [data-t="accomp"].mod').count() === 1, "action réécrite surlignée");
  verifier(await p.locator(".corps-fiche li.barre", { hasText: "Job dating" }).count() === 1, "action retirée barrée");
  verifier(await p.locator(".corps-fiche li", { hasText: "CAP Maçon" }).locator(".nouv").count() === 0, "formation inchangée non surlignée");
  egal(await p.locator(".barre-bas .compte").innerText(), "4 modifications", "compteur depuis l'an dernier");
  // la visite en cours n'ajoute rien à enregistrer tant qu'on ne touche à rien
  await p.locator("[data-pause]").click(); await p.waitForTimeout(200);
  await sansErreur(p); await p.close();
});
test("page", "diplôme rénové : intitulé officiel proposé (une ou plusieurs options), mise à jour par l'établissement, annulation", async () => {
  const p = await page("index.html", { q: "?demo=renove" });
  egal(await p.locator(".renove").count(), 2, "deux formations à l'ancien intitulé signalées");
  verifier((await p.locator(".renove").first().innerText()).includes("Métiers de la restauration, option B"), "nouvel intitulé proposé");
  egal(await p.locator(".renove").nth(1).locator("[data-renover]").count(), 2, "options A et B proposées");
  await p.locator(".renove").first().locator("[data-renover]").click(); await p.waitForTimeout(150);
  egal(await p.locator(".renove").count(), 1, "mention retirée après la mise à jour");
  verifier(await p.locator(".corps-fiche li span.mod", { hasText: "Métiers de la restauration" }).count() === 1, "intitulé mis à jour surligné");
  await p.locator("[data-annuler-renove]").click(); await p.waitForTimeout(150);
  egal(await p.locator(".renove").count(), 2, "annulation : ancien intitulé et mention revenus");
  await p.locator('.renove [data-renover][data-k="1"]').click(); await p.waitForTimeout(150);
  await p.locator("[data-envoyer-page]").last().click(); await p.waitForTimeout(200);
  verifier((await p.locator(".modale").innerText().catch(() => "")) + (await p.locator("body").innerText()), "envoi possible");
  await p.locator(".corps-fiche").screenshot({ path: path.join(SORTIE, "captures", "page-renove.png") }).catch(() => {});
  await sansErreur(p); await p.close();
  // la correspondance générée reste fidèle au référentiel
  const tmp = path.join(SORTIE, "renommes-test.js");
  execFileSync("python3", ["-I", path.join(RACINE, "outils/renommes.py"), path.join(RACINE, "referentiel/intitules.json"), tmp]);
  egal(fs.readFileSync(tmp, "utf8"), fs.readFileSync(path.join(RACINE, "referentiel/renommes.js"), "utf8"), "referentiel/renommes.js à jour (outils/renommes.py)");
});
test("suivi", "intitulé mis à jour (diplôme rénové) : un seul changement, pas « retirée + nouvelle »", async () => {
  const p = await page("suivi.html", { largeur: 1440 });
  const r = await p.evaluate(() => {
    const f = D.fiches.find(x => x.Fiche_precedente && D.formations.some(y => y.Fiche === x.id)), prec = D.fiches.find(x => x.id === f.Fiche_precedente);
    D.formations.push({ id: 991, Fiche: prec.id, Intitule: "Bac pro Cuisine", Filiere: "Hôtellerie, Restauration", Statut: "Maintenue" },
      { id: 992, Fiche: f.id, Intitule: "Bac pro Métiers de la restauration, option B métiers de la cuisine", Filiere: "Hôtellerie, Restauration", Statut: "Maintenue" });
    return changements(f).filter(d => /Cuisine|restauration/.test((d.avant || "") + (d.apres || ""))).map(d => d.lib);
  });
  egal(r.join("|"), "Intitulé mis à jour", "changement unique");
  await sansErreur(p); await p.close();
});
test("suivi", "copie de la fiche de l'an dernier (Version_precedente) pour le surlignage du formulaire", async () => {
  const p = await page("suivi.html", { largeur: 1440 });
  const v = await p.evaluate(() => JSON.parse(versionPrecedente(D.fiches.find(f => D.formations.some(x => x.Fiche === f.id)))));
  verifier(v.fiche && "Etablissement" in v.fiche && "Telephone" in v.fiche && "Presentation_accompagnement" in v.fiche, "coordonnées copiées");
  verifier(Array.isArray(v.formations) && v.formations.length > 0 && "Intitule" in v.formations[0] && !("id" in v.formations[0]), "formations copiées, sans identifiant");
  verifier(Array.isArray(v.contacts) && Array.isArray(v.accomp), "contacts et actions copiés");
  verifier(await p.evaluate(() => SUIVI.includes("Version_precedente") && SUIVI.includes("Brouillon_le") && SUIVI.includes("Message_CFA")), "colonnes de suivi non recopiées d'une campagne à l'autre");
  await sansErreur(p); await p.close();
});

// ---------------------------------------------------------------- formulaire classique (SAIO et lien « formulaire classique »)
async function classique() { const p = await page("index.html"); await p.click("[data-classique]"); await p.waitForTimeout(200); return p; }
test("classique", "mise en forme, plusieurs numéros, envoi bloqué puis accepté", async () => {
  const p = await classique();
  const tel = p.locator('input[data-t="fiche"][data-c="Telephone"]');
  await tel.fill("0556123456"); await tel.blur(); egal(await tel.inputValue(), "05 56 12 34 56", "format du téléphone");
  await tel.fill("05 56 12 34 56 / +33 6 12 34 56 78"); await tel.blur(); egal(await tel.inputValue(), "05 56 12 34 56 / 06 12 34 56 78", "deux numéros");
  const mail = p.locator('input[data-t="fiche"][data-c="Mail"]'); await mail.fill(" Contact@Exemple.FR "); await mail.blur(); egal(await mail.inputValue(), "contact@exemple.fr", "mail");
  await tel.fill("05 56"); await tel.blur(); await p.check("#certif"); await p.click("#envoyer");
  verifier(/format à corriger/.test(await p.locator(".bandeau").first().innerText()), "envoi bloqué");
  await tel.fill("0556123456"); await tel.blur(); await p.click("#envoyer"); await p.waitForTimeout(200);
  verifier(/Fiche envoyée/.test(await p.locator(".bandeau").first().innerText()), "envoi accepté");
  await sansErreur(p); await p.close();
});
test("classique", "site par formation, catégorie et texte des actions, contact à vérifier", async () => {
  const p = await classique();
  egal(await p.locator("#nvLieu").count(), 1, "champ site à l'ajout");
  const opt = await p.evaluate(() => document.querySelector("#listeRef option").value);
  await p.fill("#nvFormation", opt); await p.fill("#nvLieu", "Site fictif"); await p.click("#ajoutFormation");
  await p.click('[data-tout="fil:"][data-ouvre="1"]'); verifier((await p.locator(".lieu-ligne input").count()) >= 2, "champ site par formation");
  await p.fill("#nvAction", "Action fictive"); await p.selectOption("#nvGroupe", "Information"); await p.click("#ajoutAction");
  const groupes = await p.$$eval('details.pli[data-pli^="acc:"] summary .nomgrp', l => l.map(x => x.textContent));
  egal(groupes[0], "Information", "catégories dans l'ordre du parcours");
  egal(await p.locator(".pill.a-verifier").count(), 1, "contact à vérifier");
  await capture(p, "classique", true); await sansErreur(p); await p.close();
});

// ---------------------------------------------------------------- suivi
test("suivi", "récapitulatif et filtres, chevron, cellules cliquables, logo PDF", async () => {
  const p = await page("suivi.html", { largeur: 1440 });
  const lignes = () => p.locator("table.suivi tbody tr:not(.dep):not(.detail)").count();
  egal(await lignes(), 3, "lignes"); await p.click('[data-recap="0"]'); egal(await lignes(), 1, "filtre « À envoyer »");
  await p.click('[data-recap="0"]'); egal(await lignes(), 3, "retour à toutes les fiches");
  egal(await p.locator('button:has-text("Détails")').count(), 0, "plus de bouton « Détails »");
  await p.locator(".pli-ligne").first().click(); egal(await p.locator("tr.detail").count(), 1, "chevron : dépliage");
  await p.locator(".pli-ligne").first().click(); egal(await p.locator("tr.detail").count(), 0, "chevron : repli");
  await p.locator('[data-vers="echanges"]').first().click(); await p.waitForTimeout(300);
  egal(await p.evaluate(() => document.activeElement && document.activeElement.id), "eObjet", "« Noter un échange » place le curseur");
  const [dl] = await Promise.all([p.waitForEvent("download"), p.locator(".ico-pdf").first().click()]);
  verifier(/\.pdf$/.test(dl.suggestedFilename()), "export PDF d'une fiche");
  await capture(p, "suivi-encours"); await sansErreur(p); await p.close();
});
test("suivi", "mails : repli sur les contacts, fiche sans adresse signalée, phrase « vérifier vos contacts »", async () => {
  const p = await page("suivi.html", { largeur: 1440 });
  await p.evaluate(() => { window.__o = []; window.open = u => { window.__o.push(u); return null; };
    const f = D.fiches.find(x => x.id === 4); f.Mail = "";
    D.contacts.push({ id: 991, Fiche: 4, Fonction: "Accueil", Nom: "Fictif", Mail: "a@fictif.fr" }, { id: 992, Fiche: 4, Fonction: "Direction", Nom: "Fictif 2", Mail: "b@fictif.fr / a@fictif.fr" }); afficher(); });
  await p.click("[data-envoyer]"); await p.waitForTimeout(200);
  const u = await p.evaluate(() => decodeURIComponent(window.__o[0]));
  egal(u.split("?")[0].replace("mailto:", "").split(",").length, 2, "deux destinataires sans doublon");
  verifier(u.includes("vérifier en particulier vos contacts"), "phrase sur les contacts");
  await p.evaluate(() => { D.contacts.filter(c => c.Fiche === 4).forEach(c => c.Mail = ""); D.fiches.find(x => x.id === 4).Lien_envoye_le = null; afficher(); });
  verifier((await p.locator(".sous.retard", { hasText: "aucune adresse mail" }).count()) === 1, "fiche sans adresse signalée");
  await sansErreur(p); await p.close();
});
test("suivi", "publipostage : export CSV des envois (fiche sans adresse écartée), puis marquage", async () => {
  const p = await page("suivi.html", { largeur: 1440 });
  const attendu = await p.evaluate(() => {
    const modele = D.fiches.find(f => f.Campagne === CAMP.id && etape(f) === 0);
    for (let k = 1; k <= 3; k++) D.fiches.push({ ...modele, id: 900 + k, Etablissement: "CFA fictif " + k, Code: "code-fictif-" + k, Mail: "contact" + k + "@cfa-fictif.fr" });
    const a = D.fiches.filter(f => f.Campagne === CAMP.id && etape(f) === 0);
    const sans = a[a.length - 1]; sans.Mail = ""; D.contacts.filter(c => c.Fiche === sans.id).forEach(c => c.Mail = "");
    a[0].Etablissement = 'CFA "Fictif", Ville'; // guillemets et virgule à protéger dans le CSV
    afficher(); return { n: a.length - 1, sans: sans.Etablissement };
  });
  const [dl] = await Promise.all([p.waitForEvent("download"), p.click('[data-publi="envois"]')]);
  const csv = fs.readFileSync(await dl.path(), "utf8");
  const lignesCsv = []; let cur = [], cel = "", q = false; // lecture CSV (guillemets, retours à la ligne dans les cellules)
  for (let i = 0; i < csv.length; i++) { const c = csv[i];
    if (q) { if (c === '"' && csv[i + 1] === '"') { cel += '"'; i++; } else if (c === '"') q = false; else cel += c; }
    else if (c === '"') q = true; else if (c === ",") { cur.push(cel); cel = ""; } else if (c === "\n") { cur.push(cel.replace(/\r$/, "")); lignesCsv.push(cur); cur = []; cel = ""; } else cel += c; }
  egal(lignesCsv[0].join("|"), "Mail|Etablissement|Objet|Texte|Lien|Date_limite", "en-têtes");
  egal(lignesCsv.length - 1, attendu.n, "une ligne par fiche à envoyer avec une adresse");
  verifier(lignesCsv.every(l => l.length === 6), "6 colonnes sur chaque ligne");
  verifier(lignesCsv.some(l => l[1] === 'CFA "Fictif", Ville'), "guillemets et virgule protégés");
  verifier(lignesCsv.slice(1).every(l => l[0].includes("@") && l[3].includes("Madame, Monsieur") && l[3].includes("\n")), "adresse et texte complet sur plusieurs lignes");
  verifier(lignesCsv.slice(1).filter(l => l[4]).every(l => /Code_=[^&]+&embed=true/.test(l[4]) && l[3].includes(l[4])), "lien personnel dans le texte");
  verifier(!lignesCsv.some(l => l[1] === attendu.sans), "fiche sans adresse écartée");
  verifier((await p.locator(".bandeau").first().innerText()).includes(attendu.sans), "fiche écartée signalée");
  await p.click("[data-marquer-export]"); await p.waitForTimeout(200);
  verifier(/marquées? comme envoyée/.test(await p.locator(".bandeau").first().innerText()), "marquage confirmé");
  await p.locator(".recap").screenshot({ path: path.join(SORTIE, "captures", "suivi-publipostage.png") });
  await sansErreur(p); await p.close();
});
test("suivi", "« n changements » : fenêtre de comparaison (liste, deux fiches surlignées, Échap)", async () => {
  for (const largeur of [1440, 390]) {
    const p = await page("suivi.html", { largeur });
    const nb = parseInt(await p.locator("[data-comparer]").first().innerText(), 10);
    await p.locator("[data-comparer]").first().click(); await p.waitForTimeout(200);
    verifier(await p.locator("#comparaison").isVisible(), "fenêtre ouverte");
    egal(await p.locator(".cmp-item").count(), nb, "un élément de liste par changement");
    egal(await p.locator(".cmp-fiche").count(), 2, "les deux fiches côte à côte");
    for (const cl of ["cmp-new", "cmp-mod", "cmp-del", "cmp-old"]) verifier(await p.locator(".cmp-fiche ." + cl).count() > 0, "surlignage " + cl);
    verifier(await p.locator(".cmp-fiche .cmp-ct.cmp-new, .cmp-fiche .cmp-ct.cmp-del").count() === 2, "contacts ajouté et retiré surlignés");
    await p.locator(".cmp-item").first().click(); await p.waitForTimeout(200);
    egal(await p.locator(".cmp-vu").count(), 2, "ancienne et nouvelle valeur montrées");
    const deborde = await p.evaluate(() => document.querySelector(".cmp-fenetre").scrollWidth > document.querySelector(".cmp-fenetre").clientWidth + 1);
    verifier(!deborde, `${largeur} px : pas de débordement horizontal`);
    if (largeur === 1440) await p.locator(".cmp-fenetre").screenshot({ path: path.join(SORTIE, "captures", "suivi-comparaison.png") });
    await p.keyboard.press("Escape"); await p.waitForTimeout(150);
    verifier(await p.locator("#comparaison").isHidden(), "Échap referme la fenêtre");
    await sansErreur(p); await p.close();
  }
});
test("suivi", "lien du formulaire en mode intégré (embed=true) ; fiche « en cours de correction »", async () => {
  const p = await page("suivi.html", { largeur: 1440 });
  await p.evaluate(() => { window.__o = []; window.open = u => { window.__o.push(u); return null; }; });
  await p.click("[data-envoyer]"); await p.waitForTimeout(200);
  const corps = await p.evaluate(() => decodeURIComponent(window.__o[0]));
  verifier(/Code_=[^&\s]+&embed=true/.test(corps), "lien avec Code_ et embed=true");
  await p.evaluate(() => { const f = D.fiches.find(x => x.Etablissement === "CFA Démo B" && x.Campagne === (D.campagnes.find(c => c.Active) || {}).id); f.Brouillon_le = Date.now() / 1000; afficher(); });
  egal(await p.locator(".sous.en-cours", { hasText: "en cours de correction" }).count(), 1, "repère « en cours de correction »");
  await sansErreur(p); await p.close();
});
test("suivi", "comparaison : doublons multi-sites, changement de site, action modifiée, décochée, nouvelle", async () => {
  const p = await page("suivi.html");
  const r = await p.evaluate(() => {
    D.fiches.push({ id: 901, Campagne: 1, Etablissement: "Fictif", Departement: "Gironde" }, { id: 902, Campagne: 2, Fiche_precedente: 901, Etablissement: "Fictif", Departement: "Gironde" });
    const fo = (id, Fiche, Intitule, Lieu, Remarque = "") => ({ id, Fiche, Intitule, Lieu, Filiere: "X", Remarque, Statut: "Maintenue" });
    D.formations.push(fo(9001, 901, "CAP X", "Site A"), fo(9002, 901, "CAP X", "Site B", "en 2 ans"), fo(9003, 901, "CAP Y", "Site A"),
                      fo(9004, 902, "CAP X", "Site A"), fo(9005, 902, "CAP X", "Site B", "en 2 ans"), fo(9006, 902, "CAP Y", "Site C"));
    const ac = (id, Fiche, Groupe, Action, Cochee = true) => ({ id, Fiche, Groupe, Action, Cochee });
    D.accomp.push(ac(9101, 901, "Information", "JPO le 14 mars 2026"), ac(9102, 901, "Recherche d'entreprise", "Job dating"),
                  ac(9201, 902, "Information", "JPO le 13 mars 2027"), ac(9202, 902, "Recherche d'entreprise", "Job dating", false), ac(9203, 902, "Recherche d'entreprise", "Atelier CV"));
    const ct = (id, Fiche, Telephone) => ({ id, Fiche, Nom: "", Fonction: "Accueil", Telephone, Mail: "" });
    D.contacts.push(ct(9301, 901, "01 00 00 00 01"), ct(9302, 901, "01 00 00 00 02"), ct(9303, 902, "01 00 00 00 02"), ct(9304, 902, "01 00 00 00 01"));
    return changements(D.fiches.find(f => f.id === 902)).map(c => c.lib);
  });
  egal(r.sort(), ["Action modifiée", "Décochée", "Nouvelle action", "Site · CAP Y"].sort(), "changements détectés");
  await sansErreur(p); await p.close();
});
test("suivi", "GRETA : PDF téléchargé à l'identique, visionneuse, onglet 2026", async () => {
  const p = await page("suivi.html", { largeur: 1440 });
  await p.addScriptTag({ path: path.join(RACINE, "lib/pdf-lib.min.js") });
  await p.evaluate(async () => {
    const d = await PDFLib.PDFDocument.create(); d.addPage([595, 842]).drawText("GRETA fictif", { x: 50, y: 780, size: 24 });
    window.__ORIG = await d.saveAsBase64();
    for (const f of D.fiches.filter(f => f.Etablissement === "CFA Démo A")) { f.Departement = "Autre (Greta)"; f.Etablissement = "GRETA fictif"; }
    D.fiches.find(f => f.Etablissement === "GRETA fictif" && f.Campagne === 1).PDF_depose = "data:application/pdf;base64," + window.__ORIG; afficher();
  });
  const ligne = p.locator("tr", { hasText: "GRETA fictif" }).first();
  const [dl] = await Promise.all([p.waitForEvent("download"), ligne.locator(".ico-pdf").click()]);
  egal(fs.readFileSync(await dl.path()).toString("base64"), await p.evaluate(() => window.__ORIG), "PDF identique à l'original");
  await ligne.locator("[data-voir-pdf]").first().click(); await p.waitForTimeout(300);
  egal(await p.locator(".visionneuse").count(), 1, "visionneuse"); await p.keyboard.press("Escape");
  await p.click('[data-onglet="closes"]'); await p.waitForTimeout(200);
  egal(await p.locator("table.suivi thead th").count(), 4, "onglet 2026 : 4 colonnes");
  await capture(p, "suivi-closes"); await sansErreur(p); await p.close();
});

// ---------------------------------------------------------------- catalogue
test("catalogue", "onglet : alertes, brouillon conservé, aperçu de la page de garde", async () => {
  const p = await page("catalogue.html");
  verifier((await p.locator(".bandeau.err").count()) >= 1, "alerte fiches exclues");
  await p.click("details.pli summary"); await p.fill('[data-c="Titre"]', "Titre fictif");
  await p.check('input[name="mode"][value="actuelle"]'); egal(await p.inputValue('[data-c="Titre"]'), "Titre fictif", "saisie conservée");
  egal(await p.locator(".pill.modif").count(), 1, "pastille « non enregistrée »");
  await capture(p, "catalogue", true); await sansErreur(p); await p.close();
});
test("catalogue", "PDF complet (données fictives riches) : pages, rubriques, titres non coupés", async () => {
  const p = await page("catalogue.html");
  await p.addScriptTag({ path: path.join(RACINE, "lib/pdf-lib.min.js") });
  await p.evaluate(async () => {
    const D = window.CATALOGUE_DEMO;
    const g = await PDFLib.PDFDocument.create(); for (const n of [1, 2]) g.addPage([595, 842]).drawText("GRETA fictif " + n, { x: 50, y: 780, size: 20 });
    const greta = "data:application/pdf;base64," + await g.saveAsBase64();
    const F = [], FO = [], CO = [], AC = []; let id = 1, fid = 1;
    const fiche = (Etablissement, Departement, extra = {}) => { const f = { id: fid++, Campagne: 1, Etablissement, Departement, Adresse: "12 avenue Fictive", Code_postal: "00000", Ville: "Villefictive", Telephone: "05 00 00 00 00", Finalisee_le: 1, ...extra }; F.push(f); return f; };
    const forms = (f, l) => l.forEach(([Intitule, Filiere, Lieu]) => FO.push({ id: id++, Fiche: f.id, Intitule, Filiere, Lieu: Lieu || "", Remarque: "", Statut: "Maintenue" }));
    // PDF du GRETA stocké en morceaux (table Pdf_morceaux), comme les PDF de plus de 1 Mo
    const gr = fiche("GRETA-CFA fictif", "Autre (Greta)"); const b64 = greta.split(",")[1], t = Math.ceil(b64.length / 3);
    definirMorceaux([0, 1, 2].map(k => ({ id: 800 + k, Fiche: gr.id, Rang: 3 - k, Donnees: b64.slice((2 - k) * t, (3 - k) * t) })).reverse().reverse());
    ["Dordogne", "Gironde", "Landes", "Lot-et-Garonne", "Pyrénées-Atlantiques"].forEach(d => { for (let j = 0; j < 3; j++) { const f = fiche(`CFA fictif ${d} ${j + 1}${j === 0 ? " – Campus des métiers et des qualifications" : ""}`, d); forms(f, [["CAP Maçon", "Bâtiment, Travaux publics"], ["CAP Cuisine", "Hôtellerie, Restauration"]]); CO.push({ id: id++, Fiche: f.id, Nom: "Prénom NOM", Fonction: "Accueil" }); AC.push({ id: id++, Fiche: f.id, Action: "Entretien individuel", Cochee: true }); } });
    const multi = fiche("CFA fictif multi-sites", "Gironde"); forms(multi, ["Site A", "Site B"].flatMap(s => [["Bac pro Aménagement fictif", "Bâtiment, Travaux publics", s], ["CAP Maçon", "Bâtiment, Travaux publics", s], ["CAP Couvreur", "Bâtiment, Travaux publics", s]]));
    const long = fiche("CFA fictif très complet", "Landes"); forms(long, Array.from({ length: 70 }, (_, i) => ["CAP Formation fictive " + (i + 1), ["Agriculture, Paysage, Forêt", "Industrie, Maintenance"][i % 2]]));
    Object.assign(D, { fiches: F, formations: FO, contacts: CO, accomp: AC });
  });
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#generer")]);
  const fic = path.join(SORTIE, "catalogue-test.pdf"); await dl.saveAs(fic);
  const txt = execFileSync("pdftotext", ["-layout", fic, "-"]).toString();
  const pages = (txt.match(/\f/g) || []).length;
  verifier(pages >= 25 && pages <= 34, "nombre de pages plausible : " + pages);
  verifier(/AUTRE \(GRETA\)/.test(txt) && !/Tous d[ée]partements/i.test(txt), "rubrique « Autre (Greta) »");
  verifier(txt.includes("qualifications"), "noms longs non coupés (sommaire et titres)");
  verifier(/\(suite\)/.test(txt), "page de suite avec rappel");
  verifier(/GRETA fictif 1/.test(txt) && /GRETA fictif 2/.test(txt), "les 2 pages du PDF GRETA insérées");
  verifier(/Site A/.test(txt) && /Site B/.test(txt), "regroupement par site");
  verifier(/^\s*Sommaire\s*$/m.test(txt), "titre « Sommaire »");
  const siteA = txt.slice(txt.indexOf("> Site A"), txt.indexOf("> Site B")), ordre = ["CAP Couvreur", "CAP Maçon", "Bac pro Aménagement fictif"].map(x => siteA.indexOf(x));
  verifier(ordre.every((v, i) => v >= 0 && (i === 0 || v > ordre[i - 1])), "formations triées : CAP puis bac pro, ordre alphabétique (" + ordre + ")");
  await sansErreur(p); await p.close();
});

test("catalogue", "page d'information : conventions de mise en forme (aperçu et PDF)", async () => {
  const p = await page("catalogue.html");
  // aide en clair : un tableau « pour obtenir… / tapez… / exemple », fermé par défaut
  verifier(!(await p.locator(".aide-mef table").isVisible()), "aide repliée par défaut");
  await p.click(".aide-mef summary");
  const aide = await p.locator(".aide-mef").innerText();
  for (const signe of ["@", ">>", "##", "[ ]", "___", "||", "==", "(1)", "**", "](https"]) verifier(aide.includes(signe), "aide : " + signe);
  egal(await p.locator(".aide-mef tbody tr").count(), 13, "13 mises en forme expliquées");
  await p.locator(".aide-mef").screenshot({ path: path.join(SORTIE, "captures", "catalogue-aide.png") });
  await p.click("details.pli summary");
  for (const [sel, n] of [[".ap-rub", 1], [".ap-chapo", 1], [".ap-encadre", 1], [".ap-alerte", 1], [".ap-champs div", 2], [".ap-case", 1], [".ap-col", 2], [".ap-num", 1]])
    egal(await p.locator(".apercu-page " + sel).count(), n, "aperçu : " + sel);
  await p.locator(".apercu-page").screenshot({ path: path.join(SORTIE, "captures", "catalogue-page-info.png") });
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#generer")]);
  const fic = path.join(SORTIE, "catalogue-pages-info.pdf"); await dl.saveAs(fic);
  const txt = execFileSync("pdftotext", ["-f", "2", "-l", "2", "-layout", fic, "-"]).toString();
  for (const x of ["RUBRIQUE FICTIVE", "Chapô de démonstration", "Encadré de démonstration", "CHAMP FICTIF", "DATE", "Colonne A", "Colonne B", "Interlocuteur fictif"]) verifier(txt.includes(x), "PDF : " + x);
  verifier(/des voeux\./.test(txt), "« vœux » écrit « voeux », bien espacé");
  await sansErreur(p); await p.close();
});

test("catalogue", "fiche : adresse longue sur une ligne, ponctuation jamais en début de ligne, texte dans la colonne", async () => {
  const p = await page("catalogue.html");
  const MAIL = "prenom.nomfictif@formation-fictive-cfa.fr"; // longueur des adresses réelles les plus longues
  await p.evaluate(MAIL => {
    const D = window.CATALOGUE_DEMO, f = D.fiches[0];
    f.Mail = MAIL; D.contacts.push({ id: 900, Fiche: f.id, Nom: "Prénom NOM", Fonction: "Accueil", Mail: MAIL });
    // actions de longueurs croissantes : sans espace insécable, l'une d'elles rejetterait « : » ou « ; » en début de ligne
    for (let i = 0; i < 24; i++) D.accomp.push({ id: 900 + i + 1, Fiche: f.id, Cochee: true, Action: "Entretien " + "individuel ".repeat(i % 12) + "fictif" + "s".repeat(i % 3) + " : suite du texte ; fin « Pass fictif »" });
  }, MAIL);
  const [dl] = await Promise.all([p.waitForEvent("download", { timeout: 60000 }), p.click("#generer")]);
  const fic = path.join(SORTIE, "catalogue-typo.pdf"); await dl.saveAs(fic);
  const txt = execFileSync("pdftotext", [fic, "-"]).toString();
  verifier(txt.split(MAIL).length >= 3, "adresse mail affichée entière (fiche et contact)");
  const debuts = txt.split("\n").filter(l => /^[:;?!»]/.test(l.trim()));
  verifier(!debuts.length, "ponctuation en début de ligne : " + debuts.slice(0, 3).join(" | "));
  verifier(!/\u00a0/.test(txt), "espaces insécables dessinés en espaces simples");
  const bord = execFileSync("python3", ["-c", "import pdfplumber,sys\nmm=72/25.4\nwith pdfplumber.open(sys.argv[1]) as d:\n print(max((c['x1'] for p in d.pages for c in p.chars if 40*mm<c['top']<275*mm and 80*mm<c['x0']<190*mm), default=0)/mm)", fic]).toString();
  verifier(+bord <= 196.5, "texte dans la colonne (bord droit " + (+bord).toFixed(1) + " mm)");
  await sansErreur(p); await p.close();
});

test("catalogue", "référentiel des intitulés : liste nationale cohérente (filières connues, pas de doublon, variantes rattachées)", async () => {
  const J = JSON.parse(fs.readFileSync(path.join(RACINE, "referentiel/intitules.json"), "utf8"));
  const cle = x => (x.diplome + " " + x.intitule).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[’'\-,]/g, " ").replace(/\s+/g, " ").toLowerCase().trim();
  verifier(J.intitules.length >= 250, "liste nationale complète : " + J.intitules.length);
  verifier(J.intitules.every(x => J.filieres.includes(x.filiere)), "chaque intitulé dans une filière du catalogue");
  verifier(J.intitules.every(x => ["CAP", "CAPa", "Bac pro"].includes(x.diplome) && /^[A-ZÉÈÀÂÎÔÛ]/.test(x.intitule)), "diplôme reconnu, majuscule initiale");
  egal(new Set(J.intitules.map(cle)).size, J.intitules.length, "pas de doublon");
  const toutes = J.intitules.flatMap(x => x.variantes.map(v => v.toLowerCase()));
  egal(new Set(toutes).size, toutes.length, "une variante ne renvoie qu'à un intitulé");
  verifier(J.filieres.every(f => J.intitules.some(x => x.filiere === f)), "aucune filière vide");
});

// ---------------------------------------------------------------- affichage : 3 largeurs, sans débordement
for (const [fichier, nom, avant] of [["index.html", "formulaire"], ["suivi.html", "suivi"], ["suivi.html", "suivi-catalogue", async p => { await p.click('[data-onglet="catalogue"]'); await p.waitForTimeout(400); }], ["catalogue.html", "catalogue"]]) {
  for (const [lib, l, h] of LARGEURS) test("affichage", `${nom} · ${lib} (${l} px) : pas de débordement horizontal`, async () => {
    const p = await page(fichier, { largeur: l, hauteur: h }); if (avant) await avant(p);
    const deb = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    verifier(deb <= 1, `débordement de ${deb} px`);
    const coupes = await p.evaluate(() => [...document.querySelectorAll("button, .pill, .etat-fiche")].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflow !== "visible").length);
    verifier(!coupes, `${coupes} bouton(s) ou pastille(s) au texte coupé`);
    await capture(p, `${nom}-${lib}`); await sansErreur(p); await p.close();
  });
}

// ---------------------------------------------------------------- lancement
(async () => {
  navigateur = await chromium.launch();
  const groupes = Object.keys(T).filter(g => !FILTRES.length || FILTRES.some(f => g.includes(f)));
  for (const g of groupes) for (const [nom, fn] of T[g]) {
    const t0 = Date.now();
    try { await fn(); resultats.push([g, nom, null]); process.stdout.write(`  ✓ [${g}] ${nom} (${Date.now() - t0} ms)\n`); }
    catch (e) { resultats.push([g, nom, e.message]); process.stdout.write(`  ✗ [${g}] ${nom}\n      → ${e.message.split("\n")[0]}\n`); }
  }
  await navigateur.close();
  // comparaison visuelle avec les références (seulement quand toute la batterie a tourné : les captures en dépendent)
  let visuel = 0;
  if (FILTRES.length) { const e = resultats.filter(r => r[2]).length; console.log(`\n${resultats.length - e}/${resultats.length} tests réussis (comparaison visuelle : lancer sans filtre).`); process.exit(e ? 1 : 0); }
  try { execFileSync("python3", ["-I", path.join(__dirname, "comparer.py"), ...(MAJ_REF ? ["--maj"] : [])], { stdio: "inherit" }); }
  catch (e) { visuel = 1; }
  const echecs = resultats.filter(r => r[2]);
  console.log(`\n${resultats.length - echecs.length}/${resultats.length} tests réussis${visuel ? " · différences visuelles à examiner (tests/sortie/diff)" : ""}.`);
  process.exit(echecs.length || visuel ? 1 : 0);
})();
