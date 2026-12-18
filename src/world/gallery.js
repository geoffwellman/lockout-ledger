import * as T from 'three';
import { fittings } from './fittings.js';

// The gear shafts sit in front of a second, narrower hall. The side walks
// lead back through three ribs to glazed maintenance rooms. Two draws in all.
export function buildGallery(scene, iron) {
  const beam = fittings(scene, new T.BoxGeometry(), iron, false);
  const glass = fittings(scene, new T.BoxGeometry(), new T.MeshBasicMaterial(), false);
  const bronze = 0xf0b57b;
  const dark = 0x777f85;
  beam(0, -.1, -34.75, 16.8, .2, 10.5);
  beam(0, 14.6, -34.25, 16.8, .5, 11.5);
  beam(0, 11.7, -28.7, .38, 6.2, .5);

  const radius = 5.6;
  const step = Math.PI / 22;
  for (const z of [-28.7, -33.9, -39.1]) {
    for (let i = 0; i < 22; i++) {
      const angle = (i + .5) * step;
      const x = Math.cos(angle), y = Math.sin(angle);
      beam(x*radius, 7.1+y*radius, z, .46, .84, .58, 0, 0, angle, dark);
      beam(x*5.37, 7.1+y*5.37, z+.28, .085, .79, .12, 0, 0, angle, bronze);
    }
    for (const side of [-1, 1]) {
      beam(side*radius, 3.55, z, .46, 7.1, .58);
      beam(side*radius, 7.1, z, .8, .26, .86, 0, 0, 0, bronze);
      beam(side*6.9, 7, z, 2.9, .38, .58);
    }
  }

  for (const side of [-1, 1]) {
    beam(side*8.47, 7.3, -34.75, .14, 14.6, 10.5);
    // Transfer the load from the organ and wheel bearings to the first rib.
    beam(side*5.6, 7.8, -28.7, .31, 2.1, .68);
    beam(side*5.15, 5.7, -28.65, 1.32, .53, .67);
    // Mottled, backlit panes. Keep the centre behind the clock in shadow.
    for (const [z, offset, sill] of [[-39.8, 4.25, 3.1], [-39.8, 4.25, 8.1], [-31.2, 6.92, 8.1]]) {
      const warm = side < 0 && z > -35;
      const palette = warm ? [0x947755, 0x6e594a, 0x76634f]
        : sill < 5 ? [0x273d4b, 0x385369, 0x273644]
        : [0x446276, 0x537389, 0x354b5a];
      for (let i = -2; i <= 2; i++) {
        const x = side * (offset + i*.49);
        for (let row = 0; row < (Math.abs(i) === 2 ? 3 : 4); row++) {
          glass(x, sill+.44+row*.89, z, .435, .81, .055, 0, 0, 0, palette[(i+3+row*2)%3]);
        }
      }
    }
    // The lower landing wraps around the wheel, with a stair to the side aisle.
    beam(side*7.48, 8.92, -31.25, 1.82, .25, 17.5);
    const z = -25.1;
    // Leave the top of the stair open in the gallery handrail.
    beam(side*6.62, 10, -32.88, .08, .08, 14.24, 0, 0, 0, bronze);
    beam(side*6.62, 10, -23.48, .08, .08, 1.96, 0, 0, 0, bronze);
    for (let i = 0; i <= 12; i++) beam(side*6.62, 9.5, z-.66-i*1.18, .066, 1, .066);
    for (const post of [-22.55, -23.5]) beam(side*6.62, 9.5, post, .066, 1, .066);
    beam(side*4.01, 7.58, z, 1.56, .23, 1.38);
    beam(side*4.01, 8.6, z+.65, 1.56, .07, .07, 0, 0, 0, bronze);
    // Stand clear of the rotating gear behind the landing.
    beam(side*3.29, 3.79, z-.56, .15, 7.58, .16);
    for (let i = 0; i < 8; i++) {
      beam(side*(4.9+i*.226), 7.8+i*.17, z, .25, .095, 1.34);
    }
    const slope = side*Math.atan2(1.36, 1.81);
    for (const y of [8.2, 9.28]) {
      beam(side*5.67, y, z+.65, 2.32, .092, .083, 0, 0, slope, bronze);
    }
    for (const [x, y] of [[3.29, 8.15], [4.03, 8.15], [4.77, 8.15], [5.67, 8.83], [6.59, 9.51]]) {
      beam(side*x, y, z+.65, .066, .99, .066);
    }
    beam(side*7.49, 10, z+.65, 1.87, .076, .076, 0, 0, 0, bronze);
    beam(side*7.48, 8.08, z, 2.46, .15, .21, 0, 0, side*-.69);
    glass(side*6.59, 10.17, z+.65, .14, .27, .14, 0, 0, 0, 0xe9b76f);
  }
  beam.finish();
  glass.finish();
}
