// Partie 5 - Administration et replication
// les lignes qui commencent par PS> se tapent dans PowerShell, le reste se copie dans mongosh

// ---------- 5.1 Sauvegarde ----------
// PS> mongodump --db velocite --gzip --archive=sauvegardes\velocite.gz
use velocite
db.avis.countDocuments()          // 3000
db.avis.drop()
db.avis.countDocuments()          // 0
// on ne restaure que la collection avis
// PS> mongorestore --gzip --archive=sauvegardes\velocite.gz --nsInclude "velocite.avis"
db.avis.countDocuments()          // 3000
db.avis.getIndexes()              // les index sont revenus aussi

// ---------- 5.2 Securite ----------
// comptes crees avant d'activer l'authentification
// (un compte "admin" existait deja sur ce serveur avant le projet, on ne le touche pas)
use admin
db.createUser({ user: "app", pwd: "app2026",
  roles: [ { role: "readWrite", db: "velocite" } ] })          // l'application : lire et ecrire
db.createUser({ user: "analyste", pwd: "analyste2026",
  roles: [ { role: "read", db: "velocite" } ] })               // l'analyste : lecture seule
db.createUser({ user: "sauvegarde", pwd: "sauvegarde2026",
  roles: [ { role: "backup", db: "admin" } ] })                // mongodump seulement
db.getUsers().users.map(u => u.user + " : " + u.roles.map(r => r.role + "@" + r.db).join(", "))

// activation : copie de mongod.cfg puis ajout a la fin (PowerShell en administrateur)
//   security:
//     authorization: enabled
// PS> Restart-Service MongoDB

// PS> Get-Content "C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg" -Tail 3
// sans compte : refuse
// PS> mongosh velocite --eval "db.trajets.findOne()"      -> Command find requires authentication

// analyste
// PS> mongosh -u analyste -p --authenticationDatabase admin velocite
db.avis.countDocuments()                                  // ok
db.avis.insertOne({ "note": 5, "commentaire": "test" })   // not authorized
db.avis.deleteMany({})                                    // not authorized

// application
// PS> mongosh -u app -p --authenticationDatabase admin velocite
db.avis.countDocuments()                                                   // ok
db.avis.insertOne({ "usager_id": "U00001", "station_id": "ST001", "note": 5, "commentaire": "test app" })  // ok
db.avis.deleteOne({ "commentaire": "test app" })                           // ok
db.getSiblingDB("tp").restaurants.findOne()                                // not authorized : autre base
db.getSiblingDB("admin").getUsers()                                        // not authorized

// sauvegarde
// (sans -p, mongodump demande le mot de passe)
// PS> mongodump --db velocite -u sauvegarde --authenticationDatabase admin --gzip --archive=sauvegardes\velocite_auth.gz
// PS> mongosh -u sauvegarde -p --authenticationDatabase admin velocite
db.avis.insertOne({ "note": 1 })     // not authorized
db.avis.drop()                       // not authorized

// remise en etat : on remet la copie de mongod.cfg et on redemarre le service
// PS> Copy-Item sauvegardes\mongod.cfg.original "C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg"
// PS> Restart-Service MongoDB
// PS> Get-Content "C:\Program Files\MongoDB\Server\8.0\bin\mongod.cfg" -Tail 3
// PS> mongosh velocite --eval "db.trajets.countDocuments()"     -> 199804, sans compte

// ---------- 5.3 Replication (comme au lab 5) ----------
// PS> mkdir C:\rs\n1, C:\rs\n2, C:\rs\n3
// une fenetre PowerShell par membre :
// PS> mongod --replSet rs0 --port 27018 --dbpath C:\rs\n1
// PS> mongod --replSet rs0 --port 27019 --dbpath C:\rs\n2
// PS> mongod --replSet rs0 --port 27020 --dbpath C:\rs\n3
// PS> mongosh --port 27018
rs.initiate({ _id: "rs0", members: [
  { _id: 0, host: "localhost:27018" },
  { _id: 1, host: "localhost:27019" },
  { _id: 2, host: "localhost:27020" } ] })
rs.status().members.map(m => m.name + " " + m.stateStr)

// restauration de la base dans le replica set
// PS> mongorestore --host "rs0/localhost:27018,localhost:27019,localhost:27020" --gzip --archive=sauvegardes\velocite.gz
// PS> mongosh --port 27019 --eval "db.getMongo().setReadPref('secondary'); db.getSiblingDB('velocite').trajets.countDocuments()"

// insertions pendant la panne : connexion au replica set entier
// PS> mongosh "mongodb://localhost:27018,localhost:27019,localhost:27020/velocite?replicaSet=rs0"
for (var i = 1; i <= 40; i++) {
  try {
    db.trajets.insertOne({ "usager_id": "U00001", "velo": { "id": "V0001", "type": "mecanique" },
      "depart": { "station_id": "ST001", "date": new Date() }, "duree_min": 10, "distance_km": 2,
      "prix": 0, "meteo": "soleil", "test_rs": i })
    print(new Date().toLocaleTimeString() + "  trajet " + i + " insere")
  } catch (e) { print("trajet " + i + " erreur : " + e.message) }
  sleep(1000)
}
// pendant la boucle : Ctrl+C dans la fenetre du primary (27018)

// observation depuis un membre encore en marche
// (rs.status() plante ici : le message d'erreur Windows du membre arrete contient des accents,
//  on utilise donc db.hello())
// PS> mongosh --port 27019
db.hello().primary                                              // localhost:27019 a ete elu
db.getSiblingDB("velocite").trajets.countDocuments({ "test_rs": { $exists: true } })   // 40

// relance de l'ancien primary (meme commande mongod), puis :
// PS> mongosh --port 27018
db.hello().isWritablePrimary          // false : il est revenu en secondary
db.hello().primary
db.getMongo().setReadPref("secondary")
db.getSiblingDB("velocite").trajets.countDocuments({ "test_rs": { $exists: true } })   // 40 : il a rattrape les ecritures

// rangement a la fin : Ctrl+C dans les 3 fenetres mongod, puis suppression de C:\rs

// ---------- 5.4 Sharding : reflexion dans le rapport ----------
// cle proposee : { "usager_id": 1, "depart.date": 1 }
