// Current exports contain finished textures; image operations must not run again.
const MODULE = 'dd-import-ad-v13-ai';
const prepared = new WeakMap();
const check = (ok, message) => { if (!ok) throw Error(message); };
export function registerAnimatedDoorSettings() {
  for (const [key, name, type, value] of [
    ['animatedDoorPath', 'Animated door save path', String, 'assets'],
    ['animatedWindows', 'Animated windows', Boolean, true],
    ['animatedDoorUseHashName', 'Save door assets with hash name', Boolean, true]
  ]) game.settings.register(MODULE, key, { name, scope: 'world', config: true, type, default: value });
  game.settings.register(MODULE, 'animatedDoorAssets', {
    scope: 'world', config: false, type: Object, default: { version: 1, assets: {} }
  });
}
export function decodeImage(base64) {
  return Uint8Array.from(atob(base64), c => c.charCodeAt(0));
}
export async function imageHash(bytes) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return 'sha256:' + Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
}
export function doorPlan(file) {
  const ext = file.animated_doors;
  if (!ext) return [];
  //check(ext.schema_version === 10, 'Animated Doors requires a schema-10 export. Re-export this map.');
  check(ext.coordinate_space === 'uvtt_grid' && ext.coordinate_basis === 'map_global', 'Unsupported door coordinates');
  check(['embedded', 'reference'].includes(ext.asset_mode), 'Invalid door asset mode');
  return Object.entries(ext.instances || {}).map(([id, instance]) => {
    const target = instance.targets?.foundry;
    const asset = ext.assets?.[target?.asset];
    check(target?.profile === 'v14-door-2' && target.asset === instance.asset, `Door ${id}: unsupported target`);
    check(!target.problematic_import, `Door ${id}: ${target.problematic_import_reason || 'unsupported geometry'}`);
    check(/^sha256:[a-f0-9]{64}$/.test(target.asset) && (!asset || asset.hash === target.asset), `Door ${id}: invalid asset`);
    if (asset) check(['png', 'webp'].includes(asset.format) && asset.width > 0 && asset.height > 0, `Door ${id}: invalid image`);
    check(target.c_grid?.length === 4 && target.c_grid.every(Number.isFinite)
      && Math.hypot(target.c_grid[2] - target.c_grid[0], target.c_grid[3] - target.c_grid[1]) > 0
      && Number.isFinite(target.texture_grid_size) && target.texture_grid_size > 0, `Door ${id}: invalid geometry`);
    check([1, 2, -1].includes(target.door_type) && [0, 1, 2].includes(target.ds)
      && typeof target.closed === 'boolean' && typeof target.locked === 'boolean'
      && !(target.locked && !target.closed)
      && target.ds === (target.locked ? 2 : target.closed ? 0 : 1), `Door ${id}: invalid state`);
    const a = target.animation;
    check(a && ['swing', 'slide', 'swivel', 'ascend', 'descend'].includes(a.type)
      && [-1, 1].includes(a.direction) && typeof a.double === 'boolean' && a.flip === false
      && Number.isFinite(a.strength) && a.strength >= 0 && a.strength <= 2
      && Number.isFinite(a.duration) && a.duration > 0, `Door ${id}: invalid animation`);
    return { id, target, asset: asset || {}, hash: target.asset };
  });
}
const safeName = name => typeof name === 'string' && name.length > 0 && !/[\\/]/.test(name) && !name.includes('..');
export async function uploadAnimatedDoorAssets(files, destination = {}) {
  // Preflight the complete batch before uploading any door assets.
  const plans = files.map(file => [file, doorPlan(file)]);
  const registry = structuredClone(game.settings.get(MODULE, 'animatedDoorAssets') || { version: 1, assets: {} });
  const unique = new Map();
  for (const [, list] of plans) for (const plan of list) {
    if (plan.asset.image) {
      plan.bytes = decodeImage(plan.asset.image);
      check(await imageHash(plan.bytes) === plan.hash, `Door ${plan.id}: asset SHA-256 mismatch`);
    }
    const previous = unique.get(plan.hash);
    if (!previous || (!previous.bytes && plan.bytes)) unique.set(plan.hash, plan);
  }
  const path = game.settings.get(MODULE, 'animatedDoorPath') || 'assets';
  for (const [hash, plan] of unique) {
    const useHash = game.settings.get(MODULE, 'animatedDoorUseHashName') !== false;
    const name = (useHash ? plan.asset.naming?.hash_filename : plan.asset.filename)
      || `${hash.slice(7)}.${plan.asset.format || 'png'}`;
    check(safeName(name), 'Invalid door asset filename');
    // Always retain byte identity in the stored name to prevent collisions.
    plan.filename = name.replace(/\.[^.]+$/, '') + (name.includes(hash.slice(7)) ? '' : `_${hash.slice(7)}`) + `.${plan.asset.format || 'png'}`;
    const candidates = [...(registry.assets[hash]?.locations || [])];
    if ((destination.source || 'data') === 'data') {
      for (const n of [plan.filename, plan.asset.naming?.hash_filename, plan.asset.filename]) {
        if (safeName(n)) candidates.push({ path: `${path.replace(/\/$/, '')}/${n}` });
      }
    }
    for (const candidate of candidates) {
      try {
        const response = await fetch(candidate.path);
        if (response.ok && await imageHash(await response.arrayBuffer()) === hash) {
          plan.texture = candidate.path;
          break;
        }
      } catch { /* Missing files cannot establish identity. */ }
    }
    if (!plan.texture && !plan.bytes) ui.notifications.warn(
      `Missing finished door image ${hash}. Importing affected doors without artwork or animation; door geometry and states are preserved.`);
  }
  for (const [hash, plan] of unique) {
    if (!plan.texture && !plan.bytes) continue;
    if (!plan.texture) {
      const picker = foundry.applications.apps.FilePicker.implementation;
      const upload = await picker.upload(destination.source || 'data', path,
        new File([plan.bytes], plan.filename, { type: plan.asset.mime_type }), { bucket: destination.bucket });
      check(upload?.path, 'Door asset upload failed');
      plan.texture = upload.path;
    }
    registry.assets[hash] = { locations: [{ path: plan.texture, source: destination.source || 'data', bucket: destination.bucket || '' }] };
  }
  await game.settings.set(MODULE, 'animatedDoorAssets', registry);
  for (const [file, list] of plans) prepared.set(file, list.map(p => ({ ...p, texture: unique.get(p.hash).texture })));
}
export function GetAnimatedDoors(files, scene, offset, grid) {
  return files.flatMap(file => {
    const dimensions = scene.getDimensions(), origin = file.resolution.map_origin;
    const coords = bounds => bounds.flatMap(p => [
      (p.x - origin.x) * grid + dimensions.sceneX, (p.y - origin.y) * grid + dimensions.sceneY
    ]);
    const normal = CONST.WALL_SENSE_TYPES.NORMAL, proximity = CONST.WALL_SENSE_TYPES.PROXIMITY;
    const openWindows = game.settings.get(MODULE, 'openableWindows');
    const animatedWindows = game.settings.get(MODULE, 'animatedWindows');
    const list = prepared.get(file);
    check(!file.animated_doors || list, 'Prepare door assets before creating walls');
    const walls = (file.portals || []).filter(p => p.animated !== true).map(p => ({
      c: coords(p.bounds), door: p.closed || openWindows ? 1 : 0,
      light: p.closed ? normal : proximity, sight: p.closed ? normal : proximity,
      threshold: p.closed ? {} : { attenuation: true, light: 10, sight: 10 }
    }));
    for (const { id, target, texture, hash } of list || []) {
      const window = target.door_type === -1, openable = !window || animatedWindows || openWindows;
      const animate = Boolean(texture) && (!window || animatedWindows);
      walls.push({
        c: coords([{ x: target.c_grid[0], y: target.c_grid[1] }, { x: target.c_grid[2], y: target.c_grid[3] }]),
        door: window ? (openable ? 1 : 0) : target.door_type,
        ds: target.ds, light: window ? proximity : normal, sight: window ? proximity : normal,
        move: normal, sound: normal,
        threshold: window ? { attenuation: true, light: 2, sight: 2 } : {},
        ...(animate ? { animation: { ...target.animation, texture } } : {}),
        flags: {
          core: { textureGridSize: target.texture_grid_size },
          [MODULE]: { animatedDoors: { schema: 10, instance_id: id, asset: hash } }
        }
      });
    }
    return walls.map(wall => new WallDocument(wall));
  });
}
