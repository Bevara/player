import { addScriptDirectoryAndExtIfNeeded, launchNoWorker, isConsoleRelay, accessorDirectories, createWorker, sourceForSolver, loaderReadsSource } from "./UniversalFns";
const version = require("../version.js").version;
import '@ungap/custom-elements';

/* <track is="universal-track_1" src="film.srt" using="..." with="subtitles_1" default>
 * inside a <video>: subtitles that are not WebVTT, the only format browsers
 * read, or those of a film's own text track. The solver makes them a WebVTT
 * file, and the browser shows it as it shows any other: over the video, in its
 * menu of subtitles, with the size and the colours the viewer has chosen. */
class UniversalTrack extends HTMLTrackElement {
    print_attribute: Element | null;
    error_attribute: Element | null;

    worker = null;
    script = null;
    core = null;
    timings: any = null;

    /* True when the browser reads the source itself: no wasm was fetched. */
    native = false;

    /* the source the page named; src becomes the WebVTT file made of it */
    source: string = null;

    private url: string = null;
    private _decodingPromise: Promise<string>;
    private _messageHandlerNoWorker = null;

    /* Resolves with the address of the WebVTT file; rejects when the source
     * cannot be fetched, or holds no subtitle that a filter of "with" reads. */
    get decodingPromise() {
        return this._decodingPromise;
    }

    private show(text: string | undefined, where: Element | null) {
        if (!text) return;
        text = text.replaceAll("[37m", '').replaceAll("[0m", '');
        if (where) {
            (where as any).value += text + "\n";
        } else {
            console.log(text);
        }
    }

    processMessages(self, core, resolve) {
        self.show(core.print, self.print_attribute);
        self.show(core.printErr, self.error_attribute);
        if (("exit_code" in core) && !isConsoleRelay(core)) {
            if (core.timings) self.timings = core.timings;
            resolve(core.blob && core.blob.size ? core.blob : null);
        }
    }

    onSessionError = (e: Error) => this.reject && this.reject(e);
    private reject: (e: Error) => void = null;

    private run(js: string, message): Promise<Blob> {
        return new Promise((resolve, reject) => {
            this.reject = reject;
            if (this.getAttribute("use-worker") == null) {
                launchNoWorker(this, js, message, resolve);
                return;
            }
            this.worker = createWorker(this, js);
            this.worker.addEventListener('error', e => reject(new Error("the worker failed: " + e.message)));
            this.worker.addEventListener('message', m => this.processMessages(this, m.data, resolve));
            this.worker.postMessage(message);
        });
    }

    /* createWorker() leaves here the addresses to give back */
    urlToRevoke: string[] = [];

    private async decode(): Promise<string> {
        const source = this.source;
        /* a browser reads WebVTT files, and nothing else */
        if (/\.vtt$/i.test(source.replace(/[?#].*/, ""))) {
            this.native = true;
            this.dispatchEvent(new CustomEvent('native'));
            return source;
        }

        const directories = accessorDirectories(this);
        const using = this.getAttribute("using");
        if (!using) {
            console.log("Warning! no accessor is used on the universal, using a usual tag instead...");
            return source;
        }
        this.core = using;
        const js = await addScriptDirectoryAndExtIfNeeded(directories, using, ".js");
        const wasmBinaryFile = await addScriptDirectoryAndExtIfNeeded(directories, using, ".wasm");
        const names = (this.getAttribute("with") || "").split(";").filter(x => x);
        const dynamicLibraries = await Promise.all(names.map(x => addScriptDirectoryAndExtIfNeeded(directories, x, ".wasm")));

        /* said now, where the session would wait for ever for a source that the
         * browser refuses to fetch */
        if (/^https?:/.test(source)) {
            const head = await fetch(source, { method: "HEAD" }).catch(() => null);
            if (!head || head.status == 404) {
                throw new Error("cannot fetch " + source + " (missing, blocked by CORS, or network error)");
            }
        }

        const blob = await this.run(js, {
            event: "init",
            module: {
                dynamicLibraries: dynamicLibraries,
                noInitialRun: true,
                noExitRuntime: true
            },
            wasmBinaryFile: wasmBinaryFile,
            src: sourceForSolver(source),
            dst: "out.vtt",
            preload: this.getAttribute("preload-source") == "" || loaderReadsSource(source),
            transcode: null,
            useWebcodec: false,
            showStats: this.getAttribute("stats"),
            showGraph: this.getAttribute("graph"),
            showReport: this.getAttribute("report"),
            showLogs: this.getAttribute("logs"),
            print: this.getAttribute("print"),
            printErr: this.getAttribute("printErr"),
            noCleanupOnExit: null,
            mime_type: "text/vtt"
        });
        if (!blob) throw new Error("no subtitle was read from " + source);
        if (!this.isConnected) return null;

        this.url = URL.createObjectURL(blob);
        this.src = this.url;
        this.dispatchEvent(new CustomEvent('decoded'));
        return this.url;
    }

    connectedCallback() {
        /* put back in the page after a decoding: src is the file it made */
        if (this.url && this.src == this.url) return;
        this.source = this.src;
        this._decodingPromise = this.source ? this.decode() : Promise.resolve(null);
        /* told on the console, and to whoever waits for the promise */
        this._decodingPromise.catch(e => console.log("universal-track: " + (e && e.message)));
    }

    disconnectedCallback() {
        if (this.worker) {
            this.worker.terminate();
            this.worker = null;
        }
        this.urlToRevoke.forEach(x => URL.revokeObjectURL(x));
        this.urlToRevoke = [];
        /* out of the page for good, or only being moved in it? */
        setTimeout(() => {
            if (!this.isConnected && this.url) {
                URL.revokeObjectURL(this.url);
                this.url = null;
            }
        }, 0);
    }

    attributeChangedCallback(name: string, oldValue: string, newValue: string) {
        if (oldValue === newValue) return;
        if (name == "print") this.print_attribute = document.querySelector(newValue);
        if (name == "printerr") this.error_attribute = document.querySelector(newValue);
    }

    static get observedAttributes() { return ['print', 'printerr']; }
}

if (!customElements.get('universal-track_' + version)) {
    customElements.define('universal-track_' + version, UniversalTrack, { extends: 'track' });
}

export { UniversalTrack };
