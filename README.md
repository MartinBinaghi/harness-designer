# Harness Designer

Desktop application for designing **motorsport wiring harnesses**, from the connector pinouts to the sheets the workshop builds from. It runs on Windows and works offline.

![Assembly diagram of the sample harness: segments with their real thickness and wire colors, and each connector as it looks on the bench](images/diagram.png)

**[Download the latest version](https://github.com/MartinBinaghi/harness-designer/releases/latest)**

## What it does

- **Pinouts, connector by connector.** Type in a pin to create its wire, and choose where it goes by name. A pinout can also be pasted from a spreadsheet or a PDF.
- **Cut lengths** for every wire, with the twist of the bundle and your margin included.
- **Bundle diameters** along the harness, with the heat-shrink and boots that fit.
- **An assembly diagram** drawn like the harness on the bench, free or to scale.
- **A pin-to-pin schematic**, generated from the data.
- **Checks**: wire gauge against contact, missing parts, overloaded splices, current and voltage drop.
- **Costs** and the list of materials to buy.
- **Printed sheets**: cut list, pinouts, assembly drawing, schematic and labels.
- **A parts library** with Deutsch DT, DTM and DTP, Autosport AS, Superseal, Bosch and MoTeC connectors, among others.

| | |
|---|---|
| ![Pinout of a connector, with where each wire goes, its type, color and length](images/connectors.png) | ![Pin-to-pin schematic](images/schematic.png) |
| **Connectors**: the editable pinout. | **Schematic**: generated from the data. |

![Printed pinout sheet](images/pinout.png)

## Install

1. Download `Harness.Designer_…_x64-setup.exe` from the [latest release](https://github.com/MartinBinaghi/harness-designer/releases/latest) and run it. It installs per user and doesn't need administrator rights.
2. Windows may say "Windows protected your PC", because the installer isn't code-signed yet: click **More info → Run anyway**.
3. In the program, **Topology → Load sample** opens an example harness, and the **Manual** tab explains each screen (in Spanish).

New versions are offered by the program itself, in the status bar.

## Check the data before you build

The standard parts come from the manufacturers' data, but they are marked *unverified* until each one is checked against its datasheet. Check gauges, diameters and lengths before cutting wire.

## Questions and problems

[Open an issue](https://github.com/MartinBinaghi/harness-designer/issues). It is public: don't attach harness files or customer data.

## License

© 2026 Martin Binaghi. All rights reserved. Harness Designer is not open source: ask for permission to use it, through an issue. See [LICENSE](LICENSE).

Deutsch, TE, Superseal, Raychem, Bosch, MoTeC and other names are trademarks of their owners. This project is not affiliated with them.
