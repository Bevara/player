# TODO : explorer les liens suivants : https://en.wikipedia.org/wiki/List_of_codecs et https://en.wikipedia.org/wiki/Lossy_compression
# Couverture des formats de https://en.wikipedia.org/wiki/List_of_file_formats

État au 5 septembre 2026 (révisé le même jour après l'ajout de JPEG XR, PGF, PSD, XCF, MSP, PCX, TGA, SGI, PNM et XBM, puis le 8 décembre 2026 pour les §1, §2, §4 et §5, et le 14 décembre 2026 pour OpenEXR, puis PAM, XPM, XWD, Sun Raster, WBMP et Radiance HDR, et le 15 décembre 2026 pour FITS, KTX2/Basis Universal et DSD, et le 16 décembre 2026 pour CorelDRAW et le §2). Périmètre : les quatre sections médias de la page —
**Raster graphics** (102 entrées), **Sound and music** (92), **Video** (45) et
**Document** (87), soit 326 entrées. Le reste de la page (archives, bases de
données, polices, exécutables, CAO, SIG, code source…) sort du domaine d'un
player multimédia.

Un format compte comme *supporté* quand un filtre du dépôt le décode et qu'un
test le vérifie.

---

## 1. Supporté aujourd'hui

**Image** — PNG, JPEG (et ses procédés 12 bits, sans perte et hiérarchique), JPEG XT (HDR, 16 bits, sans perte, transparence), JPEG 2000 (et HTJ2K, partie 15), JPEG XL, **JPEG XS** (`.jxs`, et en MP4 côté vidéo), BMP/DIB, TIFF, GIF (image et
animation), **APNG**, WebP, AVIF, HEIF/HEIC, BPG, QOI, JPEG-LS, **JPEG XR**, **PGF**,
FLIF, JBIG, JBIG2, ICNS, DDS (BC1→BC7), MNG/JNG, **PSD/PSB/PDD**, **XCF**,
IFF/ILBM, Degas PI1/PC1, **MSP** (plus ~500 formats rétro via RECOIL),
**PCX**, **TGA**, **SGI/RGB**, **PNM (PBM/PGM/PPM)**, **XBM**, **OpenEXR**,
**PAM**, **XPM**, **XWD**, **Sun Raster**, **WBMP**, **Radiance HDR**,
**FITS**, **KTX2/Basis Universal**, **DICOM**,
RAW appareils (NEF, CR2/CR3, ARW, DNG, ORF, RAF, RW2, PEF, SRF…), PDF, **CorelDRAW (CDR, CDT, CMX)**,
**XPS/OpenXPS**, **CBZ/CBT**, **EPUB**, **FictionBook (FB2)**, **Mobipocket (MOBI, PRC)**.

Les formats en gras sont les derniers ajoutés. Chacun est vérifié contre
une seconde implémentation, et l'écart mesuré est nul partout où le format le
permet :

| Format | Filtre | Vérification |
|---|---|---|
| JPEG XR | `libjxr` (jxrlib) | fichier sans perte : **0 octet d'écart** sur 196 608 face à l'image encodée ; q=0,6 : écart max 21 |
| PGF | `libpgf` (libpgf) | sans perte : **0 octet d'écart** ; qualité 4 : écart max 17, soit exactement le chiffre déjà relevé pour un aller-retour libpgf |
| PSD/PSB | `libpsd` (psd_sdk) | RLE et brut : **0 octet d'écart**, Pillow d'accord sur les deux |
| XCF | `libxcf` (cœur de xcftools) | RLE et non compressé : **0 octet d'écart** |
| MSP | `librecoil` (RECOIL) | **0 octet d'écart** face à Pillow |
| JPEG XS | `libjpegxs` (SVT-JPEG-XS) | sans perte : **0 octet d'écart** face à l'image source (`Freedom.png`) ; avec perte : plans identiques au décodeur d'origine à threads — pas d'autre décodeur que SVT. Voir `CODECS_STATUS.md` |
| PCX, TGA, SGI, PNM, XBM | `simpleimg` (décodeurs écrits dans le dépôt) | 10 fichiers, **0 octet d'écart** face à Pillow — deux fois : en natif puis à travers le pipeline |
| PAM, XPM, XWD, Sun Raster, WBMP, Radiance HDR | `simpleimg` 1.0.10 | 22 fichiers : **identiques** pixel pour pixel aux décodeurs d'ffmpeg (et de Pillow pour Sun Raster et l'XPM à un caractère), sauf le PAM 16 bits, à 1 près ; Radiance comparé sur les flottants d'ffmpeg ramenés en sRGB. `.hdr` et `.ras` sont aussi revendiqués par `libvgmstream` pour des formats audio de jeux |
| OpenEXR | `libexr` (OpenEXRCore 3.5.5) | 25 fichiers : valeurs linéaires **identiques** au décodeur d'ffmpeg sur tous ceux qu'il lit, sauf DWAA/DWAB (écart max 0,125, aussi proches de la source l'un que l'autre, et identiques à OpenEXR 3.3.2) ; conversion 8 bits **identique** à IEC 61966-2-1. Voir plus bas |
| FITS | `simpleimg` 1.0.11 | 10 fichiers (8 à 64 bits, entiers et flottants, BSCALE/BZERO, BLANK, NaN, couleur à trois plans) : identiques au décodeur d'ffmpeg en 8 bits et en couleur ; ailleurs, l'arrondi exact de sa sortie 16 bits. Gris étiré entre DATAMIN/DATAMAX (sinon les extrêmes des données), comme ffmpeg ; BLANK et NaN en noir |
| KTX2 / Basis Universal | `libbasis` (transcodeur Basis Universal 2.50) | 13 fichiers écrits par `basisu` (ETC1S, UASTC LDR et HDR, ASTC LDR et HDR, XUASTC, XUBC7, `.basis`) : **identiques** pixel pour pixel à des décodeurs indépendants de leur format de bloc — `astcenc` pour l'ASTC (flottants HDR compris), bcdec pour le BC7, un décodeur ETC1 écrit d'après la spécification Khronos. Seule exception, le XUASTC 12×12, que le fichier demande de déblocker : sans le filtre de déblocage le transcodage est identique à `astcenc`. Voir plus bas |

