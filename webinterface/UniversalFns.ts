import urlExist from 'url-exist';
import type { Metadata, MetadataOptions } from './Metadata';
import { hasVideoTrack } from './VideoTrack';

async function test_url(directories, url){
    const filter_directories = directories.filter(x => x !="");

    /* Each directory in turn: the first one holding the file wins. This
     * returned after the first directory, so a list separated by ";" never
     * reached its second entry - which is where the registry goes when a tag
     * names both a script-directory and a registry. */
    for (const directory of filter_directories){
        /* A relative directory ("./", "../accessors/") is taken relative to
         * the page: urlExist only accepts absolute URLs, so it used to reject
         * every relative script-directory outright. */
        let candidate = directory + url;
        try {
            candidate = new URL(candidate, document.baseURI).href;
        } catch (e) { }
        if(await urlExist(candidate)){
            return candidate;
        }
    }

    return filter_directories.length > 0 ? "" : url;
}

/* registry="https://registry.bevara.ddns.net" : where the tag fetches its
 * solver ("using") and its filters ("with") when the page does not host them.
 * The registry publishes them under /accessors/ with
 * Access-Control-Allow-Origin: *, so any page can load them. */
function registryAccessors(registry: string): string {
    const base = registry.trim().replace(/\/+$/, "");
    return /\/accessors$/.test(base) ? base + "/" : base + "/accessors/";
}

/* The directories the accessors of a tag are looked up in, in order:
 * script-directory first, so a page can keep a local copy of some of them,
 * then the registry. */
function accessorDirectories(el: Element): string {
    const directories = [];
    const scriptDirectory = el.getAttribute("script-directory");
    if (scriptDirectory) directories.push(scriptDirectory);
    const registry = el.getAttribute("registry");
    if (registry) directories.push(registryAccessors(registry));
    return directories.join(";");
}

/* A Worker must run a script of the page's own origin: new Worker() on the
 * registry's URL throws a SecurityError. Such a script is started from a
 * one-line worker of the page's origin that imports it - importScripts accepts
 * any origin. The solver finds nothing relative to its own location (loader.js
 * hands it the absolute wasmBinaryFile, and the filters come as absolute
 * dynamicLibraries), so it runs the same from there. */
function createWorker(self, script: string): Worker {
    let url: URL = null;
    try {
        url = new URL(script, document.baseURI);
    } catch (e) {
        return new Worker(script);
    }
    if (url.protocol === "blob:" || url.protocol === "data:" || url.origin === window.location.origin) {
        return new Worker(script);
    }
    const boot = URL.createObjectURL(new Blob(["importScripts(" + JSON.stringify(url.href) + ");"], { type: "text/javascript" }));
    if (self && Array.isArray(self.urlToRevoke)) self.urlToRevoke.push(boot);
    return new Worker(boot);
}

/* With a registry, the wasm is only downloaded when the browser cannot decode
 * the source itself; "force" decodes it with the wasm all the same. A tag
 * without a registry keeps decoding with the wasm it names, as it always has
 * (the tests and the benchmarks rely on it). */
function preferNative(el: Element): boolean {
    return el.hasAttribute("registry") && !el.hasAttribute("force");
}

/* Whether the browser decodes the image of an <img> on its own: it has been
 * fetching and decoding it since src was set, so this only waits for the
 * outcome. */
async function nativeImage(img: HTMLImageElement): Promise<boolean> {
    if (!img.getAttribute("src")) return false;
    try {
        await img.decode();
        return img.naturalWidth > 0;
    } catch (e) {
        return false;
    }
}

/* Whether the browser plays the source of an <audio> or <video> on its own:
 * it does once it has read its metadata, it does not once the element reports
 * an error (MEDIA_ERR_SRC_NOT_SUPPORTED for a format it does not know). With
 * preload="none" the browser would never look at the source, so the metadata
 * is asked for - the first bytes only, not the whole file.
 *
 * Metadata are not enough for a <video>: a browser that reads the sound of a
 * file and not its video gives them too, and plays the sound with no picture.
 * No picture size is no proof either, since a <video> may play a file that only
 * holds sound. The file is then asked whether it has a video track: the browser
 * keeps it when there is none, and when the file does not tell. */
