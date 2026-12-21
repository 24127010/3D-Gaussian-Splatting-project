// Self-contained WebGL2 3D Gaussian Splatting Renderer.
// Implements EWA screen-space covariance projection (Zwicker et al., 2001; Kerbl et al., 2023),
// a procedural environment dome, and an optional circular pedestal with contact shadow.

const VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
precision highp usampler2D;

layout(location = 0) in vec2 a_quad;
layout(location = 1) in uint a_index;

uniform usampler2D u_splatTex;
uniform uint u_texWidth;
uniform mat4 u_view;
uniform vec2 u_focal;
uniform vec2 u_viewport;
uniform float u_splatScale;

out vec4 v_color;
out vec2 v_coord;

void main() {
  uint texIdx = a_index * 3u;
  int w = int(u_texWidth);
  uvec4 t0 = texelFetch(u_splatTex, ivec2(int(texIdx) % w, int(texIdx) / w), 0);
  uvec4 t1 = texelFetch(u_splatTex, ivec2(int(texIdx + 1u) % w, int(texIdx + 1u) / w), 0);
  uvec4 t2 = texelFetch(u_splatTex, ivec2(int(texIdx + 2u) % w, int(texIdx + 2u) / w), 0);

  vec3 pos = vec3(uintBitsToFloat(t0.x), uintBitsToFloat(t0.y), uintBitsToFloat(t0.z));
  vec4 cam = u_view * vec4(pos, 1.0);

  if (cam.z <= 0.1) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }

  float xNdc = (2.0 * u_focal.x / u_viewport.x) * (cam.x / cam.z);
  float yNdc = -(2.0 * u_focal.y / u_viewport.y) * (cam.y / cam.z);

  float c00 = uintBitsToFloat(t1.x);
  float c01 = uintBitsToFloat(t1.y);
  float c02 = uintBitsToFloat(t1.z);
  float c11 = uintBitsToFloat(t1.w);
  float c12 = uintBitsToFloat(t2.x);
  float c22 = uintBitsToFloat(t2.y);

  // Reconstruct symmetric 3D covariance matrix (scaled by user splat scale^2)
  float s2 = u_splatScale * u_splatScale;
  mat3 Vrk = mat3(
    c00, c01, c02,
    c01, c11, c12,
    c02, c12, c22
  ) * s2;

  float limX = 1.3 * (0.5 * u_viewport.x / u_focal.x);
  float limY = 1.3 * (0.5 * u_viewport.y / u_focal.y);
  vec3 t = cam.xyz;
  t.x = clamp(t.x / t.z, -limX, limX) * t.z;
  t.y = clamp(t.y / t.z, -limY, limY) * t.z;

  // J^T in column-major
  mat3 Jt = mat3(
    u_focal.x / t.z, 0.0, -(u_focal.x * t.x) / (t.z * t.z),
    0.0, u_focal.y / t.z, -(u_focal.y * t.y) / (t.z * t.z),
    0.0, 0.0, 0.0
  );

  // Project 3D covariance to 2D screen space via perspective Jacobian: cov = T * Vrk * T^T
  mat3 W = mat3(u_view);
  mat3 T = transpose(Jt) * W;
  mat3 cov = T * Vrk * transpose(T);

  // Add 0.3px^2 low-pass filter on diagonal to prevent aliasing on sub-pixel splats
  float a = cov[0][0] + 0.3;
  float b = cov[0][1];
  float c = cov[1][1] + 0.3;

  float det = a * c - b * b;
  if (det <= 0.0) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }

  // Eigen-decomposition of 2D covariance to get ellipse major/minor axes and radii
  float mid = 0.5 * (a + c);
  float disc = sqrt(max(0.0, mid * mid - det));
  float lambda1 = mid + disc;
  float lambda2 = max(0.1, mid - disc);

  vec2 eigVec1 = vec2(b, lambda1 - a);
  float len1 = length(eigVec1);
  vec2 majorAxis = len1 > 1e-6 ? (eigVec1 / len1) : vec2(1.0, 0.0);
  vec2 minorAxis = vec2(majorAxis.y, -majorAxis.x);

  float r1 = min(sqrt(lambda1), 512.0);
  float r2 = min(sqrt(lambda2), 512.0);

  // Cull only when the splat's full quad extent lies outside the viewport
  float maxExtX = 2.828 * (abs(r1 * majorAxis.x) + abs(r2 * minorAxis.x)) * (2.0 / u_viewport.x);
  float maxExtY = 2.828 * (abs(r1 * majorAxis.y) + abs(r2 * minorAxis.y)) * (2.0 / u_viewport.y);
  if (abs(xNdc) - maxExtX > 1.05 || abs(yNdc) - maxExtY > 1.05) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }

  v_coord = a_quad;
  vec2 offsetPx = a_quad.x * r1 * majorAxis + a_quad.y * r2 * minorAxis;

  gl_Position = vec4(
    xNdc + 2.0 * offsetPx.x / u_viewport.x,
    yNdc - 2.0 * offsetPx.y / u_viewport.y,
    0.0,
    1.0
  );

  uint rgba = t0.w;
  v_color = vec4(
    float(rgba & 0xffu) / 255.0,
    float((rgba >> 8u) & 0xffu) / 255.0,
    float((rgba >> 16u) & 0xffu) / 255.0,
    float((rgba >> 24u) & 0xffu) / 255.0
  );
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;

