import JSZip = require("jszip");
import { addScriptDirectoryAndExtIfNeeded, launchNoWorker, sendMessageNoWorker, UniversalFn, isConsoleRelay, accessorDirectories, preferNative, nativeImage, nativeMedia, sourceForSolver, bvrSource, loaderReadsSource } from "./UniversalFns";
import { MetadataState, readMetadata, Metadata, MetadataOptions } from "./Metadata";
const version = require("../version.js").version;
import '@ungap/custom-elements';

class UniversalCanvas extends HTMLCanvasElement implements UniversalFn {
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
  scriptDirectory = document.currentScript ? this.initScriptDirectory((document.currentScript as any).src) : "";
  script = null;
  core = null;
  src = "";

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
    const session = await this.universal_decode(source || this.sourceURL()) as any;
    return session ? readMetadata(this, session.js, session.message) : { available: false, reason: "native" };
  });
  onSessionError = (e: Error) => this.metadataState.fail(e);

  get volume() {
    if (this.nativeVideo) return this.nativeVideo.volume;
    const message = {
      event: "get_properties",
      properties: ["volume"]
    };

    return sendMessageNoWorker(this, message);
  }

  set volume(volume) {
    if (this.nativeVideo) { this.nativeVideo.volume = volume; return; }
    const message = {
      event: "set_properties",
      properties: { "volume": volume }
    };

    sendMessageNoWorker(this, message);
  }

  set muted(muted) {
    if (this.nativeVideo) { this.nativeVideo.muted = muted; return; }
    const message = {
      event: "set_properties",
      properties: { "muted": muted }
    };

    sendMessageNoWorker(this, message);
  }

  get muted() {
    if (this.nativeVideo) return this.nativeVideo.muted;
    const message = {
      event: "get_properties",
      properties: ["muted"]
    };

    return sendMessageNoWorker(this, message);
  }

  get connected() {
    const message = {
      event: "get_properties",
      properties: ["connected"]
    };

    return sendMessageNoWorker(this, message)["connected"];
  }

  set enable_reporting(value: boolean) {
    const message = {
      event: "set_properties",
      properties: { "enable_reporting": value }
    };

    sendMessageNoWorker(this, message);
  }

  properties(props: string[]) {
    const message = {
      event: "get_properties",
      properties: props
    };

    return sendMessageNoWorker(this, message);
  }

  play(): void {
    if (this.nativeVideo) { this.nativeVideo.play().catch(() => { }); return; }
    const message = {
      event: "set_properties",
      properties: { "play": true }
    };

    sendMessageNoWorker(this, message);
  }

  pause(): void {
    if (this.nativeVideo) { this.nativeVideo.pause(); return; }
    const message = {
      event: "set_properties",
      properties: { "pause": true }
    };

    sendMessageNoWorker(this, message);
  }

  load(): void {
    console.log("load");
  }

  canPlayType(type: string): CanPlayTypeResult {
    return "";
  }

  processMessages(self, core, resolve) {
    /* Fin de session : le canvas n'a pas de blob a rendre (vout dessine
     * directement), mais decodingPromise doit se resoudre pour qu'un appelant
     * puisse attendre la fin de la lecture - les bancs de mesure s'en servent. */
    if (("exit_code" in core) && !isConsoleRelay(core)) {
      self.metadataState.ended(core);
      if (core.timings) {
        self.timings = core.timings;
      }
      resolve(core.exit_code === 0 ? self.src : null);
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

  async universal_decode(metadataOf?: string): Promise<string> {
    return this.metadataState.watch(!metadataOf, async (main_resolve, main_reject) => {
      const source = metadataOf || this.src;
      const running: { abandoned: boolean, handler?: any } = { abandoned: false };
      if (!metadataOf) {
        this.stopSession();
        this.running = running;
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

      const message: any = {
        event: "init",
        metadata: true,
        self: this,
        module: {
          dynamicLibraries: dynamicLibraries,
          canvas: document.getElementById("canvas"),
          noInitialRun: true,
          noExitRuntime: true

        },
        wasmBinaryFile: wasmBinaryFile,
        // src, not the raw attribute: the compositor resolves the source
        // inside GPAC's own virtual filesystem, so it needs the absolute form
        // computed in connectedCallback - or, for a .bvr container, the
        // source taken out of it; this.src would hand GPAC the archive
        // itself, which no filter reads. The compositor takes the URL as
        // it is; only the plain decode goes through the name fix-up.
        src: this.getAttribute("interactive") == "" || this.getAttribute("vr") == "" ? src : sourceForSolver(src),
        interactive : this.getAttribute("interactive")  == "",
        vr : this.getAttribute("vr")  == "",
        /* use-webcodec        -> encoder and decoder
         * use-webcodec="enc"  -> the encoder alone
         * use-webcodec="dec"  -> the decoder alone, what a canvas wants when
         *                        "with" names a demultiplexer and leaves the
         *                        codecs to the browser (the 360 demo)
         * This tag used to count the flag only when it was empty and to pass
         * no role, so "dec" switched WebCodecs off altogether and a bare flag
         * got the solver's default since 1.0.3, the encoder alone - which is
         * how the 360 demo came to fail with "No filter chain found for PID
         * V1 in filter mp4dmx". The role is now always explicit. */
        useWebcodec: ["", "dec", "enc", "both"].includes(this.getAttribute("use-webcodec")),
        webcodecRole: ["dec", "enc", "both"].includes(this.getAttribute("use-webcodec"))
          ? this.getAttribute("use-webcodec") : "both",
        showStats: this.getAttribute("stats"),
        showGraph: this.getAttribute("graph"),
        showReport: this.getAttribute("report"),
        showLogs: this.getAttribute("logs"),
        vbench: this.getAttribute("vbench") == "" ? true : false,
        /* Always for a source httpin cannot read: a blob: URL, which is what
         * a .bvr container gives (see loaderReadsSource). The loader reads
         * nothing itself in interactive and vr modes: there the compositor
         * opens the URL, and a blob: URL still finds no filter. */
        preload: this.getAttribute("preload-source") == "" || loaderReadsSource(src),
        print: this.getAttribute("print"),
        printErr: this.getAttribute("printErr"),
        noCleanupOnExit: this.getAttribute("noCleanupOnExit"),
        loop: this.getAttribute("noloop") == "" ? false : true,
        width: this.getAttribute("width"),
        height: this.getAttribute("height")
      };

      if (metadataOf) {
        /* for readMetadata(): the session to run, or none */
        main_resolve((js ? { js: js, message: message } : null) as any);
        return;
      }

      if (running.abandoned) return;
      message.running = running;

      if (!js) {
        this.metadataState.noSolver();
        console.log("Warning! no accessor is used on the universal, using a usual tag instead...");
        main_reject(this.src);
        return;
      }

      try {
        launchNoWorker(this, js, message, main_resolve);
      } catch (e) {
        main_reject();
      }
    });
  }


  // The attribute holding the source: a canvas has no src, so the universal
  // canvas reads data-url; a tag built on it may read another one.
  protected sourceAttribute(): string {
    return "data-url";
  }

  private sourceURL(): string {
    const data_url = this.getAttribute(this.sourceAttribute());
    // The compositor resolves the source inside GPAC's own virtual filesystem,
    // where a relative path has nothing to resolve against, so it has to be made
    // absolute here. Resolving against the document rather than against the
    // origin keeps a path relative to the page working - "movie.mp4" on
    // /demo/page.html is /demo/movie.mp4, not /movie.mp4 - and leaves an address
    // that already carries a scheme untouched, blob: and data: included, which a
    // bare "://" test rejected.
    try{
      return new URL(data_url, window.location.href).href;
    }catch(e){
      return data_url;
    }
  }

  connectedCallback() {
    this.setAttribute("id", "canvas");
    this.src = this.sourceURL();

    this.metadataState.begin(this.src);
    this._decodingPromise = this.nativeOrUniversal();
  }

  /* True once the browser turned out to decode the source itself: no wasm was
   * fetched, the canvas is drawn from a video element or an image instead. */
  native = false;
  private nativeVideo: HTMLVideoElement = null;
  private nativeFrame = 0;

  /* registry="..." without "force": the browser is given the first try, and
   * the solver and filters are only fetched from the registry if it fails.
   * The compositor's own features - interactive, vr - have no native
   * counterpart, so those canvases always run it. */
  private async nativeOrUniversal(): Promise<string> {
    if (preferNative(this) && !this.hasAttribute("interactive") && !this.hasAttribute("vr")
      && await this.drawNatively()) {
      this.native = true;
      this.metadataState.shownByBrowser();
      this.dispatchEvent(new CustomEvent('native'));
      return this.src;
    }
    return this.universal_decode();
  }

  /* Draws the source the way the browser decodes it: a video or a sound
   * through a <video> element (which only reads the first bytes to tell), then
   * an image. Neither asks for CORS, as the browser would not for a plain
   * <video> or <img>: the canvas is then tainted, which only matters to a page
   * reading its pixels back. */
  private async drawNatively(): Promise<boolean> {
    if (!this.src) return false;
    /* The 2d context is only taken once the browser has shown it decodes the
     * source: a canvas keeps the first kind of context it hands out, and the
     * compositor needs its own (WebGL) when the wasm takes over. */
    let ctx: CanvasRenderingContext2D = null;

    const fit = (source: CanvasImageSource, w: number, h: number) => {
      if (!w || !h) return;
      if (!this.hasAttribute("width") && !this.hasAttribute("height")
        && (this.width !== w || this.height !== h)) {
        this.width = w;
        this.height = h;
      }
      const scale = Math.min(this.width / w, this.height / h);
      const dw = w * scale, dh = h * scale;
      ctx.clearRect(0, 0, this.width, this.height);
      ctx.drawImage(source, (this.width - dw) / 2, (this.height - dh) / 2, dw, dh);
    };

    const video = document.createElement("video");
    video.preload = "metadata";
    video.playsInline = true;
    video.loop = !this.hasAttribute("noloop");
    video.src = this.src;
    if (await nativeMedia(video) && (ctx = this.getContext("2d"))) {
      this.nativeVideo = video;
      const draw = () => {
        if (this.nativeVideo !== video) return;
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
          fit(video, video.videoWidth, video.videoHeight);
        }
        this.nativeFrame = requestAnimationFrame(draw);
      };
      this.nativeFrame = requestAnimationFrame(draw);
      // Unmuted autoplay may be refused until the user interacts with the
      // page: the first frame is drawn all the same, and play() starts it.
      video.play().catch(() => { });
      return true;
    }
    video.removeAttribute("src");
    video.load();

    const img = new Image();
    img.src = this.src;
    if (await nativeImage(img) && (ctx = this.getContext("2d"))) {
      fit(img, img.naturalWidth, img.naturalHeight);
      return true;
    }
    return false;
  }

  /* The session this element runs, which nothing else ends: an interactive one
   * goes on after the last picture, and keeps the page busy. "abandoned" stops
   * it wherever it is, the solver still loading included. */
  private running: { abandoned: boolean, handler?: any } = null;

  private stopSession() {
    const running = this.running;
    this.running = null;
    if (!running) return;
    running.abandoned = true;
    if (!running.handler) return;
    this._messageHandlerNoWorker = null;
    /* not from here: the element may be removed by a function that the session
     * itself called */
    setTimeout(() => {
      Promise.resolve(running.handler({ data: { event: "destroy" } }))
        .catch(e => console.log("the session of a removed canvas did not end well: " + (e && e.message || e)));
    });
  }

  disconnectedCallback() {
    this.metadataState.removed();
    this.stopSession();
    if (this.nativeVideo) {
      cancelAnimationFrame(this.nativeFrame);
      this.nativeVideo.pause();
      this.nativeVideo.removeAttribute("src");
      this.nativeVideo.load();
      this.nativeVideo = null;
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
      case 'script-directory':
        this.scriptDirectory = this.getAttribute("script-directory");
        break;
    }
  }

  static get observedAttributes() { return ['src', 'registry', 'force', 'using', 'with', 'print', 'printerr', 'out', 'progress', 'script-directory', "debug", "js", "use-webcodec"]; }
}

if (!customElements.get('universal-canvas_' + version)) {
  customElements.define('universal-canvas_' + version, UniversalCanvas, { extends: 'canvas' });
}

export { UniversalCanvas };