async function nativeMedia(el: HTMLMediaElement): Promise<boolean> {
    if (!await readsMetadata(el)) return false;
    if (!(el instanceof HTMLVideoElement) || el.videoWidth) return true;
    return !await hasVideoTrack(el.currentSrc || el.src);
}

function readsMetadata(el: HTMLMediaElement): Promise<boolean> {
    if (!el.getAttribute("src")) return Promise.resolve(false);
    if (el.error) return Promise.resolve(false);
    if (el.readyState >= HTMLMediaElement.HAVE_METADATA) return Promise.resolve(true);
    return new Promise<boolean>(resolve => {
        const done = (ok: boolean) => {
            el.removeEventListener("loadedmetadata", onMetadata);
            el.removeEventListener("error", onError);
            resolve(ok);
        };
        const onMetadata = () => done(true);
        const onError = () => done(false);
        el.addEventListener("loadedmetadata", onMetadata);
        el.addEventListener("error", onError);
        if (el.preload === "none" || el.networkState === HTMLMediaElement.NETWORK_EMPTY) {
            el.preload = "metadata";
            el.load();
        }
    });
}

function addScriptDirectoryAndExtIfNeeded(scriptDirectory, url, ext) {
    try {
        const parsed_url = new URL(url);
        if(parsed_url.protocol === 'blob:'){
            return url;
        }else if(parsed_url.protocol === 'http:' || parsed_url.protocol === 'https:'){
            return test_url([],url + ext);
        }

        return test_url(scriptDirectory.split(';'), url + ext);
      }catch(e){
        return test_url(scriptDirectory.split(';'), url + ext);
      }
}

declare interface UniversalFn {
    properties(props : string[]);

    set enable_reporting(value :boolean);
    get decodingPromise();

    /* what the file says of itself, see Metadata.ts */
    metadata(options? : MetadataOptions) : Promise<Metadata>;
}




function launchNoWorker(self, script, message, resolve) {

    function addLoadEvent(script, func) {
        var oldonload = script.onload;
        if (typeof script.onload != 'function') {
            script.onload = func;
        } else {
            script.onload = function () {
                if (oldonload) {
                    oldonload();
                }
                func();
            };
        }
    }

    async function init() {
        try {
            /* the element was removed from the page while the solver loaded */
            if (message.running?.abandoned) return;
            const handler = await (window as any)[self.core]();
            if (message.running?.abandoned) return;
            self._messageHandlerNoWorker = handler;
            if (message.running) message.running.handler = handler;
            /* a copy: a function in the message of the tag would keep it from
             * being posted to a worker later */
            const data = message.metadata && self.metadataState
                ? { ...message, onMetadata: (found, reason) => self.metadataState.told(found, reason) } : message;
            const res = await handler({data:data});
            if (!res && self.onSessionError) self.onSessionError(new Error("the solver or one of its filters does not load"));
            await self.processMessages(self, res, resolve);
        } catch (e) {
            /* the solver or a filter that does not load, a session that
             * throws: told to whoever waits for the metadata */
            if (self.onSessionError) self.onSessionError(e instanceof Error ? e : new Error(String(e)));
            throw e;
        }
    }

    const scripts = document.querySelectorAll(`script[src$="${script}"]`);

    if (scripts.length > 0) {
        const coreInit = (window as any)[self.core];
        if (coreInit) {
            init();
        } else {
            addLoadEvent(scripts[0], init);
        }
    } else {
        const script_elt = document.createElement('script');
        script_elt.src = script;
        addLoadEvent(script_elt, init);
        script_elt.addEventListener('error', () => {
            if (self.onSessionError) self.onSessionError(new Error("cannot load " + script));
        });
        document.head.appendChild(script_elt);
        self.script = script_elt;
    }
}

function sendMessageNoWorker(self, message) {
    if (window[self.core]) {
        try {
            return self._messageHandlerNoWorker({data:message});
        } catch (error) {
            console.log(error.message);
        }
    }
}

/* The Media Source Extensions constructor of this browser, or null. Safari on
 * iPhone has no MediaSource, only ManagedMediaSource: the same interface,
 * plus events that say when the browser wants data and the right to evict
 * buffered data. Where both exist (Safari on macOS and iPad), MediaSource is
 * the one used. */
