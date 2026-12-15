# Bevara universal tags

These are the tags used to integrate Bevara player.

## Testing the universal tags

make a directory to start building the project (for instance "build")

Type: 
../configure --enable-debug

Then :
make (-j8)

To test :
make serve

The result should be available on http://localhost:8081/.

Filters to build are on src/filters.

## Loading the decoders from the registry

A page does not have to host the solver and the accessors itself:

```html
<img is="universal-img_1" src="photo.jxl" using="mm_solver_1.0.10" with="libjxl_1"
     registry="https://registry.bevara.ddns.net">
<script src="https://registry.bevara.ddns.net/accessors/universal-img_1.js"></script>
```

- `registry` - the tag fetches `using` and `with` from `<registry>/accessors/`,
  which answers with `Access-Control-Allow-Origin: *`. With `use-worker`, the
  worker is started from a one-line script of the page's origin that imports
  the registry's solver, since a Worker cannot run a cross-origin script.
- With `registry`, the browser gets the first try: `<img>` waits for its own
  decode, `<audio>`/`<video>` for its metadata or its error, `<canvas>` draws
  the source through a `<video>` or an image (not with `interactive` or `vr`).
  The wasm is only downloaded if that fails. The element's `native` property
  says which happened, and a `native` event fires when the browser decoded it.
- `force` - decode with the wasm even when the browser could do it.
- `script-directory` - still looked in first, one directory or several
  separated by `;`, relative to the page or absolute; the registry is the
  fallback. A tag without `registry` behaves as before: always the wasm, found
  in `script-directory` or next to the page.

## Documentation

For more details, please visit our documentation at https://bevara.com/documentation/develop/.
