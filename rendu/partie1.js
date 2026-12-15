// Partie 1 - Mise en place et exploration
// Generation (dans PowerShell, pas dans mongosh) :
//   mongosh --eval "db.runCommand({ ping: 1 })"
//   mongosh --file generer_velocite.js

// 1.1 Verification de la base
db = db.getSiblingDB("velocite")
db.getCollectionNames()
db.trajets.countDocuments({ "velo.type": "electrique" })   // on doit avoir 70117
db.avis.countDocuments({ "note": 5 })                       // on doit avoir 957

// 1.2 Exploration faite dans Compass (onglet Schema). On verifie ici les indices trouves :
// types differents pour capacite (stations) et age (usagers)
db.stations.countDocuments({ "capacite": { $type: "string" } })
db.usagers.countDocuments({ "age": { $type: "string" } })
// des usagers sans age
db.usagers.countDocuments({ "age": { $exists: false } })
// la ville est ecrite de plusieurs facons
db.usagers.distinct("ville")
// duree negative et distance nulle dans trajets
db.trajets.find({}, { "duree_min": 1, "distance_km": 1 }).sort({ "duree_min": 1 }).limit(3)
