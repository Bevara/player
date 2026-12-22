import JSZip = require("jszip");
import { addScriptDirectoryAndExtIfNeeded, launchNoWorker, sendMessageNoWorker, UniversalFn, isConsoleRelay, accessorDirectories, preferNative, createWorker, nativeMedia, sourceForSolver, sourceUnlikeOutput, bvrSource, loaderReadsSource } from "./UniversalFns";
import { MetadataState, readMetadata, isMetadataMessage, Metadata, MetadataOptions } from "./Metadata";
const version = require("../version.js").version;
import '@ungap/custom-elements';

/* The type given to the output blob, by the extension of the output file.
 * WebKit (Safari on macOS and on iPhone) plays a blob: URL only when its type
 * names a format it reads: typed application/octet-stream, what loader.js
 * gives a blob when the message names no mime_type, it fails with
 * MEDIA_ERR_SRC_NOT_SUPPORTED. Chrome sniffs the bytes and plays both. Any
 * other output keeps octet-stream. */
const outputTypes: { [out: string]: string } = {
    wav: "audio/wav",
    mp4: "audio/mp4",
    m4a: "audio/mp4",
    mp3: "audio/mpeg"
};

class UniversalAudio extends HTMLAudioElement implements UniversalFn {
    using: string;
    memory: Uint8Array;

    with: string;

    entry: any;
    module: any;

    using_attribute: string = "";
    with_attribute: string[] = [];
    print_attribute: Element | null;
    error_attribute: Element | null;

    out = "wav";
    scriptDirectory = document.currentScript ? this.initScriptDirectory((document.currentScript as any).src) : "";
    useCache = false;
    useWorker = false;
    printProgess = false;
    cache = null;
    worker = null;
    script = null;
    core = null;

    urlToRevoke = [];

    timings: any = null;
    private _decodingPromise: Promise<string>;

    private _messageHandlerNoWorker = null;

