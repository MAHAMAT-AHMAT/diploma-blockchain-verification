// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {MerkleProof} from "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

/// @title DiploChain Mundiapolis - registre des diplômes
/// @notice Le contrat garde l'empreinte SHA-256 du PDF d'un diplôme, jamais le diplôme.
///         Aucune donnée personnelle n'est stockée (loi 09-08) : seulement des empreintes,
///         des racines de Merkle, des dates et un libellé de promotion.
/// @dev Feuilles de Merkle au format "standard tree" d'OpenZeppelin (type bytes32) :
///      feuille = keccak256(bytes.concat(keccak256(abi.encode(empreinte)))).
contract DiplomeRegistry is Ownable {
    enum Statut {
        Inconnu,
        Authentique,
        Revoque
    }

    struct Promotion {
        bytes32 racineMerkle;
        string libelle; // ex. "Ingénierie Informatique 2026" : aucun nom de personne
        uint64 dateEmission;
        uint64 dateRevocation; // 0 si la promotion n'est pas révoquée
    }

    /// @notice Nom de l'établissement, fixé au déploiement (affiché sur la page Confiance).
    string public nomEtablissement;

    /// @notice Promotions émises, numérotées à partir de 1 (0 = aucune promotion).
    mapping(uint256 => Promotion) private _promotions;
    uint256 public nombrePromotions;

    /// @notice Racines déjà utilisées, pour refuser une double émission de lot.
    mapping(bytes32 => bool) public racineUtilisee;

    /// @notice Diplômes émis à l'unité : empreinte => date d'émission (0 = non émis).
    mapping(bytes32 => uint64) public dateEmissionIndividuelle;

    /// @notice Diplômes révoqués : empreinte => date de révocation (0 = non révoqué).
    mapping(bytes32 => uint64) public dateRevocation;

    event PromotionEmise(uint256 indexed idPromotion, bytes32 indexed racineMerkle, string libelle);
    event PromotionRevoquee(uint256 indexed idPromotion);
    event DiplomeEmis(bytes32 indexed empreinte);
    event DiplomeRevoque(bytes32 indexed empreinte);

    error ValeurNulle();
    error LibelleVide();
    error DejaEmis(bytes32 valeur);
    error DejaRevoque(bytes32 empreinte);
    error DiplomeInconnu(bytes32 empreinte);
    error PromotionInexistante(uint256 idPromotion);
    error PromotionDejaRevoquee(uint256 idPromotion);

    constructor(string memory nomEtablissement_, address universite) Ownable(universite) {
        if (bytes(nomEtablissement_).length == 0) revert LibelleVide();
        nomEtablissement = nomEtablissement_;
    }

    // ------------------------------------------------------------------
    // Écriture : réservée à l'université (propriétaire du contrat)
    // ------------------------------------------------------------------

    /// @notice Inscrit la racine de Merkle d'une promotion entière en une transaction.
    function emettrePromotion(bytes32 racine, string calldata libelle)
        external
        onlyOwner
        returns (uint256 idPromotion)
    {
        if (racine == bytes32(0)) revert ValeurNulle();
        if (bytes(libelle).length == 0) revert LibelleVide();
        if (racineUtilisee[racine]) revert DejaEmis(racine);

        racineUtilisee[racine] = true;
        idPromotion = ++nombrePromotions;
        _promotions[idPromotion] = Promotion({
            racineMerkle: racine,
            libelle: libelle,
            dateEmission: uint64(block.timestamp),
            dateRevocation: 0
        });
        emit PromotionEmise(idPromotion, racine, libelle);
    }

    /// @notice Inscrit un diplôme seul (rattrapage, cas isolé).
    function emettreDiplome(bytes32 empreinte) external onlyOwner {
        if (empreinte == bytes32(0)) revert ValeurNulle();
        if (dateEmissionIndividuelle[empreinte] != 0) revert DejaEmis(empreinte);
        if (dateRevocation[empreinte] != 0) revert DejaRevoque(empreinte);

        dateEmissionIndividuelle[empreinte] = uint64(block.timestamp);
        emit DiplomeEmis(empreinte);
    }

    /// @notice Révoque un diplôme. Pour un diplôme émis dans une promotion, la preuve de
    ///         Merkle est exigée afin de refuser la révocation d'une empreinte inconnue.
    /// @param idPromotion 0 pour un diplôme émis à l'unité.
    function revoquerDiplome(bytes32 empreinte, uint256 idPromotion, bytes32[] calldata preuve)
        external
        onlyOwner
    {
        if (empreinte == bytes32(0)) revert ValeurNulle();
        if (dateRevocation[empreinte] != 0) revert DejaRevoque(empreinte);
        if (!_estEmis(empreinte, idPromotion, preuve)) revert DiplomeInconnu(empreinte);

        dateRevocation[empreinte] = uint64(block.timestamp);
        emit DiplomeRevoque(empreinte);
    }

    /// @notice Révoque une promotion entière (erreur de lot).
    function revoquerPromotion(uint256 idPromotion) external onlyOwner {
        Promotion storage p = _promotionExistante(idPromotion);
        if (p.dateRevocation != 0) revert PromotionDejaRevoquee(idPromotion);
        p.dateRevocation = uint64(block.timestamp);
        emit PromotionRevoquee(idPromotion);
    }

    // ------------------------------------------------------------------
    // Lecture : gratuite, sans portefeuille
    // ------------------------------------------------------------------

    /// @notice Verdict pour une empreinte.
    /// @param idPromotion 0 si le diplôme a été émis à l'unité (la preuve est alors ignorée).
    function verifier(bytes32 empreinte, uint256 idPromotion, bytes32[] calldata preuve)
        external
        view
        returns (Statut)
    {
        if (empreinte == bytes32(0)) return Statut.Inconnu;
        if (dateRevocation[empreinte] != 0) return Statut.Revoque;
        if (dateEmissionIndividuelle[empreinte] != 0) return Statut.Authentique;
        if (_dansPromotion(empreinte, idPromotion, preuve)) {
            return _promotions[idPromotion].dateRevocation != 0 ? Statut.Revoque : Statut.Authentique;
        }
        return Statut.Inconnu;
    }

    function promotion(uint256 idPromotion) external view returns (Promotion memory) {
        return _promotionExistante(idPromotion);
    }

    /// @notice Feuille de Merkle correspondant à une empreinte (aide pour l'interface et les tests).
    function feuille(bytes32 empreinte) public pure returns (bytes32) {
        return keccak256(bytes.concat(keccak256(abi.encode(empreinte))));
    }

    // ------------------------------------------------------------------
    // Interne
    // ------------------------------------------------------------------

    function _estEmis(bytes32 empreinte, uint256 idPromotion, bytes32[] calldata preuve)
        private
        view
        returns (bool)
    {
        return dateEmissionIndividuelle[empreinte] != 0 || _dansPromotion(empreinte, idPromotion, preuve);
    }

    function _dansPromotion(bytes32 empreinte, uint256 idPromotion, bytes32[] calldata preuve)
        private
        view
        returns (bool)
    {
        if (idPromotion == 0 || idPromotion > nombrePromotions) return false;
        return MerkleProof.verifyCalldata(preuve, _promotions[idPromotion].racineMerkle, feuille(empreinte));
    }

    function _promotionExistante(uint256 idPromotion) private view returns (Promotion storage p) {
        if (idPromotion == 0 || idPromotion > nombrePromotions) revert PromotionInexistante(idPromotion);
        p = _promotions[idPromotion];
    }
}
