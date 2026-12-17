# Guide du réseau d'agents

Ce document décrit le réseau d'agents livré avec ce dépôt : ce qu'il contient, comment il
démarre, comment il travaille, et comment le faire évoluer. Il se met à jour dans le même
commit que tout changement de `.claude/`, de `scripts/` ou de `CLAUDE.md`.

La CI et le déploiement arrivent avec le socle de l'application (section 7). Pas
d'intégration aux Issues GitHub. Jusque-là, les contrôles tournent sur le poste ou dans la
session, lancés par les agents.

## 1. Vue d'ensemble

```
utilisateur
    │
    ▼
session principale Claude Code ── lit CLAUDE.md, pose les questions, commite
    │
    ├─ démarrage / changement lourd ─▶ architecte (ADR, pile, évolutions du réseau)
    ├─ cadrage ──────────────────────▶ analyste-metier, ux-designer (proposition)
    ├─ implémentation ───────────────▶ developpeur
    ├─ relecture ────────────────────▶ relecteur-regles, ux-designer (revue), securite
    └─ version complète ─────────────▶ product-owner
```

Trois principes :

- **Une source de règles** : `CLAUDE.md`. Les agents le lisent ; aucun autre fichier ne répète
  les règles.
- **Des rôles séparés** : celui qui écrit le code n'est pas celui qui le relit. Les
  relecteurs (`relecteur-regles`, `securite`, `ux-designer`) n'ont aucun outil d'écriture.
- **La session principale décide et commite.** Elle seule parle à l'utilisateur ; un
  sous-agent reçoit un brief et rend un livrable.

## 2. Contenu

```
CLAUDE.md                       règles, chaîne de travail, tableaux à remplir au démarrage
.claude/
├── settings.json               déclaration des deux hooks
├── formatters.json             formateur par type de fichier (rempli au démarrage)
├── version.json                fichier qui porte la version (rempli au démarrage)
├── agents/                     sept agents
├── skills/                     quatre skills
└── hooks/
    ├── session-start.sh        vérifie agents et skills, lance setup-projet.sh s'il existe,
    │                           avertit si l'adresse git n'est pas noreply de GitHub
    │                           ou noreply@anthropic.com (ADR-002, P15)
    ├── setup-projet.sh         session cloud : installe Flutter 3.44.6 et les dépendances
    │                           (app, brewing, exchange, rules-tests, functions, ingest)
    └── format-on-edit.mjs      formate le fichier écrit, selon formatters.json
scripts/
├── changelog-recent.mjs        écrit app/assets/changelog_recent.json (écran « Nouveautés »)
│                               depuis CHANGELOG.md ; relancé par ci.yml et deploy.yml
├── changelog-recent.test.mjs   node --test scripts/changelog-recent.test.mjs
├── check-agents.mjs            vérifie les en-têtes YAML et les noms cités dans CLAUDE.md
├── check-agents.test.mjs       node --test scripts/check-agents.test.mjs
├── check-version.mjs           avant une fusion : version de la branche > version de main
├── check-version.test.mjs      node --test scripts/check-version.test.mjs
└── garder-apk-en-ligne.sh      deploy.yml sans nouvel APK : recopie l'APK et apk_release.json
                                en ligne dans app/build/web, refuse une paire incohérente (ADR-012)
documentation/                  modèles de documents, leçons apprises, ce guide
```

### Agents

| Agent | Outils | Rôle |
|---|---|---|
| `architecte` | lecture, recherche web, écriture limitée à `documentation/decisions/` | choix de pile, avis sur changement lourd, évolutions du réseau |
| `analyste-metier` | lecture + écriture (documentation fonctionnelle) | cadrage, critères d'acceptation |
| `ux-designer` | lecture seule | proposition d'écran avant le code, revue après |
| `developpeur` | lecture + écriture | implémentation, documentation technique |
| `relecteur-regles` | lecture seule | treize contrôles génériques + contrôles du projet |
| `securite` | lecture seule | droits, données, entrées, secrets, coûts, exposition |
| `product-owner` | lecture + écriture (documentation) | périmètre, go / no-go |

### Skills

| Skill | Rôle |
|---|---|
| `demarrage-projet` | questionnaire d'intention et de contraintes, appel de l'architecte, application |
| `changement-lourd` | avis de l'architecte avant un changement qui engage le projet |
| `evolution-reseau` | ajouter un contrôle, un agent, un skill ou un hook |
| `logique-dupliquee` | logique client ↔ serveur avec fixture partagée |

## 3. Démarrer un nouveau projet

1. Créer le dépôt du projet à partir d'agent-starter (voir le `README.md` d'agent-starter).
   Le bouton « Use this template » exige la case **Settings › Template repository**, cochée à
   la main sur GitHub.
2. Ouvrir Claude Code dans le dossier, et écrire : « démarre le projet ».
3. Répondre aux questions de la session : intention, utilisateurs, exposition (local, réseau
   protégé, Internet), données, plateformes, coûts.
4. Lire la comparaison de piles de l'`architecte`, trancher ses questions ouvertes, valider.
5. La session remplit `CLAUDE.md`, les formateurs, l'éventuel `setup-projet.sh`, applique les
   contrôles proposés, remplace le `README.md` d'agent-starter par celui du projet, et
   commite la version `0.1.0`.

## 4. Travailler

Toute demande de code suit la « Chaîne de travail » de `CLAUDE.md` : architecture si besoin,
cadrage, implémentation, relecture, version, commit, tag après la fusion et sa CI verte.
Une question reçoit
une réponse, sans modification de fichier.

### Travailler en parallèle

Deux sessions Claude ouvertes dans le même dossier partagent les fichiers, la branche et
l'index Git. Un commit de l'une embarque les fichiers à moitié écrits de l'autre.
`relecteur-regles` lit le diff des deux sessions. Les tests échouent sur un fichier que l'autre
session est en train d'écrire. La seconde de deux commandes Git simultanées échoue sur
`.git/index.lock`.

Une session cloud a déjà son conteneur et sa branche. En local (VS Code, terminal), chaque
session supplémentaire reçoit son propre worktree :