    private initScriptDirectory(src: string) {
        if (src.indexOf('blob:') !== 0) {
            return src.substr(0, src.replace(/[?#].*/, "").lastIndexOf('/') + 1);
        } else {
            return '';
        }
    }

    get decodingPromise() {
        return this._decodingPromise;
    }

    /* What the file says of itself: camera, date, patient... - see Metadata.ts.
     * A promise that always settles, whenever it is asked for: before the
     * decoding, during it or after it. The "metadata" event tells when they
     * arrive. */
    metadata(options?: MetadataOptions): Promise<Metadata> {
        return this.metadataState.metadata(options);
    }

    private metadataState = new MetadataState(this, async source => {
        const session = await this.universal_decode(source) as any;
        return session ? readMetadata(this, session.js, session.message) : { available: false, reason: "native" };
    });
    onSessionError = (e: Error) => this.metadataState.fail(e);

    properties(props: string[]) {
        const message = {
            event: "get_properties",
            properties: props
        };

        return this.sendMessage(message);
    }

    set enable_reporting(value: boolean) {
        const message = {
            event: "set_properties",
            properties: { "enable_reporting": value }
        };

        this.sendMessage(message);
    }

    sendMessage(message) {
        return this.worker ? this.sendMessageWorker(message) : sendMessageNoWorker(this, message);
    }

    sendMessageWorker(message) {
        if (this.worker) {
            this.worker.postMessage(message);

            this.worker.addEventListener('message', m => {
                return m.data;
            });
        }
    }

    dataURLToSrc(blob, cached) {
        if (!blob) return;
        if (this.useCache && this.cache && !cached) {
            this.cache.put(this.src, new Response(blob));
        }

        this.src = URL.createObjectURL(blob);
    }

    processMessages(self, core, resolve) {
        if (("exit_code" in core) && !isConsoleRelay(core)) {
            self.metadataState.ended(core, self.useCache && self.cache);
            if (core.timings) {
                self.timings = core.timings;
                self.dispatchEvent(new CustomEvent('sessionend', { detail: core.timings }));
            }
            if (core.blob) {
                self.dataURLToSrc(core.blob, false);
                resolve(self.src);
            } else {
                resolve(null);
            }
        }


        function clear_text(text) {
            return text
                .replaceAll("[37m", '')
                .replaceAll("[0m", '');
        }

        if (core.print) {
            if (self.print_attribute) {
                (self.print_attribute as any).value += clear_text(core.print) + "\n";
            } else {
                console.log(core.print);
            }
        }

        if (core.printErr) {
            if (self.error_attribute) {
                (self.error_attribute as any).value += clear_text(core.printErr) + "\n";
            } else {
                console.log(core.printErr);
            }

        }

    }


    launchWorker(script, message, resolve, reject) {
        const worker = createWorker(this, script);
        if (worker) {
            worker.postMessage(message);

            worker.addEventListener('error', e => this.metadataState.fail(new Error("the worker failed: " + e.message)));
            worker.addEventListener('message', m => {
                if (isMetadataMessage(m.data)) {
                    this.metadataState.told(m.data.metadata, m.data.metadataError);
                    return;
                }
                this.processMessages(this, m.data, resolve);
            });
        }

        this.worker = worker;
    }

    async universal_decode(metadataOf?: string): Promise<string> {
        return this.metadataState.watch(!metadataOf, async (main_resolve, main_reject) => {
            const source = metadataOf || this.src;
            if (this.useCache && !metadataOf) {
                try {
                    this.cache = this.cache || await caches.open('universal-audio_'+version);
                } catch (e) { }
                const cachedImg = this.cache && await this.cache.match(source);
                if (cachedImg) {
                    /* typed again: an entry stored before the output had a
                     * type reads back as application/octet-stream */
                    const type = outputTypes[this.out];
                    const cachedImgData = type ? new Blob([await cachedImg.blob()], { type: type }) : await cachedImg.blob();
                    this.metadataState.cached(this.cache);
                    this.dataURLToSrc(cachedImgData, true);
                    main_resolve(this.src);
                    return;
                }
            }

            let mime = "";
            let head_url: URL = null;
            try {
              head_url = new URL(source);
            } catch { /* src relatif : pas de HEAD, la session le résoudra */ }
            try {
              if (head_url && head_url.protocol === 'blob:') {
                // We can't fetch head of a blob
                const response = await fetch(source);
                mime = response.headers.get("Content-Type");
              } else if (head_url && (head_url.protocol === 'http:' || head_url.protocol === 'https:')) {
                const response = await fetch(source, { method: 'HEAD' });
                mime = response.headers.get("Content-Type");
              }
            } catch {
              /* Le navigateur a refusé la requête elle-même (source absente, hors CORS,
               * réseau) : la session GPAC échouerait de la même façon, mais sans jamais
               * rendre la main — httpin reprogramme indéfiniment une session dont le
               * fetch a été rejeté, et le module reste avec une requête en vol. C'est ce
               * qui, sur un signal de test non publié, faisait expirer le test concerné
               * PUIS échouer tous les suivants de la page (le `libgpac` global est
               * remplacé au chargement du solveur suivant : les rappels de la requête
               * restée en vol lèvent alors `_get_fetcher is not a function`). Échouer
               * tout de suite, et le dire. */
              console.log("failed to fetch head of the content " + source);
              if (head_url && (head_url.protocol === 'http:' || head_url.protocol === 'https:')) {
                main_reject(new Error("cannot fetch " + source + " (missing, blocked by CORS, or network error)"));
                return;
              }
            }



            let src = source;
            let js = null;
            let wasmBinaryFile = null;
            let dynamicLibraries: string[] = [];
            let bvrDecoders: string[] = [];

            if ((source && source.endsWith(".bvr")) || mime == "application/x-bevara") {
                const jszip = new JSZip();
                const fetched_bvr = await fetch(source);

                if (!fetched_bvr.ok) {
                    main_reject();
                    return;
                }

                const zip = await jszip.loadAsync(fetched_bvr.blob());
                const metadata = await zip.file("meta.json").async("string");
                const json_meta = JSON.parse(metadata);
                this.core = json_meta.core;

                const getURLData = async (name) => {
                    if (Array.isArray(name)) {
                        const blobs = await Promise.all(name.map(x => zip.file(x).async("blob")));
                        const urls = blobs.map(x => URL.createObjectURL(x));
                        this.urlToRevoke = this.urlToRevoke.concat(urls);
                        return urls;
                    } else if (typeof name == 'string') {
                        const blob = await zip.file(name).async("blob");
                        const url = URL.createObjectURL(blob);
                        this.urlToRevoke.push(url);
                        return url;
                    }
                    return null;
                };

                src = bvrSource(await getURLData(json_meta.source) as string, json_meta.source);
                js = await getURLData(json_meta.core + ".js");
                wasmBinaryFile = await getURLData(json_meta.core + ".wasm");
                bvrDecoders = json_meta.decoders;
                dynamicLibraries = (await getURLData(json_meta.decoders.map(x => x + ".wasm")) as string[]);
            }
            const scriptDirectory = accessorDirectories(this);

            if (this.getAttribute("using")) {
                this.core = this.getAttribute("using");
                js = await addScriptDirectoryAndExtIfNeeded(scriptDirectory, this.getAttribute("using"), ".js");
                wasmBinaryFile = await addScriptDirectoryAndExtIfNeeded(scriptDirectory, this.getAttribute("using"), ".wasm");
            }

            if (this.getAttribute("js")) {
                //Overwrite js attribute
                js = await addScriptDirectoryAndExtIfNeeded(scriptDirectory, this.getAttribute("js"), "");
            }

            if (this.getAttribute("with")) {
                const all_using = await Promise.all(this.getAttribute("with").split(';').map(x => addScriptDirectoryAndExtIfNeeded(scriptDirectory, x, ".wasm")));
                dynamicLibraries = dynamicLibraries.concat(all_using);
            }

            const useWebcodec = this.getAttribute("use-webcodec") == "";
            const withAttr = this.getAttribute("with") || "";
            const readsWave = withAttr.indexOf("rfpcm") !== -1 || bvrDecoders.some(x => x.indexOf("rfpcm") === 0);
            const hasOpusEncoder = withAttr.indexOf("libopusenc") !== -1;
            const hasAacEncoder = withAttr.indexOf("libfaac") !== -1;
            // the module is libmp3lame_1; liblame is the name of its repository
            const hasMp3Encoder = /lib(mp3)?lame/.test(withAttr);
            /* Un encodeur audio liste dans "with" n'est utilise que si on lui
             * demande explicitement ce codec : mp4mx accepte le PCM tel quel
             * (ipcm), le graphe passerait donc a cote de l'encodeur. Pas de
             * contrainte pour une sortie wav (elle serait impossible a
             * satisfaire, aucun decodeur du codec produit n'etant charge). */
            const audioTranscode = (this.out == "wav") ? null
                : (useWebcodec || hasAacEncoder) ? "c=aac"
                    : hasOpusEncoder ? "c=opus"
                        : hasMp3Encoder ? "c=mp3" : null;

            const message: any = {
                event: "init",
                metadata: true,
                module: {
                    dynamicLibraries: dynamicLibraries,
                    noInitialRun: true,
                    noExitRuntime: true

                },
                wasmBinaryFile: wasmBinaryFile,
                /* rfpcm reads WAVE files, and tells them by their first bytes;
                 * without it a .wav keeps its name, and the full solver copies it */
                src: readsWave ? sourceUnlikeOutput(sourceForSolver(src), this.out) : sourceForSolver(src),
                dst: "out." + this.out,
                /* preload-source : source chargee en memoire avant la session, comme
                 * pour la video ; sans cela httpin la telecharge pendant la session et
                 * le temps de reseau se retrouve dans la mesure de decodage.
                 * Always for a source httpin cannot read: a blob: URL, which is what
                 * a .bvr container gives (see loaderReadsSource). */
                preload: this.getAttribute("preload-source") == "" || loaderReadsSource(src),
                transcode: audioTranscode ? [audioTranscode] : null,
                useWebcodec: useWebcodec,
                showStats: this.getAttribute("stats"),
                showGraph: this.getAttribute("graph"),
                showReport: this.getAttribute("report"),
                showLogs: this.getAttribute("logs"),
                print: this.getAttribute("print"),
                printErr: this.getAttribute("printErr"),
                noCleanupOnExit: this.getAttribute("noCleanupOnExit"),
                mime_type : outputTypes[this.out] || null
            };

            if (metadataOf) {
                /* for readMetadata(): the session to run, or none */
                main_resolve((js ? { js: js, message: message } : null) as any);
                return;
            }

            if (!js) {
                this.metadataState.noSolver();
                console.log("Warning! no accessor is used on the universal, using a usual tag instead...");
                main_resolve(this.src);
                return;
            }
            try {
                this.getAttribute("use-worker") == "" ? this.launchWorker(js, message, main_resolve, main_reject) : launchNoWorker(this, js, message, main_resolve);
            } catch (e) {
                main_reject();
            }
        });
    }


    connectedCallback() {
        if (this.scriptDirectory.indexOf('blob:') !== 0) {
            this.scriptDirectory = this.scriptDirectory.substr(0, this.scriptDirectory.replace(/[?#].*/, "").lastIndexOf('/') + 1);
        } else {
            this.scriptDirectory = '';
        }

        this.metadataState.begin(this.src);
        this._decodingPromise = this.nativeOrUniversal();
    }

    /* True once the browser turned out to play the source itself: no wasm was
     * fetched, src plays as is. */
    native = false;

    /* registry="..." without "force": the browser is given the first try, and
     * the solver and filters are only fetched from the registry if it fails. */
    private async nativeOrUniversal(): Promise<string> {
        if (preferNative(this) && await nativeMedia(this)) {
            this.native = true;
            this.metadataState.shownByBrowser();
            this.dispatchEvent(new CustomEvent('native'));
            return this.src;
        }
        return this.universal_decode();
    }

    disconnectedCallback() {
        this.metadataState.removed();
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }

        this.urlToRevoke.forEach(x => URL.revokeObjectURL(x));

        if (this.script) {
            const core = this.getAttribute("using");
            document.head.removeChild(this.script);
            this.script = null;
            if ((window as any)[core]) {
                (window as any)[core] = null;
            }

        }
    }

    attributeChangedCallback(name: string, oldValue: string, newValue: string) {
        if (oldValue === newValue) return;
        switch (name) {
            case 'src':
                break;
            case 'using':
                this.using_attribute = this.getAttribute("using");
                break;
            case 'with':
                this.with_attribute = this.getAttribute("with").split(';').map(x => x + ".wasm");
                break;
            case 'print':
                this.print_attribute = document.querySelector(this.getAttribute("print"));
                break;
            case 'printerr':
                this.error_attribute = document.querySelector(this.getAttribute("printerr"));
                break;
            case 'out':
                this.out = this.getAttribute("out");
                break;
            case 'use-cache':
                this.useCache = true;
                break;
            case 'use-worker':
                this.useWorker = true;
                break;
            case 'progress':
                this.printProgess = true;
                break;
            case 'script-directory':
                this.scriptDirectory = this.getAttribute("script-directory");
                break;
        }
    }

    static get observedAttributes() { return ['src', 'registry', 'force', 'using', 'with', 'print', 'printerr', 'out', 'use-cache', 'progress', 'script-directory', 'use-worker', "debug", "use-webcodec"]; }
}

if (!customElements.get('universal-audio_'+version)) {
    customElements.define('universal-audio_'+version, UniversalAudio, { extends: 'audio' });
}

export { UniversalAudio };