in vec4 v_color;
in vec2 v_coord;

out vec4 fragColor;

void main() {
  float A = -0.5 * dot(v_coord, v_coord);
  if (A < -4.0) discard;
  float alpha = min(0.99, v_color.a * exp(A));
  if (alpha < 1.0 / 255.0) discard;
  fragColor = vec4(v_color.rgb * alpha, alpha);
}
`;

const PEDESTAL_VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_uv;

uniform mat4 u_view;
uniform vec2 u_focal;
uniform vec2 u_viewport;
uniform vec3 u_center;
uniform float u_radius;

out vec2 v_uv;
out float v_depth;

void main() {
  v_uv = a_uv;
  vec3 worldPos = u_center + vec3(a_uv.x * u_radius, 0.0, a_uv.y * u_radius);
  vec4 cam = u_view * vec4(worldPos, 1.0);
  v_depth = cam.z;
  float clipX = (2.0 * u_focal.x / u_viewport.x) * cam.x;
  float clipY = -(2.0 * u_focal.y / u_viewport.y) * cam.y;
  // Pass true cam.z as w and clip at near=0.05 (z = cam.z - 2*0.05) to avoid behind-camera warping
  gl_Position = vec4(clipX, clipY, cam.z - 0.1, cam.z);
}
`;

const PEDESTAL_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_uv;
in float v_depth;

uniform float u_lightMode;
out vec4 fragColor;

void main() {
  if (v_depth <= 0.05) discard;
  float r = length(v_uv);
  if (r > 1.0) discard;

  float outerRing = smoothstep(0.025, 0.0, abs(r - 0.96));
  float midRing = smoothstep(0.02, 0.0, abs(r - 0.65));
  float innerRing = smoothstep(0.018, 0.0, abs(r - 0.32));

  float gridX = smoothstep(0.015, 0.0, abs(fract(v_uv.x * 4.0 + 0.5) - 0.5));
  float gridY = smoothstep(0.015, 0.0, abs(fract(v_uv.y * 4.0 + 0.5) - 0.5));
  float grid = max(gridX, gridY) * (1.0 - smoothstep(0.55, 1.0, r)) * 0.22;

  // Soft ambient contact shadow under specimen center
  float contactShadow = (1.0 - smoothstep(0.05, 0.55, r)) * 0.34;
  float discFill = (1.0 - smoothstep(0.25, 1.0, r)) * 0.12;
  float lineIntensity = max(outerRing * 0.5, max(midRing * 0.25, innerRing * 0.20));

  vec3 baseLine = mix(vec3(0.45, 0.65, 0.95), vec3(0.25, 0.35, 0.55), u_lightMode);
  vec3 goldRing = vec3(0.95, 0.72, 0.25);
  vec3 col = mix(baseLine, goldRing, outerRing);
  col = mix(col, vec3(0.02, 0.03, 0.05), contactShadow);

  float alpha = clamp(discFill + grid + lineIntensity + contactShadow * 0.65, 0.0, 0.68);
  fragColor = vec4(col * alpha, alpha);
}
`;

const ENV_VERTEX = `#version 300 es
precision highp float;

