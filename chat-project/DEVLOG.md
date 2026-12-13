# Journal de Développement (DEVLOG) — Projet Chat

Ce fichier trace l'avancement chronologique selon le WBS, les choix d'architecture et les commandes de validation.

---

## [Étape 0.0] Vérification de l'environnement système (Ubuntu)
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** Aucun (configuration système)
- **Résumé technique :** Audit complet des prérequis minimaux (Node.js v20.20.2, npm 10.8.2, Git 2.34.1, netcat, telnet) et étendus (GCC/G++ 11.4, Make 4.3, Python 3.10.12, SQLite 3.53.4). Installation de Wireshark et ajout de l'utilisateur `oppoy` au groupe `wireshark`.
- **Choix d'architecture / Problèmes résolus :** Activation de la capture de paquets pour les utilisateurs non-root (`wireshark-common`) afin d'analyser l'interface `loopback` (`lo`) sans `sudo` au TD5.
- **Commande de validation :** `newgrp wireshark && groups | grep wireshark`

## [Étape 0.1 - 0.5] Initialisation du dépôt Git, dépendances et documentation
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `.gitignore`, `.env.example`, `.env`, `src/server/package.json`, `src/client/package.json`, `PROTOCOLE.md`, `DEVLOG.md`
- **Résumé technique :** Création de l'arborescence découplée (`shared`, `client`, `server/core`, `server/transport`, `docs`), initialisation des paquets npm avec `debug`, `dotenv`, `yargs` et `chalk@4` (compatible CommonJS), et création des fichiers de spécification et de logs.
- **Choix d'architecture / Problèmes résolus :** Installation de `chalk@4` (au lieu de v5 ESM) pour garder une compatibilité directe `require()` sans configuration complexe dans Node.js.
- **Commande de validation :** `ls -la && ls -la src/server src/client`

## [Étape 1.4 - 1.6] Commandes TD3, Parseur, Service Métier et Interface CLI
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `src/shared/constants.js`, `src/shared/commandParser.js`, `src/server/core/chatService.js`, `src/server/transport/tcpServer.js`, `src/client/index.js`, `PROTOCOLE.md`
- **Résumé technique :** Implémentation des commandes `s;`, `b;`, `ls;`, `q;` et notifications de connexion/déconnexion avec couleurs `chalk`.
- **Choix d'architecture / Problèmes résolus :** Injection d'un callback `sendFn` dans `ChatService` pour découpler la logique métier du socket TCP.
- **Commande de validation :** `DEBUG=chat:* node src/server/index.js` et `node src/client/index.js --name david`

## [Étape 2.1 - 2.4] Groupes, droits de modération et journal des événements (TD4)
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `src/server/core/groupService.js`, `src/shared/constants.js`, `src/shared/commandParser.js`, `src/server/transport/tcpServer.js`, `src/client/index.js`, `PROTOCOLE.md`
- **Résumé technique :** Implémentation complète des groupes en mémoire (`Set` pour membres et bannis, tableaux pour historique et événements), contrôle d'accès du créateur (`kick`, `ban`, `unban`) et commandes de consultation (`groups`, `members`, `messages`, `states`).
- **Choix d'architecture / Problèmes résolus :** Utilisation de `Set` JavaScript pour `members` et `banned` afin d'éviter les doublons et garantir une vérification d'appartenance en temps constant O(1).
- **Commande de validation :** Tester avec 2 clients : `cg;avion`, `j;avion`, `bg;avion;test`, `ban;avion;alice`, `states;avion`.

## [Étape 3A.1 - 3A.5] Authentification SQLite et bcrypt
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `src/server/db/database.js`, `src/server/core/authService.js`, `src/shared/constants.js`, `src/shared/commandParser.js`, `src/server/transport/tcpServer.js`, `src/client/index.js`, `PROTOCOLE.md`
- **Résumé technique :** Création de la base SQLite (`chat.sqlite`) avec table `users(id, username, password_hash)`, hachage des mots de passe via `bcrypt`, ajout de `register;user;pass` et `login;user;pass`, et blocage strict de toute commande tant que le client n'est pas authentifié.
- **Choix d'architecture / Problèmes résolus :** Utilisation de `bcrypt` (10 rounds de sel) et verrouillage dans `tcpServer.js` (`if (!clientName)`) pour empêcher toute usurpation d'identité.
- **Commande de validation :** Lancer `node src/server/index.js`, connecter un client (`node src/client/index.js`), tester `ls;` (refusé), puis `register;david;1234`, `login;david;1234`, `ls;` (accepté).