```bash
git worktree add ../<projet>-b -b <branche-b>   # nouveau dossier, nouvelle branche
code ../<projet>-b                              # ouvrir VS Code sur ce dossier, puis Claude
cd ../<projet>-b && claude                      # ou, en terminal
git worktree remove ../<projet>-b               # une fois la branche fusionnée
```

- Les fichiers ignorés par Git (`node_modules/`, `.env`, secrets locaux) ne sont pas copiés :
  réinstaller les dépendances et recopier les secrets dans chaque worktree.
- Deux sessions qui lancent l'application utilisent le même port : la seconde échoue au
  démarrage. Changer le port de l'une.
- Git refuse d'ouvrir la même branche dans deux worktrees.

Avant chaque commit, la session vérifie que `git status` ne liste que ses propres fichiers
(`CLAUDE.md`, « Git »).

Les deux branches peuvent choisir le même numéro de version et ajoutent chacune une entrée en
tête du `CHANGELOG.md`. Deux branches qui passent leurs contrôles séparément peuvent produire
un résultat qui ne compile plus. Avant de fusionner, intégrer la branche principale dans la
branche : `git pull --no-rebase origin <branche-principale>`, ou `git merge
<branche-principale>` sans dépôt distant. Relancer ensuite les contrôles de « Commandes
utiles », `git fetch --tags` et `node scripts/check-version.mjs`, puis fusionner.
`CLAUDE.md` (« Version ») impose la fusion plutôt que le rebase. Le tag `vX.Y.Z` se pose
sur le commit de fusion, après sa CI verte s'il existe un dépôt distant (« Chaîne de
travail », étape 6). Le job `tag` de `deploy.yml` le pose après un déploiement réussi, au
nom de `github-actions[bot]` ; une session cloud ne peut pas pousser de tag (son proxy Git
n'autorise que sa branche). Une branche ne
reçoit pas de tag : si l'autre session fusionne la première, son numéro change.

Une entrée `— fonctionnel` du `CHANGELOG.md` est extraite par `scripts/changelog-recent.mjs`
vers `app/assets/changelog_recent.json`, que l'écran « Nouveautés » affiche. `CLAUDE.md` (« Version ») demande de l'écrire pour le
brasseur, sans chemin de fichier ni numéro d'incrément ; le détail va dans l'entrée
`— technique`. Depuis la v0.2.1, l'entrée commence par une ligne `Résumé : …` de 120 caractères
au plus, que l'écran affiche seule, le reste replié ; le script échoue sur un résumé absent,
vide, trop long ou mal placé (ticket #114).

`check-version.mjs` lit le fichier déclaré dans `.claude/version.json` dans le dernier commit
de la branche (`HEAD`) et sur la branche principale : la plus haute version entre `main` et
`origin/main`, ou la référence passée par `--base <ref>`. Une modification non commitée n'est
pas comparée. Il sort en 1 si le numéro de `HEAD` ne dépasse pas celui de la branche
principale, si le tag `v<numéro>` existe déjà dans le dépôt local, ou si la première entrée
de `CHANGELOG.md` dans `HEAD` porte un autre numéro. Il compare chiffre par chiffre : `0.1.10`
dépasse `0.1.9`. Il lit la clé `version` de premier niveau d'un `.json`, la `version` de la
section `[package]`, `[project]` ou `[tool.poetry]` d'un `.toml`, et la ligne `version:` sans
indentation d'un autre fichier (YAML). Tant que `fichier` est vide dans
`.claude/version.json`, il le dit et sort en 0. Une clé absente ou mal typée le fait échouer.

## 5. Faire évoluer le réseau

L'`architecte` termine chacun de ses avis par des « évolutions du réseau proposées » : un
contrôle de plus pour un relecteur, un skill pour une procédure propre à la pile, un hook.
La session principale les présente ; l'utilisateur choisit ; le skill `evolution-reseau`
les applique. La forme la plus légère est une ligne du tableau « Contrôles propres au
projet » de `CLAUDE.md`, que les relecteurs lisent à chaque relecture.

Un incident qui change une règle s'inscrit dans `lecons-apprises.md`.

Le 2026-11-22, avec le format de sortie de l'assistant réduit à deux textes (amendement
d'ADR-015 du 2026-11-22), la ligne de `test-fixtures/recipe_assistant_operations.json` du tableau
« Logique dupliquée » nomme côté serveur `functions/src/assistant/proposition.ts`
(`operationsCatalog`, catalogue du prompt ; `readProposition`, contrôle de la sortie) au lieu du
format de sortie. Aucun contrôle n'est ajouté ni retiré.

Le 2026-11-21, avec la livraison du lot A2 d'ADR-015 (propositions de l'assistant appliquées au
brouillon), la session principale a mis `CLAUDE.md` à jour : « Le projet » dit les lots A1 et A2
de l'assistant de recette livrés (analyse en texte, propositions appliquées au brouillon) ; la
ligne de `test-fixtures/recipe_assistant_operations.json` figure dans « Structure » et dans le
tableau « Logique dupliquée » sans la mention « (lot A2) » ; « Recettes en BeerJSON partiel »
écrit « depuis le lot A2 » pour l'exception des valeurs techniques proposées par l'assistant et
marquées dans `ai_proposed`. Aucun contrôle n'est ajouté ni retiré.

Le 2026-11-11, ADR-010 (déroulé en journées) a étendu la règle absolue du hors ligne à chaque
journée du déroulé et la règle « Un brassin fige sa recette » à son déroulé, ajouté le lieu des
modèles (`process_templates/`) aux règles des prix, complété P2, P3 et P5, et ajouté P37 (lecture
du déroulé et découpage par journée, `relecteur-regles`) et P38 (règles des modèles et du champ
`process`, `securite`). P29 à P36 restent réservés à ADR-008. Avec la v0.1.34, P37 permet de
lire la recette figée d'un brassin (`recipe.brewSteps`, `recipe.brewStepsProblem`) comme entrée
d'une nouvelle résolution avant le départ : `assemblerDeroule` et l'aperçu « Chronologie de la
recette seule » par `Deroule.depuisRecette`. Toute autre lecture passe par `Brew.deroule`.

Le 2026-11-13, avec l'accord de l'utilisateur, P3 est complété : les durées réelles d'étape et
de journée et leur écart avec le prévu se calculent dans `brewing/` (`actualDurations`,
`durationUpdateIssue`), et leur changement ajoute d'abord un cas à
`brewing/test/fixtures/process.json`. La fiche d'un brassin et « Mettre à jour mon processus
avec ce brassin » (v0.1.37) n'en font que l'affichage.

Le 2026-11-11, la ligne « Serveur » de `CLAUDE.md` (« Le projet ») cite ADR-008 : parité des
tickets avec Kass'Dalle, lots T3 à T7.

Le 2026-11-12, avec le lot T3 et l'accord de l'utilisateur, P6, P14, P23, P24, P25 et P26 sont
modifiés et P29 à P34 ajoutés : point d'accès `githubTicketWebhook` signé (P29), garde des
callables (P30), appartenance et rôle rejoués par `test-fixtures/member_access.json` (P31, ligne
de « Logique dupliquée »), relevé et affichage des analyses (P32, P33), « Répondre » (P34).
`ci.yml` et `deploy.yml` remplacent le refus de tout point d'accès HTTP ou callable par la liste
fermée d'ADR-008 (P10, accord de l'utilisateur). Les lots T4 à T7 ajouteront leurs contrôles.