layout(location = 0) in vec2 a_ndc;
out vec2 v_ndc;

void main() {
  v_ndc = a_ndc;
  gl_Position = vec4(a_ndc, 0.0, 1.0);
}
`;

const ENV_FRAGMENT = `#version 300 es
precision highp float;

in vec2 v_ndc;

uniform mat4 u_view;
uniform vec2 u_focal;
uniform vec2 u_viewport;
uniform int u_envPreset;

out vec4 fragColor;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

void main() {
  vec3 camDir = normalize(vec3(
    v_ndc.x * (0.5 * u_viewport.x / max(u_focal.x, 1.0)),
    -v_ndc.y * (0.5 * u_viewport.y / max(u_focal.y, 1.0)),
    1.0
  ));
  vec3 worldDir = normalize(transpose(mat3(u_view)) * camDir);
  // OpenCV +Y is down, so -worldDir.y is up
  float up = clamp(-worldDir.y * 0.5 + 0.5, 0.0, 1.0);
  float horizon = exp(-abs(worldDir.y) * 5.0);
  float screenVig = 1.0 - 0.32 * dot(v_ndc, v_ndc);
  float centerSpot = exp(-dot(v_ndc * vec2(1.0, 1.25), v_ndc * vec2(1.0, 1.25)) * 1.9);

  vec3 col = vec3(0.05, 0.07, 0.10);

  if (u_envPreset == 0) {
    // Museum Dark Spotlight
    vec3 bottomCol = vec3(0.025, 0.032, 0.048);
    vec3 midCol    = vec3(0.065, 0.095, 0.145);
    vec3 topCol    = vec3(0.035, 0.050, 0.082);
    col = mix(bottomCol, midCol, smoothstep(0.1, 0.55, up));
    col = mix(col, topCol, smoothstep(0.55, 1.0, up));
    col += vec3(0.10, 0.15, 0.25) * centerSpot * 0.65;
    col += vec3(0.14, 0.11, 0.06) * horizon * 0.25;
  } else if (u_envPreset == 1) {
    // Warm Heritage Gallery
    vec3 bottomCol = vec3(0.065, 0.048, 0.035);
    vec3 midCol    = vec3(0.175, 0.128, 0.088);
    vec3 topCol    = vec3(0.095, 0.072, 0.052);
    col = mix(bottomCol, midCol, smoothstep(0.15, 0.55, up));
    col = mix(col, topCol, smoothstep(0.55, 1.0, up));
    col += vec3(0.24, 0.17, 0.08) * centerSpot * 0.55;
  } else if (u_envPreset == 2) {
    // Clean Studio Lightbox
    vec3 bottomCol = vec3(0.80, 0.83, 0.87);
    vec3 midCol    = vec3(0.95, 0.96, 0.98);
    vec3 topCol    = vec3(0.87, 0.90, 0.94);
    col = mix(bottomCol, midCol, smoothstep(0.1, 0.55, up));
    col = mix(col, topCol, smoothstep(0.55, 1.0, up));
    col += vec3(0.05, 0.06, 0.07) * centerSpot;
    screenVig = 1.0 - 0.12 * dot(v_ndc, v_ndc);
  } else {
    // Deep Cosmos / Sci-Fi
    vec3 bottomCol = vec3(0.015, 0.018, 0.035);
    vec3 topCol    = vec3(0.040, 0.058, 0.125);
    col = mix(bottomCol, topCol, pow(up, 0.8));
    col += vec3(0.08, 0.14, 0.28) * horizon * 0.35;
    vec3 starCell = floor(worldDir * 140.0);
    float rnd = hash31(starCell);
    if (rnd > 0.992) {
      float twinkle = (rnd - 0.992) / 0.008;
      col += vec3(0.75, 0.85, 1.0) * twinkle * 0.85;
    }
  }

  fragColor = vec4(col * clamp(screenVig, 0.5, 1.05), 1.0);
}
`;

function compileShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile error: ${log}`);
  }
  return shader;
}

