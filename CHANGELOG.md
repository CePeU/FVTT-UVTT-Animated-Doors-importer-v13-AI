## [1.1.1] / 2026-11-10

### Fixed
- Missing embedded/reference door images now warn and import the affected doors without artwork/animation, preserving geometry, type and open/locked states.
- Missing asset-table entries also fall back to functional doors instead of stopping the import.
- Empty, omitted and null background images warn and import geometry/lights without floor tiles.

## [1.1.0] / 2026-11-10

### Added
- Import combined Animated Doors UVTT levels into one Foundry v13 scene.
- Import separate single-level files in dialog order, bottom to top, with starting elevation and level height controls.
- Configure Levels floor tiles/light ranges and Wall Height bounds for all walls and doors.
- Support empty background images, PNG/JPG/WebP backgrounds and differing crop origins/resolutions.
- Validate schema-10 prepared door targets and embedded asset hashes; resolve reference assets by verified byte identity.
- Add integration regression tests and a separate verified distribution ZIP builder.

### Fixed
- Import animated doors from every level, preserve locked/open states, and bind returned upload URLs including S3 buckets.
- Preserve final texture scaling without applying crop/orientation/color operations a second time.
- Read file rows in displayed order after removing intermediate rows; abort on unreadable files instead of silently shifting floors.

### Changed
- Default layout is Levels. Grid, Horizontal and Vertical remain available for stitching ordinary UVTT maps.
- Current animated exports require schema 10; re-export older custom Animated Doors files.
- This local build omits upstream manifest/download endpoints until a release is explicitly published.

### Comments
- Validated against local Foundry v13.351, Levels 6.1.0 and Wall Height 7.0.8 source and automated document-data tests. Live canvas acceptance remains pending.

## [1.0.1] / 2026-10-23
### Added
### Fixed
- Added correct textureGridSize which allready was an export parameter. This keeps the mesh correctly sized/displayed and keeps the display relations
### Changed
### Removed
### Deprecated
### Security

## [1.0.0] / 2026-10-23
### Added
- First fairly stable release
### Fixed
### Changed
### Removed
### Deprecated
### Security