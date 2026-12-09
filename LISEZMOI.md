# Relais de la feuille de dessin partagée

Petit serveur à héberger. Il fait deux choses :

1. il sert la page que le second téléphone ouvre avec le lien (`public/`) ;
2. il fait suivre les messages entre les téléphones qui ont le même lien.

Les messages sont chiffrés par les téléphones avec une clé qui reste dans le lien, après le `#`. Le relais ne reçoit jamais cette clé : il ne peut pas lire les traits. Il ne garde rien sur le disque, ne tient aucun journal des salons ni des adresses, et oublie un salon dès que les téléphones le quittent.

## Le lancer

```
npm install
PORT=8787 node serveur.mjs
```

`GET /sante` répond `ok` : c’est l’adresse à donner à l’hébergeur pour surveiller le service.

L’hébergeur doit fournir une adresse en `https://` qui accepte aussi les connexions WebSocket (`wss://`) sur `/ws`. Un seul exemplaire du relais à la fois : les salons sont en mémoire.

## Après l’hébergement

Dans `src/config.ts` de l’appli :

- `RELAIS` : l’adresse du relais, sans barre à la fin ;
- `HEBERGEUR_RELAIS` : le nom et l’adresse de l’hébergeur, pour les mentions légales.

L’hébergeur voit forcément l’adresse IP des téléphones connectés : vérifier ce qu’il en garde, et l’écrire tel quel dans la politique de confidentialité si besoin.

## Garde-fous

- 4 connexions au plus par salon, 5 000 salons au plus ;
- messages de 24 Ko au plus, débit limité par connexion ;
- un téléphone muet depuis une minute est décroché.

## Modifier la page

Les sources sont dans `page/`. La page utilise le même code de liaison que l’appli (`src/lib/liaison.ts`, `src/lib/salon.ts`). Après un changement, depuis la racine du projet :

```
node relais/construire.mjs
node tests/essai-a-deux.mjs
```
