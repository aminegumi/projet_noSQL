// nettoyage.js - Projet VeloCite (partie 2.3)
// A lancer dans PowerShell, apres generer_velocite.js :
//   mongosh --file nettoyage.js
// Le script peut etre rejoue : chaque commande ne touche que les documents encore faux.

db = db.getSiblingDB("velocite")

// 1. stations : capacite enregistree en texte ("25") -> on la convertit en nombre
print("1. capacite en texte, avant : " + db.stations.countDocuments({ "capacite": { $type: "string" } }))
db.stations.updateMany({ "capacite": { $type: "string" } },
                       [ { $set: { "capacite": { $toInt: "$capacite" } } } ])
print("   apres : " + db.stations.countDocuments({ "capacite": { $type: "string" } }))

// 2. usagers : age enregistre en texte -> conversion en nombre
print("2. age en texte, avant : " + db.usagers.countDocuments({ "age": { $type: "string" } }))
db.usagers.updateMany({ "age": { $type: "string" } },
                      [ { $set: { "age": { $toInt: "$age" } } } ])
print("   apres : " + db.usagers.countDocuments({ "age": { $type: "string" } }))

// 3. usagers sans age : on les garde (on ne peut pas inventer un age),
//    $avg ignore les valeurs absentes
print("3. age absent (conserve) : " + db.usagers.countDocuments({ "age": { $exists: false } }))

// 4. ville mal saisie ("lyon", "LYON", " Lyon ") -> "Lyon"
var filtreVille = { $and: [ { "ville": /^\s*lyon\s*$/i }, { "ville": { $ne: "Lyon" } } ] }
print("4. ville mal saisie, avant : " + db.usagers.countDocuments(filtreVille))
db.usagers.updateMany(filtreVille, { $set: { "ville": "Lyon" } })
print("   apres : " + db.usagers.countDocuments(filtreVille))

// 5. emails en double : on garde le premier compte, le second recoit l'email
//    construit avec la regle des autres comptes (prenom.nom + numero)
function sansAccent(s) { return s.normalize("NFD").replace(/[̀-ͯ]/g, "") }
var doublons = db.usagers.aggregate([
  { $sort: { "_id": 1 } },
  { $group: { "_id": "$email", "ids": { $push: "$_id" }, "nb": { $sum: 1 } } },
  { $match: { "nb": { $gt: 1 } } }
]).toArray()
print("5. emails en double, avant : " + doublons.length)
doublons.forEach(d => {
  d.ids.slice(1).forEach(id => {
    var u = db.usagers.findOne({ "_id": id })
    var email = sansAccent(u.prenom + "." + u.nom).toLowerCase() + parseInt(id.substring(1)) + "@exemple.fr"
    db.usagers.updateOne({ "_id": id }, { $set: { "email": email } })
  })
})
print("   apres : " + db.usagers.aggregate([
  { $group: { "_id": "$email", "nb": { $sum: 1 } } }, { $match: { "nb": { $gt: 1 } } }
]).toArray().length)

// 6. trajets avec une duree negative : le signe est faux (les dates donnent la bonne duree)
print("6. duree negative, avant : " + db.trajets.countDocuments({ "duree_min": { $lt: 0 } }))
db.trajets.updateMany({ "duree_min": { $lt: 0 } }, { $mul: { "duree_min": -1 } })
print("   apres : " + db.trajets.countDocuments({ "duree_min": { $lt: 0 } }))

// 7. trajets avec une distance de 0 km : impossible et on ne peut pas la recalculer
//    (0,1 % des trajets) -> suppression
print("7. distance nulle, avant : " + db.trajets.countDocuments({ "distance_km": 0 }))
db.trajets.deleteMany({ "distance_km": 0 })
print("   apres : " + db.trajets.countDocuments({ "distance_km": 0 }))

// 8. trajets dont la station d'arrivee n'existe pas : on les garde
//    (le trajet a eu lieu et il a ete paye), ils sont exclus des stats par station
var stationsOk = db.stations.distinct("_id")
print("8. station d'arrivee inconnue (conserve) : " +
      db.trajets.countDocuments({ "arrivee.station_id": { $nin: stationsOk } }))

// 9. station avec la longitude et la latitude inversees : corrigee en partie 3.2 a
print("9. coordonnees inversees (corrige en 3.2) : " +
      db.stations.countDocuments({ "position.coordinates.0": { $gt: 40 } }))

print("Nettoyage termine : " + db.trajets.countDocuments() + " trajets, " +
      db.usagers.countDocuments() + " usagers, " + db.stations.countDocuments() + " stations")
