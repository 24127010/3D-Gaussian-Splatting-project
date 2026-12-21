// Parsers for 32-byte .splat binary files and 3DGS binary_little_endian .ply files.
// .splat layout per Gaussian (32 bytes): pos(3*f32), scale(3*f32), rgba(4*u8), rot(4*u8).

const SH_C0 = 0.28209479177387814; // 0th-order SH constant: 1 / (2 * sqrt(pi))

// Build upper-triangular 3D covariance Sigma = R * S * S^T * R^T from scale & quaternion.
function computeCov3D(s0, s1, s2, q0, q1, q2, q3, outCov, offset6) {
  const norm = Math.hypot(q0, q1, q2, q3) || 1.0;
  const r = q0 / norm;
  const x = q1 / norm;
  const y = q2 / norm;
  const z = q3 / norm;

  const r00 = (1 - 2 * (y * y + z * z)) * s0;
  const r01 = 2 * (x * y - r * z) * s1;
  const r02 = 2 * (x * z + r * y) * s2;

  const r10 = 2 * (x * y + r * z) * s0;
  const r11 = (1 - 2 * (x * x + z * z)) * s1;
  const r12 = 2 * (y * z - r * x) * s2;

  const r20 = 2 * (x * z - r * y) * s0;
  const r21 = 2 * (y * z + r * x) * s1;
  const r22 = (1 - 2 * (x * x + y * y)) * s2;

  outCov[offset6 + 0] = r00 * r00 + r01 * r01 + r02 * r02; // cov00
  outCov[offset6 + 1] = r00 * r10 + r01 * r11 + r02 * r12; // cov01
  outCov[offset6 + 2] = r00 * r20 + r01 * r21 + r02 * r22; // cov02
  outCov[offset6 + 3] = r10 * r10 + r11 * r11 + r12 * r12; // cov11
  outCov[offset6 + 4] = r10 * r20 + r11 * r21 + r12 * r22; // cov12
  outCov[offset6 + 5] = r20 * r20 + r21 * r21 + r22 * r22; // cov22
}

// Parse a standard 32-byte-per-splat binary buffer into typed arrays for WebGL upload.
export function parseSplatBuffer(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 32) {
    throw new Error("Invalid .splat file: buffer is empty or smaller than 32 bytes.");
  }
  const bytesPerSplat = 32;
  const count = Math.floor(buffer.byteLength / bytesPerSplat);
  const f32 = new Float32Array(buffer, 0, count * 8);
  const u8 = new Uint8Array(buffer, 0, count * bytesPerSplat);

  const positions = new Float32Array(count * 3);
  const colors = new Uint8Array(count * 4);
  const covariances = new Float32Array(count * 6);

  for (let i = 0; i < count; i++) {
    const fBase = i * 8;
    const bBase = i * 32;
    const pBase = i * 3;
    const cBase = i * 4;

    positions[pBase + 0] = f32[fBase + 0];
    positions[pBase + 1] = f32[fBase + 1];
    positions[pBase + 2] = f32[fBase + 2];

    const s0 = f32[fBase + 3];
    const s1 = f32[fBase + 4];
    const s2 = f32[fBase + 5];

    colors[cBase + 0] = u8[bBase + 24];
    colors[cBase + 1] = u8[bBase + 25];
    colors[cBase + 2] = u8[bBase + 26];
    colors[cBase + 3] = u8[bBase + 27];

    const q0 = (u8[bBase + 28] - 128) / 128;
    const q1 = (u8[bBase + 29] - 128) / 128;
    const q2 = (u8[bBase + 30] - 128) / 128;
    const q3 = (u8[bBase + 31] - 128) / 128;

    computeCov3D(s0, s1, s2, q0, q1, q2, q3, covariances, i * 6);
  }

  return { count, positions, colors, covariances };
}

function findPlyHeaderEnd(u8) {
  // Match ASCII "end_header\n" or "end_header\r\n" directly in raw bytes
  const marker = [101, 110, 100, 95, 104, 101, 97, 100, 101, 114]; // "end_header"
  const len = u8.length;
  for (let i = 0; i <= len - marker.length - 1; i++) {
    let match = true;
    for (let j = 0; j < marker.length; j++) {
      if (u8[i + j] !== marker[j]) {
        match = false;
        break;
      }
    }
    if (!match) continue;
    // Must be at start of buffer or preceded by \n
    if (i > 0 && u8[i - 1] !== 10) continue;
    const after = i + marker.length;
    if (u8[after] === 10) {
      return { headerEnd: i, dataOffset: after + 1 };
    }
    if (u8[after] === 13 && after + 1 < len && u8[after + 1] === 10) {
      return { headerEnd: i, dataOffset: after + 2 };
    }
  }
  return null;
}