function mediaSourceType(): any {
    const w = window as any;
    if ("MediaSource" in w) return w.MediaSource;
    if ("ManagedMediaSource" in w) return w.ManagedMediaSource;
    return null;
}

/* Sets up progressive (streaming) playback via Media Source Extensions, for
 * UVideo.ts: the element is given a MediaSource up front instead of waiting
 * for the whole transcode to finish and reading back one final blob. In
 * progressive mode solver/loader.js has GPAC's dasher write the output to
 * the Emscripten virtual FS as an initialisation segment followed by
 * numbered media segments (dst "dash/live.mpd:profile=live"), all tracks in
 * one representation, hence one SourceBuffer. loader.js hands each segment
 * over once it is complete, through the onProgress/onProgressDone hooks
 * wired in launchProgressive below, and it is appended as it comes, so
 * playback can start well before transcoding completes.
 *
 * mimeCodecs must be a full MSE mime string, e.g.
 * 'video/mp4; codecs="avc1.640028,opus"' - MSE requires the caller to know
 * the codecs ahead of time; UVideo.ts builds it from its fixed transcode
 * targets. */
function setupProgressive(self, mimeCodecs, onFail?: (reason: string) => void) {
    const MSE = mediaSourceType();
    const managed = MSE === (window as any).ManagedMediaSource;
    const mediaSource = new MSE();
    /* WebKit opens a ManagedMediaSource only for an element that has remote
     * playback disabled or offers an AirPlay alternative source - otherwise
     * sourceopen never fires, and no error says why. A stream made in the
     * page has no alternative to offer. Set before src, which starts the
     * load. */
    if (managed) self.disableRemotePlayback = true;
    const mseUrl = URL.createObjectURL(mediaSource);
    self.src = mseUrl;

    let sourceBuffer = null;
    const queue = [];
    let ended = false;
    let openError = null;
    let pushed = 0;
    let detached = false;
    let retryTimer = null;
    /* A ManagedMediaSource fires endstreaming once it holds enough ahead of
     * the playhead, and startstreaming when it runs low. In between, new
     * segments wait in the queue: appended anyway, they would only add to
     * what the browser may evict under memory pressure, and a segment is
     * handed over only once - nothing could append it again. */
    let held = false;

    /* Anything that leaves the stream unplayable is reported once, to the
     * caller's onFail - which falls back to a whole-file decode. Before
     * that, every one of these failures was a log line and a player that
     * stayed black. */
    function fail(reason) {
        if (detached) return;
        console.log('[progressive] ' + reason);
        if (onFail) onFail(reason);
    }

    function pump() {
        if (detached || held || !sourceBuffer || sourceBuffer.updating || !queue.length) return;
        const chunk = queue.shift();
        try {
            sourceBuffer.appendBuffer(chunk);
        } catch (e) {
            /* A full buffer is not a failure: a long video fed faster than it
             * plays fills the SourceBuffer's quota. The segment used to be
             * dropped right there, leaving a hole in the timeline. Free what
             * has already been played and try again. */
            if (e && e.name === 'QuotaExceededError') {
                queue.unshift(chunk);
                const keepFrom = self.currentTime - 10;
                if (keepFrom > 0 && sourceBuffer.buffered.length && sourceBuffer.buffered.start(0) < keepFrom) {
                    try { sourceBuffer.remove(0, keepFrom); return; } catch (e2) { }
                }
                if (!retryTimer) retryTimer = setTimeout(() => { retryTimer = null; pump(); }, 1000);
                return;
            }
            fail('appendBuffer failed: ' + e.message);
        }
    }

    function maybeEnd() {
        if (ended && sourceBuffer && !sourceBuffer.updating && !queue.length && mediaSource.readyState === 'open') {
            try { mediaSource.endOfStream(); } catch (e) { }
        }
    }

    function onElementError() {
        if (self.src === mseUrl) fail('the media element rejected the stream: ' + (self.error && self.error.message));
    }
    self.addEventListener('error', onElementError);

    if (managed) {
        mediaSource.addEventListener('endstreaming', () => { held = true; });
        mediaSource.addEventListener('startstreaming', () => { held = false; pump(); });
    }

    mediaSource.addEventListener('sourceopen', () => {
        if (detached || sourceBuffer) return;
        try {
            sourceBuffer = mediaSource.addSourceBuffer(mimeCodecs);
        } catch (e) {
            openError = e;
            fail('addSourceBuffer failed for "' + mimeCodecs + '": ' + e.message);
            return;
        }
        sourceBuffer.addEventListener('updateend', () => {
            pump();
            maybeEnd();
        });
        sourceBuffer.addEventListener('error', () => fail('the SourceBuffer rejected a segment'));
        /* What the browser evicts behind the playhead is no loss. Ahead of
         * it, playback would stop at the hole, and only a whole-file decode
         * can fill it. */
        if (managed) sourceBuffer.addEventListener('bufferedchange', (e) => {
            const removed = e.removedRanges;
            for (let i = 0; removed && i < removed.length; i++) {
                if (removed.end(i) > self.currentTime) {
                    fail('the browser evicted ' + removed.start(i).toFixed(2) + '-' + removed.end(i).toFixed(2) + ' s, not played yet');
                    return;
                }
            }
        });
        pump();
    });

    return {
        push(bytes) {
            if (detached || !bytes || !bytes.length) return;
            pushed++;
            queue.push(bytes);
            pump();
        },
        finish() {
            ended = true;
            maybeEnd();
        },
        /* Stop feeding this MediaSource for good: late segments from a
         * session being torn down are ignored, and its URL is released. */
        detach() {
            if (detached) return;
            detached = true;
            queue.length = 0;
            if (retryTimer) clearTimeout(retryTimer);
            self.removeEventListener('error', onElementError);
            URL.revokeObjectURL(mseUrl);
        },
        /* Media segments delivered so far - the first push is the
         * initialisation segment, which alone plays nothing. */
        get segments() { return Math.max(0, pushed - 1); },
        get error() { return openError; }
    };
}

