// Web Worker for fast 16-bit counting sort of 3D Gaussian splats (back-to-front)

const NEAR_Z = 0.1;

let positions = null; // Float32Array (3 * N)
let splatCount = 0;
let depths = null;
const counts = new Uint32Array(65536);

self.onmessage = function (e) {
  const msg = e.data;
  if (msg.type === "init") {
    positions = new Float32Array(msg.positions);
    splatCount = msg.count;
    depths = new Float32Array(splatCount);
    self.postMessage({ type: "ready", count: splatCount });
    return;
  }

  if (msg.type === "sort" && positions && splatCount > 0) {
    const t0 = performance.now();
    // Row 2 of world-to-camera matrix (Z-forward in OpenCV convention)
    const m0 = msg.viewZ[0];
    const m1 = msg.viewZ[1];
    const m2 = msg.viewZ[2];
    const m3 = msg.viewZ[3];

    let minZ = Infinity;
    let maxZ = -Infinity;
    let validCount = 0;

    for (let i = 0; i < splatCount; i++) {
      const i3 = i * 3;
      const z = m0 * positions[i3] + m1 * positions[i3 + 1] + m2 * positions[i3 + 2] + m3;
      depths[i] = z;
      if (z > NEAR_Z) {
        validCount++;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
      }
    }

    // Reuse recycled buffer from main thread when available to avoid per-frame GC
    const sortedIndices =
      msg.recycleBuffer instanceof ArrayBuffer && msg.recycleBuffer.byteLength >= splatCount * 4
        ? new Uint32Array(msg.recycleBuffer)
        : new Uint32Array(splatCount);

    if (validCount === 0) {
      const sortMs = performance.now() - t0;
      self.postMessage(
        { type: "sorted", indices: sortedIndices.buffer, sortedCount: 0, sortMs },
        [sortedIndices.buffer]
      );
      return;
    }

    const range = maxZ - minZ;
    const invRange = range > 1e-6 ? 65535.0 / range : 0.0;

    counts.fill(0);
    for (let i = 0; i < splatCount; i++) {
      const z = depths[i];
      if (z <= NEAR_Z) continue;
      // Furthest (maxZ) -> bucket 0; Closest (minZ) -> bucket 65535
      let b = ((maxZ - z) * invRange) | 0;
      if (b < 0) b = 0;
      else if (b > 65535) b = 65535;
      counts[b]++;
    }

    // Prefix sum
    let offset = 0;
    for (let b = 0; b < 65536; b++) {
      const c = counts[b];
      counts[b] = offset;
      offset += c;
    }

    for (let i = 0; i < splatCount; i++) {
      const z = depths[i];
      if (z <= NEAR_Z) continue;
      let b = ((maxZ - z) * invRange) | 0;
      if (b < 0) b = 0;
      else if (b > 65535) b = 65535;
      sortedIndices[counts[b]++] = i;
    }

    const sortMs = performance.now() - t0;
    self.postMessage(
      { type: "sorted", indices: sortedIndices.buffer, sortedCount: validCount, sortMs },
      [sortedIndices.buffer]
    );
  }
};
