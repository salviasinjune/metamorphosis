# Portfolio

A one-page portfolio for Zehao Cao. A main card sits a little left of center, with four smaller cards (Projects, Résumé, Contact, Coursework) floating around it, joined by thin gold lines, over a soft blurred rose-and-sand background.

- Each project gets its own small square, clustered around the Projects card.
- Scroll (or swipe on a phone) to zoom through the squares one at a time. Each one opens up with its full details. The X, Escape, or scrolling back closes it. Zooming to Projects frames the Projects card with its project squares, then each project opens in turn.
- The scroll order follows where the squares sit: left of the main card first, top to bottom, then the right side, top to bottom. Drag a square to the top left and it becomes the first stop.
- The squares can be dragged anywhere. Drop one near its starting spot and it settles back. Each visitor's arrangement is remembered in their own browser, and "Reset layout" in the footer puts everything back.
- Plain and clear-glass squares roam the page and bounce off the main card. The clear ones show the background sharp through the glass.

Built with plain HTML, CSS and JavaScript, bundled by Vite. GitHub Pages hosts the finished files for free.

## Change the text

- Projects live in `src/projects.js`. To add one, copy a block, paste it at the end of the list and change the words. A new square appears around the Projects card by itself, with its own gold line and its own step in the scroll order.
- All the other words are in `index.html`. Anything marked "Placeholder" is sample text to replace (for example the email address, coursework and résumé entries).

## Try it on your computer

You need Node.js installed. Then, in this folder:

```
npm install
npm run dev
```

Open the address it prints. The page updates as you save changes.

## Put it on GitHub Pages

Every push to `main` builds and publishes the site automatically (Settings → Pages → source **GitHub Actions**).

## Where things are

- `index.html`: the page and all its words
- `src/styles.css`: colors, fonts, layout and sizes (the color list is at the top)
- `src/projects.js`: your projects
- `src/main.js`: dragging, scroll-to-zoom and its order, the project cluster, saved layouts, the gold lines and the floating motion