function createProgram(gl, vsSource, fsSource) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource);
  let fs;
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource);
  } catch (err) {
    gl.deleteShader(vs);
    throw err;
  }
  const prog = gl.createProgram();
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(prog);
    gl.deleteProgram(prog);
    throw new Error(`Program link error: ${log}`);
  }
  return prog;
}

export class GaussianSplatRenderer {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.options = options;
    const gl = canvas.getContext("webgl2", {
      antialias: false,
      alpha: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) {
      throw new Error("WebGL2 is not supported in this browser.");
    }
    this.gl = gl;
    this.splatCount = 0;
    this.drawCount = 0;
    this.splatScale = 1.0;
    this.bgColor = [0.043, 0.055, 0.078];
    this.envPreset = 0; // 0: Dark Spotlight, 1: Warm Gallery, 2: Clean Lightbox, 3: Deep Cosmos
    this.showPedestal = true;
    this.pedestalCenter = [0, 1.0, 0];
    this.pedestalRadius = 2.4;
    this.contextLost = false;
    this.disposed = false;
    this.lastViewMatrix = null;
    this.lastFx = 0;
    this.lastFy = 0;

    this._onContextLost = (e) => {
      e.preventDefault();
      this.contextLost = true;
      this.options.onContextLost?.(e);
    };
    this._onContextRestored = (e) => {
      this.contextLost = false;
      this.splatCount = 0;
      this.drawCount = 0;
      this._initGL();
      this.options.onContextRestored?.(e);
    };
    canvas.addEventListener("webglcontextlost", this._onContextLost);
    canvas.addEventListener("webglcontextrestored", this._onContextRestored);

    this._initGL();
  }

  _initGL() {
    const gl = this.gl;
    this.maxTexSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048;
    this.texWidth = Math.min(4096, this.maxTexSize);

    const prog = createProgram(gl, VERTEX_SHADER, FRAGMENT_SHADER);
    this.program = prog;
    this.uSplatTex = gl.getUniformLocation(prog, "u_splatTex");
    this.uTexWidth = gl.getUniformLocation(prog, "u_texWidth");
    this.uView = gl.getUniformLocation(prog, "u_view");
    this.uFocal = gl.getUniformLocation(prog, "u_focal");
    this.uViewport = gl.getUniformLocation(prog, "u_viewport");
    this.uSplatScale = gl.getUniformLocation(prog, "u_splatScale");

    // VAO + Quad vertex buffer (2.828 sigma covers exp(-4) ~ 0.018)
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);

    const quadVerts = new Float32Array([
      -2.828, -2.828,
       2.828, -2.828,
      -2.828,  2.828,
       2.828,  2.828,
    ]);
    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, quadVerts, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    // Instanced index buffer
    this.indexBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribIPointer(1, 1, gl.UNSIGNED_INT, 0, 0);
    gl.vertexAttribDivisor(1, 1);

    gl.bindVertexArray(null);

    // Pedestal reference ring program & 8x8 mesh
    const pprog = createProgram(gl, PEDESTAL_VERTEX, PEDESTAL_FRAGMENT);
    this.pedestalProgram = pprog;
    this.puView = gl.getUniformLocation(pprog, "u_view");
    this.puFocal = gl.getUniformLocation(pprog, "u_focal");
    this.puViewport = gl.getUniformLocation(pprog, "u_viewport");
    this.puCenter = gl.getUniformLocation(pprog, "u_center");
    this.puRadius = gl.getUniformLocation(pprog, "u_radius");
    this.puLightMode = gl.getUniformLocation(pprog, "u_lightMode");

    // Fullscreen procedural environment dome program
    const eprog = createProgram(gl, ENV_VERTEX, ENV_FRAGMENT);
    this.envProgram = eprog;
    this.euView = gl.getUniformLocation(eprog, "u_view");
    this.euFocal = gl.getUniformLocation(eprog, "u_focal");
    this.euViewport = gl.getUniformLocation(eprog, "u_viewport");
    this.euPreset = gl.getUniformLocation(eprog, "u_envPreset");

