# Catalogue CFA — fiches de renseignement

Outil du SAIO pour la mise à jour annuelle des fiches de renseignement des CFA
qui composent le catalogue « Accompagnement apprentissage ».

### Présentation « page du catalogue » (établissement)

Un établissement qui ouvre son lien voit sa fiche telle qu'elle paraîtra dans le catalogue (couleur du département,
colonne des coordonnées et contacts, formations, modalités d'accompagnement) et la corrige en cliquant sur les textes.
- En tête : « Rien n'a changé, je la confirme » (envoi en un clic, après confirmation).
- Modifications en jaune, ajouts en vert, retraits barrés avec « ↶ remettre » ; formations ajoutées depuis la liste officielle.
- Enregistrement automatique 1,5 s après chaque saisie ; « Envoyer ma fiche » demande confirmation et récapitule les changements.
- « Autre chose à signaler ? » : message libre au SAIO (colonne facultative `Fiches.Message_CFA`, affichée dans le suivi).
- Lien « Préférez-vous un formulaire classique ? » vers le formulaire par rubriques (utilisé aussi par le SAIO dans le suivi).

## Formulaire de l'établissement (widget Grist)

`index.html` (+ `formulaire.js`, `formulaire.css`) : formulaire prérempli que l'établissement ouvre
avec son lien personnel `…?Code_=<code>`. Il modifie ses coordonnées, ses contacts, ses formations
(choisies dans le référentiel) et ses modalités d'accompagnement, puis envoie sa fiche : tout est
enregistré directement dans le document Grist.

Dans Grist : Ajouter une page → Widget personnalisé → URL personnalisée → adresse GitHub Pages de ce dépôt,
données : table *Fiches*, accès : **accès complet au document**.

Tables attendues : `Fiches` (dont `Code`, `Soumise_le`), `Formations`, `Contacts`, `Accompagnement`
(colonne `Fiche` = référence vers Fiches, colonne `CodeFiche` = `$Fiche.Code`), `Referentiel`.
Les règles d'accès du document limitent chaque lien à sa propre fiche (`user.LinkKey.Code`).

Hors de Grist, la page s'affiche avec des données fictives (démonstration).

## Tableau de suivi du SAIO (widget Grist)

