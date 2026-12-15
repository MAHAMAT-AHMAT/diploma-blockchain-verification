# DiploChain Mundiapolis

Projet 3 E-diplôme (module Blockchain). Le contrat garde l'empreinte SHA-256 du PDF d'un diplôme, jamais le diplôme.

## Installation (dans ce dossier, rien de global)

    npm install

## Tests

    npx hardhat test

## Ganache

Lancer Ganache sur http://127.0.0.1:7545 (chainId 1337). Le contrat est compilé pour l'EVM "shanghai".
Le déploiement (`scripts/deploy.js`) arrive à l'étape 3.

## Configuration

- `hardhat.config.js` : `DOMAINE_OFFICIEL` (par défaut `mundiapolis.ma`, hypothèse à confirmer) et `GANACHE_URL` peuvent être changés par variable d'environnement.
