# Transcription Discord

Bot qui rejoint un salon vocal Discord, transcrit les interventions avec leur
auteur **sur votre ordinateur** (Whisper, sans service externe) et produit un
fichier texte par session, envoyé dans le salon textuel à la fin. En option,
il illustre les parties de jeu de rôle avec des images générées localement.

Il propose aussi une [économie et des mini-jeux](#économie-et-mini-jeux) repris
du bot « La Direction » : monnaie virtuelle, gains quotidiens, duels, jeux de
hasard, classement, quêtes du jour et profils.

## Installation

Il faut Node.js 22.12 ou plus récent et un bot Discord. Aucune clé d'API n'est
nécessaire.

1. Dans le [portail Discord](https://discord.com/developers/applications),
   créez une application. Dans son onglet **Bot**, cliquez sur
   **Réinitialiser le token** et copiez le token, puis activez l'intention
   privilégiée **Message Content Intent** et enregistrez.
2. Dans l'onglet **OAuth2**, cochez `bot` et `applications.commands` dans le
   générateur d'URL, puis les permissions **Voir les salons**,
   **Envoyer des messages**, **Intégrer des liens** (résultats de dés, profils,
   classements…), **Joindre des fichiers**, **Voir les anciens messages**
   (indispensable pour répondre aux commandes) et **Se connecter**. Ouvrez l'URL
   générée pour inviter le bot sur le serveur. L'URL équivalente est
   `https://discord.com/oauth2/authorize?client_id=VOTRE_ID&permissions=1166336&scope=bot+applications.commands`.
   Si le bot est déjà sur le serveur, rouvrez simplement cette URL : elle
   ajoute les commandes slash sans retirer le bot.
3. Installez les dépendances avec `npm ci`.
4. Configurez le token et démarrez le bot :

   ```powershell
   # PowerShell (Windows)
   $env:DISCORD_TOKEN = "votre-token-discord"
   npm start
   ```

   ```sh
   # Linux / macOS
   export DISCORD_TOKEN="votre-token-discord"
   npm start
   ```

   Vous pouvez aussi placer `DISCORD_TOKEN=votre-token-discord` (et les autres
   variables ci-dessous) dans un fichier `.env` à la racine du projet.

Ne partagez pas ce token et ne l'ajoutez pas au dépôt.

Au premier démarrage, le modèle Whisper (`onnx-community/whisper-large-v3-turbo`,
environ 1,6 Go) est téléchargé depuis Hugging Face dans le dossier `models/` ;
les démarrages suivants fonctionnent hors ligne. Le bot se connecte à Discord
sans attendre le modèle et enregistre ses commandes slash (« 40 commandes slash
enregistrées. ») : l'économie et les dés fonctionnent tout de suite, et la
transcription dès que le bot affiche « Modèle de transcription prêt. » (avant,
`/transcription rejoindre` demande de patienter). Discord peut mettre
quelques minutes à les afficher la première fois ; pour tester, définissez
`COMMANDS_GUILD_ID` avec l'identifiant de votre serveur : les commandes y sont
alors disponibles immédiatement.

### Configuration

Ces variables d'environnement sont facultatives :

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `WHISPER_DEVICE` | `dml` sous Windows, `cpu` ailleurs | `dml` utilise la carte graphique (DirectML), `cpu` le processeur. |
| `WHISPER_MODEL` | `onnx-community/whisper-large-v3-turbo` | Modèle Whisper ONNX de Hugging Face. Sur processeur, `onnx-community/whisper-small` est bien plus rapide. |
| `WHISPER_LANGUAGE` | `french` | Langue parlée (`english`, `german`…). |
| `TRANSCRIPTS_DIR` | `transcripts` | Dossier des fichiers de transcription, relatif au projet. |
| `AUTO_LEAVE_MINUTES` | `5` | Arrêt automatique de la transcription après ce nombre de minutes sans personne dans le salon vocal ; `0` le désactive. |
| `SESSION_SUMMARY` | `on` | `off` désactive le [résumé publié à la fin de chaque séance](#résumé-récapitulatif-et-recherche). |
| `COMMANDS_GUILD_ID` | aucun | Identifiant d'un serveur : les commandes slash n'y sont enregistrées que là, mais immédiatement (pratique pour tester). |

Si le démarrage échoue avec `dml` (pas de carte graphique compatible),
utilisez `WHISPER_DEVICE=cpu` avec le modèle `onnx-community/whisper-small`.

## Utilisation

Rejoignez un salon vocal, puis utilisez `/transcription rejoindre` (ou envoyez
`!transcription rejoindre`) dans le salon textuel où le fichier doit être
envoyé. Utilisez `/transcription quitter` (ou `!transcription quitter`) depuis
ce même salon vocal pour arrêter. Une seule transcription peut être active par
serveur.

Les interventions sont découpées après une seconde de silence ou au bout de
60 secondes. Le fichier, nommé d'après la date et le salon vocal (par exemple
`transcripts/2026-11-21_15-02-10_Général.txt`), est complété au fil de la
session. À l'arrêt, le bot termine les transcriptions en attente, trie les
interventions par heure de début, regroupe les phrases d'un même participant
séparées par une courte pause (environ 3 secondes) puis envoie le fichier dans
le salon textuel :

```text
Transcription du salon vocal « Général » (Mon serveur)
Début : 21/11/2026 15:02:10

[15:02:12] Alice : Bonjour à tous, merci d'être présents.
[15:02:19] Bob : Bonjour !

Fin : 21/11/2026 16:00:00
```

La reconnaissance vocale peut comporter des erreurs. Le bot retire les phrases
que Whisper invente sur les bruits et les silences (« Sous-titrage ST' 501 »,
« Merci d'avoir regardé »…) et les boucles de répétition. Avec un
[fichier de campagne](#illustrations-de-jeu-de-rôle-optionnel), il corrige aussi
les noms propres et indique le personnage de chaque joueur :
`[21:02:12] Léa (Aria) : On entre à Valombre.`

La transcription résiste aux incidents :

- **Coupure ou déplacement** : si le bot est déplacé dans un autre salon vocal
  ou si la connexion se coupe quelques secondes, la transcription continue. Si
  le bot est déconnecté du salon, elle s'arrête et le fichier est envoyé.
- **Salon vide** : sans personne dans le salon vocal pendant
  `AUTO_LEAVE_MINUTES` minutes (5 par défaut), le bot arrête la transcription et
  envoie le fichier.
- **Arrêt du bot** : Ctrl+C (ou l'arrêt du service) termine les transcriptions
  en cours et envoie leur fichier et leurs statistiques de dés avant de quitter,
  en 30 secondes au plus ; un second Ctrl+C force l'arrêt immédiat. La fermeture
  de la fenêtre de console ne laisse que quelques secondes à Windows.
- **Arrêt brutal** (plantage, processus tué, coupure de courant) : au démarrage
  suivant, le bot termine le fichier de chaque séance interrompue et l'envoie
  dans son salon textuel, tel qu'il a été écrit au fil de la séance (sans tri,
  regroupement ni statistiques de dés).

## Résumé, récapitulatif et recherche

À la fin d'une séance d'au moins quelques minutes de paroles, le modèle de
langage local (le même que pour les [illustrations](#illustrations-de-jeu-de-rôle-optionnel) :
LM Studio doit être lancé) publie un résumé après le fichier : le récit de la
séance, les moments clés, les personnages rencontrés, les lieux, le butin et
les pistes pour la suite. Il ignore le hors-jeu et s'appuie sur le fichier de
campagne. La séance est résumée par blocs d'environ 5 minutes de paroles : sur
processeur, comptez 30 à 60 secondes par bloc, soit plusieurs minutes pour une
longue séance ; le message « Résumé de la séance en préparation… » indique la
progression. `SESSION_SUMMARY=off` désactive ce résumé.

| Commande | Effet |
| --- | --- |
| `/transcription recap` | « Précédemment… » : le résumé de la dernière séance terminée, à lire au début de la suivante. S'il n'a pas encore été fait (LM Studio arrêté, bot arrêté en fin de séance), il est généré à ce moment-là. |
| `/transcription chercher texte` | Cherche un mot ou une expression (au moins 3 caractères, sans tenir compte des majuscules ni des accents) dans les séances du serveur, de la plus récente à la plus ancienne : 10 passages au plus, avec leur date et leur heure. |

Les deux commandes existent aussi en `!transcription recap` et
`!transcription chercher <texte>`. Elles ne connaissent que les séances
transcrites depuis la version du bot qui les a introduites : les fichiers plus
anciens ne sont rattachés à aucun serveur.

## Lancer les dés

Envoyez `!roll` (ou `!r`) suivi d'une notation de dés dans n'importe quel salon
textuel du serveur, avec ou sans transcription en cours. La commande slash
`/roll notation:2d12+2` fait la même chose :

| Commande | Effet |
| --- | --- |
| `!roll` | 1d20 |
| `!roll 2d12+2` | deux d12, plus 2 |
| `!roll 1d20+5 attaque` | le texte après la notation devient le motif du jet |
| `!roll 1d20+1d4-1` | plusieurs dés et nombres, additionnés ou soustraits |
| `!roll 2d20kh1` / `!roll 2d20kl1` | avantage / désavantage : garde le plus haut (`kh`) ou le plus bas (`kl`) |
| `!roll 4d6kh3` | garde les 3 meilleurs dés sur 4 |
| `!roll d%` | 1d100 |

Une notation accepte jusqu'à 100 dés de 2 à 1000 faces. Le bot répond par un
encadré dont la couleur et la phrase suivent le résultat : or pour un 20 naturel
ou le score maximal, vert, bleu, orange puis rouge selon la qualité du jet, et
rouge foncé pour un 1 naturel ou le score minimal. Les 20 et 1 naturels sont
reconnus quand le jet garde un seul d20 (`1d20+5`, `2d20kh1`…).

Pendant une transcription, chaque jet est aussi noté dans le fichier (le modèle
qui choisit les illustrations ne voit pas ces lignes) :

```text
[21:05:12] Dés : Alice lance 2d12+2 → [7, 11] + 2 = 20 (attaque)
```

À la fin de la séance, après le fichier de transcription, le bot publie les
statistiques de chaque joueur (nombre de jets, 20 et 1 naturels, meilleur jet)
et un graphique de leur chance moyenne. La chance d'un jet est sa position entre
le minimum et le maximum possibles : 50 % correspond au résultat moyen attendu.
Le graphique est aussi enregistré dans `transcripts/`, par exemple
`transcripts/2026-11-21_15-02-10_Général_des.png`. Ce bilan de fin de séance
ne compte que les jets faits pendant la transcription.

### Statistiques de dés

Chaque jet du serveur, en séance ou non, est enregistré dans la base du bot.
Les statistiques sont consultables à tout moment :

| Commande | Effet |
| --- | --- |
| `/des stats [membre] [periode]` | Fiche d'un membre : nombre de jets (dont en séance), chance moyenne et rang, répartition des paliers, 20 et 1 naturels comparés aux 5 % attendus, moyenne du d20 (10,5 attendu), meilleur et pire jet, notation favorite. |
| `/des classement [periode]` | Classement de chance du serveur, avec le même graphique qu'en fin de séance ; il faut au moins 10 jets pour être classé. |
| `/des historique [membre]` | Les 10 derniers jets d'un membre (🎙️ : jet fait pendant une transcription). |

`/profil` affiche aussi un résumé des dés et des titres : **Béni des dés** et
**Maudit des dés** (meilleure et pire chance moyenne parmi les membres d'au moins
10 jets), **Roi du critique** (le plus de 20 naturels), **Abonné au 1** (le plus
de 1 naturels) et **Lanceur compulsif** (le plus de jets, 10 au minimum).

## Illustrations de jeu de rôle (optionnel)

Pendant une partie, un modèle de langage local relit la transcription récente,
repère les moments forts de la fiction (nouveau lieu, créature, action
spectaculaire) en ignorant le hors-jeu, puis rédige la description d'une image
générée par Stable Diffusion. L'image est publiée dans le salon textuel avec sa
légende, enregistrée dans `transcripts/` à côté de la transcription, et
mentionnée dans celle-ci :

```text
[21:02:58] Illustration : Une liche couronnée surgit d'un sarcophage. (2026-11-21_21-00-00_Général_21-02-58.png)
```

Le bot vérifie au plus une fois par minute s'il faut illustrer, avec au moins
`AUTO_IMAGE_MINUTES` minutes entre deux images automatiques. Depuis le salon
vocal, `/transcription image` (ou `!transcription image`) illustre aussitôt la
scène en cours ; ajoutez une indication pour orienter l'image, par exemple
`/transcription image indication:Borin face au dragon`.

Deux serveurs locaux sont nécessaires ; sans eux, la transcription fonctionne
normalement et le bot signale au démarrage que les illustrations sont
indisponibles.

1. **[LM Studio](https://lmstudio.ai/)** : téléchargez une fois le modèle avec
   `lms get google/gemma-4-e4b`. Au démarrage, le bot lance lui-même le
   serveur LM Studio et charge le modèle s'il ne l'est pas déjà. Par défaut, il
   le charge sur le processeur (`LLM_GPU=off`) : avec une carte graphique de
   12 Go, Whisper et Stable Diffusion ont besoin de sa mémoire, sinon la
   génération d'image se bloque.
2. **[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp/releases)** :
   pour une carte NVIDIA, extrayez dans un même dossier l'archive
   `sd-…-bin-win-cuda12-x64.zip` et `cudart-sd-bin-win-cu12-x64.zip`.
   Téléchargez un modèle SDXL (par exemple `sd_xl_base_1.0.safetensors`) et le
   VAE [`sdxl_vae.safetensors`](https://huggingface.co/madebyollin/sdxl-vae-fp16-fix)
   recommandé par stable-diffusion.cpp pour SDXL. Créez à côté de `start-server.bat`
   un fichier `start-server.local.bat` en adaptant les chemins :

   ```bat
   @echo off
   set "MODEL_DIR=%~dp0models"
   set "COMMANDLINE_ARGS=-m C:\chemin\sd_xl_base_1.0.safetensors --vae C:\chemin\sdxl_vae.safetensors --listen-port 7860 --offload-to-cpu --type q8_0 --vae-tiling --sampling-method dpm++2m --scheduler karras --steps 25 --cfg-scale 6.5 -W 1216 -H 832"
   ```

   `--offload-to-cpu`, `--type q8_0` et `--vae-tiling` limitent la mémoire
   graphique utilisée (environ 3,6 Go pendant la génération). Indiquez ensuite
   le chemin de `start-server.bat` dans `SD_SERVER` (par exemple
   `SD_SERVER=D:\stable-diffusion.cpp\start-server.bat` dans `.env`) : le bot
   démarre alors le serveur en arrière-plan et l'arrête quand il s'éteint
   (Ctrl+C, fermeture de la fenêtre ou erreur). Sans cette variable, lancez
   `start-server.bat` vous-même. Avec une RTX 3060, il faut
   environ 30 secondes au modèle de langage pour décider et décrire la scène,
   puis environ 40 secondes pour l'image ; la première image après le
   démarrage est plus longue, le temps de charger SDXL.

Pour des images cohérentes, copiez `examples/campagne.exemple.txt` à la racine du projet sous le nom `campagne.txt` et
décrivez l'univers, les personnages des joueurs (associés à leur pseudo
Discord) et les lieux importants. Le fichier est relu dès qu'il change ; il sert
aussi aux [résumés de séance](#résumé-récapitulatif-et-recherche) et à la
transcription :

- Dans la section « Personnages des joueurs », une ligne
  `- Léa : Aria, elfe rôdeuse…` (pseudo Discord, deux-points, nom du personnage
  avant la première virgule) fait apparaître `Léa (Aria)` dans la transcription.
  Le pseudo est comparé au nom affiché sur le serveur, au nom d'utilisateur et au
  nom global, sans tenir compte des majuscules ni des accents.
- La section facultative « Glossaire » corrige les noms propres mal reconnus.
  Chaque ligne donne l'orthographe correcte, puis les variantes entendues,
  séparées par des virgules : `- Valombre : Val ombre, Vallombre`. Seuls les mots
  entiers sont remplacés, sans tenir compte des majuscules : `val ombre` et
  `valombre` deviennent `Valombre`. Une ligne sans variante (`- Borin`) rétablit
  seulement les majuscules. Le glossaire n'est pas transmis au modèle de langage.

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `AUTO_IMAGE_MINUTES` | `5` | Délai minimal entre deux images automatiques ; `0` les désactive. |
| `LLM_URL` | `http://127.0.0.1:1234/v1` | API compatible OpenAI de LM Studio. |
| `LLM_MODEL` | `google/gemma-4-e4b` | Modèle LM Studio qui choisit et décrit les scènes. |
| `LLM_GPU` | `off` | Part du modèle chargée sur la carte graphique au démarrage : `off`, `max` ou une fraction comme `0.5`. |
| `SD_URL` | `http://127.0.0.1:7860` | Serveur d'images compatible avec l'API `/sdapi/v1/txt2img`. |
| `SD_SERVER` | aucun | Script de lancement du serveur d'images, démarré et arrêté avec le bot s'il ne répond pas déjà. |
| `IMAGE_STYLE` | `fantasy illustration, digital painting, dramatic lighting, highly detailed` | Style ajouté à chaque description d'image. |
| `CAMPAIGN_FILE` | `campagne.txt` | Fichier de contexte de campagne, relatif au projet. |

## Économie et mini-jeux

Chaque serveur a sa propre économie : une monnaie virtuelle (des « pièces » 🪙
par défaut), des gains réguliers, des jeux pour la miser et des statistiques.
Tout passe par des commandes slash ; `/aide` liste les modules et
`/aide module:Jeux` détaille un module. Un compte est créé à la première
commande ; il démarre à 0, commencez donc par `/daily`.

La **banque** du serveur est le compte du bot : elle reçoit les amendes et une
part de chaque `/heure`, et paie les récompenses des admins et la loterie.

### Gains

| Commande | Effet |
| --- | --- |
| `/daily` | 50 pièces, une fois par jour ; `chanceux:True` donne entre 0 et 100 à la place. |
| `/heure` | 10 pièces, une fois par heure ; 4 pièces vont en plus à la cagnotte de la loterie. |
| `/avent` | Entre 50 et 100 pièces par jour, en décembre seulement. |
| `/vendredi13` | Entre 0 et 10 000 pièces, une fois, les vendredis 13. |
| `/payer membre montant` | Donne de l'argent à un membre. |
| `/payer-hasard montant` | Offre de l'argent au premier membre qui clique sur le bouton. |
| `/securite` | Définit un mot de passe : tout paiement d'au moins X % du solde devra être confirmé. |

La loterie a lieu chaque jour à `LOTTERY_TIME` (18 h par défaut), ou dès que le
bot tourne après cette heure : la cagnotte du jour revient à un membre tiré au
sort, avec un ticket par `/heure` récupérée dans la journée. Le résultat est
annoncé dans le salon d'annonces.

### Jeux

| Commande | Effet |
| --- | --- |
| `/bounto [mise]` | Quatre boutons, un seul gagnant : trouvé, vous gagnez 2× la mise ; raté, vous la perdez. Mise de 20 par défaut, 5 au minimum. |
| `/roulette [type]` | Machine à sous. Classique : 5 pièces pour gagner 0, 5, 10 ou 25 (60/20/13/7 %). Max : 10 pièces pour 1 % de chances de gagner 1 000. |
| `/justeprix [max]` | Devinez un nombre entre 0 et `max` (100 par défaut) : le gain vaut la moitié de `max` au premier essai et diminue de moitié à chaque essai raté, qui coûte 2 pièces + 1 par centaine de `max`. |
| `/blackjack [mise]` | Blackjack contre le croupier : Tirer, Rester ou Doubler (à deux cartes). Le croupier tire jusqu'à 17. Victoire : la mise est gagnée ; blackjack d'entrée : 1,5 fois la mise ; égalité : rien ne change. |
| `/mines [mise] [bombes]` | Grille de 20 cases dont 3 bombes par défaut (1 à 10). Chaque case sûre fait grimper le multiplicateur ; encaissez quand vous voulez, une bombe fait perdre la mise. |
| `/hilo [mise]` | Quitte ou double : pariez que la carte suivante sera plus haute ou plus basse. Chaque bon pari multiplie le gain (multiplicateur affiché sur le bouton) ; même valeur, on continue ; mauvais pari, la mise est perdue. |
| `/crash [mise] [auto]` | Le multiplicateur grimpe (×2 toutes les 6 secondes) jusqu'à un point de crash tiré au départ : encaissez avant le crash pour gagner la mise × le multiplicateur, sinon elle est perdue. `auto` (de 1,01 à 50) encaisse automatiquement à ce multiplicateur. |

Les mines, le quitte ou double et le crash gardent 3 % de marge pour la banque,
et leur multiplicateur est plafonné à ×50 : la partie est alors encaissée
automatiquement. Au crash, la chance d'atteindre ×m vaut 97 % ÷ m (environ 4 %
des parties crashent tout de suite) ; un clic encaisse au multiplicateur de
l'instant du clic, pas à celui affiché, qui n'est mis à jour qu'une fois par
seconde. Pendant une partie de blackjack, de mines, de quitte ou double ou de
crash, la mise est réservée : impossible de payer ou de lancer un autre jeu
avant la fin. Sans réponse pendant une minute, le blackjack reste sur la main en
cours, et les mines et le quitte ou double encaissent le gain (ou annulent la
partie sans frais si rien n'a encore été gagné) ; une partie de crash dure au
plus 34 secondes.

### Duels

| Commande | Effet |
| --- | --- |
| `/duel [adversaire] [mise]` | Pile ou face : le gagnant empoche la mise de l'autre. Sans adversaire, le premier qui relève le défi joue. |
| `/pfc [adversaire] [mise]` | Pierre-feuille-ciseaux ; chacun choisit en secret. Égalité : personne ne paie. |
| `/battleroyale [mise]` | Chacun mise ; un gagnant tiré au sort remporte les mises des autres. L'organisateur lance le tirage, ou il a lieu après une minute sans nouvel inscrit. |
| `/course [mise]` | Course d'escargots : chacun parie la mise sur l'un des cinq escargots, puis la course s'anime dans le message. Les mises des perdants sont partagées entre les parieurs du gagnant ; si personne ne l'a choisi, chacun récupère sa mise. Il faut deux parieurs sur deux escargots différents ; départ donné par l'organisateur ou après une minute sans nouveau pari. |

Le défi attend une réponse pendant 30 secondes. La mise par défaut est de 20 et
chaque joueur doit pouvoir la payer.

### Profil, classement et quêtes

| Commande | Effet |
| --- | --- |
| `/profil [membre] [complet]` | Niveau, titre choisi, titres, succès, description, rang et solde ; `complet:True` ajoute toutes les maîtrises, le détail de l'expérience et les statistiques de chaque jeu (victoires, gains moyens, médians, séries…). |
| `/succes [membre]` | Tous les succès : débloqués (avec leur date) ou verrouillés 🔒 (avec leur condition). |
| `/titre` | Choisit le titre affiché à côté de votre nom dans `/profil` et `/classement`, parmi ceux que vous avez obtenus (gratuit). |
| `/detail [membre] [type]` | Statistiques d'un type de transaction et bilan face à chaque membre. |
| `/solde [membre]` | Solde d'un membre. |
| `/classement [tous]` | Les 5 membres les plus riches (avec le bilan du jour et leur part de la richesse du serveur), puis votre place. |
| `/graphique [membre] [periode] [type]` | Courbes d'évolution des gains (8 membres au plus : les plus actifs). |
| `/quetes` | Vos trois quêtes du jour, leur progression, leur récompense et le bonus si vous les accomplissez toutes. |
| `/description texte` | Change la description de votre profil (100 pièces). |
| `/couleur #RRGGBB` | Change la couleur de votre profil (50 pièces). |

Les quêtes sont tirées chaque jour pour chaque membre qui a un compte (par
exemple : gagner 5 duels contre un membre désigné, jouer 10 fois à la
roulette, donner 200 pièces). La récompense est versée dès que la quête est
accomplie, et annoncée dans le salon d'annonces. Accomplir les trois quêtes du
jour rapporte en plus un bonus de 100 pièces, annoncé avec la dernière quête.

### Niveaux, succès et titres

L'**expérience** (XP) est calculée à partir de l'historique du serveur, y
compris l'activité antérieure à cette fonctionnalité :

| Source | XP |
| --- | --- |
| Partie jouée (jeux, duels, pfc…) | 10, au plus 300 par jour |
| `/daily` | 20 |
| Quête accomplie | 50 |
| Jet de dés | 2, au plus 40 par jour |
| Participation à une séance transcrite | 100 |
| Succès débloqué | 100 |

Le niveau L demande 50 × L × (L − 1) XP : niveau 2 à 100 XP, niveau 5 à 1 000,
niveau 10 à 4 500, niveau 20 à 19 000. Chaque niveau gagné rapporte 20 × L
pièces, versées et annoncées dans le salon d'annonces dans la minute. Les
niveaux 10, 20 et 30 donnent les titres **Habitué**, **Vétéran** et
**Légende**. Au premier démarrage avec cette version, les membres existants
reçoivent directement leur niveau actuel, sans récompense ni annonce ; seuls les
niveaux gagnés ensuite sont payés.

Les **succès** sont permanents (une fois débloqués, ils restent acquis) et
annoncés dans le salon d'annonces :

| Succès | Condition |
| --- | --- |
| 🎰 Jackpot | Gagner le gros lot de la max roulette. |
| 💎 Démineur | Trouver toutes les cases sûres aux mines, ou atteindre ×50. |
| 🎴 Intouchable | Atteindre ×50 au quitte ou double. |
| 🃏 Blackjack ! | Obtenir un blackjack d'entrée. |
| 🚀 Nerfs d'acier | Encaisser à ×10 ou plus au crash. |
| ⚔️ Invaincu | Gagner 10 duels d'affilée. |
| 🗡️ Gladiateur | Participer à 100 duels ou pierre-feuille-ciseaux. |
| 📅 Assidu | Récupérer 30 fois `/daily`. |
| 🤝 Philanthrope | Donner au moins 1 000 au total avec `/payer`. |
| 💰 Fortune faite | Avoir un solde d'au moins 10 000. |
| 🏅 Aventurier | Accomplir 50 quêtes. |
| 🎲 Lanceur fou | Lancer les dés 500 fois. |
| ✨ Critique en séance | Faire un 20 naturel pendant une transcription. |
| 🎙️ Rôliste | Participer à 10 séances transcrites. |
| 🕹️ Touche-à-tout | Jouer au moins une fois à chaque jeu. |
| 🚨 Casier chargé | Recevoir 10 amendes. |
| 🍀 Vendredi chanceux | Gagner au moins 5 000 au vendredi 13. |

Avec `/titre`, chacun choisit le titre affiché à côté de son nom : un succès
(« 🚀 Nerfs d'acier »), le titre de son palier de niveau ou l'un des titres du
profil (« Roi Midas », « Maître (roulette) »…). Un titre qui n'est plus mérité
(un solde qui baisse, une place perdue) n'est plus affiché, et réapparaît s'il
est regagné ; les succès, eux, ne se perdent pas. Un participant de séance est
un membre qui a parlé ou lancé les dés pendant la transcription ; les séances
reprises après un plantage du bot ne comptent pour personne.

### Administration

Ces commandes demandent la permission **Gérer le serveur** (les serveurs peuvent
ajuster qui les voit dans **Paramètres du serveur → Intégrations**) :

| Commande | Effet |
| --- | --- |
| `/config voir` | Réglages actuels. |
| `/config salon type salon` | Choisit le salon des **annonces** (loterie, quêtes accomplies, succès, niveaux, fun fact), des **idées** ou des **bugs** ; sans salon, le réglage est retiré. |
| `/config role-jeux [role]` | Rôle mentionné pour les défis ouverts (`/duel` sans adversaire, `/battleroyale`, `/payer-hasard`…). |
| `/amende membre` | Amende progressive versée à la banque : 3 pièces, puis ×1,5 à chaque nouvelle amende du jour. Un membre endetté est bloqué. |
| `/annuler-amende membre` | Annule et rembourse la dernière amende du jour. |
| `/debloquer membre` | Débloque un compte bloqué après une dette. |
| `/recompense membre montant` | Récompense un membre avec l'argent de la banque. |

Tout le monde peut proposer une idée avec `/idee` ou signaler un bug avec
`/bug` : le message est transmis dans le salon configuré. Le bot publie aussi
une « info inutile du jour » dans le salon d'annonces, une seule fois par jour :
au premier démarrage de la journée, ou juste après minuit s'il tourne encore.
Redémarrer le bot ne la republie pas.

| Variable | Par défaut | Rôle |
| --- | --- | --- |
| `CURRENCY_NAME` | `pièces` | Nom de la monnaie. |
| `CURRENCY_EMOJI` | `🪙` | Emoji affiché après chaque montant. |
| `LOTTERY_TIME` | `18:00` | Heure de la loterie quotidienne (heure de l'ordinateur) ; `off` la désactive. |
| `FUN_FACT` | `on` | `off` désactive l'info inutile publiée chaque jour. |
| `ECONOMY_DB` | `data/economie.sqlite` | Base de données de l'économie, relative au projet. |

## Confidentialité

**Informez tous les participants et obtenez leur consentement avant de démarrer
la transcription**, notamment lorsque quelqu'un rejoint le salon en cours de
session. L'audio est transcrit sur l'ordinateur qui exécute le bot et n'est
envoyé à aucun service externe ; il n'est pas enregistré. Les illustrations et
les résumés sont eux aussi produits localement (LM Studio et
stable-diffusion.cpp). Les
fichiers de transcription et les images sont conservés dans le dossier
`transcripts/` (exclu de Git) et publiés dans le salon Discord choisi, où ils
restent soumis à ses permissions et à sa politique de conservation.

L'économie (comptes, noms affichés, titres choisis, transactions, quêtes,
succès, réglages), les jets de dés (notation, motif, résultat, date) et la liste
des séances de transcription (serveur, salons, fichier, dates, résumé et
identifiants Discord des participants) sont stockés
localement dans `data/economie.sqlite` (exclu de Git). Les mots de passe de
`/securite` y sont hachés, mais la fenêtre de saisie de Discord ne les masque
pas : n'utilisez pas un vrai mot de passe. Seule l'info inutile du jour contacte
des services externes (uselessfacts.jsph.pl et Google Traduction) ; elle
n'envoie aucune donnée des membres et se désactive avec `FUN_FACT=off`.

## Structure du code

Chaque dossier regroupe un domaine, pour retrouver rapidement où modifier quelque chose :

```text
src/
├── index.js               démarrage (base, connexion à Discord, puis Whisper et serveurs locaux) et arrêt propre
├── config.js              tous les réglages lus dans l'environnement (.env)
├── log.js                 horodatage des journaux
├── campaign.js            fichier de campagne : contexte, personnages des joueurs, glossaire
├── llm.js                 appel au modèle de langage local (réponse JSON)
├── discord/
│   ├── client.js          client Discord, événements et démarrage (commandes slash, tâche minute)
│   ├── slash.js           enregistrement et aiguillage des commandes slash (admin, délais, erreurs)
│   ├── context.js         contexte commun message / interaction pour partager les handlers
│   ├── commands.js        commandes « ! » (transcription, dés) et réponses secrètes
│   ├── transcription-command.js  rejoindre, quitter, illustrer, récapituler, chercher (« ! » et slash)
│   └── dice-command.js    lancer de dés (« ! » et slash)
├── modules/               commandes slash, un dossier par module (repris de La Direction v2)
│   ├── index.js           liste des modules, dans l'ordre de /aide
│   ├── shared.js          outils communs : comptes, montants, boutons, modales
│   ├── gain/              /daily, /heure, /avent, /vendredi13, /payer, /payer-hasard, /securite
│   ├── game/              /bounto, /roulette, /justeprix, /blackjack, /mines, /hilo, /crash
│   ├── battle/            /duel, /pfc, /battleroyale, /course
│   ├── classement/        /classement
│   ├── info/              /profil, /succes, /detail, /solde
│   ├── quetes/            /quetes
│   ├── custom/            /description, /couleur, /titre
│   ├── graph/             /graphique
│   ├── admin/             /amende, /recompense, /config, /idee, /bug… et info inutile du jour
│   ├── help/              /aide, /presentation
│   ├── transcription/     /transcription
│   └── dice/              /roll, /des stats, /des classement, /des historique
├── economy/               règles de l'économie, sans Discord
│   ├── db.js              base SQLite (node:sqlite) et schéma
│   ├── accounts.js        comptes, transferts, amendes, verrou
│   ├── kinds.js           types de transactions et barème (montants, probabilités, délais)
│   ├── games.js           roulette, juste prix, pierre-feuille-ciseaux, mines, crash, course d'escargots, tirages
│   ├── cards.js           cartes à jouer : blackjack, quitte ou double
│   ├── stats.js           victoires/défaites, gains, séries, classement
│   ├── titles.js          titres du profil
│   ├── available-titles.js  titres obtenus par un membre et titre affiché (/titre, profil, classement)
│   ├── achievements.js    succès permanents : liste, déblocage, annonces
│   ├── levels.js          expérience, niveaux et récompenses
│   ├── quests.js          quêtes du jour
│   ├── lottery.js         loterie quotidienne
│   ├── security.js        mot de passe et plafond des paiements
│   ├── settings.js        réglages par serveur
│   ├── scheduler.js       tâche minute : info inutile du jour, quêtes, succès, niveaux et loterie
│   ├── chart.js           graphique d'évolution des gains (SVG → PNG)
│   └── time.js            jour, heure, vendredi 13…
├── dice/
│   ├── notation.js        notation des dés (2d12+2, 2d20kh1…) et tirage
│   ├── outcome.js         qualité d'un jet : chance, 20/1 naturels, palier
│   ├── embed.js           réponse au joueur (encadré coloré)
│   ├── stats.js           statistiques de la séance
│   ├── history.js         jets enregistrés en base : statistiques, classement, titres
│   └── chart.js           graphique de fin de séance (SVG → PNG)
├── session/
│   ├── sessions.js        sessions actives : démarrer, arrêter, sauvegarder, reconnexion, salon vide, reprise
│   ├── capture.js         réception audio de chaque intervention
│   ├── transcript.js      fichier de transcription (nom, lignes, regroupement, recherche, extrait récent)
│   ├── archive.js         séances enregistrées en base (serveur, salon, fichier, résumé, participants)
│   ├── summary.js         résumé d'une séance par blocs (sans Discord ni réglages)
│   └── recap.js           génération et publication des résumés
├── speech/
│   ├── whisper.js         reconnaissance vocale locale (Whisper)
│   └── filter.js          phrases inventées par Whisper et boucles de répétition
└── illustration/
    ├── illustrate.js      décision et publication des illustrations
    ├── scene.js           description de la scène (LM Studio)
    ├── image.js           génération d'image (stable-diffusion.cpp)
    ├── servers.js         lancement et vérification des serveurs locaux
    └── http.js            requête POST vers les serveurs locaux
examples/
└── campagne.exemple.txt   modèle de fichier de campagne
test/                      tests (npm test)
```