    this.envVao = gl.createVertexArray();
    gl.bindVertexArray(this.envVao);
    this.envBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.envBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    const gridN = 8;
    const pVerts = [];
    for (let j = 0; j < gridN; j++) {
      for (let i = 0; i < gridN; i++) {
        const u0 = -1 + (2 * i) / gridN;
        const v0 = -1 + (2 * j) / gridN;
        const u1 = -1 + (2 * (i + 1)) / gridN;
        const v1 = -1 + (2 * (j + 1)) / gridN;
        pVerts.push(u0, v0, u1, v0, u0, v1, u1, v0, u1, v1, u0, v1);
      }
    }
    this.pedestalVertCount = pVerts.length / 2;
    this.pedestalVao = gl.createVertexArray();
    gl.bindVertexArray(this.pedestalVao);
    this.pedestalBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.pedestalBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pVerts), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    this.splatTex = this._createSplatTexture();

    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFuncSeparate(
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA,
      gl.ONE,
      gl.ONE_MINUS_SRC_ALPHA
    );
  }

  _createSplatTexture() {
    const gl = this.gl;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    return tex;
  }

  disposeSplats() {
    if (this.disposed || this.contextLost) return;
    const gl = this.gl;
    this.splatCount = 0;
    this.drawCount = 0;
    if (this.splatTex) {
      gl.deleteTexture(this.splatTex);
      this.splatTex = this._createSplatTexture();
    }
    if (this.indexBuf) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Uint32Array(0), gl.DYNAMIC_DRAW);
    }
  }

  // Pack each Gaussian into 3 RGBA32UI texels: (pos.xyz, rgba8), (cov00..cov11), (cov12, cov22)
  uploadSplats(data) {
    if (this.disposed || this.contextLost) return;
    this.disposeSplats();
    if (!data || !data.count || data.count <= 0) return;

    const { count, positions, colors, covariances } = data;
    const totalTexels = count * 3;
    const texHeight = Math.ceil(totalTexels / this.texWidth);
    if (texHeight > this.maxTexSize) {
      throw new Error(
        `Scene too large: ${count} splats requires texture height ${texHeight} > MAX_TEXTURE_SIZE (${this.maxTexSize}).`
      );
    }

    this.splatCount = count;
    this.drawCount = count;

    const texData = new Uint32Array(this.texWidth * texHeight * 4);
    const f32View = new Float32Array(texData.buffer);

    for (let i = 0; i < count; i++) {
      const tBase = i * 12; // 3 texels * 4 uints
      const pBase = i * 3;
      const cBase = i * 4;
      const vBase = i * 6;

      // Texel 0: pos.xyz (float32) + rgba8 (uint32)
      f32View[tBase + 0] = positions[pBase + 0];
      f32View[tBase + 1] = positions[pBase + 1];
      f32View[tBase + 2] = positions[pBase + 2];
      texData[tBase + 3] =
        colors[cBase + 0] |
        (colors[cBase + 1] << 8) |
        (colors[cBase + 2] << 16) |
        (colors[cBase + 3] << 24);

      // Texel 1: cov00, cov01, cov02, cov11
      f32View[tBase + 4] = covariances[vBase + 0];
      f32View[tBase + 5] = covariances[vBase + 1];
      f32View[tBase + 6] = covariances[vBase + 2];
      f32View[tBase + 7] = covariances[vBase + 3];

      // Texel 2: cov12, cov22
      f32View[tBase + 8] = covariances[vBase + 4];
      f32View[tBase + 9] = covariances[vBase + 5];
    }

    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.splatTex);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA32UI,
      this.texWidth,
      texHeight,
      0,
      gl.RGBA_INTEGER,
      gl.UNSIGNED_INT,
      texData
    );

    // Initial sequential index buffer
    const initIndices = new Uint32Array(count);
    for (let i = 0; i < count; i++) initIndices[i] = i;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
    gl.bufferData(gl.ARRAY_BUFFER, initIndices, gl.DYNAMIC_DRAW);
  }

  updateIndices(indices, count = indices.length) {
    if (this.disposed || this.contextLost || this.splatCount === 0) return;
    const validCount = Math.max(0, Math.min(count, this.splatCount, indices.length));
    this.drawCount = validCount;
    if (validCount === 0) return;
    const gl = this.gl;
    const view = validCount === indices.length ? indices : indices.subarray(0, validCount);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.indexBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, view);
  }

  // Render background dome, optional pedestal, and back-to-front instanced Gaussian quads
  render(viewMatrixColMajor, fx, fy) {
    if (this.disposed || this.contextLost) return;

    if (!this.lastViewMatrix) this.lastViewMatrix = new Float32Array(16);
    this.lastViewMatrix.set(viewMatrixColMajor);
    this.lastFx = fx;
    this.lastFy = fy;

    const gl = this.gl;
    const width = this.canvas.width;
    const height = this.canvas.height;

    gl.viewport(0, 0, width, height);
    gl.clearColor(this.bgColor[0], this.bgColor[1], this.bgColor[2], 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT);

    if (this.envProgram) {
      gl.disable(gl.BLEND);
      gl.useProgram(this.envProgram);
      gl.uniformMatrix4fv(this.euView, false, viewMatrixColMajor);
      gl.uniform2f(this.euFocal, fx, fy);
      gl.uniform2f(this.euViewport, width, height);
      gl.uniform1i(this.euPreset, this.envPreset);
      gl.bindVertexArray(this.envVao);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      gl.enable(gl.BLEND);
    }

    if (this.showPedestal && this.pedestalProgram) {
      gl.useProgram(this.pedestalProgram);
      gl.uniformMatrix4fv(this.puView, false, viewMatrixColMajor);
      gl.uniform2f(this.puFocal, fx, fy);
      gl.uniform2f(this.puViewport, width, height);
      gl.uniform3fv(this.puCenter, this.pedestalCenter);
      gl.uniform1f(this.puRadius, this.pedestalRadius);
      gl.uniform1f(this.puLightMode, this.envPreset === 2 ? 1.0 : 0.0);
      gl.bindVertexArray(this.pedestalVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.pedestalVertCount);
      gl.bindVertexArray(null);
    }

    if (this.drawCount === 0) return;

    gl.useProgram(this.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.splatTex);
    gl.uniform1i(this.uSplatTex, 0);
    gl.uniform1ui(this.uTexWidth, this.texWidth);
    gl.uniformMatrix4fv(this.uView, false, viewMatrixColMajor);
    gl.uniform2f(this.uFocal, fx, fy);
    gl.uniform2f(this.uViewport, width, height);
    gl.uniform1f(this.uSplatScale, this.splatScale);

    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.drawCount);
    gl.bindVertexArray(null);
  }

  capturePngDataUrl(viewMatrixColMajor = this.lastViewMatrix, fx = this.lastFx, fy = this.lastFy) {
    if (viewMatrixColMajor && !this.disposed && !this.contextLost) {
      this.render(viewMatrixColMajor, fx, fy);
    }
    return this.canvas.toDataURL("image/png");
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.canvas.removeEventListener("webglcontextlost", this._onContextLost);
    this.canvas.removeEventListener("webglcontextrestored", this._onContextRestored);

    const gl = this.gl;
    if (this.splatTex) gl.deleteTexture(this.splatTex);
    if (this.quadBuf) gl.deleteBuffer(this.quadBuf);
    if (this.indexBuf) gl.deleteBuffer(this.indexBuf);
    if (this.pedestalBuf) gl.deleteBuffer(this.pedestalBuf);
    if (this.envBuf) gl.deleteBuffer(this.envBuf);
    if (this.vao) gl.deleteVertexArray(this.vao);
    if (this.pedestalVao) gl.deleteVertexArray(this.pedestalVao);
    if (this.envVao) gl.deleteVertexArray(this.envVao);
    if (this.program) gl.deleteProgram(this.program);
    if (this.pedestalProgram) gl.deleteProgram(this.pedestalProgram);
    if (this.envProgram) gl.deleteProgram(this.envProgram);

    this.splatCount = 0;
    this.drawCount = 0;
  }
}