**XPS, CBZ, EPUB, FB2 et MOBI** (`libmupdf`, filtre `mupdfdec`, 16 décembre 2026) sortent
aussi de là, avec la même méthode : la première page, sur blanc, à 144 points par pouce (une
planche de bande dessinée garde sa taille). MuPDF 1.28.3 est compilé sans PDF, SVG ni
bureautique, avec les polices d'une trentaine d'écritures : 13 Mo, dont 8 de polices. Vérifié
sur 47 pages dont Microsoft publie son propre rendu (pareilles à l'anticrénelage près, sauf
des dégradés radiaux à l'origine sur le bord de l'ellipse ou au-delà, et quelques jonctions
de traits), sur 4 bandes dessinées décodées par Pillow, et par relecture des livres avec
Tesseract. 308 documents locaux : Chrome et le natif s'accordent (264 au pixel près, 19 à
0,2 % des pixels au plus, 25 fichiers invalides refusés des deux côtés). 2 500 documents
abîmés : un seul arrêt, corrigé. Les images JPEG XR passent par jxrlib, MuPDF n'ayant
pas de décodeur libre pour elles ; depuis la 1.0.1, avec le `jxrlib.patch` du filtre `libjxr`
(lectures et écritures hors limites sur des fichiers abîmés). Les couleurs étaient déjà justes :
le lecteur de `libmupdf` n'a jamais eu l'inversion du rouge et du bleu corrigée dans `libjxr` 1.0.10. **Reste en dehors** : les livres protégés, la
compression HUFF/CDIC, AZW3 et KFX. **Licence AGPL** pour tout le module.

