
![GitHub Downloads (specific asset, latest release)](https://img.shields.io/github/downloads/CePeU/FVTT-UVTT-Animated-Doors-importer-v13-AI/latest/dd-import-ad-v13-ai.zip)

# Animated Doors Universal VTT AND Levels Importer for Foundry v13

Local version **1.1.1** supports current Animated Doors **schema-10** exports.
This was so far only tested on the latest and last Foundry VTT v13.351 version.
This implementation targets the installed Levels 6.1.0 and Wall Height 7.0.8 APIs
from the TheRipper93 Levels module.

This importer does TWO things:
a) It allows for levels import from Dungeondraft if an UVTT file was created with the Animated Doors mod
b) It allows for animated doors in Foundry VTT

You need to use the Dungeondraft mod Animated Doors to use the level export or the animated doors: 
https://github.com/CePeU/Animated-Doors

## How to install

### Download zip and manual install

Download the lates zip file from the release page:
https://github.com/CePeU/FVTT-UVTT-Animated-Doors-importer-v13-AI/releases/download/1.1.1/dd-import-ad-v13-ai.zip

Extract it and copy it to your modules folder. Make sure the files are saved in your modules folder in the subfolder
dd-import-ad-v13-ai

It should look like this:
modules
  |-- dd-import-ad-v13-ai (==> all files in this folder)


### Install from repository

Use this link as your manifest installation link in the Foundry Module installation Window (down at the bottom)
https://github.com/CePeU/FVTT-UVTT-Animated-Doors-importer-v13-AI/releases/latest/download/module.json   
Click install and it should install the module

### General install steps
Enable **Levels** and **Wall Height** modules from TTheRipper93 when importing multiple floors.
Restart Foundry and enable this module

## Export from Animated Doors

Choose Universal VTT in Dungeondraft. For animated doors, turn **Include animated
doors in map image** OFF and **Embed door assets in UVTT (Base64)** ON. PNG and
WebP finished door assets are supported. Baked exports import as ordinary maps.
**Include map image** may be OFF: geometry, lights and doors still import.
An empty, omitted or null background image produces a warning and no floor tile.
But it will import walls and doors (which is usefull for very large maps)

For a combined file, enable **Export levels** and disable **Multi file**.
For separate files, enable both switches, or export one level at a time.


## Import a combined file

1. Open the Scenes sidebar and click **AI Universal Battlemap Importer for Animated Doors**.
2. Choose a Scene Name and a writable Upload Path relative to Foundry User Data.
3. Select the combined `.dd2vtt`, `.uvtt` or `.df2vtt` file. It is always interpreted
   as levels, including when a stitching layout was previously saved.
4. Set image conversion, fidelity, object walls, padding and offset as required;
   submit the form.

The root map is the lowest floor. Numbered `Levels` entries follow in numeric
order; `multi_file`, `map_name` and `export_timestamp` are metadata, not floors.
Useful exported Bottom/Top bounds are preserved. If all bounds are absent or
still at the exporter default **0/0**, floors use Starting elevation (default 0)
and Level height (default 10). Thus the default ranges are **0-9, 10-19, 20-29**.
The one-unit gap between inclusive ranges avoids sharing a wall-height boundary.
Bounds must ascend without overlap; each stacked floor needs Top greater than
Bottom. Mixed missing/explicit bounds and nested Levels are rejected.

## Import separate files as floors

1. Choose **Levels (bottom to top)** in Import Layout (the default for new settings).
2. Select the bottom floor in the first file row.
3. Enable **Allow multiple files**, then **Add another file** once for each higher
   floor. Select files in the desired order. Remove a row with its cross button;
   the remaining visible row order is the import order.
4. Set **Starting elevation** and **Level height**, then submit.

