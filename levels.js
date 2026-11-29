import { decodeImage, imageHash, uploadAnimatedDoorAssets, GetAnimatedDoors, doorPlan } from './animated_doors.js';

const check = (ok, message) => { if (!ok) throw Error(message); };
const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);

/** Expand only numbered maps; Levels also holds batch association metadata. */
export function planLevels(documents, { start = 0, step = 10 } = {}) {
  check(documents.length > 0, 'Select at least one UVTT file');
  check(Number.isSafeInteger(start) && Number.isSafeInteger(step) && step >= 2,
    'Starting elevation and level height must be integers; height must be at least 2');
  const maps = [];
  for (const root of documents) {
    const entries = Object.entries(root.Levels || {});
    check(entries.every(([key]) => /^(0|[1-9]\d*)$/.test(key)
      || ['multi_file', 'map_name', 'export_timestamp'].includes(key)), 'Unknown Levels entry');
    const children = entries.filter(([key]) => /^\d+$/.test(key)).sort((a, b) => Number(a[0]) - Number(b[0]));
    check(!children.length || documents.length === 1,
      'Import one combined UVTT or multiple single-level files, not a mixture');
    check(!(root.Levels?.multi_file && children.length), 'Separate-file metadata cannot contain child maps');
    maps.push(root);
    for (const [, child] of children) {
      check(child && !child.Levels, 'Nested Levels are unsupported');
      maps.push(child);
    }
  }
  // Separate inputs deliberately use dialog order, regardless of stored bounds.
  // Combined files retain useful exported ranges; untouched 0/0 defaults use order.
  const automatic = documents.length > 1 || maps.every(m =>
    (m.bottom === undefined && m.top === undefined) || (m.bottom === 0 && m.top === 0));
  const result = maps.map((input, index) => {
    const { Levels, ...data } = input;
    const file = structuredClone(data);
    const r = file.resolution;
    check(r && point(r.map_origin) && point(r.map_size) && r.map_size.x > 0 && r.map_size.y > 0
      && Number.isFinite(r.pixels_per_grid) && r.pixels_per_grid > 0, `Level ${index + 1}: invalid resolution`);
    file.image ??= '';
    check(typeof file.image === 'string', `Level ${index + 1}: image must be a string (empty is allowed)`);
    for (const key of ['line_of_sight', 'objects_line_of_sight', 'portals', 'lights']) {
      file[key] ??= [];
      check(Array.isArray(file[key]), `Level ${index + 1}: invalid ${key}`);
    }
    check([...file.line_of_sight, ...file.objects_line_of_sight].every(line =>
      Array.isArray(line) && line.length >= 2 && line.every(point)), 'Invalid wall geometry');
    check(file.portals.every(p => p.bounds?.length === 2 && p.bounds.every(point)), 'Invalid portal geometry');
    check(file.lights.every(l => point(l.position) && Number.isFinite(l.range) && l.range >= 0
      && Number.isFinite(l.intensity) && /^[a-fA-F0-9]{8}$/.test(l.color)), 'Invalid light data');
    doorPlan(file);
    for (const portal of file.portals.filter(p => p.animated === true)) {
      check(file.animated_doors?.instances?.[portal.animated_door_id]?.source === 'portal', 'Broken animated portal link');
    }
    const bottom = automatic ? start + index * step : file.bottom;
    const top = automatic ? bottom + step - 1 : file.top;
    check(Number.isSafeInteger(bottom) && Number.isSafeInteger(top) && bottom <= top, 'Invalid level elevation bounds');
    return { file, bottom, top, name: file.level_name || `Level ${index + 1}`, origin: { ...r.map_origin }, size: { ...r.map_size } };
  });
  for (let i = 1; i < result.length; i++) check(result[i].bottom > result[i - 1].bottom
    && result[i].bottom >= result[i - 1].top, 'Combined level ranges must ascend without overlap; set Bottom/Top in Dungeondraft');
  const origin = { x: Math.min(...result.map(l => l.origin.x)), y: Math.min(...result.map(l => l.origin.y)) };
  const size = {
    x: Math.max(...result.map(l => l.origin.x + l.size.x)) - origin.x,
    y: Math.max(...result.map(l => l.origin.y + l.size.y)) - origin.y
  };
  // Keep map-global geometry and use one scene origin for every cropped level.
  for (const level of result) level.file.resolution.map_origin = { ...origin };
  return { levels: result, origin, size, automatic };
}

function imageFormat(bytes) {
  if (bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71) return 'png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'jpeg';
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF'
    && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'webp';
  throw Error('Unsupported background image: use PNG, JPG or WebP');
}

