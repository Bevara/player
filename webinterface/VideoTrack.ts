/* Whether a file declares a video track, for a source that a <video> plays
 * with no picture.
 *
 * videoWidth is 0 both for a file that holds sound only and for a file whose
 * video the browser cannot read: Chrome leaves out the tracks it does not know
 * and plays the others, without an error. It does so for AV2, ProRes, DNxHD and
 * MPEG-4 Visual in MP4 and MOV, for Theora in Ogg, for MPEG-2 and FFV1 in
 * Matroska. It says nothing of the track it left out (videoTracks only exists
 * in Safari), so the file is asked: each container lists its tracks at a known
 * place, and a few kilobytes are enough. Running the solver to find out would
 * download it for every sound a page puts in a <video>.
 *
 * Only the containers in which browsers accept both sound and video are read:
 * MP4 and QuickTime, Matroska and WebM, Ogg. */

/* The bytes of a file at any place, fetched by blocks: the tracks are either at
 * the start or, in an MP4, behind the media data, which is jumped over. */
class SourceReader {
    private block: Uint8Array = new Uint8Array(0);
    private start = 0;

    constructor(private src: string) { }

    /* length bytes from at, fewer at the end of the file */
    async bytes(at: number, length: number): Promise<Uint8Array> {
        if (at < this.start || at + length > this.start + this.block.length) {
            this.block = await this.load(at, Math.max(length, 65536));
            this.start = at;
        }
        return this.block.subarray(at - this.start, at - this.start + length);
    }

    private async load(at: number, length: number): Promise<Uint8Array> {
        let response: Response;
        try {
            response = await fetch(this.src, { headers: { Range: "bytes=" + at + "-" + (at + length - 1) } });
        } catch (e) {
            /* another site may allow the request without that header */
            response = await fetch(this.src);
        }
        if (response.status === 416) return new Uint8Array(0);   // past the end
        if (!response.ok) throw new Error("cannot read " + this.src);
        /* a server that ignores Range sends the file from its start */
        let skip = response.status === 206 ? 0 : at;
        const out = new Uint8Array(length);
        let filled = 0;
        const body = response.body.getReader();
        while (filled < length) {
            const { done, value } = await body.read();
            if (done) break;
            const part = value.subarray(Math.min(skip, value.length)).subarray(0, length - filled);
            skip -= Math.min(skip, value.length);
            out.set(part, filled);
            filled += part.length;
        }
        body.cancel().catch(() => { });
        return out.subarray(0, filled);
    }
}

const text = (bytes: Uint8Array, at: number, length: number) => String.fromCharCode(...Array.from(bytes.subarray(at, at + length)));
const number = (bytes: Uint8Array, at: number, length: number) =>
    bytes.subarray(at, at + length).reduce((value, byte) => value * 256 + byte, 0);

/* What an MP4 box or a Matroska element holds: from at to end. */
interface Part { id: string | number, at: number, end: number }
type Header = (file: SourceReader, at: number, end: number) => Promise<Part | null>;

/* The parts found one after the other from at to end, until visit() says it has
 * seen enough. */
async function walk(file: SourceReader, header: Header, at: number, end: number, visit: (part: Part) => Promise<boolean | void>) {
    while (at < end) {
        const part = await header(file, at, end);
        if (!part || await visit(part)) return;
        at = part.end;
    }
}

async function box(file: SourceReader, at: number, end: number): Promise<Part | null> {
    const head = await file.bytes(at, 16);
    if (head.length < 8) return null;
    let size = number(head, 0, 4), length = 8;
    if (size === 1 && head.length === 16) { size = number(head, 8, 8); length = 16; }
    else if (size === 0) size = end - at;
    return size < length ? null : { id: text(head, 4, 4), at: at + length, end: Math.min(at + size, end) };
}

