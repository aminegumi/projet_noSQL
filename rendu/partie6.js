// Partie 6 - Preparation pour l'apprentissage automatique
db = db.getSiblingDB("velocite")

// 6.1 une ligne par trajet nettoye, avec les variables explicatives et duree_min
db.trajets.aggregate([
  // on garde seulement les trajets propres (duree et distance positives)
  { $match: { "duree_min": { $gt: 0 }, "distance_km": { $gt: 0 } } },
  // infos de l'usager (formule, age)
  { $lookup: { from: "usagers", localField: "usager_id", foreignField: "_id", as: "u" } },
  { $unwind: "$u" },
  { $match: { "u.age": { $type: "number" } } },          // les usagers sans age sont retires
  // quartier de la station de depart
  { $lookup: { from: "stations", localField: "depart.station_id", foreignField: "_id", as: "s" } },
  { $unwind: "$s" },
  { $project: {
      "_id": 0,
      "heure": { $hour: { date: "$depart.date", timezone: "Europe/Paris" } },
      "jour_semaine": { $dayOfWeek: { date: "$depart.date", timezone: "Europe/Paris" } },  // 1 = dimanche
      "mois": { $month: { date: "$depart.date", timezone: "Europe/Paris" } },
      "type_velo": "$velo.type",
      "meteo": 1,
      "distance_km": 1,
      "formule": "$u.abonnement.formule",
      "age": "$u.age",
      "quartier_depart": "$s.quartier",
      "duree_min": 1
  } },
  { $out: "ml_trajets" }
])
db.ml_trajets.countDocuments()
db.ml_trajets.findOne()

// export CSV (dans PowerShell) :
// mongoexport --db velocite --collection ml_trajets --type=csv
//   --fields "heure,jour_semaine,mois,type_velo,meteo,distance_km,formule,age,quartier_depart,duree_min"
//   --out rendu\ml_trajets.csv
