# Usage : python3 -I outils/renommes.py referentiel/intitules.json referentiel/renommes.js
# Correspondances « ancien intitulé -> intitulé(s) officiel(s) » pour le formulaire et le suivi :
#  - les variantes du référentiel (anciens libellés du catalogue, diplômes rénovés) -> un intitulé ;
#  - un intitulé sans option alors que le diplôme n'existe qu'avec options -> la liste des options.
import json, sys
src, dest = sys.argv[1:3]
ref = json.load(open(src, encoding="utf-8"))["intitules"]
lib = lambda x: f"{x['diplome']} {x['intitule']}"
officiels = {lib(x) for x in ref}
corr = {}
for x in ref:
    for v in x.get("variantes", []):
        if v not in officiels and v.startswith(("CAP ", "CAPa ", "Bac pro ")): corr.setdefault(v, []).append(lib(x))
for x in ref:
    if ", option " in x["intitule"]:
        generique = lib(x).split(", option ")[0]
        if generique not in officiels and lib(x) not in corr.setdefault(generique, []): corr[generique].append(lib(x))
corr = dict(sorted(corr.items()))
open(dest, "w", encoding="utf-8").write(
    "// Généré par outils/renommes.py à partir de referentiel/intitules.json : ne pas modifier à la main.\n"
    "// Ancien intitulé (ou intitulé sans option) -> intitulé(s) officiel(s) du référentiel.\n"
    "window.INTITULES_RENOMMES = " + json.dumps(corr, ensure_ascii=False, indent=0) + ";\n")
print(len(corr), "correspondances")