Le 2026-11-14, avec le lot T6 (ticket #38) et les décisions de l'utilisateur, P5 (exception des
captures de ticket), P6 (`firebase_storage`), P23 (champ serveur `screenshot_path`), P24 (phrase
fixe de la capture sur chaque Issue), P25 (`attachTicketScreenshot`) et P31 (`storage.rules`) sont
modifiés, et P48 ajouté (règles Storage et callable des captures). P14 admet, pour T6, le seul rôle
`roles/firebasestorage.viewer` de `github-deploy`, si la publication de `storage.rules` l'exige. `ci.yml` et `deploy.yml`
ajoutent la callable à la liste fermée, l'émulateur Storage aux tests des règles et `storage` au
déploiement (P10, signalé à l'utilisateur).

Le 2026-11-13, avec le lot T4 et l'accord de l'utilisateur, P14, P23 (champ serveur
`validated_by_app_at`) et P25 sont modifiés et P35, P36,
P39 à P42 ajoutés (P37 et P38 étaient pris par ADR-010) : appel de l'API Routines (P35), plafond du
poste `ticket_routine_launch` (P36), confirmation d'un lancement (P39), prompts des routines
signalés avant la fusion, avec l'arrêt sur `GIT_COMMITTER_IDENT`, les fichiers sensibles
d'`ingest/` et d'Android et la liste fermée des appels de l'analyse (P40), historique des
lancements (P41), Valider réservé aux tickets analysés et « Lancer le développement » réservé à un
ticket validé dans l'application (P42). La section « Coûts variables » de
`CLAUDE.md` décrit ce premier poste. `ci.yml` et `deploy.yml` ajoutent les deux callables de T4 à la
liste fermée et leurs secrets au contrôle des secrets (P10, accord de l'utilisateur).

Le 2026-11-14, lot T7 avec l'accord de l'utilisateur : P23, P25, P26, P42 et P44 modifiés, P53
ajouté (`securite`) : Valider, Refuser, Clore et « Relancer l'envoi » deviennent les callables
`validateTicket`, `refuseTicket`, `closeTicket` et `retryTicketSend` (une instance chacune) ;
`tickets/{id}/decisions/` reste l'historique, écrit par le serveur seul ; motif de 5 à 4 000
caractères ; reprise d'une décision interrompue par l'admin seul. « Le projet » et « Tickets »
suivent. `ci.yml` et `deploy.yml` ajoutent les quatre callables et une liste fermée des
déclencheurs (P10, accord de l'utilisateur).

Le 2026-11-14, ADR-013 avec l'accord de l'utilisateur : P19, P20 et P22 étendus à
`beer_hop_aromas/`, P54 (`securite`, génération des descriptions aromatiques des houblons par
l'API Claude depuis le poste de l'admin) et P55 (`relecteur-regles`, collection, validation et
affichage) ajoutés. « Le projet » et « Coûts variables » de `CLAUDE.md` nomment le second poste
de coût, `hop_aroma_generation`, et la seule exception à « une API facturée passe par le
serveur ». Aucun agent, skill ni hook nouveau.

Le 2026-11-15, livraison d'ADR-013 (v0.1.57), choix délégués par l'utilisateur à la session
principale : P55 lit « relu le <date longue> » (`formatDateLongue`) au lieu de « JJ/MM/AAAA » et
nomme `ingest/lister-houblons-recettes.mjs` et `IndexBibliotheque.resoudre` ; « Structure » de
`CLAUDE.md` décrit `ingest/generer-aromes.mjs`, `ingest/lister-houblons-recettes.mjs` et
`exchange/bin/lister_houblons_recettes.dart`, et « Commandes utiles » leurs commandes.

Le 2026-11-15, ADR-014 accepté par l'utilisateur (option B) : P19 complété par la suppression
contrôlée de `ingest/ecrire.mjs --supprimer-absents` (`securite`), P56 ajouté (`relecteur-regles`,
table de fusion et liste des pays de `exchange/lib/src/ingestion/`). Aucun agent, skill ni hook nouveau.
Livraison (v0.1.61) : « Commandes utiles » de `CLAUDE.md` reçoit la commande
`ecrire.mjs --supprimer-absents`.

Le 2026-11-21 (v0.1.88), décision de l'utilisateur : P22 et P55 couvrent l'index des arômes
`beer_index/hop_aromas` (ADR-013, note du 2026-11-21) : lecture par un `get` dans la liste des
houblons (P22), construction par `ingest/ecrire.mjs` seul avec des entrées `{id, confidence}` (P55).
Aucun contrôle, agent, skill ni hook nouveau.

Le 2026-11-21, ADR-017 accepté par l'utilisateur (descriptions aromatiques des levures,
décision 8) : P19 (`beer_culture_aromas` en `get` seul, `--supprimer-absents
beer_culture_aromas`), P20 (exception des textes générés étendue à `beer_culture_aromas/`), P22
(aucun écouteur ni lecture entière sur `beer_culture_aromas`) et P54 (poste
`culture_aroma_generation`, nature `culture` du même générateur) sont étendus ; P62 est ajouté
(`relecteur-regles` : collection, contrôle de `ingest/lib/aromes/natures/culture.mjs`, styles
conseillés pris dans `beer_styles.json` préparé, périmètre, refus de `ecrire.mjs`, liste du
groupe, affichage). « Le projet » et « Coûts variables » de `CLAUDE.md` nomment le quatrième
poste et la limite de 70 $ jusqu'au 30 novembre 2026 au plus tard. Livraison 1 (v0.1.93) :
`ingest/lister-houblons-recettes.mjs` devient `ingest/lister-ingredients-recettes.mjs` et
`exchange/bin/lister_houblons_recettes.dart` devient `lister_ingredients_recettes.dart`, sans
ancien nom gardé ; « Structure » et « Commandes utiles » de `CLAUDE.md` suivent et reçoivent les
commandes `--nature culture`. P20 précise que la ligne des levures arrive à l'écran « Sources
des données » avec la livraison 2. Aucun agent, skill ni hook nouveau.

Le 2026-11-21, décision de l'utilisateur : P55 ne demande plus d'afficher « relu le <date> »
ni « non relu ». La mention des arômes devient « Texte rédigé par une IA (Claude) », pour les
houblons et les levures. P62 renvoie aux états de P55 et suit la même règle. La relecture reste
une étape de l'ingestion (`ecrire.mjs`).

Le 2026-11-21, livraison 2 d'ADR-017 (v0.1.97) : P20 perd sa parenthèse sur la ligne des levures,
qui s'affiche désormais dans l'écran « Sources des données ».

Le 2026-11-22, décision de l'utilisateur : P54 et « Coûts variables » portent `--max` à 1 000 pour
les levures (un seul lot de 923), les houblons restant à 500 (ADR-017, note du 2026-11-22).

Le 2026-11-15 (v0.1.80), décision de l'utilisateur : P19 et « Commandes utiles » ajoutent
`beer_cultures` aux collections de `ingest/ecrire.mjs --supprimer-absents`, avec les mêmes
garde-fous (amendement d'ADR-014 du 2026-11-15). Aucun contrôle, agent, skill ni hook nouveau.

Le 2026-11-15 (v0.1.79), décision de l'utilisateur : P56 précise la règle des noms pour la
nature `culture` : aucun nom normalisé créé par une fiche de fabricant ou par une ligne de la
table de fusion ne désigne deux documents d'un même producteur ; les doublons de ce type hérités
de Brewtarget sont comptés au rapport et listés dans `DATA_SOURCES.md` en attendant leur fusion,
y compris quand une fiche porte aujourd'hui ce nom alors que les deux documents existaient avant
elle (décision de l'utilisateur du 2026-11-21) ; un nom partagé entre deux producteurs (deux souches différentes vendues sous le même nom commercial)
reste permis, compté au rapport et documenté dans `DATA_SOURCES.md`. Aucun contrôle, agent,
skill ni hook nouveau.

Le 2026-11-15 (v0.1.74), décisions de l'utilisateur : P15 accepte, dans le champ `name`
d'une entrée de `exchange/donnees/fabricants/cultures.json`, le nom de la fiche du fabricant,
relevée à l'adresse de son fabricant donnée en tête du fichier et retouché par la règle `name`
de cet en-tête, même s'il contient le nom d'une personne (WLP520) ; « Structure » de `CLAUDE.md` décrit
`exchange/donnees/fabricants/` sans liste de fabricants. Aucun contrôle, agent, skill ni hook
nouveau.

Le 2026-11-15 (v0.1.68), décision de l'utilisateur : P19 abaisse le seuil de
`--supprimer-absents` de 95 % à 90 % des documents en ligne (ADR-014, note du 2026-11-15).
Aucun contrôle, agent, skill ni hook nouveau.

Le 2026-11-15 (v0.1.63), décision de l'utilisateur : « Structure » de `CLAUDE.md` décrit
`exchange/donnees/fabricants/`, fichier des fiches des fabricants versionné (ADR-005, amendement
du 2026-11-15). Aucun contrôle, agent, skill ni hook nouveau.

Le 2026-11-14, à la demande de l'utilisateur : P36 et la section « Coûts variables » de
`CLAUDE.md` ajoutent le compte fondateur (`members/{email}.founder`, posé dans la console
Firebase) et son plafond `FOUNDER_LAUNCHES_PER_DAY`, cinq fois celui du groupe, sur un compteur
à part (v0.1.52). La ligne `member_access.json` du tableau « Logique dupliquée » ajoute le compte
fondateur : `Member.founder` côté client, `isFounder` côté serveur, cas rejoués par la fixture.
P31 compte cinq fichiers au lieu de quatre : `app/lib/features/members/domain/member.dart`
y entre, et un diff de `Member.founder` sans cas ajouté à `member_access.json` est une anomalie
(accord de l'utilisateur du 2026-11-14).

Le 2026-11-14, complément du lot T6 avec l'accord de l'utilisateur : P23 et P48 modifiés (capture
envoyée dans l'heure, dimensions contrôlées, image choisie réencodée en PNG, rétention de 180 jours).

Le 2026-11-14, avec le lot T5 et l'accord de l'utilisateur, P14, P24, P25, P29, P35, P36 et P39 à
P42 sont modifiés et P43 à P47 ajoutés : `launchTicketDelivery` et ses refus (P43), verrou des
livraisons (P44), état « PR prête » et comptes rendus (P45), relecture des PR et des runs (P46),
reprise du développement sur une CI rouge (P47). Le tableau « Logique dupliquée » reçoit la liste
des fichiers sensibles d'une livraison, écrite dans le prompt et dans `delivery.ts`. `ci.yml` et
`deploy.yml` ajoutent `launchTicketDelivery` à la liste fermée (P10, accord de l'utilisateur).

Le 2026-11-14, ADR-011 (journaux) et l'accord de l'utilisateur ajoutent `queryLogs` à P25,
P49 (filtre et réponse de `queryLogs`, `securite`) et P50 (champs du journal lus par le filtre,
recherche par un bouton, rapports d'erreur paginés, `relecteur-regles`). « Règles de code »
précise que la lecture des journaux passe aussi par l'API REST et `fetch`, et « Le projet » cite
ADR-011.

Le 2026-11-14, ADR-012 (mise à jour de l'APK, ticket #36) et les décisions de l'utilisateur
étendent P1 (paire APK et manifeste en `no-cache`), P17 (canal `fr.kassbeer/updates`) et P28
(second `FileProvider`, `REQUEST_INSTALL_PACKAGES`), et ajoutent P51 (client et canal de la
mise à jour, `securite`) et P52 (paire écrite par `build`, restaurée par
`garder-apk-en-ligne.sh`, `relecteur-regles`). « Règles de code » reçoit une exception à
« Aucun `catch` silencieux » pour les échecs réseau de la mise à jour, et « Le projet » cite
ADR-012.

Le 2026-11-10, ADR-006 (tickets) a ajouté les contrôles P23 à P27 (règles de `tickets/`, texte
publié sur GitHub, exposition des Functions, publication sans doublon, PR d'un ticket), étendu
P10 (fichiers de `functions/` exécutés par un hook) et P14 (déploiement des Functions sans
exécuter les dépendances de `functions/` dans le job qui détient le jeton Google ; seule
l'installation verrouillée de firebase-tools, sans script, y est permise), et ajouté la section
« Tickets » de `CLAUDE.md`. `formatters.json` formate le TypeScript de `functions/` par
prettier, et `setup-projet.sh` y lance `npm ci`.

Le 2026-11-15, à la demande de l'utilisateur, `CLAUDE.md` (« Ton ») ajoute « Poser ses
questions une par une » : quand plusieurs décisions lui reviennent, la session pose une
question par message, avec son contexte, ses options et sa recommandation, et attend la
réponse avant la suivante.

Le 2026-11-15, avec l'acceptation d'ADR-015 (assistant de recette) et d'ADR-016 (socle IA),
`CLAUDE.md` ajoute P57 (socle IA, `securite`), P58 (règles et réglages de l'IA, `securite`),
P59 (requête de l'assistant, `securite`), P60 (client IA, `relecteur-regles`) et P61
(propositions du lot A2, `relecteur-regles`). P14, P25, P35 et P54 sont modifiés pour la clé
`ANTHROPIC_API_KEY` des Functions et les callables `saveAiSettings` et `recipeAssistantTurn`.
« Logique dupliquée » reçoit `ai_cost_centers.json` et `recipe_assistant_operations.json`.
« Le projet », « Structure », « Coûts variables » et « Recettes en BeerJSON partiel » sont mis
à jour.

Le 2026-11-15, avec les décisions du cadrage du lot A1 de l'assistant, P57 (`member_email` tiré
du jeton, `expires_at`), P58 (TTL de 13 mois sur `ai_usage`, grille et politique relues l'une
dans la transaction de l'autre, refus d'une grille qui retire un modèle ou un effort utilisé),
P59 (clés `mode` et `summary`, refus `conversation_full`, bornes du mode résumé, `message`
refusé et `history` d'au moins 2 messages en mode résumé, liste des huit blocs de données avec
un test de prompt par bloc) et P60 (« Résumer et continuer » sans seuil en Dart) sont
complétés.

Le 2026-11-15, avec la livraison du lot A1, `CLAUDE.md` passe P25 et « Coûts variables » de « à
livrer » à « livrés au lot A1 », ajoute la feature `ai` à « Structure » et retire les mentions
« (lot A1) » de la fixture `ai_cost_centers.json` et du calcul du coût.

Le 2026-11-21, avec le ticket #64 et l'accord de l'utilisateur, P39 ajoute « Valider et lancer le
développement » aux lancements soumis à la boîte de confirmation obligatoire.

Le 2026-11-21, avec l'acceptation d'ADR-018 (descriptions des divers), `CLAUDE.md` ajoute P63
(`beer_misc_descriptions/`, `relecteur-regles`). P54 est étendu au moteur commun
`ingest/lib/redaction/` et au poste `misc_description_generation`, avec un test qui fige
l'empreinte des houblons. P19, P20 et P22 reçoivent la nouvelle collection. « Le projet »,
« Structure », « Commandes utiles » et « Coûts variables » sont mis à jour, marqués « à
livrer » jusqu'au code.

Le 2026-11-21, avec le lot D1 d'ADR-018, P54 décrit le moteur commun `ingest/lib/redaction/`
comme livré pour les houblons, avec le tarif commun `import/ingest/tarif.json` et l'empreinte
figée ; la nature des divers reste « à livrer ».

Le 2026-11-21, avec le lot D2 d'ADR-018, `CLAUDE.md` retire « à livrer » de `generer-divers.mjs`,
`lister-divers-recettes.mjs`, `exchange/bin/lister_divers_recettes.dart` et `ingest/lib/divers/` ;
« Structure » nomme `exchange/bin/src/lister_recettes.dart`, `lib/redaction/entree.mjs` et
`lancer.mjs` ; P54 couvre les deux natures ; P63 refuse aussi les doses en toutes lettres ;
« Exception durable » cite les descriptions des divers. Seul l'affichage reste à livrer (D3).

Le 2026-11-21, avec le lot D3 d'ADR-018, « Le projet » ne marque plus l'affichage « à livrer » ;
P63 nomme le widget commun `texte_redige.dart` et les deux écarts d'affichage décidés par
l'utilisateur (« Confiance faible » en tête, « Goût » affiché quand le divers ne change pas le goût).

Le 2026-11-21, avec l'acceptation d'ADR-019 (réconciliation avec l'ADR-017 des levures de
`main`), l'ADR des divers devient ADR-018 et son contrôle P63 (renumérotation R1), et `CLAUDE.md`
ajoute P64 (`relecteur-regles`) : un numéro d'ADR ou de contrôle se vérifie libre sur `main` et
sur chaque branche distante (leçon 17). P54, P55 et le P62 des levures seront réécrits au lot R2.

Le 2026-11-22, après le lot de 110 divers, P63 ne compte « ou », « voire », « à » et « pour »
qu'avant un nombre (décisions de l'utilisateur). Le même jour, P63 ajoute aussi `gal(s)` et `gallon(s)` aux unités de dose refusées (décision de
l'utilisateur). Le même jour, après l'essai sur 10 divers, P63 accepte « un sachet » ou « une sachet » comme
contenant, sauf suivis de « et » et d'un nombre, de « ou », « voire », « à », « par », « pour »,
« fois », de « x » et d'un nombre, ou d'un nombre et de « fois », avec ou sans ponctuation ou
symbole devant dans la même phrase, ou de « / », « ⁄ », « ∕ », « ⧸ », « × », « + » ou d'un chiffre (décisions de
l'utilisateur).

Le 2026-11-22 (v0.2.13), décision de l'utilisateur : P56 ajoute la ligne de fusion sans entrée
(alias seuls, document absent en `StateError`), `kPaysFr` aux mêmes clés que `kPays` et
`origin_fr` écrit par la préparation seule, affiché par l'application sans traduction. Aucun
contrôle, agent, skill ni hook nouveau.

Le 2026-11-22, avec le lot R1 d'ADR-020 (accepté par l'utilisateur), P32 relève
« ## Développement — arrêt » sous la nature `development_stop`, sans le compter comme une
analyse, et un arrêt relevé après le lancement clôt l'entrée `developpement` (`ended_by:
"stopped"`) ; P33 retire ce titre à l'affichage et ignore une nature inconnue sans erreur ;
P40 interdit à la routine de développement tout commentaire qui commence par « ## Analyse »,
publie ses arrêts sous « ## Développement — arrêt » et écarte les « ## Analyse — compléments »
de la spécification (point 3). Le prompt de la routine de développement
(`exigences-techniques.md`, « Routines des tickets ») change aux points 3, 4, 5 et 6 : il se
recolle sur claude.ai après la fusion. Les lots R2 et R3 changeront les autres contrôles cités
par l'ADR.

Le 2026-11-22, avec le ticket #104 (file d'attente des livraisons, amendement d'ADR-008) et
l'accord de l'utilisateur, P25, P36, P39, P40, P43, P44, P45, P46 et P47 sont complétés, et la
puce « Une action qui appelle un modèle… » de « Coûts variables » admet un départ différé, parti
d'un appui confirmé et qui refait au départ tous les contrôles de l'appui. La liste fermée des
tâches planifiées passe à `syncTickets` et `startQueuedDelivery`.

Le 2026-11-22 et le 2026-11-23, toujours pour le ticket #104 et sur décision de l'utilisateur,
P39, P43 et P44 décrivent « Relancer la file » (`mode: "resume_queue"`), qui efface l'arrêt de la
file et le refus du jeton de la routine de développement, sans rien lancer ni compter.

Le 2026-12-06, après une revue d'ensemble du dépôt et sur demande de l'utilisateur, `CLAUDE.md`
perd ses phrases périmées. Aucune vérification n'est retirée ni ajoutée. « Structure » ne décrit plus
l'état de la v0.1.0. « Commandes utiles » dit que la CI ne lance pas `ingest/`. `effacement-l1/`
sort après le brassage à blanc (ADR-005, amendements de L2), et non « à la livraison suivante ».
P25 et P42 perdent trois consignes déjà exécutées ; P19 perd une annonce de report, écrite dans
ADR-005 (D1). P6, P23 et P25 perdent chacun une phrase écrite deux fois. P28 reprend sa place
après P27. `DATA_SOURCES.md` entre dans la liste des documents de « Documentation à tenir à
jour ».

Le 2026-12-06 encore, avec les premières corrections de la revue (v0.2.20) : `ci.yml` reçoit le
job « Ingestion — format, tests », `setup-projet.sh` installe `ingest/`, et « Commandes utiles »
redit que la CI rejoue tous les contrôles. P43 nomme `ingest/**`, `exchange/bin/**` et
`effacement-l1/**` parmi les fichiers sensibles d'une livraison : ces scripts tournent sur le poste
de l'administrateur avec ses identifiants de production. Le prompt de développement (point 5 et
L3) change avec la liste et se recolle sur claude.ai.

Le même jour (v0.2.21), sur décision de l'utilisateur après la relecture de sécurité, P43 nomme
aussi, dans le code que ces scripts chargent hors de leur dossier, `exchange/lib/ingestion.dart`,
`exchange/lib/src/ingestion/**`, `rules-tests/test/beerjson_partial.mjs` et `schemas/**`. Le
prompt de développement (point 5 et L3) se recolle une fois, avec les deux changements.

Le même jour encore (v0.2.23), sur décision de l'utilisateur, P38 ne demande plus la mesure à la
main par la méthode des `pad()`. Le budget d'une règle ajoutée sur `brews/` se mesure par le test
« marge mesurée » de `rules-tests/` (`recipe_format.test.mjs`, `budget.mjs`) : la règle y ajoute
sa requête et son plancher. Les mesures anciennes notées dans `firestore.rules` restent.

Le réseau est copié dans chaque projet, puis il y évolue. Pour reprendre une amélioration
faite dans agent-starter :

```bash
git remote add starter https://github.com/ChinaFred/agent-starter.git
git fetch starter
git diff HEAD starter/main -- .claude scripts   # voir les écarts, puis reprendre à la main
```

## 6. Pièges connus

- **En-tête YAML** : une `description` qui contient « : » se met entre guillemets doubles,
  sinon l'agent disparaît sans message. `check-agents.mjs` le détecte au démarrage.
- **Nouvel agent** : Claude Code ne le charge qu'à la session suivante.
- **Sous-agent** : il ne peut pas poser de question à l'utilisateur. Le questionnaire du
  démarrage est conduit par la session principale.
- **Mémoire automatique** : elle reste sur le poste. Une règle qui doit valoir pour toutes les
  sessions va dans `CLAUDE.md`.
- **Hook** : un hook qui sort en code 2 bloque l'outil. Les deux hooks fournis sortent
  toujours en 0. Le hook de démarrage a un délai de 600 s, pour laisser `setup-projet.sh`
  installer la chaîne d'outils.
- **Agents obligatoires** : `architecte`, `relecteur-regles` et `securite` ne se retirent pas ;
  `check-agents.mjs` signale leur absence.
- **Windows** : les hooks sont en Node ou en bash ; sous Windows, `bash` est celui de Git for
  Windows, pas celui de WSL.

## 7. CI et déploiement de Kass'Beer

ADR-001 retient une CI GitHub Actions, ajoutée avec le socle de l'application. Une session
cloud n'a pas de SDK Android, et seule la CI compile l'APK.

`.github/workflows/ci.yml` tourne sur chaque pull request et chaque push de branche. Six
jobs : Version et outillage (`check-version.mjs`, `check-agents.mjs`, tests de `scripts/`),
Flutter et `brewing/` (analyse, format, tests de l'application, de `brewing/` et d'`exchange/`,
build web), Règles (émulateurs Firestore et Storage, Java 21), Functions (lint, build, tests,
manifeste des fonctions), Ingestion (format et tests d'`ingest/` sous l'émulateur Firestore,
depuis la v0.2.20), Android (compilation de l'APK, clé jetable, quand `app/pubspec.yaml`, `app/pubspec.lock` ou
`app/android/` change). Aucun secret. Une branche qui n'a pas encore incrémenté sa version
est rouge au job Version. Une PR dont la CI n'est pas verte ne se fusionne pas.

`.github/workflows/deploy.yml` part après une CI verte sur un push de `main`, ou à la main
sur `main`. Il déploie Hosting, les règles et les index Firestore, et publie un nouvel APK
sur Firebase App Distribution (groupe `brasseurs`) quand le numéro de build de
`app/pubspec.yaml` dépasse celui de la dernière version publiée. Tant que le projet
Firebase n'est pas configuré dans l'environnement GitHub `production`, il s'arrête en vert
avec l'annonce « Déploiement non configuré ». Détail des jobs, variables, secrets et
commandes Google Cloud : `exigences-techniques.md`, « CI et déploiement ».

Le dépôt est public (ADR-002) : les minutes des runners standard sont gratuites. Le ruleset
de `main` exige cinq contrôles avant la fusion (lu le 2026-12-06) ; le job Ingestion reste à y
ajouter par l'utilisateur. Une PR de fork ne lance la CI qu'après
approbation du propriétaire. Une branche avec une PR ouverte tourne deux fois par push
(`push` et `pull_request`). Toute modification de
`.github/workflows/` ou de `scripts/check-version.mjs` se signale à l'utilisateur avant la
fusion (P10). Sur une branche externe (PR d'un fork, ou commit d'un autre auteur que le
propriétaire), un diff d'un fichier qu'un hook exécute se signale aussi : `.claude/**`,
`CLAUDE.md`, `scripts/**`, `rules-tests/package.json`, `rules-tests/package-lock.json`,
`rules-tests/prettier.config.*`, `functions/package.json`, `functions/package-lock.json`,
`functions/prettier.config.*`, `ingest/package.json`, `ingest/package-lock.json`,
`ingest/prettier.config.*`. Il se lit par `git diff` depuis `main` avant d'ouvrir une
session Claude Code sur la branche. Sinon, `session-start.sh` lancerait `check-agents.mjs`
et `setup-projet.sh`, et `format-on-edit.mjs` lancerait prettier dans `rules-tests/`, `functions/` ou `ingest/`. Ces
scripts tournent sur le poste. Le `npm ci` de `setup-projet.sh` ne tourne que dans une
session cloud, sauf si la branche a modifié ce script. `securite` vérifie aussi les workflows (P14) : aucun secret
lisible sur `pull_request`, aucun `pull_request_target`, accès Google Cloud par Workload
Identity Federation, sans clé JSON de compte de service.

Tout ce que le dépôt publie est lisible par tous : fichiers, commits, PR, tags, journaux de
run. `securite` vérifie qu'aucun prénom, nom ou e-mail réel n'y entre (P15) et que chaque
variable que `toJSON(vars)` affiche dans le journal est une valeur publique (P16). Une
valeur sensible va dans les secrets, jamais dans les variables du dépôt ni de
l'environnement.

Depuis l'incrément v0.3 (ADR-003), `relecteur-regles` vérifie deux points de plus. P2 couvre
l'alerte de fin de minuteur : son et vibration ne chargent rien par le réseau, et le verrou
d'écran est pris à l'ouverture de l'écran du jour. P17 couvre tout canal de plateforme :
même nom côté Dart et Kotlin, garde web, erreur rapportée, test Dart du canal, APK compilé.
Un nom de canal mal recopié ne se voit dans aucun test Dart, seulement sur le téléphone.

Depuis l'incrément v0.4 (ADR-004), `relecteur-regles` vérifie P18 : `fl_chart` figé en version
exacte, importé par un seul fichier, couleurs lues dans le thème, résumé pour les lecteurs
d'écran. Ce fichier unique permet de retirer le paquet sans toucher au reste. P1 s'étend à
`deferred as` : un fichier chargé à part exige sa règle `no-cache` et un nouvel ADR.

Depuis la v0.1.15 (ADR-005, livraison L1), `relecteur-regles` vérifie P21 : les recettes et la
copie figée restent en BeerJSON partiel au commit figé, en unités canoniques, sans champ propre
à Kass'Beer dans `recipe`. Les fixtures de `app/test/fixtures/recipe_documents/` passent le
schéma partiel par ajv dans le job « Règles — émulateur ». Le contrôle des règles approche la
limite de Firestore de 1 000 expressions par requête : toute règle ajoutée sur `recipes/` ou
`brews/` est mesurée par le test « budget des règles ». `CLAUDE.md` gagne la règle « Recettes
en BeerJSON partiel ». P19, P20, P22 et les autres évolutions d'ADR-005 arrivent avec L2 à
L4, quand leur code existe.

Depuis la v0.1.20 (L2b d'ADR-005, ADR-007), `securite` vérifie P28 sur le canal de fichiers
`fr.kassbeer/files` : lecture bornée avant tout chargement, nom de fichier exporté sans remontée
de chemin, `FileProvider` limité à `cacheDir/exports/`, aucune permission de stockage, aucun
greffon de fichier sans nouvel ADR. P17 s'étend aux appels qui lisent un fichier ou attendent une
autre activité (hors du thread principal, un seul code de requête, second appel refusé). P9
devient la règle commune des imports (10 Mo, 500 recettes, décodage, lecture typée, aucun prix lu,
caractères de contrôle bidirectionnels retirés) et P3 couvre les conversions Plato, Lovibond et
SRM et les valeurs calculées d'un export. Le paquet `exchange/` entre dans « Structure »,
« Commandes utiles », `.claude/formatters.json` (`dart format`) et `setup-projet.sh`
(`dart pub get`) ; la CI le contrôle dans le job « Flutter et brewing ».

Depuis la v0.1.38 (import des 16 fiches, v0.6), P9 admet une exception : Admin › Import lit les
prix et frais des fiches de l'administrateur, par `package:exchange/fiches.dart`, et ne les écrit
que dans le coût figé de chaque brassin importé (`users/{uid de l'admin}/brew_costs/`). `securite`
vérifie qu'aucun de ces prix n'entre dans `prices`, `fees`, `recipes/`, `brews/`, un rapport
d'erreur ou une annonce. Le lecteur refuse une fiche dont un texte lu par le groupe contient un
montant (« € », « EUR », « euro »), et une fiche dont un document ou un événement appartient à un
autre compte. La réserve à l'admin vient du routeur seul.

Depuis la v0.1.29 (ADR-009), `relecteur-regles` applique aussi P17 au canal `fr.kassbeer/prefs`
de la préférence de thème : noms identiques en Dart et en Kotlin, garde `kIsWeb`, travail hors du
thread principal, second appel refusé (`BUSY`) ; le Dart n'envoie qu'un appel à la fois et ne
garde que le dernier choix. Aucun contrôle n'est ajouté.

Depuis la v0.1.21 (L2c), « Le projet » et « Structure » disent que `exchange/` lit et écrit aussi le
BeerXML. Depuis la v0.1.28 (ADR-005, E4), l'export BeerXML de l'écran retrouve son style dans la
Bibliothèque, et P19 couvre la création d'un `import_unresolved` par un membre (E6).

Depuis la v0.1.25 (L3 d'ADR-005, étape 1), l'ingestion des référentiels et des recettes
publiques passe par deux outils du poste : la préparation en Dart
(`exchange/bin/preparer_referentiels.dart`) et l'écrivain Node 24 `ingest/` (Admin SDK).
`CLAUDE.md` reçoit les évolutions d'ADR-005 qui portent sur ce code : l'exception à « Une
écriture de masse sur les données a un seul écran » pour l'ingestion d'une source externe,
`ingest/` dans « Structure », des lignes de « Commandes utiles » pour la préparation et
l'écriture, P10 étendu à `ingest/package.json`, `ingest/package-lock.json` et
`ingest/prettier.config.*`, et trois contrôles : P19 (`securite` : référentiels, recettes
publiques et `ingest_runs` jamais écrits par un client ; depuis la v0.1.28, `import_unresolved`
créé et mis à jour par un membre après un import, liste blanche, `key` normalisée dont le
SHA-256 donne l'identifiant, compte + 1, aucune suppression ; tests des cinq profils), P20 (`relecteur-regles` : aucun fichier ni texte libre d'une source dans le dépôt ou
en base, licence CC BY-SA 4.0 portée dans `provenance[]`) et P22 (`relecteur-regles` : aucun
écouteur ni lecture entière sur `beer_*` ou `public_recipes`). `.claude/formatters.json` lance
prettier sur `ingest/`. Depuis la v0.2.20, `setup-projet.sh` installe `ingest/` et la CI lance
ses tests (job « Ingestion — format, tests »). P19 ne couvre pas encore `style_stats` (reporté, D1).

Les commandes de lancement de `CLAUDE.md` (« Commandes utiles ») passent
`--dart-define-from-file=firebase.env.json` : la configuration Firebase du client vit dans
ce fichier local, jamais versionné. État de la production et outils du poste :
`exigences-techniques.md`, « État de la production » et « Poste de développement ».

## 8. Exceptions inscrites dans `CLAUDE.md`

- 2026-11-07 : `debugPrint` seul est admis dans deux cas où aucun rapport ne peut partir :
  l'échec de démarrage de Firebase, et un rapport d'erreur impossible à écrire (écriture en
  échec, aucun compte, compte illisible, plafond atteint). Relecture du socle, décision de
  l'utilisateur.
- 2026-11-10 : exception ponctuelle à « Une écriture de masse sur les données a un seul
  écran ». Au passage de L1, `effacement-l1/` efface depuis le poste `recipes/`, `brews/`,
  leurs `events/` et les coûts figés de ces brassins, après un compte rendu sans écriture, une copie dans `import/backup/` et une
  confirmation. L'outil et l'exception sortent à la livraison suivante. ADR-005, décision de
  l'utilisateur.
- 2026-11-11 : exception durable à « Une écriture de masse sur les données a un seul écran ».
  L'ingestion d'une source externe (référentiels, recettes publiques) passe par un script local
  lancé par l'administrateur (`ingest/`) : émulateur par défaut, production sur option
  explicite et confirmation, liste blanche de collections, identifiants déterministes, rapport
  JSON chiffré. Admin › Sources affiche les compteurs et les noms non reconnus (L4). ADR-005,
  évolution acceptée le 2026-11-08.
- 2026-11-15 : exception à P15. Le champ `name` d'une entrée de
  `exchange/donnees/fabricants/cultures.json` reprend le nom de la fiche du fabricant, relevée à
  l'adresse de son fabricant donnée en tête du fichier et retouché par la règle `name` de cet
  en-tête, même s'il contient le nom d'une personne (WLP520, WLP4045, WLP4046) ; aucun e-mail, aucune autre donnée,
  aucun commentaire. Décision de l'utilisateur.

Le 2026-11-22, avec le lot R2 d'ADR-019 fait par la fusion de `main` dans la branche des divers
(v0.2.12), `CLAUDE.md` décrit les trois natures sur le seul moteur `ingest/lib/redaction/` :
« Le projet » et « Structure » nomment `ingest/lib/levures/`, `lister-ingredients-recettes.mjs`
et `exchange/bin/lister_ingredients_recettes.dart` (`--nature hop|culture|misc`) ; « Commandes
utiles » remplace les listes par nature ; P19 et P22 portent les deux collections ; P54 couvre
les trois natures, le tarif commun et l'empreinte figée des levures ; P55, P62 et P63 nomment les
fichiers de `lib/levures/` et le cadre commun `texte_redige.dart`, sans « relu » ni « non relu »
(ADR-019, décision 4) ; « Coûts variables » compte cinq postes.
