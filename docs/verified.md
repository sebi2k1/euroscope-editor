# What is verified and what is assumed

EuroScope's formats are only partly documented. This list says which parts of the app rest on real files, which on
documentation and which on assumptions. As of 1 January 2027.

**No edited file has been loaded into EuroScope yet, so work on a copy of your package.** Everything was tried in Chrome on
Linux. Windows, Edge, Firefox and Safari haven't been tried.

## Verified on real files

`npm run test:real` repeats this with the public packages, scenarios and OpenStreetMap files in `scripts/fetch-testdata.ts`.
It was also run on a package that can't be in this repository.

- A file that is saved without an edit is the same, byte for byte: `.ese`, `.sct`, `.asr`, `.prf`, symbology, scenarios
  and the files of the plugins.
- After random edits of every kind, no line differs that no edit touched, the saved file reads back as what the app showed,
  the exported changes turn the original into exactly the saved file with `git apply`, and undo leads back to the original
  bytes.
- Exported changes find their place in another edition of the file, or are left out and listed. Only where the same lines
  stand in the file twice, a change can land on the wrong ones. That happened to fewer than 1 line in 500.
- The network holds as many pieces, exits and coordinates as a plain text search finds in the file, and the map as many
  regions, geo lines, texts and runways.
- LEFT and RIGHT of an exit are the sides seen from a landing aircraft.
- Colours are red + 256 × green + 65536 × blue. `DisplayRotation` turns the picture clockwise, and `WINDOWAREA` is stored
  without the rotation. The magnetic variation in an `.sct` has west as positive.
- Every map, line, area, symbol and text of TopSky's maps is read. What needs a point that isn't in the `.sct`, or a sector
  of the `.ese`, isn't drawn, and the app says how much that is.
- In scenarios, fewer than 1 line in 200 isn't understood. Writing the values that are there changes nothing. Deleting,
  copying or handing on an aircraft leaves all others as they are.
- When a scenario is played, no aircraft jumps, turns on the spot or goes below the airport. All arrivals whose route ends on
  a runway land on it, and all departures take off.
- From and to every airport in the app's table, the way of a proposed flight over the airways of a public package is a few
  percent longer than the shortest one. It uses each airway only in the direction it is open in, and reads back as the same
  points. Every SID and STAR of EDDM, EDDP and EDDN gets a flight that begins or ends where it does, and whose lines are
  short enough for EuroScope.
- Ground Radar's stands are found at their own places, except for fewer than 1 in 200, whose area has a mistake or an odd
  shape. Its table knows the size and the use of all aircraft types that are proposed. Most stands of EDDM, EDDP and EDDN get
  a departure that meets all that the list asks for there. For the others, the form shows what isn't met.
- Every taxiway, stand and holding point of an OpenStreetMap file is read. Taken over into an empty network, nothing is
  missing there.
- The page asks for nothing by itself. Every other address than the one for OpenStreetMap's data is blocked.

## Taken from documentation

