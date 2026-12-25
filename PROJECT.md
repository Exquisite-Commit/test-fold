# Project brief

Locked for the length of the project.

- **Project:** Test Fold
- **Making:** game
- **Theme:** Open
- **Turn length:** 0.5 hours
- **Brief:** Open

## It plays in a web browser

There's nothing to install and nothing to build, on Windows, Linux or macOS.

- `index.html` in the main folder starts it. Double-clicking that file has to work.
- So use plain `<script src="...">` tags. `type="module"` and `fetch` don't work on a file you double-click.
- Everything it uses is in this repo: no packages, and nothing loaded from other sites.
- It can't count on `localStorage` or cookies. They don't work when it's played on the project page.
- Before your turn ends, save a screenshot as `picture.png` in the main folder. The project page shows it.
