// Partie 7 - Recherche personnelle
// les lignes qui commencent par PS> se tapent dans PowerShell, le reste se copie dans mongosh

// ---------- R1. Validation de schema (serveur 27017) ----------
// doc : https://www.mongodb.com/docs/manual/core/schema-validation/
db = db.getSiblingDB("velocite")
// un document faux deja present avant la regle (pour voir ce qu'il devient)
db.trajets.insertOne({ "usager_id": "TEST", "duree_min": -1 })
db.trajets.countDocuments({ "usager_id": "TEST" })
// la regle : usager_id obligatoire et duree positive ou nulle
db.runCommand({ collMod: "trajets",
  validator: { "usager_id": { $exists: true }, "duree_min": { $gte: 0 } },
  validationLevel: "strict", validationAction: "error" })
// insertions refusees
db.trajets.insertOne({ "usager_id": "U00001", "duree_min": -5 })
db.trajets.insertOne({ "duree_min": 12 })
// insertion correcte acceptee
db.trajets.insertOne({ "usager_id": "U00001", "duree_min": 12, "test_validation": true })
// le document faux d'avant est toujours la, mais on ne peut plus le modifier sans le corriger
db.trajets.countDocuments({ $nor: [ { "usager_id": { $exists: true }, "duree_min": { $gte: 0 } } ] })
db.trajets.updateOne({ "usager_id": "TEST" }, { $set: { "meteo": "soleil" } })
// menage
db.trajets.deleteMany({ $or: [ { "usager_id": "TEST" }, { "test_validation": true } ] })
// a la fin du test on retire la regle
db.runCommand({ collMod: "trajets", validator: {} })

// ---------- R2. Transactions (replica set de la partie 5) ----------
// doc : https://www.mongodb.com/docs/manual/core/transactions/
// sur le serveur seul (27017) une transaction est refusee :
// PS> mongosh
var s = db.getMongo().startSession()
s.startTransaction()
s.getDatabase("velocite").usagers.updateOne({ "_id": "U00001" }, { $inc: { "porte_monnaie": 0 } })
s.abortTransaction()

// sur le replica set
// PS> mongosh "mongodb://localhost:27018,localhost:27019,localhost:27020/velocite?replicaSet=rs0"
function transfert(de, vers, montant) {
  var session = db.getMongo().startSession()
  var usagers = session.getDatabase("velocite").usagers
  session.startTransaction()
  try {
    usagers.updateOne({ "_id": de }, { $inc: { "porte_monnaie": -montant } })    // debit
    usagers.updateOne({ "_id": vers }, { $inc: { "porte_monnaie": montant } })   // credit
    var solde = usagers.findOne({ "_id": de }).porte_monnaie
    if (solde < 0) throw new Error("solde insuffisant (" + solde.toFixed(2) + " euros)")
    session.commitTransaction()
    print("transfert de " + montant + " euros valide")
  } catch (e) {
    session.abortTransaction()                                                  // tout est annule
    print("transaction annulee : " + e.message)
  }
  session.endSession()
}
db.usagers.find({ "_id": { $in: ["U00001", "U00002"] } }, { "porte_monnaie": 1 })
transfert("U00001", "U00002", 10)
db.usagers.find({ "_id": { $in: ["U00001", "U00002"] } }, { "porte_monnaie": 1 })
transfert("U00001", "U00002", 100)
db.usagers.find({ "_id": { $in: ["U00001", "U00002"] } }, { "porte_monnaie": 1 })

// ---------- R3. Fonctions de fenetre ----------
// doc : https://www.mongodb.com/docs/manual/reference/operator/aggregation/setWindowFields/
// station ST014 (Part-Dieu - Gare) : departs par jour et moyenne mobile sur 7 jours
db = db.getSiblingDB("velocite")
db.trajets.aggregate([
  { $match: { "depart.station_id": "ST014" } },
  { $group: { "_id": { $dateToString: { format: "%Y-%m-%d", date: "$depart.date", timezone: "Europe/Paris" } },
              "departs": { $sum: 1 } } },
  { $setWindowFields: { sortBy: { "_id": 1 },
      output: { "moyenne7j": { $avg: "$departs", window: { documents: [-6, 0] } } } } },
  { $project: { "departs": 1, "moyenne7j": { $round: ["$moyenne7j", 1] } } },
  { $limit: 10 }   // les 10 premiers jours pour l'affichage
])

// ---------- R4 (a). Change streams (replica set) ----------
// doc : https://www.mongodb.com/docs/manual/changeStreams/
// fenetre 1 : on ecoute les nouveaux trajets qui ont un incident
var flux = db.trajets.watch([ { $match: { "operationType": "insert", "fullDocument.incidents": { $exists: true } } } ])
while (flux.hasNext()) { var c = flux.next(); print("INCIDENT : " + c.fullDocument.usager_id + " " + c.fullDocument.incidents[0].type) }
// fenetre 2 : on insere un trajet sans incident puis un trajet avec incident
db.trajets.insertOne({ "usager_id": "U00010", "duree_min": 12, "meteo": "soleil" })
db.trajets.insertOne({ "usager_id": "U00011", "duree_min": 20, "meteo": "pluie",
  "incidents": [ { "type": "crevaison", "signale_a": new Date() } ] })