async function mp4HasVideo(file: SourceReader): Promise<boolean> {
    const tracks: { video: boolean, enabled: boolean }[] = [];
    await walk(file, box, 0, Infinity, async moov => {
        if (moov.id !== "moov") return false;
        await walk(file, box, moov.at, moov.end, async trak => {
            if (trak.id !== "trak") return false;
            const track = { video: false, enabled: false };
            tracks.push(track);
            await walk(file, box, trak.at, trak.end, async part => {
                if (part.id === "tkhd") track.enabled = ((await file.bytes(part.at, 4))[3] & 1) === 1;
                if (part.id !== "mdia") return false;
                await walk(file, box, part.at, part.end, async hdlr => {
                    if (hdlr.id !== "hdlr") return false;
                    track.video = text(await file.bytes(hdlr.at, 12), 8, 4) === "vide";
                    return true;
                });
                return true;
            });
            return track.video && track.enabled;
        });
        return true;
    });
    /* A track that is not enabled is not meant to be shown: that is how the
     * pictures of the chapters are stored in an audiobook or a podcast. Some
     * writers enable no track at all, and the flag then says nothing. */
    const enabled = tracks.filter(track => track.enabled);
    return (enabled.length ? enabled : tracks).some(track => track.video);
}

async function element(file: SourceReader, at: number, end: number): Promise<Part | null> {
    const head = await file.bytes(at, 12);
    /* the number of leading zero bits gives the length of both numbers; the
     * marker bit belongs to the identifier, not to the size */
    const idLength = Math.clz32(head[0]) - 23;
    const sizeLength = Math.clz32(head[idLength]) - 23;
    if (!(idLength <= 4 && sizeLength <= 8 && head.length >= idLength + sizeLength)) return null;
    const first = head[idLength] & (0xff >> sizeLength);
    const size = first * 256 ** (sizeLength - 1) + number(head, idLength + 1, sizeLength - 1);
    const start = at + idLength + sizeLength;
    /* all bits set: a stream written without knowing its size */
    const unknown = size >= 2 ** (7 * sizeLength) - 1;
    return { id: number(head, 0, idLength), at: start, end: unknown ? end : Math.min(start + size, end) };
}

async function matroskaHasVideo(file: SourceReader): Promise<boolean> {
    let video = false;
    await walk(file, element, 0, Infinity, async segment => {
        if (segment.id !== 0x18538067) return false;
        await walk(file, element, segment.at, segment.end, async tracks => {
            if (tracks.id === 0x1F43B675) return true;   // Cluster: the media data
            if (tracks.id !== 0x1654AE6B) return false;
            await walk(file, element, tracks.at, tracks.end, async entry => {
                if (entry.id !== 0xAE) return false;
                await walk(file, element, entry.at, entry.end, async type => {
                    if (type.id !== 0x83) return false;
                    const length = Math.min(type.end - type.at, 8);   // a number, 8 bytes at most
                    video = number(await file.bytes(type.at, length), 0, length) === 1;
                    return true;
                });
                return video;
            });
            return true;
        });
        return true;
    });
    return video;
}

/* How the first packet of a video stream starts: Theora, Dirac, VP8, and the
 * streams of the OGM variant. */
const oggVideo = ["\x80theora", "BBCD\0", "OVP80", "\x01video"];

async function oggHasVideo(file: SourceReader): Promise<boolean> {
    /* every stream starts with a page of its own, before any data */
    for (let at = 0; ;) {
        const head = await file.bytes(at, 27);
        if (head.length < 27 || text(head, 0, 4) !== "OggS" || !(head[5] & 2)) return false;
        const segments = await file.bytes(at + 27, head[26]);
        const packet = at + 27 + segments.length;
        const start = text(await file.bytes(packet, 8), 0, 8);
        if (oggVideo.some(name => start.startsWith(name))) return true;
        at = packet + segments.reduce((size, segment) => size + segment, 0);
    }
}

/* False too when the file cannot be read or is in another container. */
export async function hasVideoTrack(src: string): Promise<boolean> {
    try {
        const file = new SourceReader(src);
        const head = await file.bytes(0, 8);
        if (text(head, 0, 4) === "OggS") return await oggHasVideo(file);
        if (number(head, 0, 4) === 0x1A45DFA3) return await matroskaHasVideo(file);
        if (/^(ftyp|styp|moov|mdat|wide|free|skip|pnot)$/.test(text(head, 4, 4))) return await mp4HasVideo(file);
    } catch (e) { }
    return false;
}
