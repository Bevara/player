import JSZip = require("jszip");
import { addScriptDirectoryAndExtIfNeeded, launchNoWorker, sendMessageNoWorker, setupProgressive, launchProgressive, UniversalFn, isConsoleRelay, accessorDirectories, preferNative, createWorker, nativeMedia, sourceForSolver, mediaSourceType, bvrSource, loaderReadsSource } from "./UniversalFns";
import { MetadataState, readMetadata, isMetadataMessage, Metadata, MetadataOptions } from "./Metadata";
const version = require("../version.js").version;
import '@ungap/custom-elements';

/* Whether this browser's WebCodecs can encode AAC-LC, asked once per page.
 * "use-webcodec" used to mean "c=aac" for the sound unconditionally, but
 * WebCodecs encoders are optional: Chromium as Debian ships it encodes Opus
 * and not AAC. The session then dropped the audio track ("Codec/Profile not supported for filter wcenc") and, in
 * progressive mode, the page froze. 44100 and 48000 Hz are the two rates
 * Chrome's AAC encoder takes (see enc_webcodec.c); a browser that takes
 * neither cannot encode the usual sources. */
let wcAacSupport: Promise<boolean> | null = null;
function webcodecEncodesAac(): Promise<boolean> {
    if (!wcAacSupport) {
        const AE = (window as any).AudioEncoder;
        if (!AE || typeof AE.isConfigSupported !== "function") {
            wcAacSupport = Promise.resolve(false);
        } else {
            const probe = (sampleRate: number) => AE.isConfigSupported({ codec: "mp4a.40.2", sampleRate: sampleRate, numberOfChannels: 2, bitrate: 128000 })
                .then((r: any) => !!(r && r.supported), () => false);
            wcAacSupport = Promise.all([probe(48000), probe(44100)]).then(r => r[0] || r[1]);
        }
    }
    return wcAacSupport;
}

/* The type of the output, out.mp4, given to the blob the element plays.
 * WebKit (Safari on macOS and on iPhone) plays a blob: URL only when its type
 * names a format it reads: typed application/octet-stream, what loader.js
 * gives a blob when the message names no mime_type, it fails with
 * MEDIA_ERR_SRC_NOT_SUPPORTED. Chrome sniffs the bytes and plays both. */
const outputType = "video/mp4";

class UniversalVideo extends HTMLVideoElement implements UniversalFn {
    using: string;
    memory: Uint8Array;

    with: string;

    entry: any;
    module: any;

    using_attribute: string = "";
    with_attribute: string[] = [];
    print_attribute: Element | null;
    error_attribute: Element | null;

    out = "mp4";
    scriptDirectory = document.currentScript? this.initScriptDirectory((document.currentScript as any).src) :"";
    useCache = false;
    fromCache = false;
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