/* Like launchNoWorker, but for progressive playback: wires message.onProgress
 * (called with each new chunk of bytes as the output file grows) and
 * message.onProgressDone (called once transcoding is complete) to the
 * MediaSource handle returned by setupProgressive, in addition to the
 * normal resolve-on-exit_code flow. */
function launchProgressive(self, script, message, resolve, progressive) {
    message.progressive = true;
    message.onProgress = (bytes) => progressive.push(bytes);
    message.onProgressDone = () => progressive.finish();
    launchNoWorker(self, script, message, resolve);
}

/* A worker message is not necessarily a termination. solver/loader.js wraps
 * console.error and console.warn inside the worker and relays each call as
 * { exit_code: -1, printErr: "WORKER CONSOLE.ERROR: ..." } - so any graph that
 * writes to stderr (x264's stats, GPAC's "Reading the file and constructing a
 * filter pipeline...") posts an exit_code long before it is done. Treating
 * those as the end resolved decodingPromise with null while the real
 * { exit_code: 0, blob } was still 80 ms away: the caller then fetched "null"
 * and hashed a 404 page. Genuine failures relayed the same way carry
 * "WORKER EXCEPTION" instead, and those must still terminate. */
function isConsoleRelay(core): boolean {
    return typeof core.printErr === "string" && core.printErr.indexOf("WORKER CONSOLE.") === 0;
}

/* The source as the solver must receive it, for a file name with a space, a
 * colon or another character outside [A-Za-z0-9._-].
 *
 * The minimal solver's loader fetches src, then writes it to its in-memory
 * file system under the last path segment of the URL - still percent-encoded,
 * "a%20b.qoi" - and gives that name to GPAC with -i. GPAC turns "%20" back
 * into a space when it resolves the path (gf_url_concatenate), looks for
 * "a b.qoi", finds nothing and creates no source filter: the session ends
 * with "Filters not connected: fout" and no message naming the source. A ':'
 * would be read as a filter option separator instead.
 *
 * That loader is part of solvers already published, so the name is fixed
 * here: fetch() never sends the fragment, and the loader takes what follows
 * the last '/', so "#/a_b.qoi" changes nothing on the wire and gives GPAC a
 * name it reads as it is. The full solver reads src through httpin, which
 * already accepted such names and ignores this fragment; its preload path
 * cleans the name the same way. A src that already carries a fragment is
 * left as it is: the fragment may be meant for GPAC. */