**CBR et CB7** (`libarchive`, filtre `comicdmx`, 21 décembre 2026) : un démultiplexeur qui ouvre
l'archive et passe la première page, telle quelle, au décodeur de son format
(`with="libarchive_1;libjpeg_1;libpng_1;libwebp_1"`), reconnu à ses premiers octets et non à son
nom. Deux bibliothèques se partagent le travail : `unarr` 1.2.1 pour le RAR jusqu'à la version 4,
archives solides comprises (`libarchive` s'arrête à leur deuxième fichier) ; `libarchive` 3.8.11 pour
le RAR 5, qu'`unarr` ne lit pas, le 7z, et les ZIP ou TAR nommés `.cbr`. Aucun code de RAR ni
d'UnRAR. Page extraite identique à l'octet à l'image archivée sur les quatre signaux ; les 24
fichiers RAR 4 du corpus de `libarchive` que les deux bibliothèques lisent sont identiques ;
480 000 archives abîmées en natif sans une faute. `unarr.patch` corrige des distances fausses
quand un fichier change de table de codes. **Restent en dehors** : les pages suivantes, les archives
protégées, en plusieurs volumes ou en Zstandard, le CBA (ACE) ; le RAR 2.x n'a pas pu être vérifié,
faute de fichier.

**CorelDRAW** (`libcdr`, filtre `cdrdec`, 16 décembre 2026) sort des quatre
sections de la page (c'est du dessin vectoriel), mais se montre comme un document.
Le filtre repose sur la libcdr du Document Liberation Project, corrigée pour les
textes, les flèches et les groupes imbriqués des fichiers CorelDRAW 1 et 2
(`libcdr.patch`), et sur un moteur de rendu à lui : la première page, sur blanc, à
150 points par pouce. Vérifié sur 151 documents réels des versions 1, 2 et 11 face à
l'aperçu que CorelDRAW y a enregistré (similarité moyenne 0,977 ; le reste est le
tramage des aperçus et les traits plus fins que leurs pixels), et sur trois fichiers
générés (versions 9 et X4, et CMX) relus par UniConvertor, qui n'a aucun code en
commun avec libcdr, pour la version 9 et le CMX. 6 000 fichiers abîmés : ni plantage ni blocage. **Aucun
document réel des versions 3 à 10, ni de la version 12 et des suivantes, ni CMX n'a
été essayé**, faute d'en avoir. Les textes sont dessinés avec les polices du module
(latin, grec, cyrillique), quelles que soient celles du document. Ne sont pas
dessinés : les textes des CMX, les remplissages PostScript, les lentilles autres que
la transparence simple. Le CCX, forme compressée du CMX, n'est pas lu.

**OpenEXR** (`libexr`, filtre `exrdec`, 14 décembre 2026) manquait sans
qu'aucune ligne de ce document ne le dise. Le filtre repose sur OpenEXRCore,
la bibliothèque C d'OpenEXR 3, construite sans threads ; il lit toutes les
compressions (sans perte : RLE, ZIPS, ZIP, PIZ, ZSTD ; avec perte : PXR24,
B44, B44A, DWAA, DWAB) sauf HTJ2K, que le module refuse avec un message :
OpenEXRCore l'implémente sur OpenJPH, du C++ qui signale ses erreurs par
exceptions, que les side modules ne savent pas rattraper. Il montre l'image
comme un visualiseur à l'exposition 0 : la fenêtre d'affichage (ce que la
fenêtre de données n'y couvre pas est noir), valeurs linéaires bornées à
[0, 1], NaN à 0, courbe sRGB, 8 bits. Il prend R, G, B, ou ceux du premier
calque qui les a tous trois, ou Y, ou l'unique canal ; l'alpha est ignoré, ce
qui revient à composer sur du noir puisque l'EXR est prémultiplié. Une image
tuilée est lue à son niveau de pleine résolution. Ne sont pas couverts : les
images profondes (deep), les canaux sous-échantillonnés (luminance/chroma
Y, RY, BY : n'en montrer que Y passerait une image couleur en gris sans le dire, le filtre refuse donc le fichier avec un message), les
chromaticités autres que celles de Rec. 709.

Les signaux sont seize fichiers générés avec OpenEXR 3.5.5 depuis
`Freedom.png` (`gen_exr_samples.sh`, une compression par fichier, plus tuilé
avec mipmaps, flottants 32 bits avec alpha, calque, fenêtre de données
décalée, luminance seule) et neuf images de test d'OpenEXR lui-même (BSD-3),
dont toutes les valeurs de demi-flottant, NaN et infinis, et les fenêtres
d'affichage qui ne recouvrent que partiellement, ou pas du tout, la fenêtre de
données. `check_exr_samples.py` refait 116 vérifications. Deux écarts avec
ffmpeg, et ce n'est pas notre décodeur qui a tort : ffmpeg ignore l'origine de
la fenêtre d'affichage (`t05`, `t09`, `t13` sortent décalés, alors que le
README d'OpenEXR décrit le placement attendu, que le filtre suit à la
valeur près), et son DWA diffère de celui d'OpenEXR, auquel le filtre est
identique.

**KTX2 / Basis Universal** (`libbasis`, filtre `basisdec`, 15 décembre 2026)
lit les textures compressées du web 3D (glTF) avec le transcodeur de Binomial,
compilé sans exceptions ni RTTI. Il rend la première image (niveau 0, calque
0, face 0), sans l'alpha ; le HDR s'affiche comme l'OpenEXR, à exposition 0.
Un KTX2 dont les texels sont dans un format Vulkan ordinaire, sans Basis, est
refusé avec un message. Les formats Basis n'ont pas de second décodeur à eux,
mais chacun se transcode sans perte vers un format de bloc GPU qui en a :
c'est sur ces transcodages que la vérification compare
(`test_signals/tools/check_basis_samples.py`). Les signaux sont écrits par
`basisu` 2.50 à partir de `Freedom.png` et de `Desk.exr`, sur un seul thread
pour se refaire à l'octet près ; les fichiers de test du dépôt Basis, dont la
licence n'est pas claire, servent en local mais ne sont pas publiés.

**JPEG XT** (`libjpegxt`, filtre `jxtdec`, 18 décembre 2026) : un fichier JPEG XT est d'abord un
JPEG, dont `libjpeg` lit la couche de base ; `libjpegxt` lit aussi ses couches d'extension, avec
`libjpeg-xt`, le logiciel de référence de Thomas Richter (GPL-3.0). Plus de 8 bits (partie 6) sont
ramenés à 8, le HDR (partie 7) est montré à l'exposition 0 comme le Radiance HDR de `simpleimg`
(profils C et D vérifiés ; A et B, que l'encodeur de référence refuse d'écrire pour des raisons de
brevets, n'ont pas de fichier de test), le sans perte (partie 8) rend la source exacte, et la transparence (partie 9) est posée
sur blanc. Le même filtre lit les procédés JPEG que `libjpeg` refuse : 12 bits, sans perte et
hiérarchique. Dix fichiers (`tools/gen_jxt_samples.py`) : échantillons **identiques** à l'outil de la
bibliothèque, HDR compris, et Chrome identique au natif avec les deux solveurs ; sans perte et
16 bits **exacts** face à la source ; JPEG sans perte identique à ffmpeg ; 12 bits à 3/4095 de djpeg.
7 500 fichiers abîmés, sous AddressSanitizer : un défaut de la bibliothèque (son propre outil plante
dessus) quand une ligne du résiduel manque, corrigé par `libjpeg-xt.patch`. **Reste en dehors** : le
CMJN et les images de plus de trois composantes. **Licence GPL-3.0** pour tout le module.

**DICOM** (`dicom`, filtre `dcmdmx`, et `greywin`, 20 décembre 2026) : un démultiplexeur qui renvoie
vers les décodeurs existants, et un filtre de fenêtrage séparé. `dcmdmx` lit le fichier (syntaxes
implicite, explicite petit et gros-boutiste, compressée par deflate ; séquences de longueur
indéfinie) et la première image : il décode lui-même les pixels non compressés et le RLE, et passe
le flux JPEG (baseline, 12 bits, sans perte) à `libjpegxt`, JPEG-LS à `libcharls`, JPEG 2000 et HTJ2K
à `openjpeg`. La couleur sort en RGB (planaire entrelacé, YBR_FULL et 4:2:2 convertis, palette
appliquée) ; le gris sort sur 16 bits, avec la mise à l'échelle et la fenêtre du fichier en
propriétés, et `greywin` — que la session insère d'elle-même — masque, étend le signe, applique les
LUT de modalité et de VOI (LINEAR, LINEAR_EXACT, SIGMOID), inverse le MONOCHROME1 et sort du RGB ;
sans fenêtre, la plage min-max. Le format 16 bits gris et l'identifiant JPEG-LS, absents de GPAC,
sont partagés par valeur avec les trois décodeurs, qui les acceptent depuis `openjpeg` 1.0.11,
`libjpegxt` 1.0.1 et `libcharls` 1.0.10 (lequel sort aussi désormais en RGB les `.jls` en gris, qui ne
s'affichaient pas). Dix-huit fichiers (`tools/gen_dicom_samples.py`, mire du projet écrite par
pydicom puis convertie par DCMTK 3.7.1 et OpenJPEG, sans donnée de patient) : pixels natifs et RLE
**identiques** à pydicom ; images affichées **identiques** à `dcm2img` de DCMTK, sauf les deux JPEG avec
perte (3/255 en baseline, 1/255 en 12 bits, deux DCT inverses) ; JPEG 2000, que DCMTK libre ne lit pas,
identique à Pillow. L'arrondi de la fenêtre et la conversion YBR, que le standard laisse ouverts,
suivent l'arithmétique de DCMTK. 7 200 fichiers abîmés sous AddressSanitizer : un défaut (profondeur
de palette aberrante), corrigé. **Restent en dehors** : les images multiples (la première seule est
montrée), la palette compressée ; le JPEG-LS demande le solveur complet, et un flux JPEG-LS abîmé
arrête `libcharls` au lieu d'être refusé (CharLS signale ses erreurs par exception).

**Audio** — WAV/PCM, AIFF, FLAC, MP1/MP2/MP3, AC-3, AAC (xHE-AAC / USAC compris
depuis le 8 décembre 2026, `libfdkaac`), MPEG-H 3D Audio (`libmpeghdec`), Vorbis, Opus, MIDI,
MOD/XM/S3M/IT (plus ~90 formats tracker via libxmp), WavPack, AMR-NB/WB,
Musepack, DTS, Monkey's Audio, et depuis le 8 décembre 2026 VOC, 8SVX, W64,
RF64, NIST SPHERE, IRCAM, AVR, PAF, XI et CAF (`libsndfile`), et les formats
audio de jeux vidéo — BRSTM, ADX, VAG, AST, APM, ASF, TUN et quelques
centaines d'autres extensions (`libvgmstream`, vgmstream avec ses seuls
décodeurs intégrés : les formats qui passent par mpg123, Vorbis, FFmpeg, CELT
ou Speex ne sont pas couverts). Les sept cités sont vérifiés à l'échantillon
près, ATRAC9 (`.at9`, depuis le 13 décembre 2026) contre le décodeur d'ffmpeg,
hors extension de bande (BEX) ; HCA, BCSTM/BFSTM et CWAV sont compilés mais
sans signal de test. WMA v1 et v2 (`.wma`, depuis le 13 décembre 2026,
`libwma`, le libwma de Rockbox) à 1 ou 2 LSB du décodeur d'ffmpeg ; WMA Pro,
Lossless et Voice non. RealAudio AC-3 (« dnet », `.ra`/`.rm`/`.rma`,
depuis le 13 décembre 2026, `rmdmx` devant `liba52`), y compris en 5.1 ; les
autres codecs RealAudio non. DSD (`.dsf`, `.dff`, depuis le 15 décembre
2026, `libdsd`), l'audio 1 bit du Super Audio CD, converti en PCM 16 bits à
88,2 kHz (96 kHz pour la famille 48 kHz) par `dsd2pcm` puis un second filtre :
mêmes bits lus que WavPack, et sous 18 kHz à 0,7 pas de 16 bits du son exact de
ces bits, calculé par FFT, sur sept fichiers (DSD64 et DSD128, mono à 5.1). Le
décodeur d'ffmpeg, dérivé de `dsd2pcm`, n'est pas une référence indépendante.
Le DFF compressé en DST est refusé avec un message. Dialogic VOX (`.vox`,
`libvox`, décodeur écrit dans le filtre d'après la note d'application de
Dialogic, 8 kHz par défaut comme SoX) : identique échantillon par échantillon
à SoX et à ffmpeg. Publié le 18 décembre 2026 avec aptX et G.729 (voir
`CODECS_STATUS.md`).

**APNG** (`apng`, filtre `apngdec`, publié le 18 décembre 2026) : chaque image
est décodée par libpng puis composée selon ses modes de remplacement et de
mélange ; une image par paquet côté vidéo, la première côté `<img>`. Toutes les
images sont identiques à celles d'ffmpeg et de Pillow sur le fichier d'ffmpeg,
à 0,5 près d'un compositeur flottant écrit d'après la spécification sur celui
de Pillow, et les 61 images de la suite de Philip Taylor donnent ce qu'elle
attend, sauf le gamma. Un fichier abîmé est refusé (il gelait la page avant
`gf_filter_setup_failure`).

**Vidéo** — MPEG-1/2, H.264 (**Main et High** depuis le 20 décembre 2026), HEVC, VVC, AV1, VP8/VP9, Theora, MPEG-4 ASP/Xvid,
**Smacker (SMK)**, et les conteneurs MP4/3GP/M4V, AVI, WebM/MKV, OGG,
**MPEG-TS (TS, M2TS/MTS) et MPEG-PS (VOB, MPG)**, **DV (DV, DIF)**, **DASH (MPD) et HLS (M3U8, segments MP4)**, et dans les AVI et
MOV anciens **Cinepak, Microsoft Video 1 et RLE, QuickTime Animation, RPZA et SMC** ;
**Autodesk Animator (FLI, FLC, FLX)** ; **Apple ProRes 422 et 4444** dans les MOV.

H.264 Main et High (`edge264` et `openh264`, 20 décembre 2026) : jusque-là, seul le
Constrained Baseline se décodait (`h264bsd`), alors que la plupart des fichiers H.264
sont en Main ou en High. `edge264` est **identique à ffmpeg** octet pour octet sur
les quatre flux progressifs essayés, dont une captation 1080p ; c'est lui qui rend
lisibles les vidéos 360 NBA de `test_signals/live360` (démo `h264-360`, avec
`#LIVE360` dans l'adresse). `openh264` (Cisco) n'est exact que sur Constrained
Baseline : sur les images B en mode direct, il s'écarte, jusqu'à 23/255 sur la
captation. **Restent en dehors** : l'entrelacé (PAFF, MBAFF), le 4:2:2, le 4:4:4
et plus de 8 bits, refusés au `configure_pid` par les deux filtres. Voir
`CODECS_STATUS.md`.

DV (`libdv`, 16 décembre 2026), la vidéo des caméscopes MiniDV et Digital8 : fichiers
bruts, AVI de type 1 (le son reste dans les images) et de type 2, MOV. Le HDV est du
MPEG-TS, que `mpegdmx` lit. Le DVCPRO50 et le DVCPRO HD sont refusés.

Codecs vidéo des années 1990 (`simplevid`, 16 décembre 2026) : tous **identiques à
ffmpeg image par image**, sur une trentaine de fichiers. Pour les deux modules, voir
`CODECS_STATUS.md`.

FLI, FLC et FLX (`flic`, 16 décembre 2026) : images **identiques à ffmpeg**, en 256
couleurs comme en 15, 16 et 24 bits.

ProRes (`prores`, 16 décembre 2026) : les six profils, progressifs ou entrelacés, à une
unité près de ffmpeg et du décodeur d'Apple. Lu dans les MOV ; le MXF n'est pas lu.

MPEG-TS et MPEG-PS (`mpegdmx`, 16 décembre 2026) : les deux démultiplexeurs de
GPAC, pour la TNT, HLS, l'AVCHD et le Blu-ray d'un côté, le DVD et le Video CD de
l'autre. Sur six signaux (H.264, HEVC, MPEG-2 et MPEG-1, avec AAC, AC-3 ou MP2),
`check_mpeg_samples.py` compare la sortie à la lecture d'ffmpeg : 100 images sur
100, dans l'ordre, aux mêmes instants et au même format d'écran, mêmes sons sur
chaque canal, et son à moins de 2 ms de sa place. Ne sont pas couverts : le son
LPCM, les flux chiffrés (dont les DVD du commerce), et, quand un TS porte
plusieurs programmes, les vidéos autres que la première. Il faut au moins
`mm_solver_1.0.5` : avant, le solveur n'ouvre pas un fichier en cours de transfert,
et une VOB ne se lit pas.

Ce travail a corrigé d'autres modules : `libmpeg2` 1.0.10 décode un flux venu
d'un démultiplexeur, sans la bordure (1080 lignes et non 1088) et avec le format
des pixels ; `libopusenc` 1.0.11 encode le 5.1 et garde le décalage de départ du
son, comme `libfaac` ; `libmad` 1.0.11 ne retarde plus le son d'une trame ;
`libde265` 1.0.11 lit le HEVC d'un TS ; `isobmff` 1.0.10 ne décale plus une vidéo à
images B recopiée dont le son commence avant l'image.

OMAF et mosaïques 360 en tuiles (21 décembre 2026, `mm_solver_1.0.11` au moins, sur un
`<canvas>` avec l'attribut `interactive` ; sans lui, l'image est montrée à plat). **OMAF** (ISO/IEC 23090-2) : `isobmff` 1.0.11 lit la projection
(équirectangulaire ou cube), le rangement par régions, la rotation et la stéréo (une
seule vue affichée). **SRD** (tuiles d'une session DASH, `#360` à la fin de l'adresse) :
`dashin` lit le manifeste et cesse de télécharger les tuiles sorties du champ ; `tileagg` recolle
celles d'une même image HEVC. `dashin` lit aussi le DASH et le HLS ordinaires, sauf le
HLS en segments TS. Aucun fichier OMAF d'un autre outil n'a été essayé : voir
`CODECS_STATUS.md`.

Smacker (`libsmacker`, 9 décembre 2026) : images et son **identiques à l'octet**
à ceux des décodeurs Smacker d'ffmpeg, sur des fichiers de jeux encodés par RAD
comme sur les signaux générés. Voir `CODECS_STATUS.md`.

---

## 2. Non supporté : bloqué par le runtime du player

Deux filtres sont écrits, compilés et liés, mais **ne se chargent pas dans le
navigateur**. Le blocage vient du solveur pré-construit, pas du format ni de la
bibliothèque. Ce sont les cas les plus proches d'aboutir.

| Formats | Filtre | Cause exacte |
|---|---|---|
| DjVu | `libdjvu` (DjVuLibre) | DjVuLibre décode dans un thread de fond et n'a pas de mode sans thread (`GThreads.h` : « Libdjvu requires thread support »). Les side modules sont mono-thread : `ddjvu_document_decoding_done()` n'est jamais vrai, la page se fige. |
| NSF, GBS, SPC, VGM, AY, GYM, HES, KSS, SAP | `libgme` (game-music-emu) | Le `.wasm` est bien téléchargé mais `gmedec` ne s'enregistre jamais dans le graphe. Piste : un constructeur statique C++ qui échoue avant la chaîne d'enregistrement. |

`setjmp`/`longjmp` et les exceptions C++ ne bloquent plus : `libcdr` et `libmupdf` s'en
servent avec les solveurs publiés, tels quels. Tout est compilé en
`-sSUPPORT_LONGJMP=wasm` (et `-fwasm-exceptions` pour le C++), et le module lie lui-même ce que
le solveur n'exporte pas (`emscripten_setjmp.o` et `__c_longjmp.o` de `libemcc`, et pour le
C++ `libc++`, `libc++abi`, `libunwind`). Un module qui apporte sa bibliothèque C++ doit
l'isoler de celle du solveur (`-Bsymbolic` et un autre espace de noms, voir
`libcdr/CMakeLists.txt`) : un symbole défini des deux côtés est pris chez le solveur, sans
un mot.

