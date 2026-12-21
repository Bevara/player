import { launchNoWorker, createWorker, isConsoleRelay, nativeImage } from "./UniversalFns";

/* What metadata() of the universal tags answers.
 *
 * available true: the file was read by a filter that gives its metadata.
 *   common      what most formats have, under the same names whatever the
 *               format: title, author, date (ISO 8601), orientation (1 to 8,
 *               as in EXIF), make, model, width, height, contents (how many
 *               pictures the file holds). A field the file does not have is
 *               absent.
 *   <standard>  the fields of the file under the names of their standard:
 *               "dicom" is the DICOM JSON model (PS3.18 Annex F), "exif"
 *               takes the names of Exif 2.32.
 *   blobs       what is too large to be given here, by name and size.
 *
 * available false: reason tells why,
 *   "native"  the browser shows the file itself, no filter has read it;
 *             common then has the dimensions the browser gives;
 *   "none"    no filter of the page gives metadata for this file;
 *   "solver"  the solver of the page is older than metadata(). */
export interface Metadata {
    available: boolean;
    reason?: "native" | "none" | "solver";
    common?: { [name: string]: any };
    blobs?: { name: string, size: number }[];
    [standard: string]: any;
}

export interface MetadataOptions {
    /* false: read the metadata without decoding, in a session of its own that
     * leaves the element as it is. Also reads those of a file the browser
     * shows itself, when "with" names a filter that knows its format. */
    decode?: boolean;
}

/* The text of a DICOM file whose character set is neither ASCII, Latin-1 nor
 * UTF-8. The filter has no conversion tables, the browser does: it gives the
 * bytes, one per character, with the value of (0008,0005). */
const dicomCharsets: { [term: string]: string } = {
    "ISO_IR 6": "windows-1252", "ISO_IR 100": "windows-1252", "ISO_IR 101": "iso-8859-2", "ISO_IR 109": "iso-8859-3",
    "ISO_IR 110": "iso-8859-4", "ISO_IR 144": "iso-8859-5", "ISO_IR 127": "iso-8859-6", "ISO_IR 126": "iso-8859-7",
    "ISO_IR 138": "iso-8859-8", "ISO_IR 148": "windows-1254", "ISO_IR 203": "iso-8859-15", "ISO_IR 13": "shift_jis",
    "ISO_IR 166": "windows-874", "ISO_IR 192": "utf-8", "GB18030": "gb18030", "GBK": "gbk"
};

/* ISO 2022 escape sequences: which set the bytes that follow belong to. */
const dicomEscapes: { [sequence: string]: string } = {
    "(B": "", "(J": "", ")I": "shift_jis", "-A": "windows-1252", "-B": "iso-8859-2", "-C": "iso-8859-3", "-D": "iso-8859-4",
    "-L": "iso-8859-5", "-G": "iso-8859-6", "-F": "iso-8859-7", "-H": "iso-8859-8", "-M": "windows-1254", "-b": "iso-8859-15",
    "-T": "windows-874", "$B": "jis", "$@": "jis", "$(D": "jis2", "$)C": "euc-kr", "$)A": "gbk"
};

function decodeBytes(bytes: number[], label: string): string {
    if (!bytes.length) return "";
    try {
        /* the two-byte Japanese sets are read as EUC-JP, where their bytes
         * have the high bit set, after 0x8F for JIS X 0212 */
        if (label === "jis") {
            return new TextDecoder("euc-jp").decode(new Uint8Array(bytes.map(b => b > 0x20 ? b | 0x80 : b)));
        }
        if (label === "jis2") {
            const euc: number[] = [];
            for (let i = 0; i < bytes.length; i++) {
                if (bytes[i] > 0x20 && i + 1 < bytes.length) euc.push(0x8f, bytes[i] | 0x80, bytes[++i] | 0x80);
                else euc.push(bytes[i]);
            }
            return new TextDecoder("euc-jp").decode(new Uint8Array(euc));
        }
        return new TextDecoder(label || "windows-1252").decode(new Uint8Array(bytes));
    } catch (e) {
        return String.fromCharCode(...bytes);
    }
}

/* The values of a text element: split on "\", which is only a separator once
 * decoded - GB18030 and Shift_JIS have it as the second byte of characters. */
function dicomText(raw: string, charset: string, multiple: boolean, name: boolean): string[] {
    const terms = charset.split("\\").map(t => t.trim().replace("ISO 2022 IR", "ISO_IR"));
    const first = dicomCharsets[terms[0]] || "windows-1252";
    if (raw.indexOf("\x1b") < 0) {
        const text = decodeBytes(Array.from(raw, c => c.charCodeAt(0)), first);
        return multiple ? text.split("\\") : [text];
    }
    let set = first, run: number[] = [], text = "";
    const flush = () => { text += decodeBytes(run, set); run = []; };
    for (let i = 0; i < raw.length; i++) {
        const c = raw[i];
        if (c === "\x1b") {
            const sequence = [raw.substr(i + 1, 3), raw.substr(i + 1, 2)].find(s => s in dicomEscapes);
            if (sequence) {
                flush();
                /* back to ASCII: the high half is again the first set's */
                set = dicomEscapes[sequence] || first;
                i += sequence.length;
                continue;
            }
        }
        /* a value, a line, a component of a name starts in the first set */
        const twoBytes = set === "jis" || set === "jis2";
        if (c === "\r" || c === "\n" || c === "\f" || c === "\t" || (!twoBytes && multiple && c === "\\")
            || (!twoBytes && name && (c === "^" || c === "="))) {
            flush();
            set = first;
        }
        run.push(c.charCodeAt(0));
    }
    flush();
    return multiple ? text.split("\\") : [text];
}

