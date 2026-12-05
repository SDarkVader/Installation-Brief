import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [path, out] = process.argv.slice(2);
const dist = name => pathToFileURL(resolve(path, name));
const THREE = await import(dist('vendor/three.module.min.js'));
const { createWallWater } = await import(dist('wall-water.js'));
const { icePerformanceAt } = await import(dist('ice-performance.js'));
const scene = new THREE.Scene();
const water = createWallWater(THREE, scene);
const time = (3811 - 1) / 30;
const performance = icePerformanceAt(time);
const { wall } = performance.scene;
const level = Math.min(1, wall.level + .24 * performance.energy);
water.setWater({ level, surge: wall.surge, time, tint: wall.colour, emphasis: wall.finish });
const sheets = water.group.children.flatMap(pane => pane.children.map(mesh => {
  const position = mesh.geometry.getAttribute('position');
  const bearing = mesh.geometry.getAttribute('wallBearing');
  const u = mesh.material.uniforms;
  const wetness = [], shoreline = [];
  for (let i = 0; i < position.count; i++) {
    const x = bearing.getX(i), phase = u.bearingPhase.value;
    const wake = wall.surge * (.062 * Math.sin(time * 1.54 + x * 4 + phase) + .024 * Math.sin(time * 2.1 - x * 7 + phase * 1.9));
    const skin = .0028 * Math.sin(x * 13 + time * .7);
    const height = position.getY(i) - (u.levelM.value + wake + skin);
    const t = Math.min(1, Math.max(0, (height + .012) / .022));
    wetness.push(1 - t * t * (3 - 2 * t));
    shoreline.push(Math.exp(-((height / .0085) ** 2)));
  }
  return { mount: mesh.userData.mount, layer: mesh.userData.layer,
    position: Array.from(position.array), index: Array.from(mesh.geometry.index.array),
    wetness, shoreline };
}));
const wallSourceSHA256 = createHash('sha256').update(readFileSync(dist('wall-water.js'), 'utf8').replaceAll('\r\n', '\n')).digest('hex');
writeFileSync(out, JSON.stringify({ wallSourceSHA256, frame: 3811, water: water.status(), sheets }));