Pour DjVu, il faut soit un solveur construit avec `-pthread`, soit un correctif de
DjVuLibre qui décode sans thread, comme pour `davs2`.

---

## 3. Non supporté : bibliothèque déjà construite, filtre à écrire

`build_thirdparties.sh` construit déjà ces bibliothèques ; il ne manque que le
filtre. C'est le travail le plus rentable de la liste.

Aucune bibliothèque n'attend plus son filtre. Les neuf lignes de ce tableau ont été traitées : JPEG XT
a son filtre `libjpegxt` depuis le 18 décembre 2026 (voir §1), Speex (`libspeex`) et
TTA (`libtta`) ont leur filtre et leur test (voir `CODECS_STATUS.md`), JPEG XR, PGF, PSD et XCF
ont désormais leur filtre, MSP passe par `librecoil`, et PCX/TGA/SGI/PNM/XBM
sont servis par `simpleimg`.

---

## 4. Non supporté : décodeur libre existant, hors du dépôt

Rien n'est construit, mais une implémentation autonome existe et le portage est
du travail balisé. AVS2 (`libdavs2`), AVS3 (`libuavs3d`) et MPEG-5 EVC (`libxevd`)
en sont sortis : voir `CODECS_STATUS.md`.

| Format | Décodeur autonome |
|---|---|
| Dirac / VC-2 | `vc2-reference` (BBC) |
| VTF | VTFLib — **construit mais inutilisable** : réclame `libtxc_dxtn`, absent du dépôt |
| NITF | `nitro` — **construit mais inutilisable** : coda-oss refuse une cible 32 bits (`Unexpected Pointer Size: 4 Bytes`) |
| RealAudio (Cook) | `libcook` de Rockbox : comme pour WMA (passé au §1 le 13 décembre 2026), seule la colle de lecture appelle l'API codec de Rockbox, pas le cœur décodeur. Le conteneur est déjà lu par `rmdmx` (RealAudio AC-3, 13 décembre 2026), qui reconnaît Cook ; il manque un signal publiable, aucun encodeur libre n'existant (`real/ra_cook.rm` de FATE, contenu et droits inconnus) |
| Shorten | implémentations éparses, à évaluer |
| ~~VOX (ADPCM Dialogic)~~ — fait le 18 décembre 2026 (`libvox`, §1) | `libsndfile` sait le lire, mais le filtre `libsndfile` ne le déclare pas : flux nu sans en-tête, dont la fréquence serait à fixer par défaut, la page ne sachant pas passer d'argument de filtre. Les dix autres formats de libsndfile sont passés au §1 le 8 décembre 2026 |

