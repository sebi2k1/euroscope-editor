# EuroScope editor

A viewer and editor for [EuroScope](https://www.euroscope.hu) packages: the ground network in the `.ese`, the map in the
`.sct`, screens (`.asr`) and the scenarios of its simulator. It is one HTML page that opens the files on your computer.
Nothing is uploaded.

[**Open the editor**](https://sebi2k1.github.io/euroscope-editor/) · [Manual](docs/manual.md) ·
[What is verified and what is assumed](docs/verified.md) · [Contributing](CONTRIBUTING.md)

![A scenario at the made-up airport EDZZ, with a departure selected](docs/pictures/editor.webp)

- **Ground network**: draw, join, split and move taxiways and runway exits. It finds mistakes and tests routes.
- **Map and screens**: edit regions, geo lines, free texts and colours, with the layers and views of your screens.
- **OpenStreetMap**: compare the network with it, and take over what is missing.
- **Scenarios**: add and move traffic with the SIDs and STARs of the package, and play it to see the spacing. At EDDM, EDDP and
  EDDN, the app proposes flights that could be real and fit the stand.
- **Changes**: saving touches only the lines you changed. Export them, and apply them to the next AeroNav package.

## Start

On a computer, open [the editor](https://sebi2k1.github.io/euroscope-editor/) in Chrome or Edge. **Example** shows it without
any files of your own. It doesn’t work on phones.

It also works without the internet: right-click
[the page as a file](https://sebi2k1.github.io/euroscope-editor/euroscope-ground-editor.html), choose **Save link as** and
open what you saved.

**Work on a copy of your package.** No edited file has been loaded into EuroScope yet.

## What leaves your computer

Nothing of your files. GitHub, where the page comes from,
[logs the IP addresses](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection)
of its visitors. After that, the page asks for nothing until you click **Get …** for OpenStreetMap’s data. Then it asks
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