`suivi.html` (+ `suivi.js`, `suivi.css`) : deux onglets.
- *Campagne en cours* : une ligne par fiche, regroupées par département, avec son état (à envoyer, envoyée en attente,
  reçue), les changements par rapport à la fiche de l'an dernier, les correspondances et la prochaine action.
  « Envoyer » et « Relancer » préparent le mail dans la messagerie (rien n'est envoyé automatiquement).
- *Campagnes closes* : consultation seule ; pour chaque fiche, comparaison avec sa fiche de la campagne en cours.

Les deux onglets ont la même présentation : sous-onglets par département (« Toutes les fiches » par défaut), recherche.
Campagne en cours : un récapitulatif dans la marge de droite (fiches reçues sur le total, barre de progression, date limite)
dont chaque compte sert de filtre (à envoyer, en attente, reçues, avec changements, sans réponse depuis 7 jours).
Le chevron en début de ligne déplie les changements, les échanges et la prochaine action ; « n changements » et la cellule
« Dernier échange » y mènent directement. Un échange « Mail envoyé » noté à la main fait passer la fiche à « Envoyée ».
« n changements » ouvre une fenêtre de comparaison (fond grisé) : à gauche la liste des éléments modifiés, à droite la fiche
de l'an dernier et la fiche reçue côte à côte, dans la présentation du catalogue, éléments ajoutés (vert), modifiés (jaune)
et retirés (rouge, barrés) surlignés ; un clic sur un élément de la liste montre ses deux versions ; Échap referme.
Le logo PDF de chaque ligne télécharge la fiche avec la mise en page du catalogue (moteur commun `pdf-fiches.js`).

Un clic sur un établissement ouvre sa fiche dans un panneau latéral (formulaire intégré, `window.FORMULAIRE_INTEGRE`) :
le SAIO peut la corriger (modification notée dans les correspondances) ; une fiche close est en lecture seule.
« ✕ Fermer » ou Échap referme le panneau (alerte si des modifications ne sont pas enregistrées).

### Publipostage (Thunderbird, extension Mail Merge)

Dans le récapitulatif : « Exporter les envois » (fiches à envoyer) et « Exporter les relances » (fiches en attente)
téléchargent un CSV (UTF-8, séparateur virgule), une ligne par établissement, limité au département affiché :
`Mail` (mail de l'établissement, à défaut ceux de ses contacts), `Etablissement`, `Objet`, `Texte` (mail complet, avec
le lien personnel), `Lien`, `Date_limite`. Les fiches sans adresse mail sont écartées et signalées.
Dans Thunderbird : brouillon en texte brut (À `{{Mail}}`, Objet `{{Objet}}`, corps `{{Texte}}`), puis Fichier › Mail Merge.
Une fois les mails partis, « Marquer comme envoyées » note l'échange et la date d'envoi de toutes les fiches exportées.

Troisième onglet « Catalogue » : génération du PDF (catalogue intégré, `window.CATALOGUE_INTEGRE`).

Dans Grist : Widget personnalisé → URL `…/suivi.html`, données : table *Fiches*, accès complet.
Tables utilisées en plus : `Campagnes` (Annee, Date_limite, Active, URL_formulaire), `Correspondances`
(Fiche, Date, Type, Objet, Resume) ; colonnes de suivi dans `Fiches` (Campagne, Fiche_precedente,
Lien_envoye_le, Ouverte_le, Soumise_le, Finalisee_le, Prochaine_action, Code_actif).

« Préparer une nouvelle campagne » recopie les fiches (dernière version finalisée) dans une nouvelle campagne,
avec de nouveaux codes et un lien vers la fiche d'origine (formations fermées non reprises), et la lance :
la campagne précédente est close et ses liens cessent de fonctionner.

## Génération du catalogue (widget Grist)

`catalogue.html` (+ `catalogue.js`, bibliothèque `lib/jspdf.umd.min.js`, licence MIT) : produit le PDF du catalogue
à partir des fiches de la campagne choisie (fiches finalisées, ou leur dernière version finalisée) :
couverture, pages d'information, sommaire cliquable par département, page de séparation par département,
une fiche par établissement (coordonnées et contacts en colonne de côté ; formations par filière et
modalités d'accompagnement). Les formations fermées n'apparaissent pas.

Pages d'information : table `Pages_catalogue` (Ordre, Titre, Texte, Afficher), modifiables dans le widget ;
mise en forme : `**gras**`, `- ` liste, `## ` intertitre, `[texte](adresse)`.
Colonne facultative `Presentation_accompagnement` dans `Fiches` (texte d'introduction de l'accompagnement).
Modalités d'accompagnement (table `Accompagnement`) : saisie libre, rangée par catégorie (colonne `Groupe`, dans l'ordre du
parcours du jeune). Le CFA coche les actions à faire figurer au catalogue, peut réécrire le texte d'une action reprise
(ex. une date) et en ajouter de nouvelles en choisissant leur catégorie. La comparaison signale « Action modifiée »,
« Cochée / Décochée » et « Nouvelle action ».

Habillage du PDF : « guide » (une couleur par département et un onglet en bord de page ; deux autres habillages
restent disponibles dans `pdf-fiches.js`). Page de garde : un PDF A4 déposé dans l'onglet Catalogue, mémorisé pour
la campagne (colonne `Campagnes.Couverture`), avec un bouton « Aperçu » ; sans dépôt, une couverture simple est composée.

### Fiches fournies en PDF (GRETA)

Les établissements de la rubrique « Autre (Greta) » transmettent leur fiche en PDF. Dans le suivi, « Déposer le PDF reçu »
l'enregistre dans la fiche (colonne `PDF_depose`, créée au premier dépôt) et la passe à l'état « Reçue ». Ce PDF de communication
n'est jamais retouché : le logo PDF le télécharge à l'identique, un clic sur le nom l'ouvre dans la visionneuse, et le catalogue
insère ses pages sans pied de page ni onglet (bibliothèque `lib/pdf-lib.min.js`, licence MIT). À défaut, la pièce jointe
`Document_fourni` (PDF de l'an dernier) est utilisée. « Demander le PDF » prépare le mail ; pas de comparaison champ par champ.

### Formations : filière et site

Chaque formation porte la filière du référentiel (colonne `Filiere`) et, pour les CFA à plusieurs sites, son site
(colonne `Lieu`, texte libre). Le formulaire propose le champ « Site » sur chaque formation dès que la fiche en a un,
et dans « Ajouter une formation ». Le catalogue regroupe les formations par site quand la fiche en a, sinon par filière.
La comparaison apparie les formations par intitulé et site : un même intitulé passé d'un site à un autre est signalé
« Site », sans être compté comme retiré puis ajouté.

## Référentiel des intitulés

`referentiel/intitules.json` : référentiel des intitulés, liste nationale des CAP, CAP agricoles et baccalauréats
professionnels (Onisep, jeu « Idéo-Formations initiales en France », data.onisep.fr, mise à jour du 1er octobre 2026 ;
hors certificats propres à la Polynésie et à la Guyane), soit 287 intitulés rangés dans les 13 filières du catalogue.
« variantes » : anciens libellés du catalogue 2026 reconnus pour un diplôme renommé (ex. « option A voitures
particulières » → « option véhicules légers »). Il alimente la table Grist `Referentiel` (Diplome, Intitule, Filiere),
dans laquelle l'établissement choisit une formation à ajouter.

## Import du catalogue 2026 (outils/)

Scripts Python (pdfplumber) qui lisent le catalogue PDF et créent le document Grist de production,
sans jamais afficher de valeur (seulement des comptes) :
`lecture.py` (PDF → fiches), `preparer.py` (noms provisoires, filières, alertes « A_verifier »),
`pages_info.py` (pages d'information), `creer_document.py` (structure, règles d'accès, import).

## Habillage

`theme.css` (chargé après les autres feuilles de style) : bloc-marque de l'académie (`img/logo-academie.png`),
fin dégradé bleu-lavande-menthe, bleu France, police Marianne (système de design de l'État, via jsDelivr ; repli Arial),
étapes en couleur (vert : faite, orange : en cours). Le logo figure aussi sur la couverture du catalogue PDF.

## Données

Aucune donnée réelle (nom, adresse, téléphone, mail) dans ce dépôt public : elles restent dans Grist.

## Tests

`node tests/lancer.js` lance la batterie de tests sur les pages ouvertes hors de Grist (données de démonstration fictives) :
formulaire « page du catalogue » et formulaire classique, suivi (filtres, dépliage, mails, comparaison, GRETA), catalogue
(onglet et PDF complet vérifié avec `pdftotext`), affichage sans débordement en 390, 800 et 1440 px, sans erreur JavaScript,
et comparaison des captures avec `tests/references/` (`tests/comparer.py`, Pillow). Un nom de groupe en argument
(`node tests/lancer.js suivi`) ne lance que ce groupe. Après un changement d'affichage voulu : `--maj-references`.
Prérequis : Node avec Playwright, Python 3 avec Pillow, `pdftotext` (poppler).