---

## 5. Non supporté : pas d'implémentation libre

Aucun décodeur libre n'existe, ou seulement à l'intérieur de ffmpeg — que ce
dépôt n'utilise pas comme couche de décodage générale (il n'en construit que des
sous-ensembles ciblés).

**Image** — ART (AOL), CD5 (Chasys), CPT (Corel PHOTO-PAINT), CLIP (Clip Studio),
PDN (Paint.NET), procreate, PXM (Pixelmator), PXZ (Pixlr), QFX, MAX (PaperPort),
PI2 (Portrait Innovations), EGT, C4 (JEDMICS), CIT, PX, SCT, CPL.

**Audio** — OptimFROG (OFR/OFS/OFF), LA, RKAU, TAK, VQF (TwinVQ), OTS, DWD,
SMP, MOD tracker exotiques non couverts par libxmp, AT3 (ATRAC3), AW, QAU, PSF,
THD (Dolby TrueHD, ffmpeg uniquement), RealAudio (voir §4), SWA, GSM,
MPC déjà couvert. BRSTM, AST, CWAV/BCWAV et VOX sont passés au §4 le
8 décembre 2026, VOC au §1 (`libsndfile`) ; BRSTM, AST et CWAV/BCWAV ont suivi
au §1 le même jour (`libvgmstream`).

