# EuroScope editor

A viewer and editor for [EuroScope](https://www.euroscope.hu) packages: the ground network in the `.ese`, the map in the
`.sct`, screens (`.asr`) and the scenarios of its simulator. It is one HTML page that opens the files on your computer.
Nothing is uploaded.

![A scenario at the made-up airport EDZZ, with a departure selected](docs/pictures/editor.webp)

- **Ground network**: draw, join, split and move taxiways and runway exits. It finds mistakes and tests routes.
- **Map and screens**: edit regions, geo lines, free texts and colours, with the layers and views of your screens.
- **OpenStreetMap**: compare the network with it, and take over what is missing.
- **Scenarios**: add and move traffic with the SIDs and STARs of the package, and play it to see the spacing. At EDDM, EDDP and
  EDDN, the app proposes flights that could be real.
- **Changes**: saving touches only the lines you changed. Export them, and apply them to the next AeroNav package.

[**Manual**](docs/manual.md) · [What is verified and what is assumed](docs/verified.md) · [Contributing](CONTRIBUTING.md)

## Start

You need [Node](https://nodejs.org) 22.18 or newer to build the page, and Chrome or Edge to use it.

```
npm install
npm run build
```

Open `dist/euroscope-ground-editor.html`. It needs no server. **Example** shows the app without any files of your own.

**Work on a copy of your package.** No edited file has been loaded into EuroScope yet.

## What leaves your computer

Nothing of your files. Only when you click **Get …** for OpenStreetMap’s data, the page asks
[overpass.private.coffee](https://overpass.private.coffee/), a
[public server](https://wiki.openstreetmap.org/wiki/Overpass_API), for the area around the airport. The browser blocks every
other request, because the page itself forbids them.

Chrome checks files that a page saves or downloads. With its default settings it sends their name, size and checksum to
Google’s Safe Browsing, but not what is in them.

## Disclaimer

- For flight simulation only. Never use it, or files made with it, for real navigation or air traffic control.
- This is a hobby project. It isn’t affiliated with or endorsed by EuroScope, VATSIM, VATSIM Germany, OpenStreetMap or the
  authors of any plugin or package. All names belong to their owners.
- It comes without any warranty, as the [licence](LICENSE) says.

## Licences

The code is under the [MIT licence](LICENSE). The built page also contains [Preact](https://preactjs.com) and
[VATSIM’s table of aircraft speeds](https://github.com/vatsimnetwork/euroscope-performance-data), both under the MIT licence.
Their texts are at the end of the page.

OpenStreetMap’s data is © OpenStreetMap contributors, under the [ODbL](https://www.openstreetmap.org/copyright). Comparing with
it is free, and so is taking over a few things: fewer than 100 objects are
[not a substantial part](https://osmfoundation.org/wiki/Community_Guidelines/Substantial_-_Guideline). Whoever takes over more and
passes the file on has to name OpenStreetMap and to use the same licence. A nav package may not allow that, so ask its authors
first.

This repository contains no nav data. Its only airport, EDZZ, is made up.