function sourceForSolver(src: string): string {
    if (!src || src.indexOf("#") >= 0) return src;
    let url: URL;
    try {
        url = new URL(src, document.baseURI);
    } catch (e) {
        return src;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") return src;
    const last = url.pathname.split("/").pop() || "";
    if (/^[A-Za-z0-9._-]*$/.test(last)) return src;
    let name = last;
    try {
        name = decodeURIComponent(last);
    } catch (e) { }
    return src + "#/" + name.replace(/[^A-Za-z0-9._-]/g, "_");
}

/* The source as the solver must receive it when it has the extension of the
 * output: a .wav decoded to wav.
 *
 * GPAC links a source straight to the output when both have the same
 * extension, and no decoder is asked. The full solver, which reads through
 * httpin, then copies the file: harmless for linear PCM, but a WAVE file that
 * holds G.711 comes out still companded. The minimal solver reads a local file,
 * for which GPAC refuses the copy and wants its reframer filter, which that
 * solver does not have: the session ends with "No filter chain found".
 *
 * As in sourceForSolver, the fragment names the source, here with the other
 * extension of WAVE files: GPAC then goes by the first bytes, and takes the
 * filter that reads them (rfpcm). A fragment that is not such a name is left
 * alone. The minimal solver 1.0.2 drops the fragment, and still fails. */
function sourceUnlikeOutput(src: string, out: string): string {
    if (!src || out !== "wav") return src;
    const hash = src.indexOf("#");
    if (hash >= 0 && src.charAt(hash + 1) !== "/") return src;
    const path = hash >= 0 ? src.slice(hash + 1) : src.split("?")[0];
    const name = path.split("/").pop();
    if (!/\.wav$/i.test(name)) return src;
    return (hash >= 0 ? src.slice(0, hash) : src) + "#/" + name.replace(/\.wav$/i, ".wave");
}

/* The URL of the source taken out of a .bvr container, as the solver must
 * receive it. Each file of the archive reaches the solver as a blob: URL,
 * "blob:https://site/<uuid>", which has no path to name the file after: the
 * loader writes the source to the solver's file system under the URL's last
 * segment, the UUID, and GPAC sees a file without extension. A filter that
 * recognises its input by its extension alone - most whole-file decoders do -
 * then takes nothing, and the session ends with "Filters not connected".
 *
 * The fragment carries the archive's own file name: fetch() never sends a
 * fragment, so the blob is read as before, and the loaders name the source
 * after what follows its last '/'. Only the minimal solver 1.0.2 drops the
 * fragment: with it, the source keeps the UUID, and only a format GPAC
 * recognises from its first bytes is decoded. */
function bvrSource(url: string, name: string): string {
    const base = String(name || "").split("/").pop().replace(/[^A-Za-z0-9._-]/g, "_");
    return url && base ? url + "#/" + base : url;
}

/* Whether the loader must read the source itself before the session starts,
 * rather than hand its URL to GPAC. GPAC reads a URL through httpin, which
 * takes http: and https: only: a blob: URL - every source taken out of a .bvr
 * container - ends the session with 'Failed to load filter for "blob:...":
 * Feature Not Supported', and so does a data: URL. fetch() reads both. The
 * minimal solver's loader always reads the source itself; the full solver's
 * does when the message asks for "preload". */
function loaderReadsSource(src: string): boolean {
    let protocol = "";
    try {
        protocol = new URL(src, document.baseURI).protocol;
    } catch (e) {
        return false;
    }
    return protocol === "blob:" || protocol === "data:";
}

export {addScriptDirectoryAndExtIfNeeded, launchNoWorker, sendMessageNoWorker, setupProgressive, launchProgressive, isConsoleRelay, UniversalFn,
    registryAccessors, accessorDirectories, createWorker, preferNative, nativeImage, nativeMedia, sourceForSolver, sourceUnlikeOutput, mediaSourceType,
    bvrSource, loaderReadsSource};