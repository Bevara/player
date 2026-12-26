# universal-track

The universal `<track>` element, in a script of its own: subtitles that browsers do not
read, shown over a `<video>`. Its source is `webinterface/UTrack.ts`, and the script that
defines all the elements has it too when it is built from here.

```html
<script src="https://registry.bevara.ddns.net/accessors/universal-track_1.js"></script>
<video src="film.mp4" controls>
  <track is="universal-track_1" default srclang="en" label="English" src="film.srt"
         registry="https://registry.bevara.ddns.net" using="mm_solver_minimal_1.0.9" with="subtitles_1">
</video>
```

| Attribute | |
|---|---|
| `src` | the subtitles, or an MP4 film with a text track |
| `using`, `with` | the solver and its filters: `subtitles_1`, and `isobmff_1` for a film, which takes a full solver (`mm_solver_1.0.18`) |
| `registry`, `script-directory` | where they are fetched, as for the other elements |
| `use-worker` | runs the solver in a worker |

`decodingPromise` gives the address of the WebVTT file, and is rejected when the source has
no subtitles. A `.vtt` file is left to the browser, which reads it. The viewer keeps the
browser's own menu and settings of subtitles.
