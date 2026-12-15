#!/bin/bash
# Lance l'interface connectée à Sepolia.
# Par défaut, réutilise le contrat déjà déployé (frontend/src/config/contrat.json)
# et ne dépense aucun ETH. Déploie un nouveau contrat seulement avec --redeployer,
# ou si aucun contrat Sepolia n'est encore enregistré.
# Prérequis : fichier .env à la racine avec SEPOLIA_RPC_URL et SEPOLIA_PRIVATE_KEY.
# Ce script n'affiche jamais la clé privée.

set -e
cd "$(dirname "$0")"

REDEPLOYER=0
for arg in "$@"; do
  case "$arg" in
    --redeployer) REDEPLOYER=1 ;;
    *) echo "Option inconnue : $arg (seule option valide : --redeployer)"; exit 1 ;;
  esac
done

if [ ! -f .env ]; then
  echo "Fichier .env introuvable. Crée-le à la racine du projet avec :"
  echo "  SEPOLIA_RPC_URL=https://..."
  echo "  SEPOLIA_PRIVATE_KEY=0x..."
  exit 1
fi

set -a
source .env
set +a

if [ -z "$SEPOLIA_RPC_URL" ] || [ -z "$SEPOLIA_PRIVATE_KEY" ]; then
  echo "SEPOLIA_RPC_URL ou SEPOLIA_PRIVATE_KEY est vide dans .env."
  exit 1
fi

CONTRAT_SEPOLIA=$(node -e '
const c = require("./frontend/src/config/contrat.json");
process.stdout.write(c.chainId === 11155111 && c.reseau === "sepolia" && c.adresse ? c.adresse : "");
')

if [ "$REDEPLOYER" = "1" ] || [ -z "$CONTRAT_SEPOLIA" ]; then
  echo "== 1. Déploiement sur Sepolia (nouveau contrat, ETH de test dépensés) =="
  npx hardhat run scripts/deploy.js --network sepolia
  ADRESSE=$(node -e 'console.log(require("./frontend/src/config/contrat.json").adresse)')
else
  echo "== 1. Réutilisation du contrat Sepolia existant (aucun déploiement) =="
  ADRESSE="$CONTRAT_SEPOLIA"
fi

echo ""
echo "Contrat Sepolia : $ADRESSE"
echo "Vérifiable sur https://sepolia.etherscan.io/address/$ADRESSE"
echo ""

echo "== 2. Lancement de l'interface sur Sepolia (chainId 11155111) =="
echo "Dans MetaMask, choisis le réseau Sepolia et le compte qui a déployé le contrat."
cd frontend
VITE_RPC_URL="$SEPOLIA_RPC_URL" VITE_CHAIN_ID=11155111 npm run dev