// Parse a binary_little_endian 3DGS .ply buffer (handles LF and CRLF headers).
export function parsePlyBuffer(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) {
    throw new Error("Invalid PLY: empty buffer.");
  }
  const u8 = new Uint8Array(buffer);
  const headerBounds = findPlyHeaderEnd(u8);
  if (!headerBounds) {
    throw new Error("Invalid PLY: missing end_header.");
  }

  const { headerEnd, dataOffset } = headerBounds;
  const headerText = new TextDecoder().decode(u8.subarray(0, headerEnd));
  const lines = headerText.split(/\r?\n/);

  let vertexCount = 0;
  let hasVertexElement = false;
  let inVertex = false;
  const props = [];
  const typeSizes = {
    float: 4, float32: 4,
    double: 8, float64: 8,
    uchar: 1, uint8: 1,
    char: 1, int8: 1,
    int: 4, int32: 4,
    uint: 4, uint32: 4,
    short: 2, int16: 2,
    ushort: 2, uint16: 2,
  };

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/\s+/);
    if (parts[0] === "format" && parts[1] !== "binary_little_endian") {
      throw new Error(`Unsupported PLY format: ${parts[1]}`);
    }
    if (parts[0] === "element") {
      inVertex = parts[1] === "vertex";
      if (inVertex) {
        hasVertexElement = true;
        vertexCount = parseInt(parts[2], 10);
        if (!Number.isFinite(vertexCount) || vertexCount < 0) {
          throw new Error(`Invalid PLY vertex count: ${parts[2]}`);
        }
      }
    } else if (parts[0] === "property" && inVertex) {
      if (parts[1] === "list") {
        throw new Error("Unsupported PLY: list properties in vertex element.");
      }
      const size = typeSizes[parts[1]];
      if (!size) {
        throw new Error(`Unsupported PLY property type: ${parts[1]}`);
      }
      props.push({ type: parts[1], name: parts[2], size });
    }
  }

  if (!hasVertexElement) {
    throw new Error("Invalid PLY: missing vertex element.");
  }

  let rowStride = 0;
  const propOffsets = {};
  for (const p of props) {
    propOffsets[p.name] = { offset: rowStride, type: p.type };
    rowStride += p.size;
  }

  if (vertexCount > 0 && rowStride === 0) {
    throw new Error("Invalid PLY: vertex element has no properties.");
  }
  const requiredBytes = dataOffset + vertexCount * rowStride;
  if (requiredBytes > buffer.byteLength) {
    throw new Error(
      `Malformed or truncated PLY: expected ${requiredBytes} bytes, got ${buffer.byteLength}.`
    );
  }

  const dv = new DataView(buffer, dataOffset, vertexCount * rowStride);
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Uint8Array(vertexCount * 4);
  const covariances = new Float32Array(vertexCount * 6);

  const readF = (rowBase, name, fallback = 0) => {
    const info = propOffsets[name];
    if (!info) return fallback;
    const off = rowBase + info.offset;
    switch (info.type) {
      case "double":
      case "float64":
        return dv.getFloat64(off, true);
      case "uchar":
      case "uint8":
        return dv.getUint8(off);
      case "char":
      case "int8":
        return dv.getInt8(off);
      case "ushort":
      case "uint16":
        return dv.getUint16(off, true);
      case "short":
      case "int16":
        return dv.getInt16(off, true);
      case "uint":
      case "uint32":
        return dv.getUint32(off, true);
      case "int":
      case "int32":
        return dv.getInt32(off, true);
      default:
        return dv.getFloat32(off, true);
    }
  };

  const clampU8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v | 0);

  for (let i = 0; i < vertexCount; i++) {
    const row = i * rowStride;
    positions[i * 3 + 0] = readF(row, "x");
    positions[i * 3 + 1] = readF(row, "y");
    positions[i * 3 + 2] = readF(row, "z");

    const f0 = readF(row, "f_dc_0");
    const f1 = readF(row, "f_dc_1");
    const f2 = readF(row, "f_dc_2");
    const op = readF(row, "opacity");
    const alpha = 1.0 / (1.0 + Math.exp(-op));

    colors[i * 4 + 0] = clampU8(Math.round((0.5 + SH_C0 * f0) * 255));
    colors[i * 4 + 1] = clampU8(Math.round((0.5 + SH_C0 * f1) * 255));
    colors[i * 4 + 2] = clampU8(Math.round((0.5 + SH_C0 * f2) * 255));
    colors[i * 4 + 3] = clampU8(Math.round(alpha * 255));

    const s0 = Math.exp(readF(row, "scale_0", -5));
    const s1 = Math.exp(readF(row, "scale_1", -5));
    const s2 = Math.exp(readF(row, "scale_2", -5));

    const q0 = readF(row, "rot_0", 1);
    const q1 = readF(row, "rot_1", 0);
    const q2 = readF(row, "rot_2", 0);
    const q3 = readF(row, "rot_3", 0);

    computeCov3D(s0, s1, s2, q0, q1, q2, q3, covariances, i * 6);
  }

  return { count: vertexCount, positions, colors, covariances };
}