- The end point name belongs to the last coordinate. Pieces join only at their ends. Exits are used in the order of the
  file. A vehicle may use a piece if its value AND the usage flag is not 0. (EuroScope's description of the `.ese`)
- What Ground Radar's maps show by default, at which zoom and in which order. What the lines of TopSky's maps mean, which
  maps are on by themselves and for which screens. What the lines of Ground Radar's list of stands mean, which airports count
  as Schengen, and what it gives up first if nothing fits. (The developer guides of the plugins)
- The lines of a scenario and their order, that EuroScope takes four runways at most, and that the squawk 0000 is a vehicle.
  (EuroScope on the [file](https://www.euroscope.hu/wp/scenario-file/) and its
  [editor](https://www.euroscope.hu/wp/scenario-editor/))
- How fast an aircraft flies: a table with indicated speeds and Mach numbers for each type, from which pilots differ by up to
  a twentieth of the lowest cruise speed. ([List of changes](https://www.euroscope.hu/install/changes.html), 2009 and 2010)
  It lands at two thirds of its lowest descent speed, and pilots differ only from 2000 ft above the airport on.
  ([EuroScope's author](https://forums.vatsim.net/topic/15777-simulator-speed-mode-not-properly-set), 2014)
- The distances for wake turbulence. (EASA's AMC6 ATS.TR.220 with ICAO's categories, and
  [EUROCONTROL on RECAT-EU](https://code7700.com/pdfs/wake_turbulence_recat-eu-september-2015.pdf))
- Which airlines fly to EDDM, EDDP and EDDN, where to and with what. (Wikipedia's articles on the airports of
  [Munich](https://en.wikipedia.org/wiki/Munich_Airport), [Leipzig/Halle](https://en.wikipedia.org/wiki/Leipzig/Halle_Airport)
  and [Nuremberg](https://en.wikipedia.org/wiki/Nuremberg_Airport) and on the airlines, end of 2026) Where the airports are.
  ([OurAirports](https://ourairports.com/data/)) Which SIDs are only for propellers or jets, or on request.
  ([The public settings of vSID](https://github.com/Gameagle/vSID/tree/main/config))
- What OpenStreetMap's tags mean, and how Overpass is asked. (Their wikis)
- Chrome lets no page open or change files in AppData on Windows.
  ([Its source](https://chromium.googlesource.com/chromium/src/+/2d8d6a6937f2c6462dc183e80bdb9fe6f8f4fb03/chrome/browser/file_system_access/chrome_file_system_access_permission_context.cc))

## Assumed or unknown

- **How close two ends must be for EuroScope to join them.** Only identical coordinates count as joined here, and gaps up to
  5 m are reported.
- **How EuroScope's simulator turns, slows down and descends.** Here an arrival has its landing speed 4 NM out, loses 1 kt a
  second before, turns with up to 3° a second and 25° of bank, and goes down evenly to where its altitude is asked for. If
  that is asked for without a point, it goes there at once, and then on to the altitudes of its route. Take the distances
  in the Sequence tab as good to about 2 NM.
- There is no wind and no taxiing when a scenario is played. Departures begin to roll in their start minute, one every
  2 minutes on each runway, and not while an arrival is closer than 4 NM. One without a SID takes the first runway of the
  setup. Visual traffic stays.
- **How real the proposed flights are.** They look right, but they are no timetable. How often an airline flies somewhere is
  estimated, flight numbers are made up, and the level only follows from the distance, the type and the direction. Among the
  usual SIDs and STARs of a runway, a flight gets the one that makes its way the shortest. The app doesn't know closed
  airways or other rules for flight plans. EuroScope keeps 511 characters of a line, so the simulator's route of a very long
  flight ends early, but not the one in its flight plan.
- **Whether a departure would really get its stand.** Ground Radar's list is made for arrivals. Where it asks for the airport
  that a flight comes from, the app takes the one that a departure flies to. What isn't known about a flight, such as the size
  of its type, never counts against it. Lines with `STANDLIST`, `PRIORITY`, `VIA` and `NOTREMARKS`, and what the plugin's
  settings say about Schengen, aren't used. The stand of a lead-in line is the one 15 m before its end.
- A type that no table has flies like a similar one. The Sequence tab names it.
- An aircraft is on the ground if it is less than 200 ft above the elevation. One with the squawk 0000 counts as a flight if
  its plan names a departure and a destination.
- What EuroScope does with a route point that it doesn't know, and whether the course of an ILS line without a second
  position is true or magnetic. The app takes it as true.
- A point that would take an arrival more than 200 NM out of its way is another one with the same name.
- An arrival never starts above a 3° descent. That is a rule of thumb.
- What counts as the same in OpenStreetMap and the network: lines up to 12 m apart, stands up to 10 m and holding points up to
  15 m. Differences of a taxiway shorter than 40 m aren't told, unless all of it is missing.
- A piece without a usage flag may be used by everyone.
- `OFFSET` lines are read as documented, but no real file with one was found.
- Colour names that differ only in upper and lower case are the same. Undefined colours are drawn grey.
- The position of a label is the middle of its text.
- New text in a file without special characters is written as Windows-1252.
- Some items of the plugins' maps aren't drawn. The app lists them.
- TopSky's maps that are only on for some runway, time, NOTAM or other map stay off until you switch them on. The same goes for
  what its settings switch on for a callsign, and `TopSkyMapsLocal.txt` isn't read. Magnetic bearings use the variation in the
  `.sct`, and TopSky has its own.
