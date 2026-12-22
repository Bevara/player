# Couverture des codecs de List_of_codecs et Lossy_compression

État au 7 septembre 2026, révisé le 8 décembre 2026 (§2, codecs reclassés). Périmètre : les deux pages
[List of codecs](https://en.wikipedia.org/wiki/List_of_codecs) et
[Lossy compression](https://en.wikipedia.org/wiki/Lossy_compression). La
seconde n'ajoute presque rien à la première : ses codecs concrets y figurent
déjà, à trois exceptions près (ICER, CPC, compression fractale), toutes trois
sans implémentation libre utilisable.

`FORMATS_STATUS.md` traite des **formats de fichier** ; ce document traite des
**codecs**, ce qui n'est pas la même liste : un même conteneur peut porter
plusieurs codecs, et beaucoup de codecs n'ont pas de format de fichier propre.

Un codec compte comme *supporté* quand un filtre du dépôt le décode et qu'un
test le vérifie.

---

## Règle qui décide de presque tout : pas de wrapper ffmpeg

La colonne « open source » de la page Wikipédia est trompeuse pour ce dépôt.
Elle marque « partial open source (FFmpeg decoder) » pour une écrasante
majorité des entrées — c'est-à-dire que le seul décodeur libre existant est
*à l'intérieur de ffmpeg*. Or ce player ne construit que des sous-ensembles
ffmpeg ciblés et n'en fait pas sa couche de décodage générale.

Sur les ~330 codecs nommés par la page, cette seule règle en écarte environ
200. Ce qui reste réellement adressable est petit, et c'est ce que ce document
cherche à isoler.

### Ce que coûte réellement le wrapper

La règle est de principe, mais le coût est mesurable, et il est plus faible
qu'on ne le croit. `libx264` et `ffmpeg-x264` pilotent le même encodeur, bâti
depuis la même source avec les mêmes options, et sont liés depuis le même
arbre ; la seule différence est l'appel direct ou via `ffenc` et libavcodec :

| Accesseur | Filtres | Taille |
|---|---|---|
| `libx264_1.wasm` | `encx264` | 1 372 776 |
| `ffmpeg-x264_1.wasm` | `ffenc` | 1 704 786 |

**332 010 octets, 24 %.** C'est toute la dépense du wrapper une fois ffmpeg
réduit au seul encodeur utilisé : la tuyauterie d'encodage de libavcodec, ce
qu'elle entraîne de libavutil, et les tables de correspondance codec / format
de pixel / options de `ff_common.c` qui font passer un `AVCodec` pour un filtre
GPAC.

Le même module construit contre un ffmpeg `--enable-gpl --enable-libx264` par
défaut — tous les décodeurs, encodeurs, multiplexeurs et démultiplexeurs que
ffmpeg connaît — pesait 14 779 621 octets, presque onze fois l'accesseur
direct. Ce facteur onze n'est donc pas le wrapper : c'est le reste de ffmpeg
qui voyage avec. `--disable-everything` est ce qui sépare les deux, et c'est
aussi ce qui rend `ffmpeg-h26x` viable à 946 Ko.

Autrement dit, la règle ne tient pas à la taille du wrapper mais à ce qu'elle
protège : la maîtrise de ce qui entre dans le binaire, et l'existence d'un
décodeur autonome auditable derrière chaque format.

---

## 1. Supporté aujourd'hui

**Audio** — PCM, MP1/MP2/MP3, AAC (LC et HE), **xHE-AAC / USAC**, **MPEG-H 3D Audio**, Vorbis, Opus, **Speex**, **ALAC**,
**GSM 06.10**, **SBC**, **LC3**, **TTA**, **Codec 2**, **iLBC**,
**G.711 / G.721 / G.723**, **G.722**, **G.726**, **G.729 A/B**, **aptX / aptX HD**, **VOX**, **SILK**, **iSAC**, AC-3 et E-AC-3, DTS
Coherent Acoustics, AMR-NB et AMR-WB, Musepack, WavPack, FLAC, Monkey's Audio,
ADPCM (via les conteneurs), **les ADPCM de jeux vidéo** (CRI ADX, PS-ADPCM,
Nintendo DSP, IMA de Ubisoft et High Voltage, Argonaut… via vgmstream), MIDI, et les formats tracker (MOD, XM, S3M, IT et
une centaine d'autres via libxmp).

**Encodeurs natifs** (le document parle de décodage, ceci pour mémoire) :
AVC (`libx264`, `encx264`), HEVC (`libx265`), MP3 (`liblame`, `enclame`), Opus
(`libopusenc`, `encopus`) et, depuis le 13 septembre 2026, **AAC-LC**
(`libfaac`, `encfaac`, faac 2.1) : 13,7 dB de SNR sur `geminiani48.wav` à
128 kbit/s contre 14,6 dB pour l'encodeur `aac` d'ffmpeg, décalage nul après
décodage (retard de 1024 échantillons déclaré dans l'edit list). C'est la
route AAC sans WebCodecs, celle que MSE accepte dans un mp4 — la balise audio
n'y passe que si elle demande `c=aac`, mp4mx acceptant sinon le PCM tel quel.

L'encodeur MP3 (`liblame`, module `libmp3lame_1`) a été repris le 16 décembre
2026. Il rendait le son avec 47 ms de retard, du bruit pour le mono et le 5.1, et
un flux illisible quand le son commence après l'image ; la balise audio, elle, ne
reconnaissait pas le nom du module et ne l'appelait jamais. Le son est maintenant
à sa place à l'échantillon près, et le 5.1 est mixé en stéréo : 16,1 dB de SNR sur
`geminiani48.wav` à 128 kbit/s, comme le LAME d'ffmpeg.

Les cinq derniers sont des décodeurs de fichier entier — aucun de ces formats
n'a de conteneur — et chacun est confronté à une seconde implémentation :

| Codec | Filtre | Vérification |
|---|---|---|
| GSM 06.10 | `libgsm` | **0 échantillon différent sur 80 160** face à ffmpeg |
| SBC | `libsbc` (BlueZ) | **0 sur 881 920** face à ffmpeg |
| TTA | `libtta` | sans perte : **0 sur 882 000** face à l'audio encodé |
| LC3 | `liblc3` (Google) | 97 sur 960 000, écart max **1**, face au `dlc3` amont — arrondi flottant du build wasm |
| Codec 2 | `libcodec2` | 4 026 sur 80 000, écart max 40 (moyenne 0,17 LSB) face au `c2dec` amont |

**xHE-AAC / MPEG-D USAC** (`libfdkaac`, filtre `fdkaacdec`, 8 décembre 2026)
est un maillon derrière `isobmff`, qui reconnaît l'objet audio 42 dans
l'AudioSpecificConfig et annonce `GF_CODECID_USAC` ; l'AAC ordinaire reste à
`libfaad`. Le décodeur est la bibliothèque FDK AAC de Fraunhofer (licence FDK,
sans aucun droit de brevet : `patents` à `licence-required`, pool AAC de
Via LA). Normalisation de loudness, DRC et limiteur sont coupés. Vérifié face
au décodeur d'Apple sur deux encodages exhale 1.2.2 : cœur seul et eSBR, même
longueur, décalage nul, écart max **1** (80,7 et 75,3 dB). Le décodeur natif
d'ffmpeg traite le cœur mais s'écarte des deux autres (47,8 dB) et refuse
l'eSBR. Le filtre retire lui-même le préchauffage que porte l'edit list
(`GF_PROP_PID_DELAY` négatif, ignoré par `writegen`), comme `libfaad`.

**MPEG-H 3D Audio** (`libmpeghdec`, filtre `mpeghdec`, 8 décembre 2026) suit
le même schéma : maillon derrière `isobmff` (pistes `mhm1` et `mha1`), décodeur
`mpeghdec` r4.0.1 de Fraunhofer, adapté du `dec_mpeghdec.c` de GPAC. La scène
(canaux, objets, HOA) est rendue en stéréo (CICP 2, la page ne passant pas
d'argument) et la loudness normalisée à −24 LKFS comme le fait l'outil de
référence. Aucun décodeur MPEG-H n'existe hors de Fraunhofer ; la vérification
se fait donc contre leur `mpeghDecoder` natif. La bibliothèque choisit ses
tables à virgule fixe selon l'architecture (`FDK_archdef.h` : 16 bits pour wasm
et x86, 32 bits sur arm64) : compilé natif avec la configuration wasm32
imposée, l'outil donne une sortie **identique échantillon par échantillon** sur
les sept flux essayés ; contre les builds arm64 et x86_64 d'origine, l'écart
est de 1 à 3 LSB. Les signaux sont ceux de Fraunhofer (`mpegh-test-content`),
sous CC BY-NC-ND 4.0, aucun encodeur libre n'existant pour en produire d'autres.

**vgmstream** (`libvgmstream`, filtre `vgmdec`, 8 décembre 2026) est un filtre
fichier entier : vgmstream r2168-70 avec ses seuls décodeurs intégrés
(`USE_MPEG`, `USE_VORBIS`, `USE_FFMPEG`, `USE_CELT`, `USE_SPEEX` à OFF), sortie
PCM 16 bits, boucles ignorées. Il déclare 689 extensions : la liste de
vgmstream moins les extensions communes et celles qu'un autre filtre traite
déjà. Neuf fonctions de libc absentes du solveur minimal sont définies dans le
filtre (`vgm_stubs.c`), dont `cosf` et `strtoull` qui servent vraiment à l'ADX.
Sept signaux vérifiés, **0 échantillon d'écart** : AST, APM, ASF et TUN contre
les décodeurs d'ffmpeg ; ADX, VAG et BRSTM contre l'arithmétique de référence
de chaque format, réécrite hors de vgmstream (`test_signals/tools/write_vgm.py`).
ffmpeg n'est pas une référence pour ces trois-là : il prend l'échelle ADX telle
quelle (CRI ajoute 1), arrondit le PS-ADPCM vers zéro et omet la constante
d'arrondi du DSP-ADPCM — 513, 81 et 29 LSB d'écart au maximum. Son ADX et son
AUD Westwood ne sont pas des signaux utilisables : ils ne se décodent juste que
chez lui. HCA, G.719 et G.722.1 sont compilés mais non vérifiés.

**ATRAC9** (13 décembre 2026, dans `libvgmstream`, sans changement du filtre).
Aucun encodeur libre n'existe — seul `at9tool` de Sony en écrit — et aucun
fichier réel n'était disponible : les quatre signaux viennent d'un petit
encodeur écrit pour l'occasion, `test_signals/tools/gen_at9_samples.c`, bâti
sur le cœur décodeur de vgmstream lui-même (son allocation de bits, son choix
de codebooks, son IMDCT, dont l'analyse est l'inverse mesuré). Ils couvrent le
mono, le stéréo avec intensité signée et le double mono ; 48, 24 et 12 kHz ; 1
et 4 trames par superframe ; les huit modes de scalefactors, les quatre modes
de gradient, la réutilisation des bandes, les deux jeux de codebooks Huffman,
les coefficients bruts et fins. Le décodeur `atrac9` d'ffmpeg, écrit
indépendamment, les lit **sans une erreur et aux mêmes valeurs à 0,15 près**
sur l'échelle 16 bits, échantillon par échantillon — au signe près : sa sortie
est l'opposée de celle de vgmstream, polarité inversée sur tout le flux. La
sortie de la chaîne est identique à l'échantillon près au cœur de vgmstream
compilé en natif, à condition de le compiler sans FMA (`-ffp-contract=off`),
que WebAssembly n'a pas : avec, une quinzaine d'échantillons bougent d'1 LSB.

Ce qui n'est **pas** vérifié, parce que les deux décodeurs divergent et
qu'aucun fichier réel ne permet de trancher : l'extension de bande (BEX) ; un
gradient plat (décalages égaux : `os_lo` chez l'un, `os_lo + 1` chez l'autre) ;
le jeu de codebooks de la dernière QU quand son scalefactor dépasse le
précédent de 2. Et ffmpeg a 6 là où vgmstream a 16 à l'indice 24 de la courbe
de gradient, que toute rampe paire ou plus longue que 23 QUs atteint : la
courbe étant croissante partout ailleurs, c'est très probablement une coquille
d'ffmpeg. ffmpeg refuse aussi les superframes de 2 trames, que vgmstream lit.
L'encodeur évite ces cas ; un vrai `.at9` d'`at9tool` reste à trouver pour
couvrir le reste.

**WMA v1 et v2** (`libwma`, filtre `wmadec`, 13 décembre 2026) : filtre
fichier entier sur le libwma à virgule fixe de Rockbox, lui-même tiré du
décodeur d'ffmpeg. Contrairement à ce qu'on croyait, ce n'est pas un portage :
le cœur décodeur (`wmadeci.c`, la MDCT et la lecture de bits de `codecs/lib`)
n'appelle jamais l'API codec de Rockbox, seule la colle de lecture (`wma.c`,
`libasf/asf.c`) le fait. Elle n'est pas compilée : le filtre a son propre
lecteur ASF (`wma_decode.c`, paquets à charge utile multiple ou compressée,
objets média recomposés, superframes découpées au `block_align`), et
`third_parties/rockbox-shim/` remplace les en-têtes de Rockbox. Le dépôt
Rockbox (230 Mo) est cloné partiel à un commit fixé par
`build_thirdparties.sh`. Licence : `wmafixed.c` et `mdct_lookup.c` sont écrits
pour Rockbox sous **GPL-2.0-or-later**, donc le module entier l'est, comme
`liba52`. Seuls les identifiants 0x160 et 0x161 sont lus : WMA Pro, Lossless
et Voice sont d'autres codecs, refusés avec un message.

Six signaux (`test_signals/tools/gen_wma_samples.sh`) écrits par les
encodeurs wmav1/wmav2 d'ffmpeg : les deux versions, les trois tailles de MDCT
(512, 1024, 2048), mono et stéréo, de 16 à 44,1 kHz. Le décodeur flottant
d'ffmpeg donne les mêmes échantillons **à 1 LSB près** sur cinq fichiers, 2
sur le sixième (v1 44,1 kHz), une fois la sortie de Rockbox reculée de deux
trames : le délai du décodeur est gardé en tête, ASF ne portant aucun nombre
d'échantillons à retirer. La sortie de la chaîne est identique au même code
compilé en natif (`test_signals/tools/check_wma_samples.py`). Deux choses
trouvées en route : la sortie de Rockbox a 29 bits fractionnaires et la
polarité inversée par rapport à la source (le filtre la remet à l'endroit) ;
et un bogue de Rockbox en WMA v1 à trames de 1024 échantillons (22,05 et
32 kHz), où `sqrt(512)` tronqué à 22 baissait le niveau de 2,8 % (−0,24 dB) —
corrigé par `third_parties/rockbox-wma.patch`, qui garde la racine en
virgule fixe.

Ce qui n'est **pas** couvert : l'encodeur d'ffmpeg n'écrit que des exposants
codés en VLC, des blocs de longueur fixe et pas de réservoir de bits. Les
exposants LSP, la longueur de bloc variable et les superframes à cheval
attendent un vrai fichier encodé par Microsoft, publiable — ceux de
samples.ffmpeg.org sont de la musique du commerce.

**RealAudio AC-3** (`rmdmx`, filtre `rmdmx`, 13 décembre 2026) : un
démultiplexeur RealMedia écrit pour l'occasion (`.ra`, `.rm`, `.rma`), sans
bibliothèque. Il lit les blocs `.RMF`, `MDPR` (en-tête RealAudio `.ra4` et
`.ra5`) et `DATA`, garde le premier flux audio dont le codec a un décodeur ici
et l'émet sur un pid. Seul « dnet » en a un : de l'AC-3 aux octets échangés
deux à deux, le RealAudio 5.1 et haut débit de Real. Le filtre remet les
octets dans l'ordre et envoie un pid AC-3 non tramé : le reframer `rfac3` et
le décodeur `a52dec` de `liba52` font le reste (`with="rmdmx_1;liba52_1"`).
Déclarer `UNFRAMED` dans les caps de sortie compte : sans lui, le résolveur
prévoit un chemin direct vers `a52dec`, puis en construit un second par
`rfac3`, et laisse un `writegen` non connecté. Cook, ATRAC3, Sipro, AAC
RealAudio et les codecs vocaux 14.4/28.8 sont reconnus et refusés avec un
message.

Trois signaux (`test_signals/tools/gen_ra_samples.sh`) écrits par
l'encodeur AC-3 et le muxer RealMedia d'ffmpeg : 44,1 kHz stéréo, 32 kHz mono
et 48 kHz 5.1 avec un signal différent sur chaque canal. La sortie de la
chaîne est **identique à l'octet près** à celle de `liba52` sur les mêmes
trames extraites en `.ac3` par ffmpeg, sur ces trois fichiers et sur quatre
fichiers RealAudio plus longs (105 à 244 s), non publiés. Contre le décodeur
AC-3 d'ffmpeg : mêmes fréquence, canaux et longueur ; 3 LSB d'écart en mono,
23 en 5.1, 59 en stéréo sur les quelques blocs à transformée courte, où les
deux décodeurs restent aussi proches de la source (35,0 contre 35,3 dB sur la
pire trame) — `test_signals/tools/check_ra_samples.py`.

Le signal 5.1 a révélé un défaut de **`liba52`**, antérieur : le filtre
rendait les canaux dans l'ordre interne de la bibliothèque (LFE d'abord,
centre entre gauche et droite) sous un masque de canaux GPAC qui en annonce
un autre. Tout AC-3 multicanal en sortait avec ses canaux permutés. Corrigé
dans `liba52` 1.0.10 (`a52dec_channel_map`) : chaque canal correspond désormais
au même canal chez ffmpeg, sur ce signal comme sur les deux 5.1 Dolby de
`test_signals/ac3/`. Sur ces deux vrais fichiers, l'écart avec ffmpeg reste de
plusieurs centaines de LSB : ils portent une compression de dynamique (DRC),
que les deux décodeurs appliquent par défaut mais pas de la même façon (sans
DRC côté ffmpeg, l'écart dépasse 22 000).

**G.722** (`libg722`, filtre `g722dec`, 8 décembre 2026) lit le `.g722` brut,
un octet par paire d'échantillons, sans en-tête : 64 kbit/s par défaut, la page
ne passant pas d'argument. Bibliothèque `sippy/libg722` (lignée CMU / Steve
Underwood), le décodeur seul. Vérifié contre la référence de l'UIT, l'outil
G.191 (`openitu/STL`) compilé en natif : libg722 redonne à l'octet près ses
sorties de référence `outsp1/2/3.bin` dans les trois modes, et sur les deux
signaux de test la sortie du player est **identique échantillon par
échantillon** à `decg722` comme à ffmpeg. Un piège : à 56 et 48 kbit/s,
libg722 « non packé » attend un code de 7 ou 6 bits calé à droite, alors
qu'un octet G.722 porte ses bits auxiliaires en bas ; sans décalage, ces deux
modes rendent du bruit. Le filtre décale (option `bitrate`, hors de portée de
la page). L'encodeur G.722 d'ffmpeg sort, à réglages par défaut, exactement les
octets de l'encodeur de référence de l'UIT.

**La famille G.711 / G.721 / G.723** (`libg711`, filtre `audec`) est faite, mais
par une autre porte que celle qu'on avait essayée d'abord. Aucun de ces codecs
n'a de conteneur propre, et un flux nu ne dit pas lequel de la famille on tient :
G.723 à 24 kbit/s empaquette 3 bits par échantillon, G.721 4, G.723 à 40 kbit/s
5, et rien dans les octets ne les distingue. La première tentative passait par le
WAV — indicatifs de format 6 et 7 — via `rfpcm` ; ce chemin ne marche que depuis
le 22 décembre 2026 (voir plus bas). Le format **`.au` de Sun**, celui qui accompagnait ce code et dans
lequel arrive le matériel de référence, le dit en un mot d'en-tête. Le filtre lit
donc le conteneur au lieu de deviner, et couvre les cinq encodages d'un coup :

| encodage `.au` | codec | bits/échantillon |
|---|---|---|
| 1 | G.711 mu-law | 8 |
| 27 | G.711 A-law | 8 |
| 23 | G.721 ADPCM 32 kbit/s | 4 |
| 25 | G.723 ADPCM 24 kbit/s | 3 |
| 26 | G.723 ADPCM 40 kbit/s | 5 |

Les deux lois de compression sont développées dans le filtre depuis leur
définition dans la norme ; les trois débits ADPCM passent par l'implémentation
de référence de Sun, telle que libsndfile la porte dans `src/G72x` avec
l'enveloppe par blocs qui gère l'empaquetage propre à chaque débit — la seule
partie réellement difficile du travail.

Vérification, et elle a servi. **mu-law et A-law contre les décodeurs
indépendants d'ffmpeg : 0 échantillon différent sur 80 000, pour les deux
lois.** Mais A-law est d'abord sorti **exactement inversé** : en A-law le bit de
signe vaut 1 pour le *positif*, l'inverse de mu-law, et l'expansion niait chaque
échantillon. Un son nié s'entend à l'identique — seule une comparaison au niveau
de l'échantillon le trouve. Le correctif vaut aussi pour `dec_g711.c`, qui
portait le même défaut et était déjà publié.

Les trois débits ADPCM contre **le même code Sun construit en natif : 0
échantillon différent sur 79 920**, pour les trois. Face à l'implémentation G.726
distincte d'ffmpeg ils sont proches sans être identiques, et c'est cette chaîne
qui est la plus fidèle au signal encodé dans les trois cas (SNR 23,4 contre 21,1
dB à 32 kbit/s ; 17,6 contre 17,0 à 24 ; 28,6 contre 8,0 à 40) — attendu,
puisqu'une seule des deux implémentations correspond à l'encodeur qui a produit
le fichier.

**iLBC** (`libilbc`) est le dernier arrivé, et le plus simple de la série : la
bibliothèque de TimothyGu empaquette l'implémentation en virgule fixe de WebRTC
en une bibliothèque CMake autonome, qui se croise-compile telle quelle. Un seul
drapeau compte — `CMAKE_POSITION_INDEPENDENT_CODE` : passer `-fPIC` par
`CMAKE_C_FLAGS` ne suffit pas, les drapeaux par configuration arrivent après et
les objets sortent non-PIC ; `wasm-ld` les refuse alors sur chaque table de
constantes.

Le format de fichier est celui qu'écrit l'implémentation de référence : neuf
octets d'en-tête, `#!iLBC20\n` ou `#!iLBC30\n`, puis les trames empaquetées.
Le mode vient donc de l'en-tête, et un fichier qui n'en porte pas est refusé —
38 et 50 octets divisent trop de longueurs de flux pour qu'une supposition soit
sûre.

Vérification. Le codec étant en virgule fixe, le contrôle décisif est contre la
**même bibliothèque construite en natif** : **0 échantillon différent sur
80 160**. Le décodeur d'ffmpeg a servi de seconde implémentation, et il
corrobore le contenu sans être comparable échantillon par échantillon : il
corrèle au signal source à 0,775 là où cette chaîne corrèle à 0,773, mais il
s'aligne **40 échantillons (5 ms) plus tôt** — l'anticipation de l'enhancer de
WebRTC, qu'ffmpeg compense et que libilbc ne compense pas — et il place 113
pics à pleine échelle dans un signal qui n'en approche jamais. Deux
implémentations indépendantes d'un codec avec perte : c'est une corroboration,
pas une référence au niveau de l'échantillon.

L'écart de Codec 2 est plus large que les autres et s'explique : c'est un codeur
sinusoïdal en virgule flottante, où les arrondis s'accumulent à travers le LPC
et la synthèse. Une part vient de ce build lui-même — `mm_solver_minimal_1.0.1`
n'exporte aucune fonction mathématique simple précision, donc `codec2_stubs.c`
fait passer `cosf`/`sinf`/`expf` par leurs versions double, ce qui est *plus*
précis que le chemin natif, pas moins.

Deux points notés en chemin. **TTA lève un point qui restait
non résolu** : son API C est bien un singleton, et le filtre refuse une seconde
instance simultanée plutôt que de laisser corrompre la première. Et **libtta
utilise `setjmp`** : le module importe quatre trampolines `invoke_*`, tous
définis par le glue de `mm_solver_minimal_1.0.1` — dont le jeu est bien plus riche que
celui de `mm_solver_1.0.1`, qui n'en a que trois.

**ALAC** est le deuxième maillon de chaîne du dépôt : `isobmff` démuxe le
MP4/M4A et émet un pid `GF_CODECID_ALAC`, que `alacdec` consomme. Vérification
la plus forte possible, le codec étant sans perte : **0 échantillon différent
sur 882 000** face à l'audio qui a été encodé.

Deux obstacles ont dû être levés, aucun des deux dans le filtre lui-même :

1. `isobmff` importe une cinquantaine de symboles GPAC que `mm_solver_minimal_1.0.1`
   n'exporte pas, donc **il exige `mm_solver_1.0.1`** — ce que font déjà les tests
   vidéo qui s'en servent. Le symptôme était opaque : emscripten plante dans son
   propre `reportUndefinedSymbols`, lequel ne nomme aucun symbole.
2. `EndianPortable.c` d'Apple ne reconnaît pas wasm32 et laissait tous ses
   `Swap*BtoN` inertes : le fichier 44 100 Hz s'annonçait à 1 152 122 880 Hz.
   Corrigé par `-DTARGET_RT_LITTLE_ENDIAN=1` à la compilation.

**Speex** vient d'être ajouté (`libspeex`), et c'est le premier filtre du dépôt
qui est un pur maillon de chaîne : `oggdmx` démuxe le `.spx` et émet un pid
`GF_CODECID_SPEEX`, que `speexdec` consomme — le filtre ne voit jamais le
conteneur. Deux corrections ont été nécessaires dans `oggdmx` lui-même, et la
seconde était invisible sans comparaison à un décodeur de référence :

1. Speex manquait dans le `switch` qui collecte les en-têtes d'initialisation,
   si bien que le pid était déclaré sans configuration de décodeur ;
2. il annonçait **1** en-tête là où un flux Speex en compte **2 + extra_headers**
   — l'en-tête *et* le paquet de commentaires Vorbis. Avec 1, le paquet de
   commentaires arrivait au décodeur comme de l'audio ; Speex étant prédictif,
   l'état corrompu faisait diverger toutes les trames suivantes : 159 390
   échantillons faux sur 160 000.

Vérification : décodage du même fichier par le `speexdec` amont compilé en
natif. Une fois alignés, **aucun échantillon d'un décodage de 10 s ne diffère
de plus de 1** (moyenne 0,016) — l'arrondi flottant du build wasm.

**Vidéo** — MPEG-1 Part 2, **H.261**, H.262/MPEG-2, **H.263**, MPEG-4 Part 2
(Xvid), H.264/AVC, H.265/HEVC, H.266/VVC, AV1, VP8, VP9, Theora,
**Motion JPEG**, **Motion JPEG 2000**, **AVS2**, **AVS3**, **MPEG-5 EVC**,
**Ut Video**, **Dirac**, **FFV1**, **Hap** (Hap, Hap Alpha, Hap Q, Hap Q Alpha,
Hap Alpha-only), **CineForm** (VC-5 : YUV 4:2:2, RGB 4:4:4, RGBA 4:4:4:4),
**JPEG XS** (YUV 4:2:0/4:2:2/4:4:4, RGB par RCT, alpha, 8 à 16 bits),
**LCEVC** (couche d'amélioration sur une base H.264 ou HEVC) et **Smacker**
(SMK2 et SMK4, son brut ou DPCM).

**Motion JPEG** et **Motion JPEG 2000** n'ont demandé aucun décodeur : chaque
trame est une image complète, donc `libjpeg` et `openjpeg` conviennent tels
quels. Ce qui manquait était en amont — `avidmx` ne reconnaissait pas le fourcc
`MJPG` et laissait passer les JPEG non décodés, et `dec_j2k` ne savait pas
qu'un échantillon `mjp2` est un fichier JP2 complet et non un flux de code nu.
`rgbyuv` a été écrit pour la suite de la chaîne : tout décodeur d'image de ce
build rend du RGB entrelacé, x264 veut du YUV planaire.

**H.261** et **H.263** sont les deux seuls formats de cette liste pour lesquels
il n'existe aucun décodeur libre autonome — l'exception assumée à la règle en
tête de document. `ffmpeg-h26x` est ffmpeg configuré avec
`--disable-everything` et ces deux décodeurs seuls : 946 Ko de WebAssembly, là
où le même source construit pour MPEG-1 en pèse 5,5 Mo. Les deux signaux
voyagent en AVI, pour des raisons différentes : H.261 n'a pas d'autre choix, il
est antérieur à tous les conteneurs que GPAC multiplexe et n'a d'ailleurs pas
d'identifiant de codec dans GPAC — `avidmx` étiquette le pid avec le fourcc
lui-même. H.263 a bien un reframer, `rfh263`, livré dans le module, mais le
flux nu ne porte pas la cadence : H.263 numérote ses images par référence
temporelle sans jamais dire combien il y en a par seconde, donc un `.263` brut
retombe sur les 15 im/s de la recommandation.

**H.264** avait un filtre dans l'arbre, `h264bsd`, qui n'avait jamais produit
d'image : son pid de sortie était commenté. Réécrit en maillon sur un pid AVC
déjà cadré : le graphe se résout au
`configure_pid` et un décodeur qui n'annonce sa géométrie qu'après est
court-circuité par `mp4mx`. Profil Constrained Baseline uniquement, ce qui est
le périmètre de h264bsd et non une limite du portage.

**Vidéo 360 : OMAF et tuiles SRD** (2026-12-21, `mm_solver_1.0.11`). GPAC n'a pas
d'OMAF : ni dans le code, ni dans l'historique, ni dans la documentation de son
dépôt. `isobmff/omaf.c` lit `povd` (`prfr`, `rwpk`, `rotn`) et `stvi`, et passe les
régions au compositeur, qui les pose sur la sphère (`mesh_new_omaf`). Les tuiles SRD y
étaient prévues mais affichées un quart de tour à côté, parfois sous l'image réduite de
l'ensemble, ou arrêtées alors qu'on les voyait.

Vérification : une scène définie sur la sphère (`tools/gen_omaf_samples.py`) donne à la
fois les fichiers et la vue attendue, calculée sans lecteur. De face, l'écart va de 26 à
28 dB selon la projection, bruit du codage et du filtrage compris ; une autre face ou un
quart de tour tombe sous 17 dB. La disposition du cube a été comparée au filtre `v360`
d'ffmpeg, la lecture des tuiles HEVC à GPAC 2.4 et celle des tuiles AVC à ffmpeg.
**Restent incertains**, faute d'un fichier OMAF produit ailleurs : l'ordre des trois
rotations (texte et formule de la norme se contredisent, le texte est suivi) et les
symétries des transformations 4 et 6. Hors périmètre : la deuxième vue d'une stéréo, le
fisheye, les métadonnées de vue initiale, les tuiles VVC.

À plat, le compositeur convertit toute vidéo en BT.601, HD comprise : les couleurs d'une
vidéo BT.709 affichée dans un `<canvas>` s'écartent, jusqu'à 26/255. Antérieur à ce
travail, non corrigé.

Les profils **Main** et **High**, ceux de la plupart des fichiers H.264, sont
venus le 2026-12-20 avec deux filtres construits sur le même modèle de maillon :

- `edge264` (tvlabs/edge264, BSD-3, tag `pre-1.0`, SIMD WebAssembly) :
  CABAC, images B, prédiction pondérée, transformée 8×8, matrices de
  quantification. **Identique octet pour octet à ffmpeg** sur les quatre flux
  progressifs essayés, dont 4 s d'une captation 1080p (96 images). C'est lui
  qui rend lisibles en 360 les vidéos NBA de `test_signals/live360`
  (démo `h264-360`).
- `openh264` (cisco/openh264, BSD-2, v2.7.0, partie décodeur en C++ sans
  assembleur) : exact sur Constrained Baseline, mais **pas sur les images B** :
  des macroblocs prédits en mode direct sortent différents, et l'erreur se
  propage aux images qui les référencent (au plus 2/255 sur les mires,
  jusqu'à 23/255 sur 91 des 96 images de la captation 1080p). Un build natif
  donne les mêmes images : c'est la bibliothèque. Après une référence perdue,
  il ne rend plus rien jusqu'à l'image propre suivante.

Les deux refusent l'entrelacé au `configure_pid` (`testcard_tff.mp4`), ce qui
laisse la session essayer un autre décodeur, et gardent leurs threads éteints.
Leurs tests demandent `out=yuv` à la balise image : la sortie est l'image
décodée elle-même, comparée par hachage, et non un réencodage.

Le chemin `<video>` perdait les **deux premières images** de tout fichier
à images B dont l'edit list compense le décalage de composition (ce qu'écrit
ffmpeg) : `libx264` recopiait le retard négatif de la source, et `mp4mx`
l'appliquait une seconde fois après avoir ramené le premier DTS à 0. Le défaut
était dans la chaîne et non dans les décodeurs ; il est corrigé dans
`libx264` 1.0.11, qui applique lui-même le retard à ses horodatages (50 images
sur 50, son et image à 0 sur un fichier avec AAC, 95 tests vidéo verts).

**SILK**, **iSAC** et **FFV1** étaient les trois dernières entrées du §2, et
chacune a demandé une réponse différente de celle que ce document annonçait.

**SILK** n'était pas « déjà dans libopus, simplement pas exposé ». libopus
porte bien un décodeur SILK, mais pas ce flux : en entrant dans Opus, SILK a vu
son en-tête de trame passer dans l'octet TOC d'Opus, si bien que le
`silk_Decode` de libopus attend de l'appelant la fréquence interne et le nombre
de trames du paquet et ne les lit plus du flux. Un fichier `.silk` autonome les
porte toujours dans la trame, là où le SDK les avait laissés. Mesuré plutôt que
supposé : décoder un vrai `.silk` avec le SILK de libopus donne **−20 dB de
SNR** face au décodage du SDK sur le même fichier. Ce n'est pas un écart
d'arrondi, c'est un autre format. `libsilk` s'appuie donc sur le SDK de Skype,
sous licence BSD, et le résultat est **exact au bit près** — 240 000
échantillons, aucun ne diffère.

**iSAC** n'a ni bibliothèque ni format de fichier. Il a été retiré de WebRTC en
2022 et aucune distribution ne l'empaquette, donc les sources sont un instantané
figé de la dernière révision où le codec et les routines de traitement du signal
qu'il appelle concordaient encore (`m93_release`, commit `9ea05f1`). C'est ce
qui justifie d'épingler : `WebRtcSpl_AnalysisQMF` est passé plus tard de int16 à
float alors qu'`isac/main` continue d'appeler la forme int16 — un arbre qui
mélange les deux compile avec des avertissements et décode du bruit. Et comme
iSAC n'a jamais circulé qu'en RTP, le seul conteneur qui existe est le vidage de
flux du programme de test de WebRTC : par trame, une longueur 16 bits gros-boutien
puis la charge utile, sans magie ni fréquence d'échantillonnage — d'où `srate` en
option. Face aux mêmes sources compilées nativement : sur 159 840 échantillons,
1 230 diffèrent et aucun de plus de 1, l'écart arithmétique entre un build x86-64
et un build wasm sur un codec en virgule flottante.

**FFV1** est le seul codec vidéo dont l'implémentation de référence *est*
ffmpeg : il a été conçu dedans et il n'existe pas de second décodeur. C'est donc
l'exception assumée, comme H.261 et H.263 : ffmpeg réduit à ce seul décodeur,
**774 Ko** là où le même source avec les réglages par défaut d'ffmpeg en produit
14,8 Mo. GPAC porte `GF_CODECID_FFV1` depuis toujours, mais `ff_common.c` amont
n'a aucune entrée pour lui — rien ne pouvait donc router un pid FFV1 vers
`ffdec`. FFV1 étant sans perte, la seule perte de la chaîne est le réencodage
x264 : 63,4 dB.

**G.726** a démenti l'entrée qui l'annonçait. Le dépôt porte déjà le code g72x
de Sun via `libg711`, et G.726 est la fusion de 1988-1990 de G.721 et G.723 :
il ne devait donc rester qu'à ajouter un débit. Mesuré sur les mêmes flux, face
à la source :

| débit | g72x de Sun | ffmpeg |
|---|---|---|
| 16 kbit/s | 11,6 dB | 11,8 dB |
| 24 kbit/s | 17,1 dB | 17,7 dB |
| 32 kbit/s | 21,4 dB | 23,4 dB |
| 40 kbit/s | **−3,4 dB** | 28,5 dB |

Et la réciproque tient : sur un `.au` de Sun codé à 40 kbit/s, le code de Sun
donne 28,6 dB et ffmpeg 8,0 dB. Au-delà de 24 kbit/s ce ne sont **pas les mêmes
flux**. `audec` reste donc ce qu'il est — un lecteur de `.au` — et G.726 est
`ffmpeg-g726`, 264 Ko. Exact au bit près face à un décodage natif à 32 kbit/s.
Un flux G.726 nu ne porte aucun en-tête, donc la taille du mot de code, la
fréquence et l'ordre des bits sont des options ; la page ne sait pas encore en
passer (rien dans les balises universelles ne transmet un argument de filtre),
donc seul le défaut — 4 bits, 8 kHz, MSB d'abord, ce qu'écrit le multiplexeur
`.g726` d'ffmpeg — est exercé par le test.

Mesures, chacune contre un décodage natif du même fichier, à travers toute la
chaîne y compris le réencodage x264 : H.261 59,4 dB, H.262 61,5 dB, H.263
59,5 dB, H.264 61,7 dB, Motion JPEG 48,8 dB, FFV1 63,4 dB — 50 trames sur 50
dans les six Le décodage MPEG-2 en rendait 48 sur 50 avant ce travail : libmpeg2 garde
les dernières images tant qu'il n'a pas vu ce qui suit, et un flux qui se
termine sans code de fin de séquence les emportait avec lui.

**AVS2** (`libdavs2`) et **AVS3** (`libuavs3d`) sont les deux normes chinoises,
et toutes deux se présentent en flux élémentaire nu : le filtre prend le
fichier entier, le découpe sur les codes de départ image et séquence et émet
une trame YUV par image. Le test est fonctionnel — `UVideo.ts` impose
`out.mp4` et `["c=avc"]`, donc un décodeur vidéo brut a toujours `isobmff_1`
et `libx264_1` derrière lui, et `mm_solver_1.0.1` pour les mêmes symboles GPAC que
réclame ALAC.

Chacun a demandé une correction en amont :

1. **uavs3d** — emscripten annonce `CMAKE_SYSTEM_PROCESSOR` à `x86`, donc le
   `CMakeLists` amont choisit `decore/sse` et `decore/avx2` ; ces sources
   utilisent `__m64`, que l'émulation SSE d'emscripten ne couvre pas.
   `uavs3d.patch` route EMSCRIPTEN vers le chemin C générique.
2. **davs2** — plus profond : davs2 ne décode une image *que* depuis un thread
   du pool. `davs2_threadpool_run` met le travail en file et rend la main ;
   sans thread, la file n'est jamais vidée et `task_get_free_task` tourne
   indéfiniment sur la deuxième image. Le symptôme dans le player était muet :
   x264 s'initialisait — il tient sa résolution des propriétés du pid — puis
   plus rien. `davs2.patch` ajoute `DAVS2_SINGLE_THREAD`, actif sous
   `__EMSCRIPTEN__`, qui exécute chaque travail sur place.

Vérification. Pour AVS2, le mp4 produit par la chaîne a été comparé image par
image au même fichier décodé par un `davs2` construit en natif : **50 trames
sur 50**, ~58 dB de PSNR — l'écart que le ré-encodage x264 explique à lui
seul. Pour AVS3, le signal `SFTI_640x360.avs3` porte 600 codes de départ image
mais ne rend que 10 trames ; ce n'est pas le filtre : le `uavs3dec` amont,
construit en natif depuis les mêmes sources, décode exactement les mêmes 10
trames puis s'arrête sur « Failed: -6 ». Le test contrôle donc ce qu'il peut,
qu'une piste vidéo atteigne le mp4 de sortie.

**MPEG-5 EVC** (`libxevd`, sur xevd) est arrivé juste après, et n'a demandé
aucun contournement dans le filtre lui-même. Deux choses le distinguent des
deux AVS :

1. **Le format n'est pas délimité par des codes de départ.** Un flux EVC est
   une suite d'unités NAL, chacune précédée de sa propre longueur sur 4 octets.
   Plutôt que de lire cette longueur à la main et d'en deviner l'ordre des
   octets, le filtre passe par `xevd_info()`, qui fait partie de l'API publique
   et que l'application de xevd utilise elle-même.
2. **xevd décode en interne sur 10 bits**, même pour un flux 8 bits : ce qui
   sort de `xevd_pull` peut faire 16 bits par échantillon. La réduction vers
   les 8 bits que porte le pid reprend exactement ce que fait l'application de
   xevd — arrondi au plus proche puis écrêtage — parce que tout autre choix
   décalerait l'image d'un demi-niveau.

Contrairement à davs2, xevd dégrade proprement en mono-thread : `xevd_create`
ne lance des workers que sous `if (ctx->tc.max_task_cnt > 1)` et chaque boucle
par tâche est bornée par leur nombre. `evc_stubs.c` ne fournit la famille
`pthread_*` que pour satisfaire l'éditeur de liens, et ces stubs échouent
bruyamment plutôt que de faire croire à un pool qui n'existe pas.

Le côté build a demandé `xevd.patch` : emscripten annonce `x86` comme
processeur, ce qui sélectionnerait les sources `sse/` et `avx/`, et la branche
Clang du `CMakeLists` ajoute `-pthread` sans condition — ce qui ferait émettre
des atomiques et de la mémoire partagée qu'un side module ne peut pas lier.

Vérification : signal de 50 trames 320×180 encodé avec un `xeve` construit en
natif, puis le mp4 de la chaîne comparé image par image au même fichier décodé
par un `xevd` natif — **50 trames sur 50**, ~61 dB de PSNR.

**Ut Video** (`libutvideo`) est le premier maillon de chaîne *vidéo* du dépôt,
et il applique la règle « réutiliser un filtre existant » : Ut Video n'a pas de
conteneur propre, il vit dans de l'AVI, et le dépôt lit déjà l'AVI. Le graphe
est donc `avidmx_1;libutvideo_1;isobmff_1;libx264_1`. Ce qui rend cela possible
est une ligne d'`avidmx` : pour un fourcc de compresseur qu'il ne reconnaît
pas, il émet un pid dont l'identifiant de codec **est** le fourcc
(`gf_4cc_parse`), avec le BITMAPINFOHEADER en configuration de décodeur. Le
filtre déclare donc `ULY0`, `ULY2`, `ULY4`, leurs jumeaux BT.709 `ULH0`, `ULH2`,
`ULH4`, et `ULRG` comme identifiants d'entrée.

C'est aussi le portage le plus lourd de la série, parce qu'Ut Video ne publie
plus qu'une solution Visual Studio : il n'y a pas de système de construction à
piloter, la moitié portable d'`utv_core` est compilée à la main. Cinq points,
tous dans `utvideo.patch` :

1. `auto& [a, b, c] = f()` où `f` rend par valeur — MSVC laisse une référence
   lvalue non const se lier à un temporaire, clang non. Passé à `auto&&`, qui
   se lie aux deux et déduit `T&` pour une lvalue : rien d'autre ne bouge.
   92 occurrences.
2. Un type dépendant sans `typename` dans `BandParallelCodec.cpp`, plus deux
   instanciations explicites manquantes de `CalcBandPosition`.
3. `CDummyCodec::m_utvfCodec` est un `static const`, pas un `static constexpr`,
   donc C++17 ne le rend pas implicitement inline — et son adresse est prise.
4. `<endian.h>` est un en-tête glibc.
5. `UTVIDEO_SINGLE_THREAD` — **le même piège que davs2** : un travail soumis à
   `CThreadManager` ne s'exécute que sur un thread du pool. Sans thread, la
   file n'est jamais vidée et `WaitForJobCompletion` bloque indéfiniment. Sous
   `__EMSCRIPTEN__` le gestionnaire ne garde aucun thread et exécute chaque
   travail là où il est soumis ; les bandes sont indépendantes et
   `WaitForJobCompletion` est le seul point de synchronisation, donc le
   résultat est inchangé.

Deux détails de liaison méritent d'être notés parce qu'ils ne se voyaient pas
avec le contrôle habituel des symboles `env` : `_ZN11CDummyCodec11m_utvfCodecE`
et `fdLogSock` manquaient en **`GOT.mem`**, et seul le contrôle élargi aux
imports `GOT.mem`/`GOT.func` les fait apparaître — un contrôle facile à
oublier. Par ailleurs, la majorité des symboles
d'Ut Video sont des instanciations de patrons, donc **faibles** : le module les
importe *et* les exporte, et le loader les résout depuis le module lui-même.
Les compter comme manquants donne une cinquantaine de fausses alertes.

Ut Video sort le YUV en ordre YV12/YV16/YV24 — Y puis V puis U — là où
`GF_PIXEL_YUV` attend Y puis U puis V ; le filtre échange les deux plans de
chrominance. `GF_PIXEL_YVU` existe et éviterait l'échange, mais seulement en
4:2:0 : il n'y a pas de YVU422 ni de YVU444, et une seule règle pour les trois
sous-échantillonnages vaut une copie de plan.

Vérification : le codec étant sans perte, le décodeur d'ffmpeg reproduit le YUV
source **octet pour octet** — c'est la référence. Le mp4 de la chaîne s'y
compare à **~64 dB de PSNR** sur les 50 trames, ce qui est la perte de
ré-encodage x264 et rien d'autre ; en particulier les plans de chrominance ne
sont pas intervertis, ce qui effondrerait le PSNR de U et V au lieu de le
laisser à 62.

**Dirac** (`libschro`, sur schroedinger) ferme la §2, mais avec une limite qu'il
faut énoncer d'abord : **il décode Dirac, pas VC-2 HQ.** schroedinger 1.0.11
est antérieur à la normalisation du profil « high quality » de VC-2, et sa
macro `SCHRO_PARSE_CODE_IS_LOW_DELAY` ne teste que `(code & 0x88) == 0x88` — si
bien qu'une image HQ (code de parse `0xE8`) est lue avec la syntaxe de tranches
*low delay* : tous les coefficients ressortent nuls et l'image est un gris
uniforme. C'est exactement ce que produit l'encodeur `vc2` d'ffmpeg, qui n'a
aucune option de profil. Le filtre **refuse** un tel flux plutôt que de le
décoder en gris.

Le portage tient à deux choses. La première est **orc** : le `configure` de
schroedinger l'exige, et orc est un JIT — il émet des instructions natives dans
un tampon et y saute, ce que WebAssembly ne peut pas faire. Mais `orcc` laisse
dans `schroorc-dist.c` une branche `DISABLE_ORC` en C pur pour chaque fonction,
et il ne reste alors que quatre noms à fournir : deux typedefs entiers,
`orc_memcpy` et `orc_memset`. Le seul fichier réellement perdu est
`schromotion8.c`, qui *génère* son code de compensation de mouvement ;
schroedinger embarque justement un rendu de référence complet en C
(`schromotionref.c`), que le patch sélectionne d'office.

La seconde est plus instructive. **WebAssembly vérifie la signature à chaque
appel indirect**, donc un pointeur de fonction converti vers un type qui n'a pas
le même nombre de paramètres provoque un `RuntimeError: function signature
mismatch` à l'exécution — là où un appel natif ignore simplement l'argument
excédentaire. schroedinger fait cela à cinq endroits :

```c
domain->free = (void *) free;              /* declare void(void*,int), appele a 2 args */
schro_queue_new (4, (SchroQueueFreeFunc) schro_frame_unref);   /* 1 param -> 2 */
schro_list_new_full ((SchroListFreeFunc) schro_buffer_unref, NULL);
```

Rien de tout cela ne se voit au contrôle des symboles : le module se charge, le
graphe se construit, et ça casse au premier appel. Le patch ajoute des
adaptateurs à l'arité déclarée.

Vérification, en trois temps. (1) Signal produit par l'encodeur de schroedinger
construit en natif — 50 trames 320×180, inter-codées (48 des 50 codes de parse
sont `0x0E`, une référence), donc le rendu de mouvement de référence est bien
exercé. (2) Ce flux se trouve être **sans perte** : le décodeur Dirac d'ffmpeg
en ressort les trames source octet pour octet, et un schroedinger natif est
d'accord avec ffmpeg **sans un seul échantillon d'écart** sur les 50 trames.
(3) Le mp4 de la chaîne se compare à cette référence à **~64 dB de PSNR** — la
perte de ré-encodage x264, et rien d'autre.

**Hap** (`libhap`, filtre `hapdec`, 8 décembre 2026) est le codec de lecture
temps réel de Vidvox : chaque image est une texture GPU (DXT1, DXT5, YCoCg
« scaled » en DXT5, RGTC1), le plus souvent recompressée par Snappy, en un ou
plusieurs morceaux. Maillon derrière `isobmff`, comme Ut Video derrière
`avidmx` : pour une entrée d'échantillon inconnue, `isobmff` émet un pid dont
l'identifiant de codec **est** le 4CC, avec la taille de l'image — `Hap1`,
`Hap5`, `HapY`, `HapM`, `HapA` sont les entrées du filtre. La bibliothèque de
référence `Vidvox/hap` (BSD-2) et Snappy (C++, BSD-3) défont la trame ; les
blocs sont développés par `bcdec`, déjà dans l'arbre. Sortie RGB, alpha
abandonné. Hap R (BC7) et Hap HDR (BC6H) sont refusés : bcdec les lit, mais
rien ici ne les écrit ni ne les décode une seconde fois.

Le graphe est `isobmff_1;libhap_1;rgbyuv_1;isobmff_1;libx264_1`. Sans
`rgbyuv_1`, il se résout **quand même** : `mp4mx` accepte le RGB brut et
l'écrit en `uncv`, 8,6 Mo, piste `vide` présente — le test structurel habituel
passerait. Le test karma vérifie donc l'entrée `avc1`/`avcC`, l'absence
d'`uncv`, les 50 échantillons et la taille, et une variante sans `rgbyuv_1` a
été vérifiée **rouge** sur les cinq cas.

Signaux : 50 trames 320×180 (`test_signals/tools/gen_hap_samples.sh`). L'ffmpeg
courant n'a pas d'encodeur Hap (il faut libsnappy) : un ffmpeg minimal a été
construit depuis `third_parties/ffmpeg`, comme générateur seulement, pour Hap,
Hap Alpha et Hap Q. ffmpeg n'écrit ni HapM ni HapA : `tools/write_hap.c` les
produit par le `HapEncode` de la bibliothèque de référence, à partir de la
texture YCoCg du fichier Hap Q et d'un RGTC1 de l'alpha source. Vérification
sur la moitié décodage du filtre, compilée en natif : HapA **identique** au
décodeur d'ffmpeg ; Hap (DXT1) **identique** à un décodeur BC1 à arrondi exact
écrit dans `check_hap_samples.py`, ffmpeg à ±1 sur 2,2 % des valeurs (il
tronque l'interpolation 1/3–2/3 que le format arrondit) ; Hap Alpha ±1 ; Hap Q
et Hap Q Alpha ±2 — le même arrondi sur Co et Cg, additionnés dans R : avec la
formule YCoCg entière d'ffmpeg à la place de celle, flottante, de la
spécification, la sortie ne bouge pas d'une valeur. Le mp4 de la chaîne,
comparé au décodage natif passé par l'arithmétique exacte de `rgbyuv`, est à
54–58 dB par plan (la perte x264) ; HapA en ressort sans perte.

**CineForm** (`libcineform`, filtre `cfhddec`, 8 décembre 2026) est le codec
intra à ondelettes de GoPro, normalisé en SMPTE ST 2073 (VC-5). Maillon derrière
`isobmff` ou `avidmx`, comme Hap : les deux démultiplexeurs émettent le 4CC
`CFHD` comme identifiant de codec, avec la taille de l'image. Le décodeur est le
SDK de GoPro lui-même (`gopro/cineform-sdk`, Apache-2.0 ou MIT), moitié décodage
seulement, sortie RG48 arrondie à 8 bits ici, alpha abandonné.

Le SDK confie son travail à des pools de threads (message START, puis attente)
— or un side module n'a pas de threads ; troisième bibliothèque à pool sur
quatre.
`_THREADED=0` ne compile plus en amont. `cineform.patch` ajoute
`CFHD_INLINE_POOL`, posé sous `__EMSCRIPTEN__` : envoyer START exécute la
procédure du pool sur le thread appelant, qui prend le message, traite toutes
les unités de travail et rend la main quand l'attente suivante échoue. Il faut
**aussi** annoncer un seul processeur : le décodeur découpe une partie de son
travail selon ce nombre, une part par index de thread, et avec huit processeurs
annoncés pour un pool d'un thread seule la première part était faite — une
image fausse, sans erreur. Avec les deux, la sortie est celle du SDK d'origine
limité à un thread, octet pour octet, sur tous les formats de sortie essayés. Le
SDK d'origine à plusieurs threads n'est, lui, **pas déterministe** sur certains
formats (YU64 d'une source RGB, b64a d'une source RGBA) : une course en amont,
qui en fait une mauvaise référence. Le reste du patch est propre à emscripten :
pas de MMX (un `#include` inutile, un chemin déjà sauté pour Win64), le
`<mm_malloc.h>` de clang qui redéfinit celui d'emscripten, un `extern "C"`
orphelin qui tombe sur `<byteswap.h>`, et `-D_ASMOPT=0` parce que wasm32
n'étant pas LP64, `config.h` choisirait les blocs `__asm` x86. Le SSE2 tourne
sur l'émulation d'emscripten. Une douzaine d'imports (`asinf`, `rand`,
`__cxa_throw`…) sont définis dans le filtre, qui se charge ainsi sous tous les
solveurs.

Signaux : les deux échantillons de GoPro du dépôt du SDK (1080p, 24 images,
YUV 4:2:2 et RGB 4:4:4, en AVI, écrits par l'encodeur de GoPro) et trois
fichiers 320×180 de 50 images faits par l'encodeur CineForm d'ffmpeg en
QuickTime (YUV 4:2:2 10 bits, RGB 4:4:4 et RGBA 4:4:4:4 12 bits ;
`test_signals/tools/gen_cfhd_samples.sh`). Le 4:2:2 est converti en BT.709
plage vidéo, la convention de CineForm (« CG 709 ») : ffmpeg prendrait BT.601
et le SDK, faute de métadonnée, décoderait en 709. Vérification
(`check_cfhd_samples.py`) : build wasm **identique** au build natif, sur les
cinq ; contre le décodeur d'ffmpeg, avant toute conversion de couleur, au plus
3 pas sur 1023 en 4:2:2 et 4 sur 4095 en 4:4:4, le SDK en moyenne 0,3 pas
au-dessus — l'arrondi final d'ffmpeg, pas celui du SDK : sur le fichier RGB fait
par ffmpeg, le SDK est le plus proche des deux de l'image source ; conversion
4:2:2 → RGB du SDK à 2,3 niveaux sur 255 au plus d'une conversion BT.709
indépendante (chrominance répétée). Dans le navigateur, le mp4 de la chaîne se
décode en **exactement** les images qu'on obtient en passant le décodage natif
par `rgbyuv` puis par le libx264 d'ffmpeg réglé comme le filtre `libx264`
(veryfast, zerolatency, ABR 1000 kb/s, sans B, un thread) : le x264 wasm sans
assembleur et le x264 natif produisent le même flux. La perte x264 seule est de
52–57 dB en 320×180 et sous 30 dB sur les 1080p de GoPro — ce que donne 1 Mb/s
à cette taille ; un seuil fixe en dB n'aurait rien prouvé.

**JPEG XS** (`libjpegxs`, filtre `jxsdec`, 8 décembre 2026, ISO/IEC 21122) est
le codec à ondelettes basse latence des liaisons de production (SMPTE ST
2110-22, IPMX). Décodeur : `SVT-JPEG-XS` d'Intel (BSD-2-Clause-Patent), passé
en v0.10.0, qui sur un processeur inconnu — emscripten s'annonce « x86 » sans
`ARCH_X86_64` — ne construit que ses chemins C portables, sans nasm. Un seul
filtre, deux entrées : maillon derrière `isobmff` pour l'entrée d'échantillon
MP4 `jxsm` (ISO/IEC 21122-3, que GPAC ne connaît pas et émet comme 4CC), et
fichier entier pour un flux de code `.jxs` nu, décodé comme image fixe (la
première trame).

L'API de la bibliothèque fait toujours tourner ses trois étages (en-tête et
découpe des tranches, tranches, recollement des tranches et transformée de
couleur) sur des threads, qui ne démarrent pas dans un side module :
`get_frame` attendrait indéfiniment — quatrième bibliothèque à pool sur
cinq. Plutôt que de patcher le pool,
`svt-jpeg-xs.patch` ajoute un décodeur synchrone (`DecSync.c`,
`svt_jpeg_xs_sync_decoder_open/decode/close`) qui appelle les mêmes fonctions
internes dans l'ordre sur le thread appelant, le recollement des tranches fait
par l'étage final comme avec un seul thread de tranche ; la fonction de découpe
des tranches devient non statique pour lui. Quatre imports de son journal
(`atexit`, `flockfile`, `funlockfile`, `pthread_once`) sont définis dans le
filtre, qui se charge sous tous les solveurs. Le Y'CbCr est pris en BT.709
plage vidéo — le flux de code ne dit pas la matrice — et converti en entiers,
pour que natif et wasm donnent les mêmes octets.

Signaux (`test_signals/tools/gen_jxs_samples.sh`), tous de l'encodeur de SVT :
quatre MP4 320×180 de 50 images (YUV 4:2:2 10 bits à 3 bpp, 4:2:0 8 bits à
2 bpp, 4:4:4 12 bits sans perte, RGB 8 bits par la transformée réversible à
4 bpp ; boîtes écrites par `tools/mux_jxs_mp4.py` comme le plugin ffmpeg de SVT
les écrit) et deux `.jxs` de `Freedom.png` (RCT sans perte, 4:2:2 10 bits à
2 bpp). Il n'y a pas de second décodeur JPEG XS qui ne soit pas SVT lui-même
(celui d'ffmpeg l'enveloppe), d'où la vérification (`check_jxs_samples.py`) :
le chemin synchrone, en C seul comme en wasm, rend **les mêmes plans** que le
décodeur d'origine à threads (`SvtJpegxsDecApp`, NEON, threads par défaut et
`--lp 4`) sur les six ; indépendamment de tout décodeur, les flux sans perte
rendent **exactement** leur image source, `Freedom.png` comprise à travers la
sortie RGB24 du filtre ; RGB24 à 0,5 niveau sur 255 au plus d'une conversion
BT.709 flottante des plans ; wasm **identique** au natif. Hors signaux publiés, un
YUVA 4:4:4:4 de l'encodeur donne aussi les plans du décodeur d'origine (alpha
abandonné) ; le gris (une composante) est traité mais n'a pas été essayé,
l'encodeur de SVT n'en écrivant pas. Dans le navigateur, les
deux PNG de la voie image sont le RGB24 natif à l'octet près, et le mp4 de la
chaîne vidéo se décode en exactement les images du décodage natif passé par
`rgbyuv` puis par le libx264 d'ffmpeg réglé comme le filtre `libx264`.

**LCEVC** (`liblcevc`, filtre `lcevcdec`, 8 décembre 2026, MPEG-5 Part 2) n'est
pas un codec complet mais une couche d'amélioration : des résidus, portés dans
des SEI (T.35, type 4) ou des NAL LCEVC d'un flux H.264 ou HEVC, qui
reconstruisent à partir de l'image de base une image deux fois plus grande (ou
plus fine). Décodeur : `LCEVCdec` 4.3.2 de V-Nova (BSD-3-Clause-Clear, sans
licence de brevet). La base est décodée par un sous-ensemble ffmpeg réduit aux
décodeurs `h264` et `hevc`, sur un thread : c'est le seul usage d'ffmpeg du
filtre, comme décodeur de base de la bibliothèque, ainsi que le fait le plugin
ffmpeg de V-Nova. Le filtre est un maillon derrière `isobmff` sur le pid
AVC/HEVC : il extrait la couche des NAL
(`LCEVC_extractAndRemoveEnhancementFromNAL`), décode la base, passe les deux à
LCEVCdec et sort du YUV 4:2:0 8 bits ; un flux sans couche LCEVC sort mis à
l'échelle par la bibliothèque, son comportement par défaut.

Trois adaptations (`third_parties/LCEVCdec.patch`) : l'option
`VN_SDK_WASM_WRAPPER`, parce que sous emscripten le `CMakeLists.txt` amont ne
construit que son wrapper JavaScript et pas l'API C ; `-pthread` et
`-msimd128 -mavx` réservés aux builds qui les demandent ; et le répartiteur
d'événements, seul thread que `VN_SDK_THREADING=OFF` laissait démarrer, qui
appelle désormais ses gestionnaires sur place. Le décodage des résidus demande
plus de 256 Ko de pile (avec les 64 Ko par défaut d'emscripten, il plante dans
`ldeDecodeEnhancement`) ; les solveurs en ont 5 Mo. Imports : `aligned_alloc`
et `__cxa_throw` sont définis dans le filtre, le reste vient de
`mm_solver_1.0.2` et suivants ; le solveur minimal n'a ni les mutex ni les
fonctions mathématiques dont la bibliothèque a besoin.

La taille de sortie n'est connue qu'au premier décodage (la couche peut doubler
une dimension, les deux ou aucune) : `configure_pid` annonce le double de la
base, corrigé avant le premier paquet. Cette reconfiguration a révélé un défaut
du filtre `libx264` : `gf_pixel_get_size_info` conserve un pas de ligne non
nul, si bien que celui de la première configuration survivait et que chaque
image était refusée (« Input picture width is greater than stride »).
`enc_x264.c` recalcule désormais le pas à chaque configuration, et les 43 tests
vidéo qui passent par `libx264` restent verts.

Signaux (`test_signals/tools/gen_lcevc_samples.sh`) : trois réencodages par
V-Nova d'*El Fuente* de Netflix (Open Content, CC BY 4.0), tirés de l'archive
de test publique de LCEVCdec et mis en MP4 par MP4Box — HEVC 640×360 → 1280×720,
HEVC 320×180 → 1280×720 (amélioration ×4) et AVC 4:2:2 10 bits 640×360 →
1280×720. Vérification (`check_lcevc_samples.py`) : le build sans threads rend
**les mêmes images** que le build amont d'origine ; les MD5 publiés par V-Nova
pour ses flux AVSync sont retrouvés en natif comme en wasm (ces flux, sans
licence déclarée, ne sont pas publiés) ; le wasm est **identique** au natif sur
cinq flux ; l'image améliorée gagne 4,7 à 5,9 dB de PSNR face à la source par
rapport à la base mise à l'échelle en bicubique. Dans le navigateur, le mp4 de
la chaîne se décode en exactement les images du décodage natif passé par le
libx264 d'ffmpeg réglé comme le filtre `libx264`. Le 4:2:2 et le 10 bits sont
ramenés en 4:2:0 8 bits par le filtre.

**Smacker** (`libsmacker`, filtre `smkdec`, 9 décembre 2026) est la vidéo des
cinématiques de jeux des années 1990 (RAD Game Tools) : images en 256 couleurs
codées par blocs 4×4 avec quatre arbres de Huffman, palette qui change d'une
image à l'autre, jusqu'à sept pistes de son brut ou DPCM. Décodeur :
`libsmacker` de Greg Kennedy (LGPL-2.1-or-later), un seul fichier C compilé tel
quel — `-DNDEBUG` retire ses `assert()`, et `perror`, `strerror` et `exit`,
qui ne servent que sur ses chemins d'erreur, sont définis dans le filtre, qui
se charge alors sous tous les solveurs. Le filtre prend le fichier entier et
travaille comme un démultiplexeur : il crée ses pids après avoir lu l'en-tête,
donc avec la taille de l'image quand le graphe se résout, puis donne une image par appel — RGB, palette appliquée,
Y-double et Y-interlace développés comme les montre le lecteur de RAD (ligne
répétée, ou ligne noire entre deux lignes stockées) — et la première piste de
son en s16. La « ring frame » de fin de certains fichiers, delta de retour vers
la première image pour boucler, n'est pas jouée. Le rythme est réglé sur la
seule vidéo : les encodeurs de jeux mettent environ une seconde de son dans la
première image, et attendre aussi le pid audio bloquait la segmentation du mode
progressif.

Il n'existe pas d'encodeur Smacker libre, et les `.smk` qu'on trouve viennent
de jeux commerciaux sans licence : les signaux publiés sont écrits par un petit
encodeur maison (`test_signals/tools/gen_smk_samples.py`), tiré du code de
lecture de libsmacker — SMK2 320×240 à 25 i/s avec une palette réécrite par ses
trois commandes et du DPCM 16 bits stéréo, SMK4 avec blocs doubles et demi-blocs
en Y-interlace (son brut 8 bits mono) et en Y-double (DPCM 8 bits stéréo).
Vérification (`check_smk_samples.py`) : le cœur du filtre en natif rend
**exactement** le modèle de l'encodeur et **exactement** ce que donnent les
décodeurs Smacker d'ffmpeg, images et son, sur ces trois fichiers et sur quatre
fichiers de jeux encodés par RAD tirés de samples.ffmpeg.org (non publiés,
jusqu'à 640×480 et 787 images, son DPCM 8 et 16 bits) ; un cinquième, tronqué,
est refusé par les deux. ffmpeg ne développe pas Y-double / Y-interlace et joue
la ring frame comme une image de plus : la vérification en tient compte. Le
wasm est **identique** au natif ; dans le navigateur, le mp4 de la chaîne se
décode en exactement les images du décodage natif passé par `rgbyuv` puis par
le libx264 d'ffmpeg réglé comme le filtre `libx264`, et son PCM est le son
natif. Bink audio, que libsmacker ne décode pas, laisse la vidéo sans son.

**DV** (`libdv`, filtres `dvdmx`, `dvdec` et `dvaudec`, 16 décembre 2026) est la
vidéo des caméscopes MiniDV, Digital8 et DVCAM : 25 Mb/s, 525/60 et 625/50, chaque
image codée seule avec son propre son. La bibliothèque est `libdv` 1.0.0 (LGPL-2.1),
sans son encodeur. Hors x86, elle prenait des poids arrondis à l'entier et une
transformée inverse par force brute : `libdv.patch` met les poids exacts et une
transformée séparable, et borne une lecture hors tableau.

- `dvdmx` découpe les fichiers bruts (`.dv`, `.dif`) au fil du téléchargement et
  envoie chaque image sur deux pids, vidéo et son. Un AVI de type 1 fait de même
  depuis `avidmx` ; un AVI de type 2 ou un MOV a une piste PCM ordinaire.
- Comparé à ffmpeg : luminance à 61 dB et plus, l'arrondi de deux transformées
  inverses ; son 16 bits et 12 bits (32 kHz) **identique à l'échantillon**.
- Une image abîmée est remplacée par la précédente, un son manquant par du silence.
  D'un enregistrement 12 bits à deux paires stéréo, seule la première est lue.

Signaux : `test_signals/tools/gen_dv_samples.sh`. Graphe :
`libdv_1;isobmff_1;libx264_1;libopusenc_1`, avec `avidmx_1` devant pour un AVI.

**Cinepak, Microsoft Video 1, Microsoft RLE, QuickTime Animation (RLE), RPZA et SMC**
(`simplevid`, 16 décembre 2026) sont les codecs des AVI et des MOV des années 1990.
Aucun n'a de bibliothèque autonome, mais chacun tient en quelques dizaines de
lignes : `simplevid.c` les réunit sans dépendance, comme `simpleimg.c` pour les images.
`check_oldvid_samples.py` le compare à ffmpeg, compilé en natif avec ASan et UBSan :
**toutes les images identiques** sur une trentaine de fichiers, de 1 à 32 bits par pixel, gris,
palettes, tailles impaires. ffmpeg n'encode pas les variantes en peu de couleurs ;
`gen_oldvid_samples.py` les écrit. Un changement de palette en cours de fichier
(morceaux `pc` des AVI) n'est pas suivi.

Graphe : `simplevid_1;rgbyuv_1;isobmff_1;libx264_1`, avec `avidmx_1` devant pour un AVI.

Ce travail a modifié deux modules : `avidmx` reconnaît Microsoft RLE (un numéro et
non un 4CC), transmet la profondeur, lit les AVI DV de type 1 et garde à leur place les
images qui suivent une trame vide ; `libopusenc` encode aussi le PCM 8 bits, qui
passait tel quel dans le MP4.

**FLI, FLC et FLX** (`flic`, filtre `flicdec`, 16 décembre 2026) sont les animations
d'Autodesk Animator et de 3D Studio. Décodeur écrit par nous, `flic.c`, d'après la
description de CompuPhase : 256 couleurs, 15, 16 ou 24 bits, durée propre à une image,
pixels non carrés. L'image de bouclage, que ffmpeg montre en fin de film, ne l'est pas.

- Aucun encodeur libre n'existe : `gen_flic_samples.py` en est un petit. Sur 32 fichiers
  (`check_flic_samples.py`), les images sont **identiques à celles de ffmpeg**, sauf deux
  erreurs de ffmpeg en 256 couleurs et largeur impaire, où celles de l'encodeur tranchent.
- 3000 fichiers abîmés sans faute, avec ASan et UBSan.
- Refusés : les variantes des jeux Magic Carpet et X-COM, et les compressions d'EGI.

Graphe : `flic_1;rgbyuv_1;isobmff_1;libx264_1`.

**Apple ProRes** (`prores`, filtre `proresdec`, 16 décembre 2026), le codec de montage :
422 Proxy, LT, 422 et HQ, 4444 et 4444 XQ, progressif ou entrelacé. Décodeur écrit par
nous d'après SMPTE RDD 36:2022, `prores.c`.

- La transformée passe l'épreuve de précision de l'annexe A, erreur maximale 0,00007 pour
  0,15 permis.
- Sur 29 fichiers (`check_prores_samples.py`), dont 8 sortis de l'encodeur d'Apple : jamais
  plus d'une unité d'écart avec ffmpeg, sur 10 ou 12 bits. Avec le décodeur d'Apple, de
  même, sauf la dernière colonne des largeurs impaires et quelques rangées de couleur en
  Proxy, où ffmpeg donne le même résultat que nous.
- 2500 séries d'images abîmées sans faute, avec ASan et UBSan.
- La sortie est en 4:2:0 sur 8 bits, seul format des encodeurs du player ; la matrice de
  couleur est transmise. La couche alpha est abandonnée. ProRes RAW est un autre codec.
- Brevets : un seul trouvé, américain, d'Apple (US 7,486,211, avril 2007), sur le codage
  entropique ; ses revendications visent l'encodage, et il finit au plus tard en avril
  2027. RDD 36 renvoie ces questions à Apple : statut `under-review`.

Graphe : `prores_1;isobmff_1;libx264_1`, avec `libopusenc_1` pour le son.

**Image** — voir `FORMATS_STATUS.md` : JPEG, JPEG 2000 (HTJ2K compris, partie 15 : `.jph`, `.jhc`, `.j2c`), JPEG XL, JPEG XS, JPEG-LS,
JPEG XR, PGF, WebP, AVIF, HEIF, BPG, PNG, GIF, TIFF, QOI, FLIF, JBIG, JBIG2,
S3TC/BCn (DDS), MNG/JNG, et une vingtaine de formats bitmap et documents.

---

## 2. Non supporté mais réellement adressable

Le critère est strict : il existe une **bibliothèque autonome, libre et
portable**, en dehors de ffmpeg. C'est la seule section sur laquelle il vaut la
peine de travailler.

| Codec | Bibliothèque autonome | État |
|---|---|---|
| **G.727** | aucune | G.726 est fait (`ffmpeg-g726`), mais G.727 est de l'ADPCM *emboîté* — bits de cœur et bits d'enrichissement — que ni le code de Sun ni ffmpeg n'implémentent. La seule référence est le module G.727 de la STL de l'UIT-T (G.191), dont la licence n'est pas une licence libre |
| **VC-2 profil HQ** | `vc2-reference` (BBC), peut-être ffmpeg | Voir ci-dessous : l'entrée précédente était inexacte sur deux points, et le blocage réel n'est pas celui qu'elle décrivait |
| **Draco**, **meshopt** | `libdraco`, `meshoptimizer` | maillages 3D : hors du domaine d'un player audio/vidéo/image |

### Reclassés le 8 décembre 2026

Une recherche menée pour le registre a trouvé un décodeur autonome, hors
ffmpeg, à des codecs que les §3 et §4 classaient « ffmpeg seulement » ou
« sans implémentation libre ». Les licences ont été relevées sur les dépôts ;
la colonne brevets est l'estimation à porter dans le champ `patents` du paquet,
à confirmer avant publication. Aucun n'a encore été construit ici.

| Codec | Bibliothèque autonome | Licence | Brevets | À prévoir |
|---|---|---|---|---|
| ~~**aptX, aptX HD**~~ | `libfreeaptx` | LGPL-2.1+ | under-review | **fait le 18 décembre 2026** : 24 bits stéréo, 48 kHz par défaut ; identique échantillon par échantillon aux décodeurs d'ffmpeg, décalés des 90 échantillons de latence que libfreeaptx retire |
| **LDAC** | `libldacdec` | MIT | under-review | se dit lui-même « early stage » ; signal de test via l'encodeur `libldac` d'AOSP |
| ~~**G.729 A/B**~~ | `bcg729` | GPL-3.0 (ou commerciale) | expirés pour l'essentiel | **fait le 18 décembre 2026** (`libbcg729`, publié sous GPL-3.0) : `.g729` brut et flux série `.bit` de l'UIT ; les 16 séquences des vecteurs de test G.729A/B redonnées à l'échantillon près, 20,9 dB face au décodeur G.729 (non Annex A) d'ffmpeg |
| **Lyra / Lyra V2** | `google/lyra` | Apache-2.0 | royalty-free | **déconseillé** : TFLite et Bazel, aucune activité depuis 2024 |

Deux entrées du §4 n'étaient pas des codecs à part : **SBC XQ** et
**FastStream** sont du SBC avec d'autres paramètres (bitpool élevé en double
canal pour le premier, configuration fixe pour le second). `libsbc` les décode
déjà, sans test dédié.

### VC-2 profil HQ : ce qui bloque vraiment

L'entrée du tableau disait que le seul décodeur libre couvrant le profil HQ
était `vc2-reference`, et que son obstacle était un sous-ensemble d'en-têtes
boost à embarquer. Les deux points sont faux.

ffmpeg **a** un décodeur Dirac qui annonce VC-2, et il décode correctement le
`.drc` Dirac de `test_signals` (min 14, max 237 sur la luminance de la première
trame). Mais **ffmpeg ne décode pas la sortie de son propre encodeur `vc2`** :
la trame décodée est un gris uniforme, 128 sur toute la luminance — la valeur
qu'on obtient quand la transformée en ondelettes n'a rien écrit et que
`put_signed_rect_clamped` ajoute son décalage. Reproduit avec ffmpeg 8.x du
système et avec le 6.1.2 du dépôt. Impossible donc de dire, sans troisième
implémentation, si c'est l'encodeur `vc2` qui n'est pas conforme ou le chemin
HQ du décodeur qui ne fonctionne pas — et impossible de se servir d'ffmpeg
comme référence.

Et `vc2-reference` embarque déjà son sous-ensemble de boost, dans `src/boost` :
ce qui lui manque ici, ce sont les bibliothèques boost **compilées**
(`program_options`, `thread`, `system`) que réclame son `configure.ac`, plus un
test d'architecture qui refuse tout ce qui n'est pas x86_64 (contourné, une
ligne).

Le filtre est écrit et publié — [`ffmpeg-vc2`](https://github.com/Bevara/ffmpeg-vc2),
800 Ko : découpage des unités `BBCD`, lecture de la taille dans l'en-tête de
séquence en Golomb exponentiel entrelacé, conversion en 4:2:0 par swscale. Il
fait traverser 50 trames à la chaîne. Il reste **non vérifié**, et c'est la
première chose que dit son README : son seul signal de test décode en gris chez
tout le monde. Il est laissé hors de la liste de construction par défaut, comme
les autres modules ffmpeg, et pour une raison de plus qu'eux — `vc2dec`
revendique l'extension `.vc2`, que le `diracdec` de `libschro` revendique aussi
sans pouvoir la servir. Il manque un flux de conformité VC-2 HQ, ou boost pour
construire l'encodeur de référence.

Au passage, le `configure` d'ffmpeg oublie `qpeldsp` dans
`dirac_decoder_select` alors que `diracdsp` en tire ses
`ff_put_dirac_pixels*` : avec `--disable-everything`, le module ne se lie pas.
Corrigé dans `third_parties/ffmpeg.patch`.

## 3. Non supporté : décodeur libre uniquement dans ffmpeg

Écarté par la règle en tête de document. La liste est longue ; voici ce qu'elle
recouvre, par familles. Smacker, CineForm, LCEVC, G.722, G.729 A/B, ADX, HCA,
VAG et ATRAC9 en sont sortis le 8 décembre 2026, WMA v1/v2 le 13 (par
Rockbox) : voir le §2. Cinepak, Microsoft Video 1, Microsoft RLE, QuickTime RLE et
RPZA l'ont quittée le 16 (`simplevid`), ProRes aussi (`prores`) : voir la fin du §1.

- **Audio sans perte** : ALS, SLS, DST, OSQ, Shorten, RKAU, WMA Lossless,
  Dolby TrueHD / MLP, DTS-HD MA, ATRAC Advanced Lossless, RealAudio Lossless.
- **Audio avec perte** : WMA Pro et Voice, RealAudio (Cook, VSELP, LD-CELP), ATRAC 1/3,
  TwinVQ, QDesign, Voxware, Truespeech, Nellymoser, Siren 7, Dolby E,
  SMPTE 302M, MS-ADPCM, G.722.1, G.723.1, G.728, G.729.1, EVRC, QCELP,
  Bink Audio, XMA, FADPCM.
- **Vidéo avec perte** : VC-1, WMV, RealVideo 1 à 11, Indeo 2/3/4/5,
  Sorenson, On2 VP3 à VP7, Bink, Mobiclip, MotionPixels,
  CDXL, DXA, Photo CD, ProRes RAW, DNxHD/VC-3,
  Grass Valley HQ, SpeedHQ, Pixlet, Apple Intermediate, AVC-Intra, NotchLC,
  Cintel RAW, GoToMeeting, VMnc, TSCC, ScreenPressor, IMM4/5/6, AVS1-P2.
- **Vidéo sans perte** : Huffyuv, Lagarith, MagicYUV, FFV1, Snow, ZMBV,
  CorePNG, Dxtory, Fraps, SheerVideo, VBLE, ZeroCodec, LOCO,
  AASC, Flash Screen Video, CamStudio, innoHeim, ScreenPresso.

Chacun redeviendrait adressable si le projet acceptait un jour de construire un
sous-ensemble ffmpeg ciblé, comme il le fait déjà pour quelques cas précis.

## 4. Non supporté : aucune implémentation libre

Rien à intégrer, quelle que soit la politique sur ffmpeg. aptX et aptX HD,
LDAC, Lyra, MPEG-H 3D Audio, VC-5, JPEG XS et Hap ont quitté cette liste le
8 décembre 2026 (voir le §2), SBC XQ et FastStream aussi (profils de SBC).

- **Bluetooth propriétaire** : aptX Adaptive et aptX Low Latency, LHDC, LLAC,
  UAT, MQair, les codecs Samsung.
- **Neuronaux** : Satin, EnCodec, WavTokenizer, AIVC,
  Deep Render, MPAI-EVC, MPAI-EEV.
- **Voix militaire et radio professionnelle** : MELPe (STANAG-4591), MELP,
  NVOC, RALCWI, TWELP, AMBE et AMBE+2 (seul `mbelib` existe, à la légalité
  discutée), TETRA ACELP, TETRAPOL RPCELP.
- **Téléphonie mobile 2G/3G** : GSM Half Rate, EFR, IS-96A, IS-127, IS-733,
  IS-85, IS-641, PDC-FR/HR/EFR, AMR-WB+, EVS, SMV, VMR-WB.
- **Diffusion et cinéma** : Dolby AC-4, XAVC, AVC-Ultra, VC-6, ArriRaw,
  Blackmagic RAW, Sony X-OCN, CinemaDNG, TICO RAW, DXV, RemoteFX, DSC et VDC-M.
- **Anciens ou abandonnés** : OptimFROG, TAK, LA, LPAC, LTAC, mp3HD, BFDLAC,
  L2HC, PASC, NICAM, HILN, BSAC, Perceptual Audio Coder, ICER, CPC,
  compression fractale.

## 5. Hors périmètre par nature

- **Nuages de points et maillages** : V-PCC, G-PCC, 3DMC, FAMC, SC3DMC,
  PB3DMC, Draco, meshopt — de la géométrie, pas un flux audiovisuel.
- **Texte et métadonnées** : BiM, CMML, MPEG-4 Part 17, ttyrec.
- **Codecs de conteneur ou de transport** : ZRLE, NSCodec, CU-SeeMe, nv —
  liés à un protocole d'écran distant, sans fichier à décoder.

---

## Résumé chiffré

| | Codecs |
|---|---|
| Supportés | ~73 |
| Adressables, bibliothèque autonome existante | ~12 (§2, dont 16 reclassés le 8 décembre 2026, MPEG-H, vgmstream, G.722, Hap, CineForm, JPEG XS, LCEVC et Smacker faits depuis) |
| Libres mais seulement dans ffmpeg | ~190 (§3) |
| Sans implémentation libre | ~80 (§4) |
| Hors périmètre | ~15 (§5) |

Faits depuis : **Speex**, **ALAC**, **GSM 06.10**, **SBC**, **LC3**,
**Codec 2**, **AVS3**, **AVS2**, **MPEG-5 EVC**, **Ut Video**, **Dirac**,
**iLBC**, **G.711 / G.721 / G.723**, **Motion JPEG**, **Motion JPEG 2000**,
**H.261**, **H.263** et **H.264** (le filtre existait mais ne décodait rien),
**SILK**, **iSAC**, **FFV1**, **G.726**, **xHE-AAC / USAC**, **MPEG-H 3D Audio**, les
**ADPCM de jeux vidéo** (vgmstream), **G.722**, **Hap**, **CineForm**, **JPEG XS**, **LCEVC**, **Smacker**, **aptX / aptX HD**, **G.729 A/B** et **VOX**. Il ne restait alors du §2 que **VC-2
profil HQ**, faute de flux de conformité pour le vérifier, et **G.727**, faute
de toute implémentation libre ; les codecs reclassés en décembre 2026 sont venus
l'allonger.

**Le chemin WAV de `rfpcm`** a longtemps été noté ici comme cassé, et c'est ce
qui avait fait passer G.711 par le `.au`. Le filtre n'y était pour rien (établi
et corrigé le 22 décembre 2026) : l'échec n'apparaît que de `.wav` vers `.wav`,
la sortie par défaut de la balise audio. GPAC relie alors la source à la sortie
par leur extension commune, sans demander de décodeur :

- le solveur complet, qui lit par `httpin`, recopie le fichier tel quel : sans
  effet pour du PCM, mais un WAV en G.711 ressortait encore compressé ;
- le solveur minimal lit un fichier local, pour lequel GPAC refuse la copie et
  réclame son filtre `reframer`, absent de ce solveur : `No filter chain found`.

La balise audio présente désormais la source sous le nom `.wave` quand `rfpcm`
est chargé (`sourceUnlikeOutput`, `webinterface/UniversalFns.ts`). `rfpcm` lit
en plus la loi A et la loi µ (à décoder par `libg711`), y compris sous l'en-tête
étendu, où le flottant était pris pour de l'entier, et s'arrête à la fin des
échantillons au lieu de jouer les blocs de texte qui les suivent. Échantillons
identiques à ceux de ffmpeg en 8, 16 et 24 bits, en flottant 5.1 et en G.711.
Deux limites : un WAV 8 bits ne sort pas du solveur minimal, et le solveur
minimal 1.0.2 ignore le nom donné par la balise.
