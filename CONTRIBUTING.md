# Contributing

Bug reports and pull requests are welcome. For a larger change, please open an issue first. München FIR comes first here: EDDM,
EDDP and EDDN.

## Set up

You need Node 22.18 or newer, and Chrome for the tests of the app.

```
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Serves the page at http://127.0.0.1:5173 and rebuilds it on reload |
| `npm run build` | Writes the page to `dist/euroscope-ground-editor.html` |
| `npm run check` | Type check |
| `npm test` | Tests of the core, without a browser |
| `npm run test:browser` | Tests in Chrome. Set `CHROME` if it isn't found |
| `npm run testdata` | Downloads public files into `testdata/` |
| `npm run test:real` | Tests on everything in `testdata/` and `private/`. `ROUNDS=10` looks ten times as hard |
| `npm run pictures` | Takes the pictures of the manual again |

Run `npm run check`, `npm test` and `npm run test:browser` before a pull request, and `npm run test:real` too after a change
in `src/core`. What is on `main` and passes the tests goes online by itself, at https://sebi2k1.github.io/euroscope-editor/.

## Rules

1. **Nav data stays out.** Never commit files of a nav package that isn't public, and never quote them: not in tests, commit
   messages, issues or pull requests, not even single lines. Put them into `private/` to test with them. Git ignores that
   folder, `testdata/` and every sector file type, and a test fails if nav data is tracked anyway. Tests use the made-up
   airport EDZZ in `test/fixtures/example/`. Public packages belong into `scripts/fetch-testdata.ts`, pinned to a commit. The
   airlines in `src/core/traffic/airlines-data.ts` come from public sources, not from anybody's scenarios.
2. **Saving keeps the file.** Every line, comment, line ending and encoding that nobody edited stays exactly as it was. Edits
   change single lines through `Tx` in `src/core/files/history.ts`. Nothing writes a file from parsed data.
3. **Order is data.** Regions are drawn and runway exits are used in the order of the file, so nothing sorts them.
4. **Nothing leaves the computer.** The content policy in `scripts/build.ts` names one address, the server with
   OpenStreetMap's data. `src/ui/overpass.ts` asks it, and only on a click. Tests never ask the real server.
5. **OpenStreetMap is there to compare with.** Its layer is never edited.
6. **Mistakes in a scenario can be on purpose.** Trainees are to find them. The app tells its author about them and never
   repairs one unasked.
7. **Say what you know.** Test with real files, and keep [docs/verified.md](docs/verified.md) up to date.
8. **It looks and handles like EuroScope.** Texts are as short as they can be, in plain English and in EuroScope's words:
   region, geo line, free text, screen, profile, scenario, pseudo pilot. Symbols go before words, and nothing essential is
   only in a tooltip.
9. **One file that opens from the disk.** Runtime dependencies end up in it, and Preact is the only one. Try everything that
   touches files with a `file://` address too, because Chrome refuses some things there. Don't copy symbols from other
   projects: some of them are under the GPL.

## Code

`src/core` reads and edits files and knows nothing about the browser. A folder in it only uses those above it in this table.

| `src/core` | What is in it |
|---|---|
| `files` | Any text file as its original bytes and a list of lines, with undo, comparing and patches |
| `geo` | Places, distances, lines and areas |
| `sector` | The `.ese` and the `.sct`: reading, the ground network, routes, checks and edits |
| `screens` | Screens (`.asr`), profiles (`.prf`) and symbology |
| `plugins` | The maps of Ground Radar and TopSky, and Ground Radar's stands and aircraft types |
| `osm` | OpenStreetMap: reading, comparing and taking over |
| `scenario` | Scenarios: reading, checks and edits, flight plans and the speeds of aircraft |
| `simulation` | How aircraft fly, land one behind the other and take off in between |
| `traffic` | New traffic: stands, ways to the runway, and flights that could be real |

`src/ui` is the app.

| `src/ui` | What is in it |
|---|---|
| `state` | What is open, chosen and shown. `app.ts` holds all of it |
| `disk` | Files and folders of the computer, with and without the right to write to them |
| `actions` | All that buttons, keys and the map can do |
| `traffic` | The same for the aircraft of a scenario |
| `map` | Drawing the map, and what the pointer does on it |
| `page`, `panels`, `parts` | The page, its windows and tabs, and what these are made of |
| `style` | How it looks. All colours are variables in `base.css`, and symbols are in `icons.tsx` |

- A class or module has one task. A function either calls others or does the work itself.
- Names and small functions explain the code. Comments are for the interface of a module and for what nobody could guess, such
  as a rule of EuroScope.
- Tests go through what people or other modules use: open a file, edit it, look at the bytes. There are none for what a library
  or the language does.
- What `simulation` assumes about EuroScope's simulator is in [docs/verified.md](docs/verified.md). Change both together.