const trimmed = (text: string) => text.replace(/[ \0]+$/, "");

/* Replaces the {raw, charset} members left by the filter with their text. */
function convertText(node: any): any {
    if (Array.isArray(node)) return node.map(convertText);
    if (!node || typeof node !== "object") return node;
    if (typeof node.raw !== "string" || typeof node.charset !== "string") {
        const out = {};
        for (const key of Object.keys(node)) out[key] = convertText(node[key]);
        return out;
    }
    const long = ["LT", "ST", "UT"].includes(node.vr);
    const values = dicomText(node.raw, node.charset, !long, node.vr === "PN");
    if (!node.vr) return trimmed(values[0]);   // a field of "common"
    return {
        vr: node.vr,
        Value: values.map(value => {
            if (node.vr !== "PN") return trimmed(long ? value : value.replace(/^ +/, "")) || null;
            const person: any = {};
            value.split("=").slice(0, 3).forEach((group, i) => {
                if (trimmed(group)) person[["Alphabetic", "Ideographic", "Phonetic"][i]] = trimmed(group);
            });
            return Object.keys(person).length ? person : null;
        })
    };
}

/* The Cache API ignores the fragment of a URL: the metadata of a cached
 * result are an entry of their own, under a query no source has. */
function cacheKey(src: string): string {
    const url = new URL(src, document.baseURI);
    url.searchParams.append("bevara-metadata", "1");
    url.hash = "";
    return url.href;
}

/* What a session found, from the member "metadata" of its messages: an
 * object, or null when no filter gives any. */
function answer(found: any): Metadata {
    return found ? { available: true, ...convertText(found) } : { available: false, reason: "none" };
}

/* What the last message of a session tells, or the reason it failed. */
function lastAnswer(core: any, source: string): Metadata {
    if (core.metadata) return answer(core.metadata);
    if (core.exit_code !== 0 && !core.blob) {
        throw new Error("cannot open or decode " + source + (core.printErr ? ": " + core.printErr : ""));
    }
    return core.metadata === null ? answer(null) : { available: false, reason: "solver" };
}

/* A message a worker posts for the metadata alone, not for the tag. */
export function isMetadataMessage(core: any): boolean {
    return !!core && ("metadata" in core) && !("exit_code" in core);
}

/* The metadata of the file a tag shows: what is known of them, and who waits
 * for them. Every path a tag can take ends in one of settle() and fail(), so
 * that metadata() always answers. */
export class MetadataState {
    /* the file as the page named it: an <audio> or a <video> replaces its src
     * with the decoded output */
    source = "";

    private result: Metadata = null;
    private error: Error = null;
    private started = false;
    /* a cached result is shown and no session runs: read them when asked */
    private unread = false;
    private waiters: { resolve: (m: Metadata) => void, reject: (e: Error) => void }[] = [];

    /* read: starts a session on this source for its metadata alone */
    constructor(private el: any, private read: (source: string) => Promise<Metadata>) { }

    metadata(options?: MetadataOptions): Promise<Metadata> {
        if (options && options.decode === false) return this.readAlone();
        if (this.result) return Promise.resolve(this.result);
        if (this.error) return Promise.reject(this.error);
        const promise = new Promise<Metadata>((resolve, reject) => this.waiters.push({ resolve: resolve, reject: reject }));
        /* An element that is not in the page decodes nothing. It may be about
         * to be: only once the calling code is done is it known that it is
         * not. */
        if (this.unread) this.readForWaiters();
        else if (!this.started) setTimeout(() => { if (!this.started) this.readForWaiters(); });
        return promise;
    }

    private async readAlone(): Promise<Metadata> {
        if (this.result && this.result.available) return this.result;
        const source = this.source || this.el.src;
        const found = await this.read(source);
        /* later calls find them too */
        if (found.available && source === (this.source || this.el.src)) this.settle(found);
        return found;
    }

    private readForWaiters() {
        if (!this.waiters.length) return;
        this.unread = false;
        this.readAlone().then(m => this.settle(m), e => this.fail(e));
    }

    /* The tag starts on a source. */
    begin(source: string) {
        this.started = true;
        /* put back in the page, an <audio> finds its own output in its src */
        if (this.result && source !== this.source && source.indexOf("blob:") === 0) return;
        this.source = source;
        this.result = null;
        this.error = null;
        this.unread = false;
    }