    private initScriptDirectory(src:string){
        if (src.indexOf('blob:') !== 0) {
            return src.substr(0, src.replace(/[?#].*/, "").lastIndexOf('/')+1);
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

    properties(props : string[]){
        const message = {
            event: "get_properties",
            properties: props
        };

        return this.sendMessage(message);
    }

    set enable_reporting(value :boolean){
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


        this.fromCache = !!cached;

        this.src = URL.createObjectURL(blob);
        this.dispatchEvent(new CustomEvent('ready', { detail: { cached: !!cached } }));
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
            }else{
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


    launchWorker(script, message, resolve) {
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
                    this.cache = this.cache || await caches.open('universal-video_'+version);
                } catch (e) { }
                const cachedImg = this.cache && await this.cache.match(source);
                if (cachedImg) {
                    /* typed again: an entry stored before the output had a
                     * type reads back as application/octet-stream */
                    const cachedImgData = new Blob([await cachedImg.blob()], { type: outputType });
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

            if ((source && source.endsWith(".bvr")) || mime == "application/x-bevara") {
                const jszip = new JSZip();
                const fetched_bvr = await fetch(source);

                if (!fetched_bvr.ok) {
                    main_reject("");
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
                const all_using = await Promise.all(this.getAttribute("with").split(';').map(x => addScriptDirectoryAndExtIfNeeded(scriptDirectory, x,".wasm")));
                dynamicLibraries = dynamicLibraries.concat(all_using);
            }

            const isProgressive = this.getAttribute("progressive") == "";
            const decodeOnly = this.getAttribute("decode-only") == "";
            const wcAttr = this.getAttribute("use-webcodec");
            /* use-webcodec        -> encoder and decoder
             * use-webcodec="enc"  -> the encoder alone
             * use-webcodec="dec"  -> the decoder alone
             * The role is always passed explicitly, so the solver's own
             * default for a bare flag (the encoder, since 1.0.3) never
             * applies to a page. Ask for "enc" when transcoding a codec
             * WebCodecs cannot decode: wcdec puts itself forward for any
             * track the resolver offers it, fails to initialise on such a
             * codec (Theora, VVC) and does not hand back to the wasm decoder
             * named in "with". */
            const webcodecRole = (wcAttr === "enc" || wcAttr === "dec" || wcAttr === "both") ? wcAttr : "both";
            const useWebcodec = wcAttr === "" || wcAttr === "both" || wcAttr === "enc" || wcAttr === "dec";
            const hasWcEncoder = useWebcodec && webcodecRole !== "dec";
            const withAttr = this.getAttribute("with") || "";
            const hasOpusEncoder = withAttr.indexOf("libopusenc") !== -1;
            /* AAC through WebCodecs when the browser has that encoder, else
             * Opus when libopusenc_1 is listed, else no audio encoder at all:
             * the sound is then remuxed as it is, and progressive playback
             * (which needs it re-encoded for MSE) gives way to the whole-file
             * decode below. */
            const wcAac = hasWcEncoder ? await webcodecEncodesAac() : false;
            if (hasWcEncoder && !decodeOnly && !wcAac) {
                console.log('Warning! this browser\'s WebCodecs cannot encode AAC'
                    + (hasOpusEncoder ? ', the sound is encoded to Opus by libopusenc_1 instead.'
                        : ' - the sound is not re-encoded; add "libopusenc_1" to "with" to encode it to Opus.'));
            }
            const audioTranscode = wcAac ? "c=aac" : (hasOpusEncoder ? "c=opus" : null);

            const message: any = {
                event:"init",
                metadata: true,
                module: {
                    dynamicLibraries: dynamicLibraries ,
                    noInitialRun: true,
                    noExitRuntime: true

                },
                wasmBinaryFile: wasmBinaryFile,
                src : sourceForSolver(src),
                dst: decodeOnly ? null : "out.mp4",
                mime_type: decodeOnly ? null : outputType,
                decodeOnly: decodeOnly,
                /* preload-source : source chargee en memoire avant la session
                 * (bancs de mesure), voir loader.js. Always for a source httpin
                 * cannot read: a blob: URL, which is what a .bvr container
                 * gives (see loaderReadsSource). */
                preload: this.getAttribute("preload-source") == "" || loaderReadsSource(src),
                /* Bare "c=avc" - loader.js already gates the
                 * "wcenc:" prefix behind useWebcodec itself (registers/expects
                 * the wcenc filter only when use-webcodec is set). Hardcoding
                 * "wcenc:c=avc" here bypassed that
                 * gating and requested wcenc regardless of use-webcodec - only
                 * worked by accident when an earlier use-webcodec test in the
                 * same page left wcenc registered, and failed with "Failed to
                 * find filter wcenc:c=avc" otherwise (confirmed via a
                 * video tag without use-webcodec, run in
                 * isolation). */
                /* MSE ne sait pas lire l'audio d'origine (Vorbis par exemple)
                 * remuxe tel quel dans un mp4 : on demande donc aussi un codec
                 * audio, quand un encodeur est disponible.
                 *
                 * Ce reglage s'appliquait au seul mode progressif : hors de ce
                 * mode, demander un second codec faisait tourner la session
                 * indefiniment. La cause etait dans le solver - GPAC resout un
                 * lien a travers les *registres* de filtres, et comme "c=avc"
                 * et "c=aac" instancient tous deux wcenc, le PID audio
                 * resolvait sa chaine vers l'instance video puis se trouvait
                 * sans destination. Corrige dans mm_solver 1.0.4, donc les deux
                 * modes demandent desormais la meme chose. */
                transcode: decodeOnly ? null : (audioTranscode ? ["c=avc", audioTranscode] : ["c=avc"]),
                useWebcodec: useWebcodec,
                webcodecRole: webcodecRole,
                showStats: this.getAttribute("stats"),
                showGraph: this.getAttribute("graph"),
                showReport: this.getAttribute("report"),
                showLogs: this.getAttribute("logs"),
                print:this.getAttribute("print"),
                printErr:this.getAttribute("printErr"),
                noCleanupOnExit:this.getAttribute("noCleanupOnExit"),
                test : this.getAttribute("test")
            };

            if (metadataOf) {
                /* for readMetadata(): the session to run, or none */
                main_resolve((js ? { js: js, message: message } : null) as any);
                return;
            }

            if (!js){
                this.metadataState.noSolver();
                console.log("Warning! no accessor is used on the universal, using a usual tag instead...");
                main_reject(this.src);
                return;
            }
            try {
                if (isProgressive) {
                    /* The source audio (e.g. Vorbis) cannot be remuxed as-is:
                     * MSE rejects it outright ("audio object type 0xdd does not
                     * match what is specified in the mimetype"), so it has to be
                     * re-encoded to something MSE accepts inside mp4. Two routes,
                     * both verified with MediaSource.isTypeSupported:
                     *   - use-webcodec makes "wcenc" available -> AAC
                     *   - libopusenc_1 in "with" makes "encopus" available -> Opus
                     * MP3 is not an option: 'codecs="mp3"' in an mp4 mime type is
                     * rejected by Chrome's MSE. */
                    const videoCodec = this.getAttribute("codecs") || "avc1.640028";
                    const audioCodec = this.getAttribute("audio-codecs")
                        || (audioTranscode === "c=aac" ? "mp4a.40.2"
                            : audioTranscode === "c=opus" ? "opus" : null);
                    let mime = 'video/mp4; codecs="' + videoCodec
                        + (audioCodec ? ',' + audioCodec : '') + '"';
                    if (!audioTranscode) {
                        console.log('Warning! progressive playback has no MSE-compatible audio encoder available - add "libopusenc_1" to "with" (Opus) or the "use-webcodec" attribute (AAC). Falling back to whole-file decode.');
                    }
                    const mse = mediaSourceType();
                    /* Chrome and Firefox take "opus"; WebKit refuses it and
                     * only takes "Opus", the name of the mp4 sample entry -
                     * it compares codecs with the case they are written in. */
                    if (mse && audioCodec === "opus" && !mse.isTypeSupported(mime)) {
                        mime = mime.replace(',opus"', ',Opus"');
                    }
                    if (!audioTranscode || !mse || !mse.isTypeSupported(mime)) {
                        console.log('Warning! progressive playback unavailable for "' + mime + '", falling back to whole-file decode');
                        this.getAttribute("use-worker") == "" ? this.launchWorker(js, message, main_resolve) : launchNoWorker(this, js, message, main_resolve);
                    } else {
                        /* Fallback at run time. The checks above only catch
                         * what can be known before starting; a browser can
                         * still accept the mime type and then refuse the
                         * stream, and a source without an audio track never
                         * produces a segment at all - its session does not end
                         * either (measured: theora_short.ogv, 4 s long, still
                         * running after 60 s). Each of those left a black
                         * player. Now any of them stops the progressive
                         * session and decodes the whole file instead, as if
                         * "progressive" had not been asked for.
                         *
                         * progressive-timeout="<seconds>" bounds the wait for
                         * the first segment (30 s by default; the first one
                         * lands after about 2 s on a 400p Theora+Vorbis
                         * trailer). */
                        const timeoutAttr = parseFloat(this.getAttribute("progressive-timeout"));
                        const timeoutS = timeoutAttr > 0 ? timeoutAttr : 30;
                        let fellBack = false;
                        let firstSegmentTimer = null;
                        const fallback = (reason: string) => {
                            if (fellBack) return;
                            fellBack = true;
                            if (firstSegmentTimer) clearTimeout(firstSegmentTimer);
                            /* removed from the page meanwhile: nothing to play into */
                            if (!this.isConnected) { progressive.detach(); return; }
                            console.log('Warning! progressive playback failed (' + reason + '), falling back to whole-file decode');
                            const resumeAt = this.currentTime || 0;
                            progressive.detach();
                            try { sendMessageNoWorker(this, { event: "destroy" }); } catch (e) { }
                            const fileMessage = { ...message, progressive: false };
                            delete fileMessage.onProgress;
                            delete fileMessage.onProgressDone;
                            if (resumeAt > 0) {
                                this.addEventListener('loadedmetadata', () => { this.currentTime = resumeAt; }, { once: true });
                            }
                            this.dispatchEvent(new CustomEvent('progressivefallback', { detail: { reason: reason } }));
                            this.getAttribute("use-worker") == "" ? this.launchWorker(js, fileMessage, () => {}) : launchNoWorker(this, js, fileMessage, () => {});
                        };
                        const progressive = setupProgressive(this, mime, fallback);
                        firstSegmentTimer = setTimeout(() => {
                            if (!progressive.segments) fallback('no segment after ' + timeoutS + ' s');
                        }, timeoutS * 1000);
                        /* self.src is already the MediaSource object URL, set
                         * synchronously by setupProgressive - the element is
                         * playable as soon as the first segment lands, so this
                         * resolves now rather than at end of transcode. */
                        main_resolve(this.src);
                        launchProgressive(this, js, message, () => {
                            if (!fellBack && !progressive.segments) fallback('the session ended without a segment');
                        }, progressive);
                    }
                } else {
                    this.getAttribute("use-worker") == "" ? this.launchWorker(js, message, main_resolve) : launchNoWorker(this, js, message, main_resolve);
                }
            }catch(e){
                main_reject();
            }
        });
    }


    /* True once the browser turned out to play the source itself: no wasm was
     * fetched, src plays as is. */
    native = false;

    connectedCallback() {
        this.metadataState.begin(this.src);
        this._decodingPromise = this.nativeOrUniversal();
    }

    /* registry="..." without "force": the browser is given the first try, and
     * the solver and filters are only fetched from the registry if it fails. */
    private async nativeOrUniversal(): Promise<string> {
        if (preferNative(this)) {
            if (await nativeMedia(this)) {
                this.native = true;
                this.metadataState.shownByBrowser();
                this.dispatchEvent(new CustomEvent('native'));
                this.dispatchEvent(new CustomEvent('ready', { detail: { cached: false, native: true } }));
                return this.src;
            }
            /* A source of which the browser only reads the sound would be
             * heard, with autoplay, while it is decoded. The decoded output
             * starts on its own: loading another source lifts the pause. */
            this.pause();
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

    static get observedAttributes() { return ['src', 'registry', 'force', 'using', 'with', 'print', 'printerr', 'out', 'use-cache', 'progress', 'script-directory', 'use-worker', "debug", "js"]; }
}

if (!customElements.get('universal-video_'+version)) {
    customElements.define('universal-video_'+version, UniversalVideo, { extends: 'video' });
}

export { UniversalVideo };
