# Manual

[Start](#start) · [Window](#window) · [Ground network](#ground-network) · [Map and screens](#map-and-screens) ·
[OpenStreetMap](#openstreetmap) · [Scenarios](#scenarios) · [Playing a scenario](#playing-a-scenario) ·
[Saving and changes](#saving-and-changes) · [If something doesn’t work](#if-something-doesnt-work)

The pictures show the made-up airport EDZZ, which **Example** on the start page opens.

## Start

1. Copy your package to a folder outside of `AppData`, for example Documents. Chrome lets no page change files in `AppData`.
2. On a computer, open [the editor](https://sebi2k1.github.io/euroscope-editor/) in Chrome or Edge. For work without the
   internet, right-click [the page as a file](https://sebi2k1.github.io/euroscope-editor/euroscope-ground-editor.html), choose
   **Save link as** and open what you saved.
3. Choose **Package folder** and pick the folder with your `.sct`, `.ese`, `.asr` and `.prf` files, or drop it on the page.
   Scenarios (`.txt`) in it are found too.

Nothing is uploaded. Test an edited package in EuroScope before you pass it on.

## Window

![The window with its parts numbered from 1 to 7](pictures/overview.webp)

1. **Open** a package, single files or a new scenario.
2. Choose the airport, one of its screens and, to edit traffic, a scenario. A package with profiles has them here as well.
3. The tools. Their letters are in the tooltips.
4. Undo, redo and save. **Keys**, or `?`, lists everything that mouse and keyboard do.
5. The layers of the map. The arrow in front of a layer opens its list.
6. The tabs: what is selected, runway exits, mistakes, a route tester, OpenStreetMap and all changes.
7. What the mouse does right now.

The right mouse button moves the map, the wheel zooms, and **F** shows the whole airport.

## Ground network

Green lines are taxiways, red ones lead to a stand or a holding point, blue ones are runway exits, and yellow dashes are for
vehicles only.

![A selected piece of the network, with its form](pictures/ground.webp)

1. **Drag a point**, and every piece that is joined there moves along. With **Alt** only this one moves. Dropped on another
   piece, the two are joined.
2. Split, reverse or delete the piece.
3. Its name, end point, speed, who may use it, and what it is joined to.
4. The lines of the file behind it.

- **T** draws a taxiway and **E** a runway exit. Click point by point and finish with a right click. A new piece takes name,
  speed and use from the one it starts on.
- A double click adds a point. **Shift** selects several pieces, to join them or to change them together.
- **Exits** has the order that EuroScope takes them in. Only its arrows change that.
- **Checks** lists mistakes, such as ends that nearly meet. A click shows the place, and many have a button that repairs them.
- **Route** shows the shortest way between two places, for aircraft or for vehicles.

## Map and screens

- **R**, **L** and **X** draw regions, geo lines and free texts. Points, names and colours change as in the ground network.
  Later regions cover earlier ones, and the arrows in the form change the order.
- A **screen** sets the layers, the view and the rotation. **Store** below the layers writes what you switched into the
  screen, and **View** the visible part of the map.
- A **profile** brings its colours, its plugins’ maps and its screens on **F1** and a digit.
- The maps of Ground Radar and TopSky are shown, but not edited.

## OpenStreetMap

It is a layer to compare with. **Get …** in the Layers window, or **O**, downloads the data of the airport. An `.osm` file in
the package opens with it.

![The layer from OpenStreetMap and the list of differences](pictures/openstreetmap.webp)

1. Shows the layer. Whatever you draw or move snaps to it.
2. What the network and OpenStreetMap have differently. Either one can be wrong, so go through them one by one. A click shows
   the place.
3. **Add**, **Move** and **Rename** take it over into the network. Undo takes it back.

What you select in the layer can become a region, geo lines or a free text as well.

## Scenarios

Choose one under **Scenario**, and the traffic is edited instead of the ground. The ground layout of its airport has to be
open.

![A scenario with a selected departure](pictures/scenario.webp)

1. **D** adds a departure and **A** an arrival. Click where it starts.
2. Everything about the selected aircraft. Another SID or STAR changes the flight plan and the route together.

- At EDDM, EDDP and EDDN a new flight has a real airline, type, airport and route already. Type one of them, and the rest is
  made to fit. **Other** proposes another flight, also for an aircraft that is there already. The package needs EuroScope's
  tables `isec.txt` and `airway.txt` for this.
- If the package has Ground Radar’s list of stands, `GRpluginStands.txt`, a new departure also fits the stand you click:
  its airline, its size and where it flies to. **Stand** in the form says who the stand under the pointer is for, and marks
  what the flight doesn’t meet.
- Drag an aircraft to another stand, or along its way in. The dot in front of it turns it.
- **Setup** has the runways, controllers, routes to assign, holdings, elevation and METAR.
- **Checks** finds mistakes such as points that the package no longer has. Some can be on purpose, for the trainee to find, so
  nothing is changed unless you click.

## Playing a scenario

**P** plays the scenario as it goes if nobody gives an instruction. There is no wind and no taxiing, and distances are good
to about 2 NM.

![The Sequence tab with two arrivals that are close to each other](pictures/sequence.webp)

1. Play, go to any moment, and up to 60 times as fast.
2. Who lands when, how many miles behind the one ahead, and how much that differs from pilot to pilot. What is too close is
   marked. A click shows the moment on the map.
3. The least distance on the radar, and the categories for wake turbulence.

## Saving and changes

![The Changes tab with the changed lines of a file](pictures/changes.webp)

1. Every changed line, with what it was before.
2. **Save** writes into the files you opened. Chrome asks for permission once. Lines that you didn’t change stay exactly as
   they were.
3. **Export** writes a file with just your changes, for example before a new AeroNav package. Open the new package then, and
   **Apply** it there. Changes whose lines are different now are left out and listed. **Compare** finds what you saved on
   earlier days, against the untouched files.

An exported file quotes the lines around each change. Share it only with people who may have the package itself.

## If something doesn’t work

| | |
|---|---|
| Chrome refuses the folder | It is in `AppData`. Open a copy, or **open it read-only** on the start page. Changes are then downloaded. |
| Files are downloaded instead of saved | Only Chrome and Edge can write into your files. |
| A scenario can only be looked at | Open the package that has the ground layout of its airport. |
| OpenStreetMap’s server is busy | The page asks again for up to three minutes. After that it offers the data as a file: drop that on the page. |

Something else? Please [open an issue](https://github.com/sebi2k1/euroscope-editor/issues), but never attach files of a nav
package that isn’t public.