**Vidéo** — Bink (BIK/BK2), RealVideo (RM/RMVB), WMV/VC-1, NSV,
Indeo, THP (Nintendo), ROQ, STR (PlayStation), BRAW (Blackmagic), DVR-MS,
WTV, GMV, NOA, CAM, DAT. L'AVCHD est passé au §1 : c'est du M2TS.

**Document** — DOC/DOCX, ODT, RTF, WPD, WPS, PAGES, HWP, LWP, AMI, SDW, 602,
CWK, MCW, TMDX, et l'essentiel des formats bureautiques : ils demandent une suite
complète, pas un décodeur.

---

## 6. Hors périmètre par nature

Ces entrées de la page ne sont pas des flux à décoder :

- **Texte et balisage** : TXT, MD, HTML/XHTML, XML, CSV, LOG, TeX, Troff, INFO,
  DocBook, DITA, N-Triples… — ils s'affichent, ils ne se décodent pas.
- **Livres et publications** : KPUB, BBeB — du HTML empaqueté, sans lecteur
  libre. EPUB, FB2 et MOBI sont au §1 : leur première page est rendue.
- **Conteneurs déjà démuxés** : AVI, MKV, MOV, MP4, ASF, OGG, WebM, 3GP —
  le contenu dépend du codec transporté.
