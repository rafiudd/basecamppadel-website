/**
 * Planar homography (DLT with Hartley normalization) for the live court overlay in the calibration
 * editor. The pipeline computes its own with OpenCV; this one only draws the preview while clicking.
 */
type Pt = [number, number];
type M3 = number[]; // row-major 3x3

function mul(a: M3, b: M3): M3 {
  const r = new Array(9).fill(0);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) r[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j];
  return r;
}

function normalizer(pts: Pt[]): { T: M3; Tinv: M3 } {
  const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  const d = pts.reduce((s, p) => s + Math.hypot(p[0] - cx, p[1] - cy), 0) / pts.length || 1;
  const s = Math.SQRT2 / d;
  return { T: [s, 0, -s * cx, 0, s, -s * cy, 0, 0, 1], Tinv: [1 / s, 0, cx, 0, 1 / s, cy, 0, 0, 1] };
}

/** Solves A x = b (n x n) by Gaussian elimination with partial pivoting; null when singular. */
function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/** Homography mapping `src` to `dst` (at least 4 non-collinear pairs), or null. */
export function findHomography(src: Pt[], dst: Pt[]): M3 | null {
  if (src.length < 4 || src.length !== dst.length) return null;
  const ns = normalizer(src);
  const nd = normalizer(dst);
  const s = src.map(([x, y]) => [ns.T[0] * x + ns.T[2], ns.T[4] * y + ns.T[5]] as Pt);
  const d = dst.map(([x, y]) => [nd.T[0] * x + nd.T[2], nd.T[4] * y + nd.T[5]] as Pt);

  // Least squares on h33 = 1: (AᵀA) h = Aᵀb
  const ata = Array.from({ length: 8 }, () => new Array(8).fill(0));
  const atb = new Array(8).fill(0);
  const addRow = (row: number[], rhs: number) => {
    for (let i = 0; i < 8; i++) {
      atb[i] += row[i] * rhs;
      for (let j = 0; j < 8; j++) ata[i][j] += row[i] * row[j];
    }
  };
  s.forEach(([x, y], i) => {
    const [u, v] = d[i];
    addRow([x, y, 1, 0, 0, 0, -u * x, -u * y], u);
    addRow([0, 0, 0, x, y, 1, -v * x, -v * y], v);
  });
  const h = solve(ata, atb);
  if (!h || h.some((v) => !Number.isFinite(v))) return null;
  const H = mul(mul(nd.Tinv, [...h, 1]), ns.T);
  // Scale (and sign) of a homography is arbitrary: make w > 0 on the given points, so that
  // `applyHomography` can treat w ≤ 0 as "behind the camera".
  const ws = src.map(([x, y]) => H[6] * x + H[7] * y + H[8]).sort((a, b) => a - b);
  return ws[Math.floor(ws.length / 2)] < 0 ? H.map((v) => -v) : H;
}

/** Applies H to a point; null when it falls behind the camera (w ≤ 0). */
export function applyHomography(H: M3, [x, y]: Pt): Pt | null {
  const w = H[6] * x + H[7] * y + H[8];
  if (w <= 1e-9) return null;
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

export function invert3(m: M3): M3 | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-15) return null;
  return [A, -(b * i - c * h), b * f - c * e, B, a * i - c * g, -(a * f - c * d), C, -(a * h - b * g), a * e - b * d].map(
    (v) => v / det,
  );
}
