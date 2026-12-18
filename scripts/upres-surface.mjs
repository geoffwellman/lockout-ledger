// Turn a 4K re-render of a wrap-padded tile into a seamless 2K surface.
// Usage: node scripts/upres-surface.mjs <id> <render.jpg>
// The render was made from art-source/textures/<id>.png with a 128 px
// wrapped margin on every side (1510 px square). See after-hours.md.
import sharp from 'sharp';

const [id, render] = process.argv.slice(2);
const source = 'art-source/textures/' + id + '.png';
const tile = 1254, margin = 128, padded = tile + 2*margin, out = 2048;
const raw = async image => {
  const { data, info } = await image.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
};
const grey = (path, size) => sharp(path).resize(size, size, { fit: 'fill' }).greyscale().raw().toBuffer();

// The model may nudge the whole picture by a few pixels. Find that drift
// against the padded original and take the tile from where it really is.
const small = 755;
// Sharp resizes before it extends, so the wrapped original is rendered first.
const wrapped = await sharp(source)
  .extend({ top: margin, bottom: margin, left: margin, right: margin, extendWith: 'repeat' }).png().toBuffer();
const [was, now] = await Promise.all([grey(wrapped, small), grey(render, small)]);
if (was.length !== small*small || now.length !== small*small) throw new Error('drift search needs two ' + small + ' px grey images');
let best = { score: -Infinity, dx: 0, dy: 0 };
for (let dy = -5; dy <= 5; dy++) for (let dx = -5; dx <= 5; dx++) {
  let sum = 0, n = 0;
  for (let y = 40; y < small-40; y += 3) for (let x = 40; x < small-40; x += 3) {
    sum -= Math.abs(was[y*small+x] - now[(y+dy)*small+x+dx]);
    n++;
  }
  if (sum/n > best.score) best = { score: sum/n, dx, dy };
}

const full = await raw(sharp(render));
const scale = full.width / padded;
const span = Math.round(tile*scale), band = Math.round(margin*scale*.6);
const left = Math.round(margin*scale + best.dx*full.width/small);
const top = Math.round(margin*scale + best.dy*full.width/small);
const px = full.data, W = full.width;
// The margin beyond each edge is a second painting of the opposite edge.
// Fade from one to the other so the tile closes on itself.
const mix = (to, from, t) => { for (let c = 0; c < 3; c++) px[to+c] = px[from+c]*(1-t) + px[to+c]*t; };
for (let y = top; y < top + span + band; y++) for (let x = 0; x < band; x++)
  mix((y*W + left + x)*3, (y*W + left + span + x)*3, x/band);
for (let y = 0; y < band; y++) for (let x = left; x < left + span; x++)
  mix(((top + y)*W + x)*3, ((top + span + y)*W + x)*3, y/band);

const fresh = sharp(px, { raw: { width: W, height: full.height, channels: 3 } })
  .extract({ left, top, width: span, height: span }).resize(out, out);
const old = sharp(source).resize(out, out, { kernel: 'lanczos3' });
// Keep the original's tones and broad shading, which the hall's shaders
// are tuned to, and take only the fine detail from the re-render.
const sigma = 14, wrap = 64;
// Sharp crops before it extends, so each stage is rendered on its own.
const soft = async image => {
  const wide = await sharp(await image.clone().png().toBuffer())
    .extend({ top: wrap, bottom: wrap, left: wrap, right: wrap, extendWith: 'repeat' }).blur(sigma).png().toBuffer();
  return raw(sharp(wide).extract({ left: wrap, top: wrap, width: out, height: out }));
};
const [detail, haze, base] = await Promise.all([raw(fresh.clone()), soft(fresh), soft(old)]);
const result = Buffer.alloc(out*out*3);
for (let i = 0; i < result.length; i++)
  result[i] = Math.max(0, Math.min(255, Math.round(detail.data[i] - haze.data[i] + base.data[i])));
await sharp(result, { raw: { width: out, height: out, channels: 3 } }).png({ compressionLevel: 9 })
  .toFile('art-source/textures/' + id + '-2k.png');
console.log(id, 'drift', best.dx, best.dy, 'of', small, 'px; tile at', left, top, 'span', span);