- **Métadonnées et annexes** : Exif (la bibliothèque `libexif` est construite,
  mais ce sont des métadonnées, pas une image), SF2/SF3/SF4 (banques de sons),
  playlists M3U, MBP, ACL, TORRENT, sous-titres.
- **Partitions** : ABC, LilyPond, MusicXML, MEI, Finale, Sibelius — de la
  notation, pas du son. Seul MIDI est décodé, parce qu'il se synthétise.

---

## Résumé chiffré

| | Formats |
|---|---|
| Supportés | ~150 (dont ~500 variantes rétro via RECOIL et ~90 tracker via libxmp) |
| Bloqués par le runtime, filtre déjà écrit | 2 bibliothèques (§2) |
| Bibliothèque prête, filtre à écrire | 0 (§3) |
| Décodeur libre existant, à intégrer | ~6 (§4) |
| Sans implémentation libre | ~54 (§5) |
| Hors périmètre | ~120 (§6) |

Hors de la page Wikipedia, les musiques de jeux vidéo (NSF, GBS, SPC, VGM,
AY, HES, KSS, SAP, aujourd'hui bloquées au §2 par game-music-emu) ont une
issue sans toucher au solveur : Rockbox en porte une version entièrement en C
(`libgme`, `libspc`, `libasap`), dont seule la couche de lecture appelle son
API, comme pour WMA.
