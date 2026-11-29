/* Draw a warm Backcountry-style topographic parchment backdrop with contour bands and index ticks. */
(() => {
  'use strict';

  const canvas = document.getElementById('sheetMap');
  const ctx = canvas && canvas.getContext('2d');
  if (!ctx) return;

  const STEP = 12;

  function relief(x, y) {
    const east = x + 36 * Math.sin(y / 110) + 16 * Math.cos(x / 72 + y / 94);
    const north = y + 28 * Math.sin(x / 118) + 12 * Math.sin(y / 70 - x / 76);
    return (
      22 * Math.sin(east / 148) +
      19 * Math.cos(north / 122) +
      14 * Math.cos(east / 92 + north / 176) +
      6 * Math.sin(north / 88 - east / 64)
    );
  }

  function render() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    // Subtle sage-wash elevation bands
    for (let y = 0; y < h; y += STEP * 2) {
      for (let x = 0; x < w; x += STEP * 2) {
        const val = relief(x + STEP, y + STEP);
        if (val > 10) {
          ctx.fillStyle = val > 24 ? 'rgba(130, 148, 114, 0.10)' : 'rgba(154, 168, 134, 0.06)';
          ctx.fillRect(x, y, STEP * 2, STEP * 2);
        }
      }
    }

    // Subtle survey grid ticks
    ctx.strokeStyle = 'rgba(128, 118, 90, 0.22)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let gx = 90; gx < w; gx += 180) {
      for (let gy = 90; gy < h; gy += 180) {
        ctx.moveTo(gx - 5, gy);
        ctx.lineTo(gx + 5, gy);
        ctx.moveTo(gx, gy - 5);
        ctx.lineTo(gx, gy + 5);
      }
    }
    ctx.stroke();

    // Marching squares: minor contours and thicker index contours
    const minorPath = new Path2D();
    const indexPath = new Path2D();
    const labels = [];

    for (let y = 0; y < h; y += STEP) {
      for (let x = 0; x < w; x += STEP) {
        const corners = [
          [x, y],
          [x + STEP, y],
          [x + STEP, y + STEP],
          [x, y + STEP]
        ];
        const heights = corners.map(([a, b]) => relief(a, b));
        const minZ = Math.min(...heights);
        const maxZ = Math.max(...heights);

        for (let z = Math.ceil(minZ / 3.5) * 3.5; z < maxZ; z += 3.5) {
          const hits = [];
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            if ((heights[i] < z) === (heights[j] < z)) continue;
            const t = (z - heights[i]) / (heights[j] - heights[i]);
            hits.push([
              corners[i][0] + t * (corners[j][0] - corners[i][0]),
              corners[i][1] + t * (corners[j][1] - corners[i][1])
            ]);
          }
          const isIndex = Math.round(z / 3.5) % 4 === 0;
          const target = isIndex ? indexPath : minorPath;
          for (let k = 1; k < hits.length; k += 2) {
            target.moveTo(hits[k - 1][0], hits[k - 1][1]);
            target.lineTo(hits[k][0], hits[k][1]);
            if (isIndex && x % (STEP * 16) === 0 && y % (STEP * 14) === 0 && labels.length < 14) {
              const angle = Math.atan2(hits[k][1] - hits[k - 1][1], hits[k][0] - hits[k - 1][0]);
              const elev = Math.round(140 + z * 2);
              labels.push({ x: hits[k][0], y: hits[k][1], angle, elev });
            }
          }
        }
      }
    }

    ctx.strokeStyle = 'rgba(142, 128, 85, 0.36)';
    ctx.lineWidth = 0.7;
    ctx.stroke(minorPath);

    ctx.strokeStyle = 'rgba(116, 106, 73, 0.52)';
    ctx.lineWidth = 1.25;
    ctx.stroke(indexPath);

    ctx.font = '600 9.5px ui-monospace, Consolas, monospace';
    ctx.fillStyle = 'rgba(104, 96, 68, 0.62)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const lbl of labels) {
      ctx.save();
      ctx.translate(lbl.x, lbl.y);
      const a = Math.abs(lbl.angle) > Math.PI / 2 ? lbl.angle + Math.PI : lbl.angle;
      ctx.rotate(a);
      ctx.fillText(String(lbl.elev), 0, -5);
      ctx.restore();
    }
  }

  let pending = 0;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(render);
  });
  render();
})();