## [Étape 3B & 3C] Chiffrement hybride ECDH + AES-256-CBC et mode diagnostic Wireshark
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `src/shared/cryptoService.js`, `src/shared/constants.js`, `src/server/transport/tcpServer.js`, `src/client/index.js`, `PROTOCOLE.md`
- **Résumé technique :** Implémentation de `CryptoSession` (ECDH `prime256v1` + dérivation SHA-256 + AES-256-CBC avec IV aléatoire de 16 octets par message). Ajout du drapeau CLI `--no-crypto` pour permettre la capture Wireshark comparative (trafic en clair vs trafic chiffré) sans modifier le code.
- **Choix d'architecture / Problèmes résolus :** Le chiffrement opère de manière transparente dans la couche transport (`sendPacket` / `sendFn`), gardant la couche métier (`chatService`, `groupService`, `authService`) 100% agnostique de la cryptographie.
- **Commande de validation :** 
  1. Trafic clair (Étape 3B) : `node src/client/index.js --no-crypto` (filtre Wireshark `tcp.port == 3000` -> mots de passe visibles).
  2. Trafic chiffré (Étape 3C) : `node src/client/index.js` (filtre Wireshark `tcp.port == 3000` -> trames `{"type":"encrypted","iv":...,"data":...}`).

## [Correctif 3A.1] Recompilation native de `sqlite3` pour Ubuntu 22.04 (GLIBC 2.35)
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `src/server/node_modules/sqlite3/build/Release/node_sqlite3.node`
- **Résumé technique :** Recompilation locale du module natif `sqlite3` via `node-gyp` (`npm rebuild sqlite3 --build-from-source`) pour résoudre l'erreur `version GLIBC_2.38 not found` causée par le binaire précompilé.
- **Choix d'architecture / Problèmes résolus :** Compilation directe avec `gcc 11.4` présent sur Ubuntu 22.04 au lieu du binaire précompilé par `prebuild-install`.
- **Commande de validation :** `DEBUG=chat:* node src/server/index.js`

## [Étape 4.1 - 4.6] Persistance SQLite (8 tables), Groupes Privés, Invitations et Sessions (TD6 Partie I)
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `src/server/db/database.js`, `src/server/core/authService.js`, `src/server/core/chatService.js`, `src/server/core/groupService.js`, `src/shared/constants.js`, `src/shared/commandParser.js`, `src/server/transport/tcpServer.js`, `src/client/index.js`, `PROTOCOLE.md`
- **Résumé technique :** Migration complète de la mémoire volatile (Map/Set) vers SQLite avec 8 tables normalisées (`users`, `groups`, `group_members`, `group_bans`, `group_invitations`, `messages`, `group_events`, `sessions`). Ajout des groupes privés masqués dans `groups;` sans invitation, workflow d'acceptation/refus d'invitations, historique des messages privés hors-ligne et export JSON des sessions.
- **Choix d'architecture / Problèmes résolus :** Encapsulation des callbacks `sqlite3` dans un wrapper `dbAsync` basé sur des `Promise` pour écrire un code métier `async/await` propre et sans imbrication.
- **Commande de validation :** Créer un groupe privé `cg;secret;private`, inviter `alice`, redémarrer le serveur et vérifier avec `groups;` et `messages;secret` que les données persistent.

## [Étape 5.1 - 5.5] Transport WebSocket (Socket.IO) et Client CLI WebSocket (TD6 Partie II)
- **Date :** 2026-12-12
- **Fichiers créés / modifiés :** `src/server/transport/wsServer.js`, `src/server/index.js`, `src/client/wsClient.js`, `.env`, `PROTOCOLE.md`
- **Résumé technique :** Déploiement du serveur Socket.IO sur le port 3001 en parallèle du serveur TCP (port 3000) et création du client CLI `wsClient.js` utilisant `socket.io-client`.
- **Choix d'architecture / Problèmes résolus :** Coexistence simultanée de TCP et WebSocket sur la même instance `chatService` et la même base SQLite : un client terminal TCP peut dialoguer en temps réel avec un client WebSocket ou navigateur Web.
- **Commande de validation :** Lancer `DEBUG=chat:* node src/server/index.js`, puis `node src/client/wsClient.js` dans un terminal et `node src/client/index.js` dans un autre.
