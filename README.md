# Portfolio

A one-page portfolio for Zehao Cao. A main card sits a little left of center, with four smaller cards (Projects, Résumé, Contact, Coursework) floating around it, joined by thin gold lines, over a soft blurred rose-and-sand background.

- Scroll (or swipe on a phone) to zoom into the small cards one at a time. Each one opens up with its full details. The X, Escape, or scrolling back closes it.
- The small cards can be dragged anywhere. Drop one near its starting spot and it settles back.
- Plain and clear-glass squares roam the page and bounce off the main card. The clear ones show the background sharp through the glass.

Built with plain HTML, CSS and JavaScript, bundled by Vite. GitHub Pages hosts the finished files for free.

## Change the text

All the words are in `index.html`. Anything marked "Placeholder" is sample text to replace (for example the email address, coursework and résumé entries).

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
- `src/main.js`: dragging, scroll-to-zoom, the gold lines and the floating motion
