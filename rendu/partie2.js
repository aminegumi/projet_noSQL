// Partie 2 - Requetes CRUD et qualite des donnees
db = db.getSiblingDB("velocite")

// ---------- 2.1 Requetes de recherche ----------

// a. stations de Confluence, de la plus grande a la plus petite capacite
db.stations.find({ "quartier": "Confluence" }, { "_id": 0, "nom": 1, "capacite": 1 }).sort({ "capacite": -1 })
// SQL : SELECT nom, capacite FROM stations WHERE quartier = 'Confluence' ORDER BY capacite DESC;

// b. usagers de moins de 25 ans abonnes a la formule annuelle
db.usagers.countDocuments({ "age": { $lt: 25 }, "abonnement.formule": "annuel" })
db.usagers.find({ "age": { $lt: 25 }, "abonnement.formule": "annuel" }, { "prenom": 1, "nom": 1, "age": 1 }).limit(5)

// c. trajets en velo electrique de plus de 30 minutes par temps de pluie
db.trajets.countDocuments({ "velo.type": "electrique", "duree_min": { $gt: 30 }, "meteo": "pluie" })
db.trajets.find({ "velo.type": "electrique", "duree_min": { $gt: 30 }, "meteo": "pluie" },
                { "_id": 0, "usager_id": 1, "duree_min": 1, "distance_km": 1 }).limit(5)

// d. usagers qui ont les badges "écolo" et "lève-tôt"
db.usagers.countDocuments({ "badges": { $all: ["écolo", "lève-tôt"] } })
db.usagers.find({ "badges": { $all: ["écolo", "lève-tôt"] } }, { "_id": 0, "nom": 1, "badges": 1 }).limit(5)

// e. stations avec une borne electrique mais sans abri
db.stations.countDocuments({ "services": { $all: ["borne_electrique"], $nin: ["abri"] } })
db.stations.find({ "services": { $all: ["borne_electrique"], $nin: ["abri"] } }, { "_id": 0, "nom": 1, "services": 1 }).limit(6)

// f. trajets qui ont eu un incident de type "freins"
db.trajets.countDocuments({ "incidents.type": "freins" })
db.trajets.find({ "incidents.type": "freins" }, { "_id": 0, "usager_id": 1, "incidents.type": 1 }).limit(5)

// g. les 10 trajets les plus longs (en distance) de janvier 2025
db.trajets.find({ "depart.date": { $gte: ISODate("2025-01-01"), $lt: ISODate("2025-02-01") } },
                { "_id": 0, "usager_id": 1, "distance_km": 1 })
          .sort({ "distance_km": -1 }).limit(10)
// SQL : SELECT usager_id, date_depart, distance_km FROM trajets
//       WHERE date_depart >= '2025-01-01' AND date_depart < '2025-02-01'
//       ORDER BY distance_km DESC LIMIT 10;

// h. 3e page de 20 avis a 1 etoile, du plus recent au plus ancien
db.avis.find({ "note": 1 }, { "_id": 0, "note": 1, "date": 1 })
       .sort({ "date": -1 }).skip(40).limit(20)

// ---------- 2.2 Audit de qualite (avant nettoyage) ----------
db.stations.countDocuments({ "capacite": { $type: "string" } })                  // capacite en texte
db.stations.countDocuments({ "position.coordinates.0": { $gt: 40 } })            // lon/lat inversees
db.usagers.countDocuments({ "age": { $exists: false } })                         // age absent
db.usagers.countDocuments({ "age": { $type: "string" } })                        // age en texte
db.usagers.distinct("ville")                                                     // saisies differentes
db.usagers.countDocuments({ $and: [ { "ville": /^\s*lyon\s*$/i }, { "ville": { $ne: "Lyon" } } ] })
db.usagers.aggregate([                                                           // emails en double
  { $group: { "_id": "$email", "nb": { $sum: 1 } } },
  { $match: { "nb": { $gt: 1 } } },
  { $count: "emails_en_double" }
])
db.trajets.countDocuments({ "duree_min": { $lt: 0 } })                           // duree negative
db.trajets.countDocuments({ "distance_km": 0 })                                  // distance nulle
db.trajets.countDocuments({ "arrivee.station_id": { $nin: db.stations.distinct("_id") } })  // station inconnue
// controles sans defaut trouve
db.trajets.countDocuments({ "usager_id": { $nin: db.usagers.distinct("_id") } })
db.avis.countDocuments({ "note": { $not: { $gte: 1, $lte: 5 } } })

// test : l'index unique sur l'email echoue tant que les doublons sont la (utilise en 4.4)
try { db.usagers.createIndex({ "email": 1 }, { unique: true }) } catch (e) { print("index refuse : " + e.message) }

// ---------- 2.3 Nettoyage ----------
// voir le fichier nettoyage.js, lance dans PowerShell : mongosh --file nettoyage.js
// puis sauvegarde de la base propre :
//   mongodump --db velocite --out sauvegardes\apres_nettoyage

// ---------- 2.4 Mises a jour metier ----------
// +5 euros pour les usagers qui ont le badge "100_trajets"
db.usagers.findOne({ "badges": "100_trajets" }, { "porte_monnaie": 1, "badges": 1 })   // avant
db.usagers.updateMany({ "badges": "100_trajets" }, { $inc: { "porte_monnaie": 5 } })
db.usagers.findOne({ "badges": "100_trajets" }, { "porte_monnaie": 1, "badges": 1 })   // apres : +5

// badge "fidèle" pour les inscrits avant 2023 ($addToSet evite les doublons)
db.usagers.updateMany({ "inscription": { $lt: ISODate("2023-01-01") } }, { $addToSet: { "badges": "fidèle" } })
db.usagers.updateMany({ "inscription": { $lt: ISODate("2023-01-01") } }, { $addToSet: { "badges": "fidèle" } })  // 2e fois : 0 modifie
db.usagers.countDocuments({ "badges": "fidèle" })

// nouvelle station ST121 avec un upsert (a lancer deux fois)
db.stations.updateOne(
  { "_id": "ST121" },
  { $set: { "nom": "Confluence - Musée", "quartier": "Confluence",
            "position": { "type": "Point", "coordinates": [4.8185, 45.7330] },
            "capacite": 20, "services": ["borne_electrique", "abri"],
            "mise_en_service": ISODate("2026-01-15") } },
  { upsert: true }
)
db.stations.countDocuments()   // 121
