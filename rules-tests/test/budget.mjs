// Mesure automatique du budget des règles (P21, P38) : Firestore refuse une requête qui
// évalue plus de 1 000 expressions. La marge d'une règle est le plus grand nombre
// d'expressions sans effet que l'on peut ajouter en tête de sa condition sans que la
// requête soit refusée.
//
// Le fichier firestore.rules du dépôt n'est pas modifié : une copie en mémoire, avec les
// expressions ajoutées, est chargée dans l'émulateur pour chaque essai, et les règles du
// dépôt sont rechargées après la mesure (restoreRules).
//
// Coût des formes ajoutées, vérifié par l'étalonnage (calibrate) sur une règle
// `if true` : un littéral, une négation, un appel de méthode, une comparaison et chaque
// élément d'une liste comptent pour une expression, un `&&` pour deux. La limite est
// atteinte à la 1 001e expression. Cette méthode remplace les `pad()` ajoutés à la main
// (un `pad()` = `return true` valait environ 4 expressions).

import { readFileSync } from "node:fs";
import { PROJECT_ID } from "./helpers.mjs";

export const RULES = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");

/// Plus petit coût mesurable : un littéral (1) et son `&&` (2).
export const SMALLEST_COST = 3;

/// Condition sans effet qui coûte [cost] expressions, `&&` final compris. Aucune forme
/// ne coûte 1 ou 2 expressions.
export function padding(cost) {
  if (!Number.isInteger(cost) || cost < 0 || (cost > 0 && cost < SMALLEST_COST)) {
    throw new Error(`Coût non mesurable : ${cost}`);
  }
  if (cost === 0) return "";
  if (cost === 3) return "true && ";
  if (cost === 4) return "!false && ";
  if (cost === 5) return "!!true && ";
  // Liste de n éléments (n), littéral de liste, size(), ==, littéral n (4), && (2).
  const n = cost - 6;
  return `[${Array(n).fill(0).join(",")}].size() == ${n} && `;
}

/// Copie de [rules] où la condition de `allow <operation>` du bloc [match] commence par
/// [cost] expressions sans effet. Échoue si le bloc ou la règle est introuvable ou en
/// double : une ancre fausse mesurerait une autre règle.
export function paddedRules(rules, { match, operation }, cost) {
  const block = rules.indexOf(match);
  if (block < 0 || rules.indexOf(match, block + 1) >= 0) {
    throw new Error(`Bloc absent ou en double dans firestore.rules : ${match}`);
  }
  const allow = `allow ${operation}: if `;
  const at = rules.indexOf(allow, block);
  const nextMatch = rules.indexOf("match /", block + match.length);
  if (at < 0 || (nextMatch >= 0 && nextMatch < at)) {
    throw new Error(`Règle « ${allow.trim()} » absente du bloc ${match}`);
  }
  const start = at + allow.length;
  return rules.slice(0, start) + padding(cost) + rules.slice(start);
}

/// Charge [rules] dans l'émulateur Firestore de [env].
export async function loadRules(env, rules) {
  const { host, port } = env.emulators.firestore;
  const response = await fetch(
    `http://${host}:${port}/emulator/v1/projects/${PROJECT_ID}:securityRules`,
    { method: "PUT", body: JSON.stringify({ rules: { files: [{ content: rules }] } }) },
  );
  if (!response.ok) {
    throw new Error(
      `Règles refusées par l'émulateur (${response.status}) : ${await response.text()}`,
    );
  }
}

/// Recharge les règles du dépôt.
export const restoreRules = (env) => loadRules(env, RULES);

const accepted = (promise) =>
  promise.then(
    () => true,
    (error) => {
      if (error?.code === "permission-denied") return false;
      throw error;
    },
  );

/// Plus grand coût ajouté que [attempt] accepte, entre 0 et 1 000. [rulesFor] rend les
/// règles pour un coût, [attempt] rejoue la requête (avec ses données semées) et rend sa
/// promesse. 1 et 2 n'étant pas mesurables, une marge de 0, 1 ou 2 se lit 0. Échoue si la
/// requête est refusée sans expression ajoutée.
export async function largestAcceptedCost(env, rulesFor, attempt) {
  const passes = async (cost) => {
    await loadRules(env, rulesFor(cost));
    return accepted(attempt());
  };
  if (!(await passes(0))) {
    throw new Error("Requête refusée sans expression ajoutée : la marge ne se mesure pas.");
  }
  if (!(await passes(SMALLEST_COST))) return 0;
  let low = SMALLEST_COST;
  let high = 1001;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (await passes(middle)) low = middle;
    else high = middle;
  }
  return low;
}

/// Marge de la règle `allow <operation>` du bloc [match] pour la requête [attempt].
export const margin = (env, anchor, attempt) =>
  largestAcceptedCost(env, (cost) => paddedRules(RULES, anchor, cost), attempt);

/// Règles d'étalonnage : une seule règle `if true` sur budget_calibration/, précédée de
/// [cost] expressions sans effet et de [extra] (texte de règles, facultatif).
const calibrationRules = (cost, extra = "") => `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /budget_calibration/{id} {
      allow create: if ${padding(cost)}${extra}true;
    }
  }
}`;

/// Étalonnage : `limit`, plus grand coût ajouté à une règle `if true` ; `steps`, pour
/// chaque petite forme (3 à 8 expressions), le coût restant après elle. Si le modèle de
/// coût est juste, `steps[k]` vaut `limit - k`.
export async function calibrate(env) {
  let id = 0;
  const attempt = () =>
    env.unauthenticatedContext().firestore().doc(`budget_calibration/c${id++}`).set({ a: 1 });
  const limit = await largestAcceptedCost(env, (cost) => calibrationRules(cost), attempt);
  const steps = {};
  for (const k of [3, 4, 5, 6, 7, 8]) {
    steps[k] = await largestAcceptedCost(
      env,
      (cost) => calibrationRules(cost, padding(k)),
      attempt,
    );
  }
  return { limit, steps };
}