async function prepareBackground(level, options) {
  if (!level.file.image) return null;
  let bytes = decodeImage(level.file.image), format = imageFormat(bytes);
  if (options.toWebp) {
    const bitmap = await createImageBitmap(new Blob([bytes], { type: `image/${format}` }));
    try {
      check(bitmap.width === Math.round(level.size.x * level.file.resolution.pixels_per_grid)
        && bitmap.height === Math.round(level.size.y * level.file.resolution.pixels_per_grid), 'Background dimensions disagree with UVTT resolution');
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(level.size.x * options.grid);
      canvas.height = Math.round(level.size.y * options.grid);
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', options.quality));
      check(blob && blob.type === 'image/webp', 'WebP conversion failed; disable Convert to WebP for this map');
      bytes = new Uint8Array(await blob.arrayBuffer());
      format = 'webp';
    } finally { bitmap.close(); }
  }
  // Unconverted backgrounds are uploaded verbatim; tile dimensions do the scaling.
  return { bytes, format, hash: (await imageHash(bytes)).slice(7) };
}

/** Build one v13 scene, with floor tiles and per-document module elevation data. */
export async function importLevels(documents, options, geometry) {
  const plan = planLevels(documents, options);
  const stacked = plan.levels.length > 1;
  if (stacked) check(plan.levels.every(l => l.bottom < l.top), 'Stacked levels need Top greater than Bottom for Levels visibility');
  if (stacked) check(game.modules.get('levels')?.active && game.modules.get('wall-height')?.active,
    'Enable Levels and Wall Height before importing multiple levels');
  const grid = options.grid || plan.levels[0].file.resolution.pixels_per_grid;
  check(Number.isInteger(grid) && grid >= 50, 'Foundry v13 needs a grid size of at least 50 pixels. Enable Set Custom Grid PPI.');
  const padding = options.padding;
  check(Number.isFinite(padding) && padding >= 0 && padding <= 0.5, 'Invalid scene padding');
  check(Number.isFinite(options.offset) && Number.isInteger(options.fidelity)
    && options.fidelity >= 1 && options.fidelity <= 6, 'Invalid fidelity or offset');
  options = { ...options, grid };
  const backgrounds = [];
  const missingBackgrounds = plan.levels.filter(level => !level.file.image);
  if (missingBackgrounds.length) ui.notifications.warn(
    `No map image for ${missingBackgrounds.map(level => level.name).join(', ')}. Importing geometry and lights without floor artwork.`);
  for (const level of plan.levels) backgrounds.push(await prepareBackground(level, options));
  await uploadAnimatedDoorAssets(plan.levels.map(l => l.file), options);
  const scene = new Scene({
    name: options.name, width: Math.ceil(plan.size.x * grid), height: Math.ceil(plan.size.y * grid),
    grid: { size: grid, distance: game.system.grid?.distance || 5, units: game.system.grid?.units || '' }, padding,
    background: { src: null }, foregroundElevation: plan.levels[0].bottom + 1,
    flags: stacked ? {
      levels: {
        backgroundElevation: plan.levels[0].bottom,
        sceneLevels: plan.levels.map(l => [String(l.bottom), String(l.top), l.name])
      }
    } : {}
  });
  const dimensions = scene.getDimensions(), walls = [], lights = [], tiles = [];
  for (let i = 0; i < plan.levels.length; i++) {
    const level = plan.levels[i], file = level.file;
    if (options.objectWalls) file.line_of_sight.push(...file.objects_line_of_sight);
    // The geometry helpers use the shared origin and full scene extents for clipping.
    file.resolution.map_size = { ...plan.size };
    for (const doc of [...geometry.GetWalls(file, scene, 6 - options.fidelity, options.offset, grid),
    ...GetAnimatedDoors([file], scene, options.offset, grid)]) {
      const wall = doc.toObject();
      if (stacked) wall.flags = { ...wall.flags, 'wall-height': { bottom: level.bottom, top: level.top } };
      walls.push(wall);
    }
    for (const doc of geometry.GetLights(file, scene, grid)) {
      const light = doc.toObject();
      if (stacked) { light.elevation = level.bottom; light.flags = { ...light.flags, levels: { rangeTop: level.top } }; }
      lights.push(light);
    }
    const background = backgrounds[i];
    if (!background) continue;
    const picker = foundry.applications.apps.FilePicker.implementation;
    const upload = await picker.upload(options.source || 'data', options.path || '',
      new File([background.bytes], `ad-map-${background.hash}.${background.format}`, { type: `image/${background.format}` }),
      { bucket: options.bucket });
    check(upload?.path, 'Background upload failed');
    tiles.push({
      texture: { src: upload.path }, width: Math.round(level.size.x * grid), height: Math.round(level.size.y * grid),
      x: Math.round(dimensions.sceneX + (level.origin.x - plan.origin.x) * grid),
      y: Math.round(dimensions.sceneY + (level.origin.y - plan.origin.y) * grid),
      elevation: level.bottom, sort: i, locked: true, restrictions: { light: true, weather: true },
      occlusion: { mode: CONST.OCCLUSION_MODES?.FADE ?? 1, alpha: 0 },
      flags: { levels: { rangeTop: level.top, showIfAbove: false, showAboveRange: 0, isBasement: false } }
    });
  }
  scene.updateSource({ walls, lights, tiles });
  const created = await Scene.create(scene.toObject());
  try { const thumbnail = await created.createThumbnail(); await created.update({ thumb: thumbnail.thumb }); }
  catch (error) { console.warn('AD importer: scene created; thumbnail unavailable', error); }
  return created;
}
