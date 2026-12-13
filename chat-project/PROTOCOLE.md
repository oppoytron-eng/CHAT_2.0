# Spécification du Protocole — Projet Chat (TD3 → TD6)

## 1. Transport et Encodage
- **Transport initial :** TCP (`net.Socket`)
- **Format des données :** JSON UTF-8
- **Délimiteur de trame :** `\n` (saut de ligne obligatoire à la fin de chaque JSON pour éviter le collage TCP)

## 2. Catalogue des Messages

### 2.1 Connexion (TD3)
* **Requête (`client-hello`) :**
  ```json
  { "type": "client-hello", "sender": "david" }
  ```
* **Réponse (`server-hello`) :**
  ```json
  { "type": "server-hello", "status": "ok", "message": "Bienvenue david" }
  ```

### 2.2 Commandes TD3 (Messages privés, Broadcast, Liste, Déconnexion)
* **Message privé (`send`)** — Syntaxe CLI : `s;dest;msg`
  ```json
  { "type": "send", "sender": "david", "to": "alice", "message": "Salut !" }
  ```
* **Diffusion globale (`broadcast`)** — Syntaxe CLI : `b;msg`
  ```json
  { "type": "broadcast", "sender": "david", "message": "Bonjour à tous" }
  ```
* **Liste des utilisateurs (`list` / `list-response`)** — Syntaxe CLI : `ls;`
  ```json
  { "type": "list", "sender": "david" }
  { "type": "list-response", "users": ["david", "alice"] }
  ```
* **Quitter (`quit`)** — Syntaxe CLI : `q;`
  ```json
  { "type": "quit", "sender": "david" }
  ```
* **Notifications serveur** : `server-notify-join` et `server-notify-leave` (`{ "type": "...", "user": "alice", "message": "..." }`)
* **Erreur (`error`)** : `{ "type": "error", "message": "Description de l'erreur" }`

### 2.2 Commandes TD3 (Messages privés, Broadcast, Liste, Déconnexion)
- **Message privé (`send`)** — Syntaxe CLI : `s;dest;msg` -> `{"type":"send","sender":"david","to":"alice","message":"Salut !"}`
- **Diffusion globale (`broadcast`)** — Syntaxe CLI : `b;msg` -> `{"type":"broadcast","sender":"david","message":"Bonjour"}`
- **Liste (`list` / `list-response`)** — Syntaxe CLI : `ls;` -> `{"type":"list-response","users":["david","alice"]}`
- **Quitter (`quit`)** — Syntaxe CLI : `q;` -> `{"type":"quit","sender":"david"}`
- **Notifications** : `server-notify-join` et `server-notify-leave`

### 2.3 Commandes Groupes (TD4)
- **Créer (`cg`)** : `cg;grp` -> `{"type":"cg","sender":"david","group":"grp"}`
- **Rejoindre (`j`)** : `j;grp` -> `{"type":"j","sender":"alice","group":"grp"}`
- **Lister groupes (`groups` / `groups-response`)** : `groups;`
- **Membres (`members` / `members-response`)** : `members;grp`
- **Message groupe (`bg`)** : `bg;grp;msg`
- **Historique (`messages` / `messages-response`)** : `messages;grp`
- **Quitter (`leave`)** : `leave;grp`
- **Inviter (`invite`)** : `invite;grp;user`
- **Modération (`kick`, `ban`, `unban`)** : `kick;grp;user` | `ban;grp;user` | `unban;grp;user` (réservé au créateur)
- **Journal (`states` / `states-response`)** : `states;grp`

### 2.4 Authentification (TD5 - Étape 3A)
- **Inscription (`register`)** : `register;user;pass` -> `{"type":"register","username":"david","password":"secret"}`
- **Connexion (`login`)** : `login;user;pass` -> `{"type":"login","username":"david","password":"secret"}`
- **Confirmation (`auth-ok`)** : `{"type":"auth-ok","action":"login","username":"david","message":"Bienvenue david !"}`

### 2.5 Sécurité & Chiffrement (TD5 - Étape 3C)
- **Échange de clés (`key-exchange`)** : `{"type":"key-exchange","publicKey":"<hex_ecdh_prime256v1>"}`
- **Enveloppe chiffrée (`encrypted`)** : `{"type":"encrypted","iv":"<16_bytes_hex>","data":"<aes_256_cbc_hex>"}`

### 2.6 Commandes Avancées & Persistance SQLite (TD6 - Partie I)
- **Créer groupe privé (`cg`)** : `cg;grp;private` -> `{"type":"cg","sender":"david","group":"grp","visibility":"private"}`
- **Invitations (`invitations`, `accept`, `decline`)** : `invitations;` | `accept;grp` | `decline;grp`
- **Historique MP (`history`)** : `history;user` -> `{"type":"history-response","withUser":"alice","messages":[...]}`
- **Sessions (`session-save`, `session-delete`, `session-download`)** : `session-save;nom` | `session-delete;nom` | `session-download;nom`

### 2.7 Transport WebSocket / Socket.IO (TD6 - Partie II)
- **URL de connexion** : `http://127.0.0.1:3001` (`WS_PORT=3001`)
- **Événement montant (Client -> Serveur)** : `chat-command` avec payload JSON identique au protocole TCP (`{"type":"login","username":"david","password":"..."}`).
- **Événement descendant (Serveur -> Client)** : `chat-event` avec payload JSON identique aux réponses TCP (`{"type":"auth-ok",...}`).