Separate-file imports deliberately assign heights by **dialog order**, overriding
stored Bottom/Top values. Starting elevation accepts a signed integer; Level
height accepts integers of at least 2. For example, start -10 and height 10 create
-10 to -1, 0 to 9, 10 to 19. Names come from each file's `level_name` where available.
Do not mix a combined multi-level file with other files in one import.
Each submission creates a new scene; importing another file later does not append
to an existing scene. No file is silently skipped if it cannot be parsed.

## Result and options

The importer creates **one scene**, with one locked floor tile for every nonempty
background and ranges in the Levels UI. All floor images share map-global grid
coordinates, so different crop origins and sizes align. Walls and doors receive
`flags["wall-height"].bottom/top`; lights receive native `elevation` and
`flags.levels.rangeTop`. Floor tiles use native elevation and Levels rangeTop.
Select a floor in the Levels UI to inspect it; test with a token at that height.
Stairs, holes, regions, roofs, tokens and elevation-changing actions are not
inferred from UVTT geometry. Configure those manually in Foundry.

- **Storage Type / Bucket:** uploads use the selected data or S3 destination.
  Backgrounds use Upload Path; door assets use the module's **Animated door save
  path** setting (default `assets`). Create writable folders before importing.
- **Convert to WebP:** inherited default ON. Converts map backgrounds only. This
  uses a browser canvas; for very large maps disable it to upload the original
  PNG/JPG/WebP bytes without composing a giant image. Tile dimensions handle scaling.
- **Set Custom Grid PPI:** use at least 50 pixels per grid for v13. Without this,
  the first floor's exported PPI determines the scene grid; individual image
  resolutions remain independent. Low-PPI exports require a custom scene grid.
- **Object Walls:** includes exported object line-of-sight geometry (default ON).
- **Fidelity / Offset:** retain the original cave-wall simplification/offset
  behavior. Offset is not applied to prepared animated door geometry.
- **Padding:** blank border around the shared map; default 0.25, including support
  for an explicit 0.
- **Grid / Horizontal / Vertical:** legacy stitching of ordinary UVTT maps beside
  each other. They do not stack floors; walls-around-files and Image File Name
  apply to this mode. Animated multi-file imports must use Levels mode.
- **Animated windows / Openable Windows:** control whether exported windows
  animate or are only openable. Secret doors and native states 0/1/2 are retained.

## Assets and limits

Door images are already cropped, oriented and colored by the exporter. The importer
validates SHA-256 hashes, deduplicates images across floors, uses actual uploaded
URLs and retains each wall's `textureGridSize`. Stored filenames always retain
the hash to avoid collisions; disabling **Save door assets with hash name** uses
the readable stem with a hash suffix. Registry metadata stores paths, never Base64.

Reference-only exports need byte-identical finished door files already registered
in the world, or manually placed in the door asset folder under their exported
hash/readable filenames (User Data). Existing files are fetched and hash-checked;
unprocessed Dungeondraft pack files are not substitutes. For a first S3 import,
embed the assets; later reference imports can use the registered S3 URLs.
Missing embedded/reference door images (including missing asset-table entries)
produce warnings and import the affected doors as functional doors without artwork
or animation. Geometry, door type and open/locked state are retained; other doors
keep their available artwork. Add artwork later in Foundry or re-import with the
finished images. Corrupt hashes, unsupported schemas or sheared door geometry
still stop the import with an error. Re-export older Animated Doors formats.
Uploads that finish before a later failure may remain; no partial scene is created
until all scene data and images have been prepared. Imports do not repair old scenes.
Concurrent imports from separate GM clients are not a distributed transaction.

## Credits

Based on the MIT-licensed importer by Moo Man, m42e, jacquie and CePeU.
The original fork was maintained without AI assistance; this local schema-10 and
level-import update was implemented with Codex assistance. See [LICENSE](LICENSE)
and [CHANGELOG.md](CHANGELOG.md). Upstream repositories:
[Universal Battlemap Importer](https://github.com/moo-man/FVTT-DD-Import/) and
[Animated Doors importer](https://github.com/CePeU/FVTT-UVTT-Animated-Doors-importer-v13).
