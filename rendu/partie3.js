// Partie 3 - Agregation et requetes geospatiales
db = db.getSiblingDB("velocite")

// ---------- 3.1 Pipelines d'agregation ----------

// a. nombre de trajets et duree moyenne par type de velo et par meteo
db.trajets.aggregate([
  { $group: { "_id": { "type": "$velo.type", "meteo": "$meteo" },
              "nb": { $sum: 1 }, "dureeMoy": { $avg: "$duree_min" } } },
  { $sort: { "_id.type": 1, "dureeMoy": 1 } },
  { $project: { "_id": { $concat: ["$_id.type", " / ", "$_id.meteo"] }, "nb": 1,
                "dureeMoy": { $round: ["$dureeMoy", 1] } } }
])

// b. les 5 stations de depart les plus frequentees, avec nom et quartier
db.trajets.aggregate([
  { $group: { "_id": "$depart.station_id", "nb": { $sum: 1 } } },
  { $sort: { "nb": -1 } },
  { $limit: 5 },
  { $lookup: { from: "stations", localField: "_id", foreignField: "_id", as: "st" } },
  { $unwind: "$st" },
  { $project: { "_id": 0, "nb": 1, "nom": "$st.nom", "quartier": "$st.quartier" } }
])

// c. repartition des trajets selon l'heure de depart (heure de Lyon, pas UTC)
db.trajets.aggregate([
  { $group: { "_id": { $hour: { date: "$depart.date", timezone: "Europe/Paris" } }, "nb": { $sum: 1 } } },
  { $sort: { "_id": 1 } }
]).toArray()

// d. chiffre d'affaires de chaque mois de 2025
db.trajets.aggregate([
  { $group: { "_id": { $month: { date: "$depart.date", timezone: "Europe/Paris" } }, "ca": { $sum: "$prix" } } },
  { $project: { "ca": { $round: ["$ca", 2] } } },
  { $sort: { "_id": 1 } }
])

// e. les 3 types d'incidents les plus frequents
db.trajets.aggregate([
  { $unwind: "$incidents" },
  { $group: { "_id": "$incidents.type", "nb": { $sum: 1 } } },
  { $sort: { "nb": -1 } },
  { $limit: 3 }
])

// f. par formule : nombre d'usagers, age moyen, nombre moyen de trajets par usager
// sans index, le $lookup relit les 200 000 trajets pour chacun des 5 000 usagers.
// on cree donc d'abord un index sur trajets.usager_id
db.trajets.createIndex({ "usager_id": 1 })
db.usagers.aggregate([
  { $lookup: { from: "trajets", localField: "_id", foreignField: "usager_id", as: "t" } },
  { $project: { "formule": "$abonnement.formule", "age": 1, "nbTrajets": { $size: "$t" } } },
  { $group: { "_id": "$formule", "nbUsagers": { $sum: 1 },
              "ageMoyen": { $avg: "$age" }, "trajetsMoyen": { $avg: "$nbTrajets" } } },
  { $project: { "nbUsagers": 1, "ageMoyen": { $round: ["$ageMoyen", 1] },
                "trajetsMoyen": { $round: ["$trajetsMoyen", 1] } } }
])

// g. note moyenne des avis par quartier
db.avis.aggregate([
  { $lookup: { from: "stations", localField: "station_id", foreignField: "_id", as: "st" } },
  { $unwind: "$st" },
  { $group: { "_id": "$st.quartier", "noteMoy": { $avg: "$note" }, "nbAvis": { $sum: 1 } } },
  { $project: { "noteMoy": { $round: ["$noteMoy", 2] }, "nbAvis": 1 } },
  { $sort: { "noteMoy": -1 } }
])

// h. trajets dont la station d'arrivee n'existe pas dans stations
db.trajets.aggregate([
  { $lookup: { from: "stations", localField: "arrivee.station_id", foreignField: "_id", as: "st" } },
  { $match: { "st": { $size: 0 } } },
  { $group: { "_id": "$arrivee.station_id", "nb": { $sum: 1 } } }
])

// i. statistiques par station enregistrees dans stats_stations
// departs et duree moyenne
db.trajets.aggregate([
  { $group: { "_id": "$depart.station_id", "departs": { $sum: 1 }, "dureeMoy": { $avg: "$duree_min" } } },
  { $project: { "departs": 1, "dureeMoy": { $round: ["$dureeMoy", 1] } } },
  { $out: "stats_stations" }
])
// arrivees, ajoutees aux memes documents (les stations inconnues sont ignorees)
db.trajets.aggregate([
  { $group: { "_id": "$arrivee.station_id", "arrivees": { $sum: 1 } } },
  { $merge: { into: "stats_stations", on: "_id", whenMatched: "merge", whenNotMatched: "discard" } }
])
db.stats_stations.countDocuments()
db.stats_stations.find().sort({ "departs": -1 }).limit(5)

// ---------- 3.2 Geospatial ----------
db.stations.createIndex({ "position": "2dsphere" })

// a. stations a plus de 20 km du centre de Lyon (place Bellecour)
db.stations.find({ "position": { $not: { $geoWithin: { $centerSphere: [[4.8320, 45.7578], 20 / 6378.1] } } } },
                 { "nom": 1, "position.coordinates": 1 })
// ST117 a la longitude et la latitude inversees : on remet [longitude, latitude]
db.stations.updateOne({ "_id": "ST117" }, { $set: { "position.coordinates": [4.80264, 45.77405] } })
db.stations.countDocuments({ "position": { $geoWithin: { $centerSphere: [[4.8320, 45.7578], 20 / 6378.1] } } })

// b. les 5 stations les plus proches de la place Bellecour, distance en metres
db.stations.aggregate([
  { $geoNear: { near: { type: "Point", coordinates: [4.8320, 45.7578] },
                distanceField: "distance", spherical: true } },
  { $limit: 5 },
  { $project: { "_id": 0, "nom": 1, "distance": { $round: ["$distance", 0] } } }
])

// c. stations a moins d'un kilometre de la gare Part-Dieu
db.stations.countDocuments({ "position": { $geoWithin: { $centerSphere: [[4.8590, 45.7605], 1 / 6378.1] } } })

// ---------- 3.3 Texte ----------
db.avis.createIndex({ "commentaire": "text" }, { default_language: "french" })
// avis qui parlent de batterie
db.avis.countDocuments({ $text: { $search: "batterie" } })
db.avis.distinct("commentaire", { $text: { $search: "batterie" } })
// avis qui parlent de station mais pas d'application
db.avis.countDocuments({ $text: { $search: "station -application" } })
db.avis.distinct("commentaire", { $text: { $search: "station -application" } })
