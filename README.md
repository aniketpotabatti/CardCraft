<div align="center">
  <img src="public/favicon.svg" alt="" width="76" height="76">
  <h1>CardCraft</h1>
  <p><strong>Design social posts, carousels, and thumbnails in your browser.</strong></p>
  <p>
    <a href="#quick-start">Quick start</a> ·
    <a href="#try-smart-resize">Smart resize</a> ·
    <a href="#self-hosting">Self-hosting</a> ·
    <a href="#development">Development</a> ·
    <a href="LICENSE">MIT license</a>
  </p>
</div>

CardCraft is a local-first visual editor for creators and teams who reuse designs across channels. Start with a single post, turn it into several formats, and adjust each copy before exporting. You can design and save projects without an account or API key.

## Quick start

Use Node.js 24 and npm. From a terminal, run

```sh
git clone https://github.com/aniketpotabatti/CardCraft.git
cd CardCraft
npm ci
npm run dev
```

Open the local URL printed by Vite, usually [http://localhost:5173](http://localhost:5173). Choose **Start designing** to open your workspace or **Open editor** to go straight to the canvas. Click the CardCraft logo in the editor to return to the workspace.

On your next visit to the root URL, CardCraft opens the workspace by default. Change **Settings → On startup** to resume the last project, open a blank project, or show the landing page. You can also bookmark `/#/welcome`, `/#/home`, or `/#/templates`. Project links open local data in the same browser profile. Use review links to share with others.

Press **Ctrl+K** on Windows or Linux, or **⌘K** on macOS, to search the command palette.

> [!IMPORTANT]
> Projects and imported assets are saved in IndexedDB for the current browser profile and site address. Switching browsers, devices, or ports can make your workspace appear empty. Clearing site data can delete it. Use **Export project file** on the dashboard to save an editable `.cardcraft` backup before moving or clearing data.

## Try smart resize

Turn a portrait post into a Story and a thumbnail while keeping the original editable.

1. Select the source page and open **Resize into formats** from the command palette.
2. Select **Instagram Story** and **YouTube thumbnail**. Clear any other checked formats.
3. Choose **Preview pages**. Use **Review format** to switch between copies.
4. Check line breaks, image crops, and branding. Adjust layer positions, text width, font size, or image focus. **Reset format** discards edits to just the current copy.
5. Choose **Add 2 pages**. The original stays in place, and one undo removes the batch.

| Preset | Width × height in pixels |
| --- | --- |
| Instagram portrait | 1080 × 1350 |
| Instagram square | 1080 × 1080 |
| Instagram Story | 1080 × 1920 |
| LinkedIn post | 1200 × 627 |
| LinkedIn carousel | 1080 × 1350 |
| YouTube thumbnail | 1280 × 720 |
| Pinterest pin | 1000 × 1500 |
| X post | 1600 × 900 |
| Custom | 64–16,384 per side, whole pixels |

These are CardCraft presets. Resizing adapts spacing, typography, and crops using the source layout. Check dense designs and large changes in aspect ratio before publishing.

## Editor features

| Area | What you can do |
| --- | --- |
| Workspace | Organize projects in folders and collections, search, pin favorites, and restore trashed projects. |
| Canvas | Pan and zoom, select multiple layers, group objects, and align artwork with snapping, rulers, and guides. |
| Layout | Build nested frames with responsive sizing, padding, gaps, and auto layout. |
| Typography | Style individual text ranges, upload project fonts, and reuse typography styles. |
| Images | Crop, mask, and adjust photos while retaining the original image. |
| Brand and components | Add a brand name and social handle, reuse components, and override instance properties. |
| Preview and export | Review designs in feed, story, and device views. Use **Batch export profiles** to package PNG, WebP or JPEG pages in a ZIP. Choose **Continue in background** to keep editing in the same tab, or cancel and retry from the progress notice. |

### Generate pages from a spreadsheet

Add a text layer containing `{{Title}}` and another containing `{{Price}}`. Open **Generate pages from CSV** in the command palette and paste the following example.

```csv
Title,Price
Studio print,$24
Pocket sketchbook,$12
```

Preview the two pages before adding them. To vary an image, name its layer `{{Photo}}` with **F2** and add a `Photo` column containing filenames from **Your media**.

## Optional connections

The core editor runs locally. These features use network services when you choose them.

| Feature | Setup and data flow |
| --- | --- |
| Gemini Assistant | Open the Assistant and use **+** to enter your own Gemini API key. Requests go to Google. Review the prompt and any included design context before sending. |
| Unsplash | Configure the server access key below. Search requests pass through the CardCraft proxy, and photos load from Unsplash. |
| Live collaboration | Yjs and WebRTC exchange changes between connected peers using signaling services. Keep a local project backup. |
| Review links | Configure a publishing key, then run **Publish a review** and enter the key. The server stores a snapshot and comments. Share the appropriate view or comment link. Publish a new snapshot to share later edits. |

### Server configuration

Create `.env.local` at the repository root. Include only the settings you need, replace the example values, and restart Vite. Keep credentials out of Git and client-side `VITE_` variables.

```dotenv
UNSPLASH_ACCESS_KEY=replace-with-your-unsplash-access-key
CARDCRAFT_REVIEW_PUBLISH_KEY=replace-with-a-long-random-private-key
CARDCRAFT_REVIEW_DIR=.cardcraft-reviews
```

Use the Unsplash **Access Key**. Keep the review publishing key with authorized publishers. Anyone with a review link can use the permissions it grants.

## Self-hosting

Run `npm run build` and serve the contents of `dist/` over HTTPS. Use `npm run preview` to check the production build locally.

Vite provides the optional API routes during development and preview. Static hosting alone serves the editor. To enable Unsplash or hosted reviews on a static deployment, run the included Node service from the repository root with at least one API configured.

```sh
node --env-file=.env.local unsplash-proxy.ts
```

Forward same-origin requests for `/api/unsplash/*`, `/api/reviews`, and `/api/reviews/*` to `127.0.0.1:5180`, preserving the request paths. Set `UNSPLASH_PROXY_PORT` to change the listening port. For reviews, set `CARDCRAFT_REVIEW_DIR` to a private, persistent directory outside the web root and back it up separately.

## Development

CardCraft uses React, TypeScript, Konva, Zustand, Tailwind CSS, and Vite.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run lint` | Run Oxlint |
| `npm test` | Run the Vitest suite |
| `npx playwright install chromium` | Install the default browser for end-to-end tests |
| `npm run test:browser` | Run Playwright against a dedicated local server |
| `npm run build` | Type-check and build the app |
| `npm run preview` | Preview the built app locally |

Playwright uses port `5198` by default. Set `CARDCRAFT_TEST_PORT` if it is occupied, or `CARDCRAFT_BROWSER_CHANNEL` to use an installed browser channel such as `msedge`.

### Where to start in the code

- [Application shell and dashboard](src/app/) — workspace navigation, commands, and shared controls
- [Editor](src/editor/) — canvas interactions, rendering, and inspector panels
- [Document model](src/model/) — project state, validation, layout, and resizing
- [Export](src/export/) — rendering and batch output
- [Collaboration](src/collab/) and [AI](src/ai/) — optional connected workflows
- [Unit tests](src/tests/) and [browser tests](browser-tests/) — regression coverage

## Contributing

See the [contributor guide](CONTRIBUTING.md) for how to reproduce a bug, choose checks, and prepare a pull request.

[Open an issue](https://github.com/aniketpotabatti/CardCraft/issues) with reproduction steps, browser version, and expected behavior. For visual bugs, include a screenshot or a small project with sensitive content removed.

For a pull request, keep the change focused, add a regression test where practical, and report the checks you ran. Include before-and-after screenshots for interface changes.

## License

[MIT](LICENSE) © 2026 Aniket Potabatti