    /* The promise of universal_decode(), whose failures are the ones of the
     * metadata too when it decodes. Its rejections are not handled here: they
     * reach the page as they always have. */
    watch(decodes: boolean, run: (resolve, reject) => Promise<any>): Promise<any> {
        return new Promise((resolve, reject) => {
            const failed = (reason: any) => {
                /* the source itself is what a tag without solver rejects with */
                if (!decodes || reason === this.el.src) return;
                this.fail(reason instanceof Error ? reason : new Error("cannot read " + this.source));
            };
            run(resolve, reason => { failed(reason); reject(reason); }).catch(e => {
                failed(e);
                if (decodes) throw e;
                reject(e);
            });
        });
    }

    shownByBrowser() {
        const width = this.el.naturalWidth || this.el.videoWidth, height = this.el.naturalHeight || this.el.videoHeight;
        this.settle({ available: false, reason: "native", common: width && height ? { width: width, height: height } : {} });
    }

    /* The tag has no solver to run: it names none, and is then the plain
     * element it extends, or the one it names is not there. */
    noSolver() {
        const using = this.el.getAttribute("using");
        if (using) this.fail(new Error("cannot find the solver " + using));
        else if (this.el instanceof HTMLImageElement) {
            nativeImage(this.el).then(shown => shown ? this.shownByBrowser()
                : this.fail(new Error("no solver is named, and the browser cannot show " + this.source)));
        }
        else if (this.el instanceof HTMLMediaElement) this.shownByBrowser();
    }

    /* From the solver, during the session. undefined: it died. */
    told(found: any, reason?: string) {
        if (found === undefined) this.fail(new Error(reason || "the session died"));
        else this.settle(answer(found));
    }

    /* The last message of the session. It has the metadata again, complete: a
     * chain of filters may have added some since. */
    ended(core: any, cache?: Cache) {
        try {
            this.settle(lastAnswer(core, this.source));
        } catch (e) {
            this.fail(e);
            return;
        }
        if (cache && this.result.reason !== "solver") {
            try {
                cache.put(cacheKey(this.source), new Response(JSON.stringify(this.result), { headers: { "Content-Type": "application/json" } })).catch(() => { });
            } catch (e) { /* no entry for such a source: blob:, data: */ }
        }
    }

    /* The result comes from the cache, and no session runs. An entry stored
     * before there were metadata has none: the file is read for them. */
    async cached(cache: Cache) {
        try {
            const stored = await cache.match(cacheKey(this.source));
            if (stored) {
                this.settle(await stored.json());
                return;
            }
        } catch (e) { }
        this.unread = true;
        this.readForWaiters();
    }

    private settle(found: Metadata) {
        /* the first answer stands, unless a later one has more */
        if (this.result && (!found.available || JSON.stringify(this.result) === JSON.stringify(found))) return;
        this.result = found;
        this.error = null;
        this.waiters.splice(0).forEach(w => w.resolve(found));
        if (found.available) this.el.dispatchEvent(new CustomEvent("metadata", { detail: found }));
    }

    fail(error: Error) {
        if (this.result || this.error) return;
        this.error = error;
        this.waiters.splice(0).forEach(w => w.reject(error));
    }

    /* The element leaves the page, and its worker is stopped with it. Moving
     * it within the page is a removal too, followed at once by begin(). */
    removed() {
        this.started = false;
        setTimeout(() => {
            if (this.started) return;
            this.waiters.splice(0).forEach(w => w.reject(new Error("removed from the page before its metadata were read")));
            this.error = null;
        });
    }
}

/* Runs a session of its own for the metadata alone. message is what the tag
 * would send to decode; the element is not touched. */
export function readMetadata(tag: any, script: string, message: any): Promise<Metadata> {
    let worker: Worker = null;
    return new Promise<Metadata>((resolve, reject) => {
        const told = (found, reason) => found === undefined ? reject(new Error(reason || "the session died")) : resolve(answer(found));
        const session = {
            core: tag.core,
            urlToRevoke: tag.urlToRevoke,
            processMessages: (self, core) => {
                if (!("exit_code" in core) || isConsoleRelay(core)) return;
                try { resolve(lastAnswer(core, message.src)); } catch (e) { reject(e); }
            },
            onSessionError: reject
        };
        /* the session the tag would run, up to the metadata: they are known
         * once the file is read, before the decoder runs. Not the ones of the
         * page's display, whatever the tag: they would draw and play. */
        const alone: any = {
            ...message,
            module: { ...message.module, canvas: undefined },
            self: undefined,
            interactive: false, vr: false, decodeOnly: false, loop: false,
            dst: message.dst || "out.rgb",
            showStats: null, showGraph: null, showReport: null,
            noCleanupOnExit: null,
            metadataOnly: true
        };
        if (tag.getAttribute("use-worker") == "") {
            worker = createWorker(session, script);
            worker.addEventListener("message", m => {
                if (isMetadataMessage(m.data)) told(m.data.metadata, m.data.metadataError);
                else session.processMessages(session, m.data);
            });
            worker.addEventListener("error", e => reject(new Error("the worker failed: " + e.message)));
            worker.postMessage(alone);
        } else {
            alone.onMetadata = told;
            launchNoWorker(session, script, alone, () => { });
        }
    }).finally(() => { if (worker) worker.terminate(); });
}
