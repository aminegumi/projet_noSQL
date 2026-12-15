// Partie 4 - Modelisation et indexation
db = db.getSiblingDB("velocite")

// petite fonction pour garder seulement les chiffres utiles de explain("executionStats")
function resume(e) {
  var s = e.executionStats
  var p = e.queryPlanner.winningPlan
  if (p.queryPlan) p = p.queryPlan
  var etapes = []
  while (p) { etapes.push(p.stage); p = p.inputStage }
  return { stage: etapes.join(" > "), keys: s.totalKeysExamined, docs: s.totalDocsExamined,
           nReturned: s.nReturned, ms: s.executionTimeMillis }
}

// ---------- 4.2 Index et preuve de leur effet ----------

// requete 1 (2.1 c) : trajets electriques de plus de 30 min sous la pluie
var q1 = { "velo.type": "electrique", "duree_min": { $gt: 30 }, "meteo": "pluie" }
resume(db.trajets.find(q1).explain("executionStats"))                 // avant
db.trajets.createIndex({ "meteo": 1, "velo.type": 1, "duree_min": 1 })   // egalite, egalite, intervalle
resume(db.trajets.find(q1).explain("executionStats"))                 // apres

// requete 2 (2.1 f) : trajets avec un incident "freins"
resume(db.trajets.find({ "incidents.type": "freins" }).explain("executionStats"))
db.trajets.createIndex({ "incidents.type": 1 })
resume(db.trajets.find({ "incidents.type": "freins" }).explain("executionStats"))

// requete 3 (2.1 g, avec tri) : 10 trajets les plus longs de janvier
var janvier = { "depart.date": { $gte: ISODate("2025-01-01"), $lt: ISODate("2025-02-01") } }
resume(db.trajets.find(janvier).sort({ "distance_km": -1 }).limit(10).explain("executionStats"))
db.trajets.createIndex({ "distance_km": -1, "depart.date": 1 })        // tri puis intervalle (ESR)
resume(db.trajets.find(janvier).sort({ "distance_km": -1 }).limit(10).explain("executionStats"))

// requete 4 (2.1 h, avec tri) : 3e page des avis a 1 etoile
resume(db.avis.find({ "note": 1 }).sort({ "date": -1 }).skip(40).limit(20).explain("executionStats"))
db.avis.createIndex({ "note": 1, "date": -1 })
resume(db.avis.find({ "note": 1 }).sort({ "date": -1 }).skip(40).limit(20).explain("executionStats"))

// requete 5 (2.1 b) : usagers de moins de 25 ans en formule annuelle
var q5 = { "age": { $lt: 25 }, "abonnement.formule": "annuel" }
resume(db.usagers.find(q5).explain("executionStats"))
db.usagers.createIndex({ "abonnement.formule": 1, "age": 1 })
resume(db.usagers.find(q5).explain("executionStats"))

// 2e execution des requetes avec index : le 1er "apres" comptait aussi le choix du plan
resume(db.trajets.find(q1).explain("executionStats")).ms
resume(db.trajets.find({ "incidents.type": "freins" }).explain("executionStats")).ms
resume(db.trajets.find(janvier).sort({ "distance_km": -1 }).limit(10).explain("executionStats")).ms
resume(db.avis.find({ "note": 1 }).sort({ "date": -1 }).skip(40).limit(20).explain("executionStats")).ms
resume(db.usagers.find(q5).explain("executionStats")).ms

// ---------- 4.3 Regle ESR ----------
// trajets electriques de l'usager U00042, du plus recent au plus ancien
var q = { "usager_id": "U00042", "velo.type": "electrique" }
db.trajets.createIndex({ "usager_id": 1, "velo.type": 1, "depart.date": -1 })   // E, E, S
db.trajets.createIndex({ "velo.type": 1, "depart.date": -1, "usager_id": 1 })   // E, S, E
resume(db.trajets.find(q).sort({ "depart.date": -1 }).hint({ "usager_id": 1, "velo.type": 1, "depart.date": -1 }).explain("executionStats"))
resume(db.trajets.find(q).sort({ "depart.date": -1 }).hint({ "velo.type": 1, "depart.date": -1, "usager_id": 1 }).explain("executionStats"))

// ---------- 4.4 Index particuliers ----------
// index unique sur l'email (avant nettoyage il echouait avec E11000, voir 2.2)
db.usagers.createIndex({ "email": 1 }, { unique: true })
try {
  db.usagers.insertOne({ "_id": "U99999", "prenom": "Test", "nom": "Test", "email": "elise.chevalier1@exemple.fr" })
} catch (e) { print("insertion refusee : " + e.message) }   // E11000 attendu
// index sur les badges (tableau)
db.usagers.createIndex({ "badges": 1 })
db.usagers.find({ "badges": "écolo" }).explain("executionStats").queryPlanner.winningPlan.inputStage.isMultiKey

// ---------- 4.5 Cout ----------
db.trajets.totalIndexSize()
db.trajets.stats().indexSizes
