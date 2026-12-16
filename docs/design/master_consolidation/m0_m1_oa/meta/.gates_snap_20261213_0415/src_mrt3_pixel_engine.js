// Independent Pilot renderer. No production-game renderer or legacy 3-RT reader is used.
import { BONE_NAMES } from './plinth_rig_animator.js';
export const PILOT_PIPELINE = 'webgl2_mrt3_pixel_v1';
export const PILOT_MATERIAL_ABI = 'mrt3_albedo_metal_octnormal_rough_ao_emission_flags_v1';
export const LOGICAL_CELLS = Object.freeze({ 320: 48, 390: 59, 520: 78 });
export const DEBUG_CHANNELS = Object.freeze([
  'final', 'albedo', 'normal', 'roughness', 'metallic', 'ao',
  'emissive', 'depth', 'clay_untextured', 'silhouette_59px', 'material_zone', 'outline', 'specular'
]);

const CHANNELS = ['albedo', 'normal', 'roughness', 'metallic', 'ao', 'emissive'];
const DEFAULT_OWNERS = 15;
// RT2.A keeps two category bits in large scenes. Small scenes retain their
// original four-bit owner ABI, including all single-unit diagnostic readers.
function sceneShader(source, capacity, bits) {
  return source.replace('#version 300 es', `#version 300 es
#define OWNER_BITS ${bits}
#define OWNER_MASK ${(1 << bits) - 1}
#define OWNER_COUNT ${capacity}`);
}
const KEY_LIGHTS = [[.45, -.55, 1], [-.75, -.2, 1], [.1, .8, 1]];
// Unit zero stays free for texture creation and test readbacks. Distinct
// sampler units let the static material and framebuffer bindings coexist.
const MATERIAL_UNIT = 1;
const PLINTH_UNIT = MATERIAL_UNIT + CHANNELS.length;
const RESOLVE_UNIT = PLINTH_UNIT + CHANNELS.length - 1;
const DEPTH_UNIT = RESOLVE_UNIT + 4;
const VERTEX_FLOATS = 14;
const SCENE_VERTEX_FLOATS = 15;
const VERTEX_LAYOUT = [['pos', 3, 0], ['norm', 3, 12], ['tan', 4, 24],
  ['uv', 2, 40], ['boneIdx', 1, 48], ['zoneId', 1, 52]];
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

async function fetchChecked(url, kind) {
  let response;
  try { response = await fetch(url); } catch (error) {
    throw new Error(`无法读取${kind} ${url}。请通过本地 HTTP 服务打开，并检查烘焙资产是否已生成。${error.message}`);
  }
  if (!response.ok) throw new Error(`缺少${kind} ${url}（HTTP ${response.status}），等待资产烘焙完成。`);
  return response;
}

function pathOf(value) {
  return typeof value === 'string' ? value : value?.uri || value?.path || value?.file || value?.url;
}

function meshEntries(manifest) {
  const meshes = manifest.meshes || manifest.geometry || manifest.geometries || manifest.parts;
  if (Array.isArray(meshes)) return Object.fromEntries(meshes.map(m => [m.id || m.name, m]));
  const result = { ...(meshes || {}) };
  for (const [id, mesh] of Object.entries(manifest.plinths || {})) {
    result[id.startsWith('plinth_') ? id : `plinth_${id}`] = mesh;
  }
  return result;
}

async function loadImage(url) {
  const response = await fetchChecked(url, '图集');
  const blob = await response.blob();
  try { return await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', imageOrientation: 'flipY' }); }
  catch (error) { throw new Error(`图集无法解码 ${url}：${error.message}`); }
}

function applyPartTransform(vertices, matrix, id) {
  if (!matrix) return;
  if (matrix.length !== 4 || matrix.some(row => row.length !== 4) ||
      matrix.some(row => row.some(value => !Number.isFinite(value)))) throw new Error(`网格 ${id} 的装配矩阵无效。`);
  const [a,b,c] = matrix;
  const det = a[0]*(b[1]*c[2]-b[2]*c[1]) - a[1]*(b[0]*c[2]-b[2]*c[0]) + a[2]*(b[0]*c[1]-b[1]*c[0]);
  if (Math.abs(det) < 1e-10) throw new Error(`网格 ${id} 的装配矩阵不可逆。`);
  const normal = [
    [(b[1]*c[2]-b[2]*c[1])/det,(b[2]*c[0]-b[0]*c[2])/det,(b[0]*c[1]-b[1]*c[0])/det],
    [(a[2]*c[1]-a[1]*c[2])/det,(a[0]*c[2]-a[2]*c[0])/det,(a[1]*c[0]-a[0]*c[1])/det],
    [(a[1]*b[2]-a[2]*b[1])/det,(a[2]*b[0]-a[0]*b[2])/det,(a[0]*b[1]-a[1]*b[0])/det]
  ];
  for (let i=0;i<vertices.length;i+=VERTEX_FLOATS) {
    const p=Array.from(vertices.slice(i,i+3));
    const n=Array.from(vertices.slice(i+3,i+6));
    const t=Array.from(vertices.slice(i+6,i+9));
    for (let row=0;row<3;row++) {
      vertices[i+row]=matrix[row][0]*p[0]+matrix[row][1]*p[1]+matrix[row][2]*p[2]+matrix[row][3];
      vertices[i+3+row]=normal[row][0]*n[0]+normal[row][1]*n[1]+normal[row][2]*n[2];
      vertices[i+6+row]=matrix[row][0]*t[0]+matrix[row][1]*t[1]+matrix[row][2]*t[2];
    }
    vertices[i+9] *= Math.sign(det);
  }
}

/** Reads only the baker's manifest and the files it references. */
export async function loadPilotAssets(manifestUrl = new URL('../assets/pilot_manifest.json', import.meta.url)) {
  const url = new URL(manifestUrl, import.meta.url);
  const response = await fetchChecked(url, '资产清单');
  const manifest = await response.json();
  const layout = manifest.vertex_layout;
  if (layout?.endianness !== 'little' || layout.stride_bytes !== 56 ||
      layout.attributes?.length !== VERTEX_LAYOUT.length ||
      !VERTEX_LAYOUT.every(([name, size, offset], i) => {
        const attribute = layout.attributes[i];
        return attribute.name === name && attribute.components === size && attribute.offset_bytes === offset && attribute.type === 'float32';
      })) {
    throw new Error('顶点 ABI 不匹配，预期 little-endian 14 × float32。');
  }
  if (!manifest.normal_convention?.startsWith('tangent XYZ, +Y')) throw new Error('预期线性切线空间 XYZ、+Y 法线图集。');
  if (manifest.emissive_gate?.normal_intensity !== .10 || manifest.emissive_gate?.peak_intensity !== .35 ||
      !manifest.emissive_gate.texture_encodes_normal_intensity) throw new Error('发光输入强度契约不匹配。');
  const atlas = manifest.atlas || manifest.atlases || manifest.textures || {};
  const images = {};
  await Promise.all(CHANNELS.map(async channel => {
    const reference = pathOf(atlas[channel]);
    if (!reference || atlas[channel].filter !== 'nearest' || (channel !== 'albedo' && atlas[channel].color_space !== 'linear')) {
      throw new Error(`无效的 ${channel} 图集声明。`);
    }
    images[channel] = await loadImage(new URL(reference, url));
  }));
  const imageSize = [images.albedo.width, images.albedo.height];
  if (manifest.parts?.d_ice_lens?.uv_atlas_rect && (imageSize[0] !== 4096 || imageSize[1] !== 2048)) {
    throw new Error('五型共用图集必须为 4096 × 2048。');
  }
  for (const channel of CHANNELS) {
    if (images[channel].width !== imageSize[0] || images[channel].height !== imageSize[1]) {
      throw new Error(`六通道图集尺寸不一致：${channel}。`);
    }
  }
  const plinthImages = {};
  const plinthStyles = ['obsidian','basalt','gunmetal','ceramic'];
  if (manifest.plinth_materials?.reef) plinthStyles.push('reef');
  if (manifest.plinth_materials) {
    await Promise.all(plinthStyles.flatMap(style => CHANNELS.filter(channel => channel !== 'emissive').map(async channel => {
      const path = pathOf(manifest.plinth_materials[style]?.[channel]);
      if (!path) throw new Error(`基座材质 ${style} 缺少 ${channel} 图集。`);
      const image = await loadImage(new URL(path,url));
      (plinthImages[style] ||= {})[channel] = image;
    })));
  }
  const entries = meshEntries(manifest);
  if (!Object.keys(entries).length) throw new Error('资产清单未提供 meshes 网格描述。');
  let boneMap = BONE_NAMES.map((_, index) => index);
  if (manifest.bone_order) {
    if (manifest.bone_order.length !== BONE_NAMES.length || new Set(manifest.bone_order).size !== BONE_NAMES.length) {
      throw new Error('资产骨骼顺序必须列出 11 个不同节点。');
    }
    boneMap = manifest.bone_order.map(name => BONE_NAMES.indexOf(name));
    if (boneMap.some(index => index < 0)) throw new Error('资产骨骼顺序包含未知节点。');
  }
  const buffers = new Map();
  async function bytes(ref) {
    const file = pathOf(ref);
    if (!file) throw new Error('网格缺少 .bin 文件路径。');
    const absolute = new URL(file, url).href;
    if (!buffers.has(absolute)) buffers.set(absolute, (await fetchChecked(absolute, '网格')).arrayBuffer());
    return buffers.get(absolute);
  }
  const meshes = Object.fromEntries(await Promise.all(Object.entries(entries).map(async ([id, raw]) => {
    const mesh = typeof raw === 'string' ? { file: raw } : raw;
    const vertexRef = mesh.vertices || mesh.vertex_buffer || mesh.vertexBuffer || mesh;
    const indexRef = mesh.indices || mesh.index_buffer || mesh.indexBuffer || mesh;
    const vertexFile = pathOf(vertexRef) || pathOf(mesh);
    const indexFile = pathOf(indexRef) || pathOf(mesh);
    if (!vertexFile || !indexFile) throw new Error(`网格 ${id} 缺少顶点或索引文件。`);
    const [vertexBytes, indexBytes] = await Promise.all([bytes(vertexFile), bytes(indexFile)]);
    const vertexOffset = vertexRef.byte_offset ?? vertexRef.byteOffset ?? mesh.vertex_byte_offset ?? mesh.vertexByteOffset ?? 0;
    const vertexCount = vertexRef.count ?? mesh.vertex_count ?? mesh.vertexCount;
    const indexOffset = indexRef.byte_offset ?? indexRef.byteOffset ?? mesh.index_byte_offset ?? mesh.indexByteOffset ?? (vertexFile !== indexFile ? 0 : undefined);
    const indexCount = indexRef.count ?? mesh.index_count ?? mesh.indexCount ?? (mesh.triangle_count !== undefined ? mesh.triangle_count * 3 : undefined);
    const typeName = String(indexRef.type || mesh.index_type || mesh.indexType || '').toLowerCase();
    if (!Number.isInteger(vertexCount) || vertexCount <= 0 || !Number.isInteger(indexCount) || indexCount <= 0 ||
        !Number.isInteger(indexOffset) || !Number.isInteger(vertexOffset)) {
      throw new Error(`网格 ${id} 必须声明 vertex_count、index_count 和 index_byte_offset。`);
    }
    const is16 = ['uint16', 'u16', 'unsigned_short', '5123'].includes(typeName);
    const is32 = ['uint32', 'u32', 'unsigned_int', '5125'].includes(typeName);
    if (!is16 && !is32) throw new Error(`网格 ${id} 必须声明索引类型 uint16 或 uint32。`);
    const vertexEnd = vertexOffset + vertexCount * VERTEX_FLOATS * 4;
    const indexEnd = indexOffset + indexCount * (is16 ? 2 : 4);
    if (vertexOffset < 0 || vertexOffset % 4 || vertexEnd > vertexBytes.byteLength || indexOffset < 0 ||
        indexOffset % (is16 ? 2 : 4) || indexEnd > indexBytes.byteLength) {
      throw new Error(`网格 ${id} 的二进制范围或对齐无效。`);
    }
    const vertices = new Float32Array(vertexBytes.slice(vertexOffset, vertexEnd));
    const indices = is16 ? new Uint16Array(indexBytes.slice(indexOffset, indexEnd)) : new Uint32Array(indexBytes.slice(indexOffset, indexEnd));
    for (const index of indices) if (index >= vertexCount) throw new Error(`网格 ${id} 的索引超出顶点范围。`);
    const rect = mesh.uv_atlas_rect;
    if (rect && (!Array.isArray(rect) || rect.length !== 4 || !rect.every(Number.isFinite) ||
        rect[0] <= 0 || rect[1] <= 0 || rect[2] < 0 || rect[3] < 0 ||
        rect[0] + rect[2] > 1 || rect[1] + rect[3] > 1)) {
      throw new Error(`网格 ${id} 的图集 UV 区域无效。`);
    }
    for (let i = 0; i < vertexCount; i++) {
      const offset = i * VERTEX_FLOATS;
      const joint = vertices[offset + 12];
      if (!Number.isInteger(joint) || joint < 0 || joint > 10) throw new Error(`网格 ${id} 的骨骼索引无效。`);
      vertices[offset + 12] = boneMap[joint];
      if (rect) {
        vertices[offset + 10] = vertices[offset + 10] * rect[0] + rect[2];
        vertices[offset + 11] = vertices[offset + 11] * rect[1] + rect[3];
      }
    }
    if (!vertices.every(Number.isFinite)) throw new Error(`网格 ${id} 包含非有限顶点数据。`);
    applyPartTransform(vertices, mesh.matrix_part_row_major, id);
    return [id, { id, vertices, indices, envelope: mesh.envelope, frontLipTriangles: mesh.front_lip_triangles }];
  })));
  return { manifest, meshes, images, plinthImages, manifestUrl: url, albedoIsSrgb: atlas.albedo?.color_space !== 'linear' };
}

const VERTEX_SHADER = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPosition;
layout(location=1) in vec3 aNormal;
layout(location=2) in vec4 aTangent;
layout(location=3) in vec2 aUv;
layout(location=4) in float aBone;
layout(location=5) in float aZone;
layout(location=6) in float aIdentity;
layout(std140) uniform Bones { vec4 boneRows[OWNER_COUNT * 33]; };
layout(std140) uniform States { vec4 stateRows[OWNER_COUNT * 8]; };
uniform vec2 uSize;
uniform vec2 uCamera;
uniform float uZoom;
uniform mat4 uLightMatrix;
uniform bool uShadowPass;
out vec2 vUv;
out vec3 vNormal;
out vec3 vTangent;
out float vHandedness;
flat out int vIdentity;
flat out int vZone;
void main() {
  int identity = int(aIdentity + 0.5);
  int owner = identity & OWNER_MASK;
  int stateBase = (owner - 1) * 8;
  int boneBase = ((owner - 1) * 11 + int(aBone + 0.5)) * 3;
  vec4 a = boneRows[boneBase], b = boneRows[boneBase + 1], c = boneRows[boneBase + 2];
  mat3 skin = transpose(mat3(a.xyz, b.xyz, c.xyz));
  vec4 placement = stateRows[stateBase];
  vec4 orientation = stateRows[stateBase + 1];
  mat3 turn = mat3(orientation.x, orientation.y, 0.0, -orientation.y, orientation.x, 0.0, 0.0, 0.0, 1.0);
  vec3 local = aPosition * placement.w;
  vec3 p = turn * (skin * local + vec3(a.w, b.w, c.w)) + placement.xyz;
  // Rigid bone and turn, positive uniform scale. The asset loader already
  // applies the inverse transpose for a nonuniform baked part transform.
  mat3 rotation = turn * skin;
  vNormal = normalize(rotation * aNormal);
  vec3 tangent = rotation * aTangent.xyz;
  vTangent = normalize(tangent - vNormal * dot(vNormal, tangent));
  vHandedness = aTangent.w;
  vUv = aUv;
  vIdentity = identity;
  vZone = int(aZone + 0.5);
  if (uShadowPass) {
    gl_Position = uLightMatrix * vec4(p, 1.0);
  } else {
    vec2 screen = vec2(p.x, p.y - 0.55 * p.z);
    vec2 ndc = (screen - uCamera) * (2.0 * uZoom / uSize);
    gl_Position = vec4(ndc.x, -ndc.y, -(p.y * 0.55 + p.z) / 1000.0, 1.0);
  }
}`;

function geometryFragment(reference, alphaCutout, iceMask) {
  return `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DArray;
in vec2 vUv;
in vec3 vNormal;
in vec3 vTangent;
in float vHandedness;
flat in int vIdentity;
flat in int vZone;
uniform sampler2D uAlbedo;
uniform sampler2D uNormal;
uniform sampler2D uRoughness;
uniform sampler2D uMetallic;
uniform sampler2D uAo;
uniform sampler2D uEmissive;
uniform sampler2DArray uPlinthAlbedo, uPlinthNormal, uPlinthRoughness, uPlinthMetallic, uPlinthAo;
uniform bool uAlbedoIsSrgb;
uniform bool uHasPlinthMaterials;
uniform bool uZoneDebug;
uniform bool uClay;
${iceMask ? 'uniform vec2 uSize, uCamera; uniform float uZoom;' : ''}
layout(std140) uniform States { vec4 stateRows[OWNER_COUNT * 8]; };
layout(location=0) out vec4 out0;
layout(location=1) out vec4 out1;
layout(location=2) out vec4 out2;
${reference ? 'layout(location=3) out vec4 out3;' : ''}
vec3 srgbToLinear(vec3 s) {
  return mix(s / 12.92, pow((s + 0.055) / 1.055, vec3(2.4)), step(vec3(0.04045), s));
}
vec2 octEncode(vec3 n) {
  n /= abs(n.x) + abs(n.y) + abs(n.z);
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * mix(vec2(-1.0), vec2(1.0), greaterThanEqual(n.xy, vec2(0.0)));
  return n.xy * 0.5 + 0.5;
}
void main() {
  int owner = vIdentity & OWNER_MASK;
  int category = vIdentity >> OWNER_BITS;
  bool plinth = category == 2 && uHasPlinthMaterials;
  ${alphaCutout ? 'if (category != 2 && texture(uAlbedo, vUv).a < 0.35) discard;' : ''}
  ${iceMask ? `
  if (category == 1 && vZone == 14) {
    float coverage = texture(uAlbedo, vUv).a;
    vec2 placement = stateRows[(owner - 1) * 8].xy;
    vec2 anchor = vec2((placement.x - uCamera.x) * uZoom + uSize.x * .5,
                       (uCamera.y - placement.y) * uZoom + uSize.y * .5);
    ivec2 phase = ivec2(floor(gl_FragCoord.xy - floor(anchor))) & 3;
    const float mask[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    if (coverage < (mask[phase.y * 4 + phase.x] + .5) / 16.0) discard;
  }` : ''}
  float style = stateRows[(owner - 1) * 8 + 3].z;
  vec3 plinthUv = vec3(vUv, style);
  // Locate the two saddles in the top plate's local frame. Leave the
  // repeating 14-unit hammer marks on the bevels and vertical return.
  if (plinth && stateRows[(owner-1)*8+5].y > 0.0) {
    // One local deposit field per deck. The bevel samples the same layer, not another ring.
    plinthUv.xy = .5 + vUv * (14.0 / 59.0);
  } else if (plinth && style == 4.0) {
    if (vNormal.z > .90) plinthUv.xy = .5 + vUv * (14.0 / 59.0);
    else plinthUv.z = 2.0;
  }
  vec3 albedo = plinth ? texture(uPlinthAlbedo, plinthUv).rgb : texture(uAlbedo, vUv).rgb;
  if (!plinth && uAlbedoIsSrgb) albedo = srgbToLinear(albedo);
  float rough = clamp(plinth ? texture(uPlinthRoughness, plinthUv).r : texture(uRoughness, vUv).r, 0.045, 1.0);
  float metal = plinth ? texture(uPlinthMetallic, plinthUv).r : texture(uMetallic, vUv).r;
  float ao = plinth ? texture(uPlinthAo, plinthUv).r : texture(uAo, vUv).r;
  // Reserve AO bit 0 for explicit transmission. Keep RT2.A (identity) intact.
  bool transmitting = category == 1 && (vZone == 5 || vZone == 14);
  float packedAO = (2.0 * floor(ao * 127.0 + .5) + float(transmitting)) / 255.0;
  vec3 n = normalize(vNormal);
  vec3 t = normalize(vTangent - n * dot(n, vTangent));
  vec3 bitangent = normalize(cross(n, t)) * vHandedness;
  vec3 mapped = (plinth ? texture(uPlinthNormal, plinthUv).xyz : texture(uNormal, vUv).xyz) * 2.0 - 1.0;
  if (!uClay) n = normalize(mat3(t, bitangent, n) * mapped);
  float pulse = category == 1 ? stateRows[(owner - 1) * 8 + 3].y : 0.0;
  vec3 encodedEmission = texture(uEmissive, vUv).rgb * (0.25 * pulse);
  ${reference ? `
  float strength = max(max(encodedEmission.r, encodedEmission.g), encodedEmission.b);
  out0 = vec4(albedo, packedAO);
  out1 = vec4(n * 0.5 + 0.5, float(vIdentity) / 255.0);
  out2 = vec4(rough, metal, category == 1 ? 1.0 : 0.0, 0.0);
  out3 = vec4(strength > 0.0 ? encodedEmission / strength : vec3(0.0), strength);` : `
  out0 = vec4(albedo, metal);
  out1 = vec4(octEncode(n), rough, packedAO);
  out2 = vec4(encodedEmission, float(vIdentity) / 255.0);`}
  if (uZoneDebug) out0.r = float(vZone + 1) / 255.0;
}`;
}

const SHADOW_FRAGMENT = `#version 300 es
precision highp float;
void main() {}`;

const CUTOUT_SHADOW_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
flat in int vIdentity;
uniform sampler2D uAlbedo;
void main() {
  if ((vIdentity >> OWNER_BITS) != 2 && texture(uAlbedo, vUv).a < 0.35) discard;
}`;

// Only the ice lens contains fractional coverage. Its opaque socket and rim
// stay solid in both the camera and shadow passes.
const ICE_SHADOW_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
flat in int vZone;
uniform sampler2D uAlbedo;
void main() {
  if (vZone == 14) {
    float coverage = texture(uAlbedo, vUv).a;
    ivec2 phase = ivec2(gl_FragCoord.xy) & 3;
    const float mask[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    if (coverage < (mask[phase.y * 4 + phase.x] + .5) / 16.0) discard;
  }
}`;

const CUTOUT_ICE_SHADOW_FRAGMENT = `#version 300 es
precision highp float;
in vec2 vUv;
flat in int vIdentity;
flat in int vZone;
uniform sampler2D uAlbedo;
void main() {
  if ((vIdentity >> OWNER_BITS) != 2 && texture(uAlbedo, vUv).a < 0.35) discard;
  if (vZone == 14) {
    float coverage = texture(uAlbedo, vUv).a;
    ivec2 phase = ivec2(gl_FragCoord.xy) & 3;
    const float mask[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    if (coverage < (mask[phase.y * 4 + phase.x] + .5) / 16.0) discard;
  }
}`;

const FULLSCREEN_VERTEX = `#version 300 es
precision highp float;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const LIGHT_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
precision highp int;
uniform sampler2D uG0, uG1, uG2, uG3, uDepth, uShadow;
uniform bool uReference;
uniform int uDebug;
uniform vec2 uSize, uCamera;
uniform float uZoom;
uniform mat4 uLightMatrix;
uniform vec3 uLightDirection;
uniform vec4 uPointPosition[8], uPointColor[8];
uniform int uPointCount;
layout(std140) uniform States { vec4 stateRows[OWNER_COUNT * 8]; };
out vec4 fragColor;
const float PI = 3.14159265359;
const float BAYER[16] = float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
vec3 octDecode(vec2 e) {
  vec2 f = e * 2.0 - 1.0;
  vec3 n = vec3(f, 1.0 - abs(f.x) - abs(f.y));
  if (n.z < 0.0) n.xy = (1.0 - abs(n.yx)) * mix(vec2(-1.0), vec2(1.0), greaterThanEqual(n.xy, vec2(0.0)));
  return normalize(n);
}
ivec2 safePixel(ivec2 p) { return clamp(p, ivec2(0), ivec2(uSize) - 1); }
int identityAt(ivec2 p) {
  p = safePixel(p);
  return int((uReference ? texelFetch(uG1, p, 0).a : texelFetch(uG2, p, 0).a) * 255.0 + 0.5);
}
vec3 normalAt(ivec2 p) {
  vec4 n = texelFetch(uG1, safePixel(p), 0);
  return uReference ? normalize(n.xyz * 2.0 - 1.0) : octDecode(n.xy);
}
vec3 reconstruct(ivec2 pixel, float depth) {
  vec2 ndc = (vec2(pixel) + 0.5) / uSize * 2.0 - 1.0;
  float sx = uCamera.x + ndc.x * uSize.x / (2.0 * uZoom);
  float sy = uCamera.y - ndc.y * uSize.y / (2.0 * uZoom);
  float d = (0.5 - depth) * 2000.0;
  float y = (sy + 0.55 * d) / (1.0 + 0.55 * 0.55);
  return vec3(sx, y, d - 0.55 * y);
}
float shadowAt(vec3 p, vec3 n) {
  vec4 projected = uLightMatrix * vec4(p + n * 0.5, 1.0);
  vec3 q = projected.xyz / projected.w * 0.5 + 0.5;
  if (q.x <= 0.0 || q.y <= 0.0 || q.x >= 1.0 || q.y >= 1.0 || q.z <= 0.0 || q.z >= 1.0) return 1.0;
  float sum = 0.0;
  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) {
    float sampleDepth = texture(uShadow, q.xy + (vec2(float(x), float(y)) - 0.5) / 512.0).r;
    sum += q.z - 0.002 <= sampleDepth ? 1.0 : 0.0;
  }
  return mix(0.35, 1.0, sum * 0.25);
}
vec3 brdf(vec3 n, vec3 v, vec3 l, vec3 base, float rough, float metal, bool specularOnly) {
  float nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 0.001);
  vec3 h = normalize(v + l);
  float nh = max(dot(n, h), 0.0), vh = max(dot(v, h), 0.0);
  float a = rough * rough, a2 = a * a;
  float denom = nh * nh * (a2 - 1.0) + 1.0;
  float distribution = a2 / max(PI * denom * denom, 0.0001);
  float k = (rough + 1.0) * (rough + 1.0) / 8.0;
  float geometry = (nv / (nv * (1.0 - k) + k)) * (nl / (nl * (1.0 - k) + k));
  vec3 f0 = mix(vec3(0.04), base, metal);
  vec3 fresnel = f0 + (1.0 - f0) * pow(1.0 - vh, 5.0);
  vec3 specular = distribution * geometry * fresnel / max(4.0 * nv * nl, 0.001);
  if (specularOnly) return specular * nl;
  return ((1.0 - fresnel) * (1.0 - metal) * base / PI + specular) * nl;
}
void main() {
  ivec2 pixel = ivec2(gl_FragCoord.xy);
  float depth = texelFetch(uDepth, pixel, 0).r;
  int identity = identityAt(pixel);
  int category = identity >> OWNER_BITS, owner = identity & OWNER_MASK;
  ivec2 offsets[4] = ivec2[4](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1));
  bool enemyContour = false;
  if (category == 1 && (uDebug == 0 || uDebug == 11)) {
    for (int i=0; i<4; i++) enemyContour = enemyContour || identityAt(pixel + offsets[i]) != identity;
  }
  if (uDebug == 11) { fragColor = vec4(vec3(enemyContour ? 1.0 : 0.0),1); return; }
  if (identity == 0 || depth >= 0.999999) {
    vec3 bg = vec3(0.027, 0.043, 0.052);
    if (uPointCount > 0 && uDebug == 0) {
      vec2 board = (vec2(pixel) - uSize * .5) / (uSize.x * .1513);
      vec2 grid = abs(fract(board + .5) - .5);
      float line = float(min(grid.x, grid.y) < .009);
      bg += vec3(.017, .030, .031) * (1.0 - min(1.0, length(board) * .14)) + line * vec3(.01,.016,.017);
    }
    if (uDebug == 9) bg = vec3(1.0);
    else if (uDebug == 10 || uDebug == 6 || uDebug == 7 || uDebug == 12) bg = vec3(0.0);
    fragColor = vec4(bg, 1.0); return;
  }
  vec4 g0 = texelFetch(uG0,pixel,0), g1 = texelFetch(uG1,pixel,0), g2 = texelFetch(uG2,pixel,0);
  vec4 g3 = uReference ? texelFetch(uG3,pixel,0) : vec4(0.0);
  vec3 base = g0.rgb;
  vec3 n = uReference ? normalize(g1.xyz * 2.0 - 1.0) : octDecode(g1.xy);
  float rough = uReference ? g2.r : g1.b;
  float metal = uReference ? g2.g : g0.a;
  int packedAO = int((uReference ? g0.a : g1.a) * 255.0 + .5);
  bool transmitting = (packedAO & 1) != 0;
  float ao = float(packedAO >> 1) / 127.0;
  vec3 emission = uReference ? g3.rgb * g3.a * 4.0 : g2.rgb * 4.0;
  if (uDebug == 1) { fragColor=vec4(base,1); return; }
  if (uDebug == 2) { fragColor=vec4(n * 0.5 + 0.5,1); return; }
  if (uDebug == 3) { fragColor=vec4(vec3(rough),1); return; }
  if (uDebug == 4) { fragColor=vec4(vec3(metal),1); return; }
  if (uDebug == 5) { fragColor=vec4(vec3(ao),1); return; }
  if (uDebug == 6) { fragColor=vec4(pow(emission / (1.0 + emission),vec3(1.0/2.2)),1); return; }
  if (uDebug == 7) { fragColor=vec4(vec3(clamp(0.45+(0.5-depth)*24.0,0.02,1.0)),1); return; }
  if (uDebug == 9) { fragColor=vec4(vec3(0.0),1); return; }
  if (uDebug == 10) { fragColor=vec4(base.r,0,0,1); return; }
  vec3 world = reconstruct(pixel, depth);
  vec3 view = normalize(vec3(0.0, 0.55, 1.0));
  if (uDebug == 12) {
    vec3 highlight = brdf(n, view, normalize(uLightDirection), base, rough, metal, true) * 2.5 * shadowAt(world,n);
    fragColor=vec4(sqrt(highlight / (1.0 + highlight)), 1.0);
    return;
  }
  bool clay = uDebug == 8;
  if (clay) { base=vec3(0.47); rough=0.72; metal=0.0; emission=vec3(0.0); }
  bool craft = owner > 0 && !clay && stateRows[(owner-1)*8+3].w > .5;
  bool graded = craft && category == 1 && stateRows[(owner-1)*8+3].w > 1.5;
  vec4 response = graded ? stateRows[(owner-1)*8+4] : vec4(0.);
  vec3 shares = graded ? stateRows[(owner-1)*8+5].yzw : vec3(0.);
  bool splitTone = shares.x > 0.;
  // A polished cutting edge is non-metallic, pale and low-R.
  float blade = graded ? response.y * (1.0-metal) * (1.0-smoothstep(.28,.33,rough)) *
                         smoothstep(.127,.217,base.g) : 0.0;
  vec3 lightDirection = normalize(uLightDirection);
  vec3 lit = base * (0.12 + 0.13 * max(n.z, 0.0)) * ao;
  float visibility = shadowAt(world,n);
  vec3 direct = brdf(n, view, lightDirection, base, rough, metal, false) * 2.5 * visibility;
  if (craft && category == 1) {
    // Tint incident light, not the albedo. Clay and both G-buffer layouts
    // retain the same geometry and channel decoding.
    lit = base * vec3(.107,.135,.234) * (.57+.68*max(n.z,0.0)) * (.29+.71*ao);
    direct *= vec3(1.49,1.19,.91) * (.47+.53*ao);
    float reflected = max(dot(n,normalize(vec3(.21,.74,.64))),0.0);
    lit += base * vec3(.03,.07,.11) * reflected * ao;
    // A broad coloured bounce makes dark brass readable between the narrow
    // moving specular peaks without giving the mineral shoulder a sheen.
    lit += base * vec3(.40,.31,.16) * metal * (.30+.70*reflected) * ao;
    float gloss = (1.0-smoothstep(.20,.48,rough)) * (1.0-metal);
    vec3 halfLight = normalize(lightDirection+view);
    float glancing = pow(max(dot(n,halfLight),0.0),mix(11.0,38.0,gloss));
    lit += vec3(.54,.43,.30) * gloss * glancing * visibility * ao;
    if (transmitting) {
      float wrap = max(0.0, .48-.52*dot(n,lightDirection));
      float path = 1.0 / max(.24, abs(dot(n,view)));
      vec3 transmission = exp(-path * (1.0-clamp(base,0.0,1.0)) * 1.55);
      lit += base * gloss * wrap * ao * (.30+.42*visibility);
      lit += base * transmission * gloss * wrap * visibility * ao * 1.8;
    }
    // A cool strip in the reflected environment catches turned rims and
    // wet facets, while broken glaze and dry rock stay diffuse.
    vec3 reflection = reflect(-view,n);
    float strip = pow(max(dot(reflection,normalize(vec3(-.78,-.43,.48))),0.0),10.0);
    float grazing = pow(1.0-clamp(dot(view,n),0.0,1.0),3.0);
    lit += vec3(.25,.52,.64) * strip * (gloss*.72+metal*.48) * ao;
    float bevel = pow(max(dot(reflection,normalize(vec3(.66,-.63,.41))),0.0),24.0);
    lit += vec3(.82,.57,.32) * bevel * (metal+.45*gloss) * ao;
    lit += vec3(.04,.12,.18) * grazing * (.24+.76*gloss) * ao;
    lit *= .68 + .32*smoothstep(.15,.86,ao);
    // @perf-impact: grade the clasp in the existing light pass, no new texture reads.
    // Keep the chalk skirt in cold half-tone. Only fresh lips catch the key;
    // metal retains its moving specular lobe and the palate stays in shadow.
    if (graded) {
      float chalk = smoothstep(.60,.66,rough) * (1.0-metal);
      float key = max(dot(lightDirection,n),0.0);
      float lip = smoothstep(.47,.72,base.g)*response.y;
      direct *= mix(1.0,.63+1.16*lip,chalk);
      lit *= mix(vec3(1.0), vec3(.53,.72,1.13), chalk*(1.0-lip));
      lit += chalk * lip * (.36+.64*ao) * (vec3(.16,.24,.36)*reflected+vec3(.33,.22,.10)*key);
      lit += vec3(.34,.18,.034)*metal*(.26+.74*reflected)*ao;
      vec3 sky = vec3(.56,.81,1.16) * (.58+.42*abs(n.x));
      lit += base * blade * (sky+vec3(1.12,.89,.53)*key*visibility) * (.62+.38*ao);
      float cavity = (1.0-smoothstep(.035,.086,base.r)) * (1.0-smoothstep(.36,.55,rough))*response.z;
      cavity=max(cavity,(1.-response.z)*smoothstep(.2,.8,1.-ao));
      if (splitTone) {
        cavity=response.z*smoothstep(.08,.83,1.-ao);
        float roll = 1.-smoothstep(.10,.69,abs(dot(n,view)));
        float catchLight = response.y*(.18+.82*key*visibility)*ao;
        lit += roll*catchLight*vec3(.17,.35,.42);
        direct *= 1.+.55*response.w*metal*glancing;
      }
      direct *= 1.0-.88*cavity;
      lit *= 1.0-.85*cavity;
    }
  }
  lit += direct;
  for (int i=0; i<8; i++) {
    if (i >= uPointCount) break;
    vec3 delta = uPointPosition[i].xyz - world;
    float radius = uPointPosition[i].w;
    float dist = length(delta);
    if (dist < radius) {
      float attenuation = 1.0 - dist / radius;
      lit += brdf(n,view,delta/max(dist,0.001),base,rough,metal,false) * uPointColor[i].rgb * uPointColor[i].a * attenuation * attenuation;
    }
  }
  lit += emission;
  float edge = enemyContour ? 1.0 : 0.0;
  for (int i=0; i<4; i++) {
    ivec2 other = safePixel(pixel + offsets[i]);
    float nd = texelFetch(uDepth,other,0).r;
    int otherId = identityAt(other);
    if (!enemyContour && category != 1 && otherId >> OWNER_BITS != 1 && otherId != identity && abs(nd-depth) > 0.0006) edge = 1.0;
    if (otherId == 0 && category != 1) edge = 1.0;
    if (otherId == identity && abs(nd-depth) > 0.00005 && dot(n,normalAt(other)) < 0.68) {
      edge = max(edge, craft ? .28 : .45);
      if (craft && nd>depth && category==1) {
        lit += (base+.12) * vec3(.093,.075,.049) * max(dot(n,lightDirection),0.0)*ao;
      }
    }
  }
  if (category == 1 && owner > 0 && !clay) {
    vec4 condition = stateRows[(owner-1)*8+2];
    vec4 extra = stateRows[(owner-1)*8+3];
    float wear = clamp(condition.x,0.0,3.0)/3.0;
    float grain = step(0.72, fract(sin(dot(floor(world.xy*0.45),vec2(12.9898,78.233)))*43758.5453));
    lit *= 1.0 - wear * grain * 0.48;
    vec3 anomaly = condition.y < 1.5 ? vec3(0.26,0.68,0.94) : condition.y < 2.5 ? vec3(0.42,0.90,0.35) : condition.y < 3.5 ? vec3(1.0,0.35,0.12) : vec3(0.70,0.34,0.92);
    float accent = graded ? edge : 1.0;
    if (condition.y > 0.5) lit = mix(lit, anomaly, 0.20 * accent);
    if (condition.z > 0.5) lit += vec3(0.14,0.38,0.52) * pow(1.0-max(dot(n,view),0.0),2.0) * accent;
    if (condition.w > 0.5) lit += vec3(0.75,0.10,0.05) * (0.2 + edge*0.5) * accent;
    if (extra.x > 0.5) lit += vec3(0.18,0.38,0.10) * grain * 0.35 * accent;
    if (!craft) lit += vec3(0.047,0.111,0.134) * edge;
  }
  // The dark deck keeps its shadow and stone/metal response, but not the
  // Bayer steps meant to articulate the organs. On its broad flat faces the
  // steps made visible checkerboards that competed with the 59px silhouette.
  if (category == 2 && !clay) lit *= craft ? .26 : .46;
  if (craft && category == 2 && stateRows[(owner-1)*8+3].z == 4.0 && stateRows[(owner-1)*8+5].y == 0.) {
    float rubbed = smoothstep(.14,.32,max(base.r,base.b));
    lit += base * rubbed * vec3(.38,.48,.57) * (.34+.66*max(n.z,0.0)) * ao;
  }
  if (splitTone) lit += .23*edge*response.y*ao*visibility*vec3(.17,.35,.42);
  vec3 color = lit / (1.0 + lit);
  if (!clay && category != 2) {
    vec2 local = world.xy - stateRows[(owner-1)*8].xy;
    vec2 turn = stateRows[(owner-1)*8+1].xy;
    local = vec2(turn.x*local.x + turn.y*local.y, -turn.y*local.x + turn.x*local.y);
    ivec2 phase = ivec2(floor(vec2(local.x,local.y - 0.55*world.z))) & 3;
    float bayer = BAYER[phase.y*4+phase.x] / 16.0 - 0.5;
    float luminance = max(dot(color,vec3(0.2126,0.7152,0.0722)),0.0001);
    // Perceptual grades keep low-light organ materials distinct.
    float grade = clamp(floor(sqrt(luminance) * 5.25 + 0.5 + bayer * (craft ? .33 : .19)), 0.0, 4.0) / 5.25;
    float q = max(grade * grade, 0.0025);
    // Grade the broad value, but retain the high-mesh response between steps.
    float stepped = craft ? (uZoom > 5.0 ? .26 : .48) : (uZoom > 5.0 ? .40 : .62);
    if (graded) {
      // More separation between shadow, unbroken shell and flake. Preserve
      // the moving highlights above the last step instead of clipping them.
      float tier = floor(sqrt(luminance)*4.6+.5+.19*bayer);
      q = max(.0025, tier*tier/21.16);
      stepped = (uZoom > 5.0 ? .38 : response.x) * (1.0-response.w*metal);
      if (splitTone) {
        // @perf-impact: split the existing light response in the current deferred pass.
        // Shares partition the incidence range, not a target count of screen pixels.
        float incidence = .62*max(0.,dot(n,lightDirection))*visibility + .25*ao + .13*max(0.,n.z);
        float transition = uZoom>5.0 ? .075 : .035;
        float halfTone = smoothstep(shares.z-transition,shares.z+transition,incidence);
        float keyTone = smoothstep(shares.z+shares.y-transition,shares.z+shares.y+transition,incidence);
        vec3 shade = mix(vec3(.36,.54,.86),vec3(.86,.94,1.01),halfTone);
        shade = mix(shade,vec3(1.13,1.075,.95),keyTone);
        float gain = .84+.53*shares.x-.34*shares.z;
        color *= mix(shade*gain,vec3(1.),metal*response.w);
        luminance = max(dot(color,vec3(.2126,.7152,.0722)),.0001);
        float level = floor(sqrt(luminance)*5.6+.52+.14*bayer);
        q = max(.0025,level*level/31.36);
        stepped = response.x*(uZoom>5. ? .38 : .88)*(1.-response.w*metal);
      }
    }
    color *= mix(1.0, q / luminance, stepped);
  }
  color = pow(clamp(color,0.0,1.0),vec3(1.0/2.2));
  float ink = category == 1 ? (craft ? .53 : .48) : .7;
  if (graded) ink = mix(stateRows[(owner-1)*8+5].x,.14,blade);
  color = mix(color,vec3(0.025,0.035,0.048),edge * ink);
  if (category == 1 && enemyContour && !clay) {
    float backEdge = pow(max(dot(n,normalize(vec3(-.65,-.60,.44))),0.0),1.55);
    color += craft ? vec3(.036,.13,.16)*backEdge : vec3(.035,.09,.11);
  }
  fragColor=vec4(clamp(color,0.0,1.0),1.0);
}`;

const OVERLAY_VERTEX = `#version 300 es
precision highp float;
uniform vec4 uRects[OWNER_COUNT + 30];
uniform vec4 uStyles[OWNER_COUNT + 30];
uniform vec2 uSize;
flat out vec4 vStyle;
flat out vec2 vExtent;
out vec2 vLocal;
void main() {
  vec2 corners[6] = vec2[6](vec2(0,0),vec2(1,0),vec2(0,1),vec2(0,1),vec2(1,0),vec2(1,1));
  vec4 rect = uRects[gl_InstanceID];
  vec2 p = rect.xy + corners[gl_VertexID] * rect.zw;
  gl_Position = vec4(p.x/uSize.x*2.0-1.0,1.0-p.y/uSize.y*2.0,0.0,1.0);
  vLocal = corners[gl_VertexID]; vStyle = uStyles[gl_InstanceID]; vExtent = rect.zw;
}`;
const OVERLAY_FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2D;
flat in vec4 vStyle;
flat in vec2 vExtent;
in vec2 vLocal;
uniform sampler2D uSceneDepth;
out vec4 fragColor;
int digitBits(int d) {
  int bits[10]=int[10](31599,9362,29671,29647,23497,31183,31215,29257,31727,31695);
  return bits[clamp(d,0,9)];
}
bool glyph(vec2 point, int number, int count, float scale) {
  vec2 cell = floor(point/scale);
  if (cell.x<0.0 || cell.x>=float(count*4-1) || cell.y<0.0 || cell.y>=5.0) return false;
  int index = int(cell.x)/4;
  int column = int(cell.x)%4;
  if (column==3) return false;
  int divisor = index==count-1 ? 1 : index==count-2 ? 10 : 100;
  return ((digitBits((number/divisor)%10) >> (14-(int(cell.y)*3+column))) & 1) != 0;
}
void main() {
  if (vStyle.y > 0.5) {
    vec2 q = vLocal*2.0-1.0;
    float d = length(q);
    if (d > 1.0) discard;
    float sceneDepth = texelFetch(uSceneDepth,ivec2(gl_FragCoord.xy),0).r;
    if (sceneDepth + 0.0001 < vStyle.w) discard;
    vec3 color = mix(vec3(0.05,0.30,0.34),vec3(0.65,0.98,1.0),pow(max(1.0-d,0.0),1.8));
    fragColor=vec4(color,1.0); return;
  }
  // The rail, chased caps and glyph outline use the same integer pixel unit.
  float unit = max(1.0,floor(vExtent.y/14.0));
  vec2 extent = floor(vExtent/unit);
  vec2 p = floor(vLocal*extent);
  vec2 center = floor(extent*.5);
  float dy = p.y-center.y;
  float side = min(p.x,extent.x-1.0-p.x);
  bool compact = vStyle.w > .5;
  bool bevel = abs(dy) < (compact ? 3.0 : 4.0) && side >= max(0.0,abs(dy)-1.0);
  vec3 color = vec3(.024,.020,.027);
  if (bevel) {
    color = dy<0.0 ? vec3(.36,.315,.27) : vec3(.096,.11,.125);
    if (side==1.0 && abs(dy)<=1.0) color = dy<0.0 ? vec3(.82,.66,.46) : vec3(.23,.19,.18);
    if (abs(dy)<(compact ? 1.5 : 2.5) && side>=3.0) {
      float x = (p.x-3.0)/max(1.0,extent.x-6.0);
      vec3 enamel = dy==-1.0 ? vec3(.99,.27,.32) : dy==0.0 ? vec3(.80,.045,.13) : vec3(.42,.016,.071);
      if (dy==-2.0 && x<.68) enamel = vec3(.92,.47,.45);
      if (dy==2.0) enamel = vec3(.22,.017,.053);
      color = x<vStyle.x ? enamel : vec3(.094,.035,.054);
      if (x<vStyle.x && side==3.0) color *= .70;
    }
  }
  int number = int(vStyle.z + 0.5);
  int count = number >= 100 ? 3 : number >= 10 ? 2 : 1;
  float scale = compact ? 1.0 : 2.0;
  if (compact) color *= .79;
  vec2 text = p-center+vec2(floor(float(count*4-1)*scale*.5),floor(2.5*scale)+(compact ? 0.0 : 1.0));
  if (glyph(text,number,count,scale)) color = vec3(.989,.967,.915);
  else if (glyph(text+vec2(1,0),number,count,scale) || glyph(text-vec2(1,0),number,count,scale) ||
           glyph(text+vec2(0,1),number,count,scale) || glyph(text-vec2(0,1),number,count,scale))
    color = vec3(.025,.016,.026);
  else if (!bevel) discard;
  fragColor=vec4(color,1.0);
}`;

function compileProgram(gl, vertex, fragment, label) {
  function shader(type, source) {
    const handle = gl.createShader(type);
    gl.shaderSource(handle, source);
    gl.compileShader(handle);
    if (!gl.getShaderParameter(handle, gl.COMPILE_STATUS)) {
      const message = gl.getShaderInfoLog(handle);
      gl.deleteShader(handle);
      throw new Error(`${label} 着色器编译失败：${message}`);
    }
    return handle;
  }
  const vs = shader(gl.VERTEX_SHADER, vertex), fs = shader(gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(`${label} 链接失败：${gl.getProgramInfoLog(program)}`);
  for (const [name, binding] of [['Bones', 0], ['States', 1]]) {
    const index = gl.getUniformBlockIndex(program, name);
    if (index !== gl.INVALID_INDEX && index !== 0xffffffff) gl.uniformBlockBinding(program, index, binding);
  }
  return program;
}

function uniformLocations(gl, program) {
  const locations = Object.create(null);
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(program, i);
    locations[name] = gl.getUniformLocation(program, name);
  }
  return locations;
}

function createTexture(gl, internal, format, type, width, height, image = null) {
  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  if (image) gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, type, image);
  else gl.texImage2D(gl.TEXTURE_2D, 0, internal, width, height, 0, format, type, null);
  return tex;
}

function createPlinthArray(gl, images, channel) {
  const styles = ['obsidian','basalt','gunmetal','ceramic'];
  if (images?.reef) styles.push('reef');
  const first = images?.obsidian?.[channel];
  const width = first?.width || 1, height = first?.height || 1;
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D_ARRAY,texture);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_S,gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D_ARRAY,gl.TEXTURE_WRAP_T,gl.REPEAT);
  gl.texImage3D(gl.TEXTURE_2D_ARRAY,0,gl.RGBA8,width,height,styles.length,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for (let i=0;i<styles.length;i++) {
    const image = images?.[styles[i]]?.[channel];
    if (image && (image.width!==width || image.height!==height)) throw new Error(`基座材质 ${channel} 的图集尺寸不一致。`);
    const fallback = channel==='normal' ? [128,128,255,255] : channel==='ao' ? [255,255,255,255] : [120,120,120,255];
    const pixels = image || new Uint8Array(fallback);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY,0,0,0,i,width,height,1,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  }
  return texture;
}

function framebuffer(gl, width, height, colorCount) {
  const fbo = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  const colors = [];
  for (let i = 0; i < colorCount; i++) {
    const texture = createTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, width, height);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0);
    colors.push(texture);
  }
  const depth = createTexture(gl, gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, width, height);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
  gl.drawBuffers(colorCount ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
  if (!colorCount) gl.readBuffer(gl.NONE);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`帧缓冲不完整（0x${status.toString(16)}），不能运行该后端。`);
  return { fbo, colors, depth };
}

function destroyFramebuffer(gl, target) {
  if (!target) return;
  target.colors.forEach(texture => gl.deleteTexture(texture));
  gl.deleteTexture(target.depth); gl.deleteFramebuffer(target.fbo);
}

function lightMatrix(camera, span, direction) {
  const length = Math.hypot(...direction);
  const z = direction.map(value => value / length);
  const xLength = Math.hypot(z[1], z[0]);
  const x = [-z[1] / xLength, z[0] / xLength, 0];
  const y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
  const center = [camera[0], camera[1], 0];
  const dot = v => v[0]*center[0] + v[1]*center[1] + v[2]*center[2];
  const scale = 2 / span;
  return new Float32Array([
    x[0]*scale,y[0]*scale,-z[0]*scale,0,
    x[1]*scale,y[1]*scale,-z[1]*scale,0,
    x[2]*scale,y[2]*scale,-z[2]*scale,0,
    -dot(x)*scale,-dot(y)*scale,dot(z)*scale,1
  ]);
}

export class Mrt3PixelEngine {
  constructor(canvas, assets, { width = 390, height = 390, backend = 'mrt3', capacity = DEFAULT_OWNERS } = {}) {
    this.canvas = canvas;
    this.assets = assets;
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, failIfMajorPerformanceCaveat: true });
    const gl = this.gl;
    if (!gl) throw new Error('浏览器未提供 WebGL2，无法创建 Pilot 渲染器。');
    if (Math.max(assets.images.albedo.width, assets.images.albedo.height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) {
      throw new Error('设备纹理尺寸上限不足以加载烘焙图集。');
    }
    if (gl.getParameter(gl.MAX_DRAW_BUFFERS) < 4 || gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) < 4) throw new Error('设备少于 4 个颜色附件，无法提供同场景四路对照。');
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 63) throw Error('敌方实例槽位数无效');
    this.capacity = capacity;
    this.ownerBits = capacity > DEFAULT_OWNERS ? 6 : 4;
    if (gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE) < capacity * 11 * 12 * 4) throw new Error('设备 UBO 上限不足以容纳骨骼表。');
    const compile = (vertex, fragment, label) => compileProgram(gl,
      sceneShader(vertex, capacity, this.ownerBits), sceneShader(fragment, capacity, this.ownerBits), label);
    // Only the offline comparison renderer needs a cutout for the original RD-7 shell.
    const alphaCutout = assets.alphaCutout === true;
    const iceMask = Boolean(assets.manifest?.parts?.d_ice_lens?.uv_atlas_rect);
    this.programs = {
      mrt3: compile(VERTEX_SHADER, geometryFragment(false, alphaCutout, iceMask), '3-RT 几何'),
      mrt4: compile(VERTEX_SHADER, geometryFragment(true, alphaCutout, iceMask), '4-RT 几何'),
      shadow: compile(VERTEX_SHADER, alphaCutout && iceMask ? CUTOUT_ICE_SHADOW_FRAGMENT : alphaCutout ? CUTOUT_SHADOW_FRAGMENT : iceMask ? ICE_SHADOW_FRAGMENT : SHADOW_FRAGMENT, '阴影'),
      light: compile(FULLSCREEN_VERTEX, LIGHT_FRAGMENT, '延迟光照'),
      overlay: compile(OVERLAY_VERTEX, OVERLAY_FRAGMENT, '血槽与弹珠')
    };
    this.uniforms = Object.fromEntries(Object.entries(this.programs).map(([name, program]) => [name, uniformLocations(gl, program)]));
    this._assignSamplerUnits();
    this.scenePages = new Map();
    this.pointPositions = new Float32Array(32); this.pointColors = new Float32Array(32);
    for (let i=0; i<8; i++) this.pointColors.set([.34,.82,1,2.2],i*4);
    this.poseScratch = {};
    this.packedBones = new WeakMap();
    this.lastNativePose = new Array(capacity).fill(null);
    this.overlayRects = new Float32Array((capacity+30)*4);
    this.overlayStyles = new Float32Array((capacity+30)*4);
    this.boneData = new Float32Array(capacity * 11 * 12);
    this.stateData = new Float32Array(capacity * 8 * 4);
    this.bones = gl.createBuffer(); this.states = gl.createBuffer();
    for (const [buffer, size, binding] of [[this.bones, this.boneData.byteLength, 0], [this.states, this.stateData.byteLength, 1]]) {
      gl.bindBuffer(gl.UNIFORM_BUFFER, buffer); gl.bufferData(gl.UNIFORM_BUFFER, size, gl.DYNAMIC_DRAW);
      gl.bindBufferBase(gl.UNIFORM_BUFFER, binding, buffer);
    }
    this.vao = gl.createVertexArray(); this.vbo = gl.createBuffer(); this.ebo = gl.createBuffer();
    gl.bindVertexArray(this.vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo);
    const stride = SCENE_VERTEX_FLOATS * 4;
    for (const [location, size, offset] of [[0,3,0],[1,3,3],[2,4,6],[3,2,10],[4,1,12],[5,1,13],[6,1,14]]) {
      gl.enableVertexAttribArray(location); gl.vertexAttribPointer(location,size,gl.FLOAT,false,stride,offset*4);
    }
    gl.bindVertexArray(null);
    this.atlas = CHANNELS.map(channel => createTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 0, 0, assets.images[channel]));
    this.activeAtlas = this.atlas;
    this.appearanceRequest = 0;
    this.plinthChannels = CHANNELS.filter(channel => channel !== 'emissive');
    this.plinthAtlas = this.plinthChannels.map(channel => createPlinthArray(gl,assets.plinthImages,channel));
    this.plinthAtlas.forEach((texture, index) => {
      gl.activeTexture(gl.TEXTURE0 + PLINTH_UNIT + index);
      gl.bindTexture(gl.TEXTURE_2D_ARRAY, texture);
    });
    gl.activeTexture(gl.TEXTURE0);
    this.shadow = framebuffer(gl, 512, 512, 0);
    this.backend = backend;
    this.camera = [0, 0]; this.zoom = 1;
    this.channel = 'final'; this.light = 0; this.scene = []; this.marbles = [];
    this.stats = { drawCalls: 0, shadowCalls: 0, geometryCalls: 0, overlayCalls: 0, lightCalls: 0, overlayInstances: 0, cpuMs: 0 };
    this.setResolution(width, height);
  }

  setResolution(width, height, cellSize = LOGICAL_CELLS[width]) {
    if (!Object.values(LOGICAL_CELLS).includes(cellSize)) throw new Error(`不支持的格宽 ${cellSize}。`);
    if (![width, height].every(value => Number.isInteger(value) && value > 0 && value <= 2048)) throw new Error('逻辑尺寸无效。');
    const gl = this.gl;
    this.width = width; this.height = height; this.cellSize = cellSize;
    this.canvas.width = width; this.canvas.height = height;
    destroyFramebuffer(gl, this.g3); destroyFramebuffer(gl, this.g4);
    this.g3 = framebuffer(gl, width, height, 3);
    this.g4 = null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _assignSamplerUnits() {
    const gl = this.gl;
    for (const pass of ['mrt3', 'mrt4', 'shadow']) {
      gl.useProgram(this.programs[pass]);
      const u = this.uniforms[pass];
      gl.uniform1i(u.uShadowPass, pass === 'shadow' ? 1 : 0);
      for (const [index, channel] of CHANNELS.entries()) {
        const name = channel[0].toUpperCase() + channel.slice(1);
        if (u[`u${name}`]) gl.uniform1i(u[`u${name}`], MATERIAL_UNIT + index);
        if (u[`uPlinth${name}`]) gl.uniform1i(u[`uPlinth${name}`], PLINTH_UNIT + index);
      }
    }
    gl.useProgram(this.programs.light);
    for (const [index, name] of ['uG0', 'uG1', 'uG2', 'uG3', 'uDepth', 'uShadow'].entries()) {
      gl.uniform1i(this.uniforms.light[name], RESOLVE_UNIT + index);
    }
    gl.useProgram(this.programs.overlay);
    gl.uniform1i(this.uniforms.overlay.uSceneDepth, DEPTH_UNIT);
  }

  async setSeedAppearance(alternate) {
    const requested = ++this.appearanceRequest;
    if (!alternate) { this.activeAtlas = this.atlas; return; }
    if (!this.alternateLoading) {
      this.alternateLoading = this._loadSeedAtlas().catch(error => {
        this.alternateLoading = null;
        throw error;
      });
    }
    const atlas = await this.alternateLoading;
    if (this.appearanceRequest === requested) this.activeAtlas = atlas;
  }

  async _loadSeedAtlas() {
    const atlas = [...this.atlas], loaded = [];
    try {
      for (const channel of ['albedo', 'roughness']) {
        const descriptor = this.assets.manifest.seed_variants?.textures?.[channel];
        if (descriptor?.color_space !== 'linear' || descriptor.filter !== 'nearest') {
          throw new Error(`缺少种子变体的线性 ${channel} 图集`);
        }
        const image = await loadImage(new URL(descriptor.file, this.assets.manifestUrl));
        try {
          if (this.disposed || image.width !== this.assets.images[channel].width || image.height !== this.assets.images[channel].height) {
            throw new Error(`种子变体 ${channel} 图集尺寸不匹配或渲染器已关闭`);
          }
          const gl = this.gl;
          const texture = createTexture(gl, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, 0, 0, image);
          loaded.push(texture);
          atlas[CHANNELS.indexOf(channel)] = texture;
        } finally { image.close(); }
      }
      this.alternateTextures = loaded;
      return atlas;
    } catch (error) {
      for (const texture of loaded) this.gl.deleteTexture(texture);
      throw error;
    }
  }

  setScene(units, marbles = []) {
    const started = performance.now();
    if (units.length > this.capacity || units.length + marbles.length > this.capacity + 30) throw new Error('场景超出实例槽位。');
    if (marbles.length > 30) throw new Error('弹珠上限为 30。');
    const key = units.map(unit => unit.parts.map(part => `${part.id}:${part.category}`).join(',')).join('|');
    const cached = this.scenePages.get(key);
    const page = cached || this._buildScenePage(units);
    if (!cached) {
      if (this.scenePages.size === 24) this.scenePages.delete(this.scenePages.keys().next().value);
      this.scenePages.set(key, page);
    }
    if (this.activePage !== page) {
      const gl = this.gl;
      gl.bindVertexArray(this.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo); gl.bufferData(gl.ARRAY_BUFFER, page.vertices, gl.STATIC_DRAW);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ebo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, page.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      this.activePage = page;
    }
    this.indexCount = page.indices.length;
    this.scene = units; this.marbles = marbles;
    return { cacheHit: Boolean(cached), elapsedMs: performance.now() - started, indexCount: this.indexCount };
  }

  _buildScenePage(units) {
    const vertices = [], indices = [];
    for (let i = 0; i < units.length; i++) {
      const unit = units[i];
      for (const part of unit.parts) {
        const mesh = this.assets.meshes[part.id];
        if (!mesh) throw new Error(`资产清单缺少网格 ${part.id}。`);
        const base = vertices.length / SCENE_VERTEX_FLOATS;
        for (let j = 0; j < mesh.vertices.length; j += VERTEX_FLOATS) {
          for (let n = 0; n < VERTEX_FLOATS; n++) vertices.push(mesh.vertices[j+n]);
          vertices.push(((part.category || 1) << this.ownerBits) | (i+1));
        }
        for (const index of mesh.indices) indices.push(base + index);
      }
    }
    return { vertices: new Float32Array(vertices), indices: new Uint32Array(indices) };
  }

  // @perf-impact: Pack a quantized pose once per scale rather than copying
  // eleven arrays for each of the fifteen actors on every frame.
  updateTables(dt) {
    const k = this.cellSize / 59;
    const { normal_intensity: nominal, peak_intensity: peak } = this.assets.manifest.emissive_gate;
    for (let i=0; i<this.scene.length; i++) {
      const unit = this.scene[i];
      const pose = unit.animator.update(dt, this.poseScratch);
      const boneStart = i*11*12;
      if (pose.nativeRows && k===1 && !pose.lift) {
        if (this.lastNativePose[i]!==pose.nativeRows) {
          this.boneData.set(pose.nativeRows,boneStart);
          this.lastNativePose[i]=pose.nativeRows;
        }
      } else {
        this.lastNativePose[i]=null;
        let packed = this.packedBones.get(pose.matrices);
        if (!packed || packed.scale !== k) {
          const data = new Float32Array(11*12);
          for (let b=0; b<11; b++) {
            data.set(pose.matrices[b], b*12);
            data[b*12+3] *= k;
            data[b*12+7] *= k;
            data[b*12+11] = pose.matrices[b][11]*k;
          }
          packed = { scale:k, data };
          this.packedBones.set(pose.matrices, packed);
        }
        this.boneData.set(packed.data, boneStart);
        if (pose.lift !== 0) {
          for (let b=1; b<10; b++) this.boneData[boneStart+b*12+11] = (pose.matrices[b][11]+pose.lift)*k;
        }
      }
      const x = Math.round((unit.x-this.camera[0])*this.zoom)/this.zoom+this.camera[0];
      const y = Math.round((unit.y-this.camera[1])*this.zoom)/this.zoom+this.camera[1];
      const s = i*32;
      const angle = unit.angle || 0;
      const pulse = pose.emissiveEnabled && unit.exposedPulse ? (unit.exposedPulse === 'peak' ? peak / nominal : 1) : 0;
      const state = this.stateData;
      state[s] = x;
      state[s+1] = y;
      state[s+2] = 0;
      state[s+3] = k;
      state[s+4] = Math.cos(angle);
      state[s+5] = Math.sin(angle);
      state[s+6] = unit.hp ?? 1;
      state[s+7] = 0;
      state[s+8] = unit.damage || 0;
      state[s+9] = unit.anomaly || 0;
      state[s+10] = unit.shield ? 1 : 0;
      state[s+11] = unit.rage ? 1 : 0;
      state[s+12] = unit.spores ? 1 : 0;
      const profile=unit.pixelProfile;
      // @perf-impact: one scalar in the existing state row. No pose or shader change.
      const anchor=unit.crystalAnchor;
      let lightPulse=pulse;
      if (anchor) {
        unit.crystalTime+=dt;
        const wave=.5-.5*Math.cos(2*Math.PI*anchor.pulseHz*unit.crystalTime);
        const charge=anchor.baseline+(peak/nominal-anchor.baseline)*wave;
        lightPulse=Math.max(anchor.baseline,pulse,charge);
      }
      state[s+13] = profile?.emission===false ? 0 : lightPulse;
      state[s+14] = unit.reliefPlinth && this.assets.manifest.plinth_materials?.reef ? 4 : unit.plinthStyle || 0;
      state[s+15] = profile ? 2 : (unit.craftFinish ?? 0);
      state[s+21] = profile?.primary ?? 0;
      state[s+22] = profile?.secondary ?? 0;
      state[s+23] = profile?.cold ?? 0;
      if (profile) {
        state[s+16]=profile.groups;
        state[s+17]=profile.edge;
        state[s+18]=profile.cavity;
        state[s+19]=profile.metal;
        state[s+20]=profile.ink;
      }
    }
    const gl=this.gl;
    gl.bindBuffer(gl.UNIFORM_BUFFER,this.bones); gl.bufferSubData(gl.UNIFORM_BUFFER,0,this.boneData);
    gl.bindBuffer(gl.UNIFORM_BUFFER,this.states); gl.bufferSubData(gl.UNIFORM_BUFFER,0,this.stateData);
  }

  setGeometryUniforms(pass, matrix) {
    const gl=this.gl;
    gl.useProgram(this.programs[pass]);
    const u = this.uniforms[pass];
    const isShadow = pass === 'shadow';
    // @perf-impact: uniforms persist per linked program. Bone/instance buffers still update each frame.
    if (this.geometryView?.[pass] === this.currentView) return;
    this.geometryView ??= {};
    this.geometryView[pass] = this.currentView;
    gl.uniform2f(u.uSize,this.width,this.height);
    gl.uniform2f(u.uCamera,...this.camera);
    gl.uniform1f(u.uZoom,this.zoom);
    if (isShadow) gl.uniformMatrix4fv(u.uLightMatrix,false,matrix);
    if (!isShadow) {
      gl.uniform1i(u.uAlbedoIsSrgb,this.assets.albedoIsSrgb === false ? 0 : 1);
      gl.uniform1i(u.uHasPlinthMaterials,this.assets.plinthImages?.obsidian ? 1 : 0);
      gl.uniform1i(u.uZoneDebug,this.channel === 'material_zone' ? 1 : 0);
      gl.uniform1i(u.uClay,this.channel === 'clay_untextured' ? 1 : 0);
    }
  }

  // @perf-impact: reuse an unchanged shadow matrix and submit the same one-pass geometry and 8-light resolve.
  render(dt = 0) {
    const gl=this.gl;
    const started = performance.now();
    this.updateTables(dt);
    const direction = KEY_LIGHTS[clamp(this.light,0,2)];
    const cameraX=this.camera[0], cameraY=this.camera[1];
    const span = Math.max(this.width, this.height) / this.zoom * 1.8;
    let shadowView = this.shadowView;
    if (!shadowView || shadowView.direction !== direction || shadowView.span !== span || shadowView.x !== cameraX || shadowView.y !== cameraY) {
      shadowView = this.shadowView = { direction, span, x: cameraX, y: cameraY, matrix: lightMatrix(this.camera, span, direction) };
    }
    const matrix = shadowView.matrix;
    const view = this.currentView;
    if (!view || view.matrix !== matrix || view.width !== this.width || view.height !== this.height ||
        view.zoom !== this.zoom || view.channel !== this.channel || view.backend !== this.backend ||
        view.srgb !== this.assets.albedoIsSrgb || view.plinth !== this.assets.plinthImages?.obsidian) {
      this.currentView = {matrix, width:this.width, height:this.height, zoom:this.zoom,
        channel:this.channel, backend:this.backend, srgb:this.assets.albedoIsSrgb, plinth:this.assets.plinthImages?.obsidian};
    }
    if (this.boundAtlas !== this.activeAtlas) {
      for (const [index, texture] of this.activeAtlas.entries()) {
        gl.activeTexture(gl.TEXTURE0 + MATERIAL_UNIT + index);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      }
      this.boundAtlas = this.activeAtlas;
    }
    // The return value is a live view. Readers copy scalar samples before the next frame.
    const stats=this.stats;
    stats.drawCalls=stats.shadowCalls=stats.geometryCalls=stats.lightCalls=0;
    stats.overlayCalls=stats.overlayInstances=stats.cpuMs=0;
    gl.bindVertexArray(this.vao);
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.shadow.fbo); gl.viewport(0,0,512,512);
    gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    this.setGeometryUniforms('shadow',matrix);
    if (this.indexCount) { gl.drawElements(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_INT,0); this.stats.shadowCalls++; }
    if (this.backend === 'mrt4' && !this.g4) this.g4 = framebuffer(gl, this.width, this.height, 4);
    const target = this.backend === 'mrt4' ? this.g4 : this.g3;
    gl.bindFramebuffer(gl.FRAMEBUFFER,target.fbo); gl.viewport(0,0,this.width,this.height);
    gl.clearColor(0,0,0,0); gl.clearDepth(1); gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    this.setGeometryUniforms(this.backend,matrix);
    if (this.indexCount) { gl.drawElements(gl.TRIANGLES,this.indexCount,gl.UNSIGNED_INT,0); this.stats.geometryCalls++; }
    gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,this.width,this.height); gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.programs.light);
    if (this.resolveTarget !== target) {
      const maps = [target.colors[0],target.colors[1],target.colors[2],target.colors[3] || target.colors[2],target.depth,this.shadow.depth];
      for (const [index, texture] of maps.entries()) {
        gl.activeTexture(gl.TEXTURE0 + RESOLVE_UNIT + index);
        gl.bindTexture(gl.TEXTURE_2D, texture);
      }
      this.resolveTarget = target;
    }
    gl.activeTexture(gl.TEXTURE0);
    const u = this.uniforms.light;
    if (view !== this.currentView) {
      gl.uniform1i(u.uReference,this.backend === 'mrt4' ? 1 : 0);
      gl.uniform1i(u.uDebug,Math.max(0,DEBUG_CHANNELS.indexOf(this.channel)));
      gl.uniform2f(u.uSize,this.width,this.height); gl.uniform2f(u.uCamera,cameraX,cameraY);
      gl.uniform1f(u.uZoom,this.zoom); gl.uniformMatrix4fv(u.uLightMatrix,false,matrix);
      gl.uniform3fv(u.uLightDirection,direction);
    }
    const positions = this.pointPositions, colors = this.pointColors;
    const count = Math.min(8,this.marbles.length);
    for (let i=0;i<count;i++) {
      const ball = this.marbles[Math.floor(i*this.marbles.length/count)];
      positions[i*4] = ball.x;
      positions[i*4+1] = ball.y;
      positions[i*4+2] = ball.z || 8;
      positions[i*4+3] = 55;
    }
    gl.uniform1i(u.uPointCount,count); gl.uniform4fv(u['uPointPosition[0]'],positions); gl.uniform4fv(u['uPointColor[0]'],colors);
    gl.drawArrays(gl.TRIANGLES,0,3); this.stats.lightCalls++;
    if (this.channel === 'final') this.drawOverlays();
    this.stats.drawCalls = this.stats.shadowCalls + this.stats.geometryCalls + this.stats.lightCalls + this.stats.overlayCalls;
    this.stats.cpuMs = performance.now() - started;
    return this.stats;
  }

  // @perf-impact: beveled rails, glass and glyphs share the existing instanced marble pass.
  drawOverlays() {
    const gl = this.gl, rects = this.overlayRects, styles = this.overlayStyles;
    const cameraX=this.camera[0], cameraY=this.camera[1];
    const zoom = this.zoom;
    const halfWidth = this.width / 2, halfHeight = this.height / 2;
    const railScale = zoom >= 2.4 ? 2 : 1;
    const w = Math.round(clamp(39*zoom,28,112)/railScale)*railScale, h = 14*railScale;
    let slot = 0;
    for (let i=0;i<this.scene.length;i++) {
      const unit=this.scene[i];
      if (unit.showHp === false) continue;
      const rail = this.cellSize * ((unit.footprintRows ?? 1) * .5 - .132);
      const x = Math.round((unit.x-cameraX)*zoom+halfWidth), y = Math.round((unit.y+rail-cameraY)*zoom+halfHeight);
      const compact = unit.compactBar;
      const width = compact ? Math.round(w*.78) : w;
      rects[slot] = x - width/2;
      rects[slot+1] = y - h/2;
      rects[slot+2] = width;
      rects[slot+3] = h;
      const hp = clamp(unit.hp ?? 1,0,1);
      styles[slot] = hp;
      styles[slot+1] = 0;
      styles[slot+2] = Math.round(hp*100);
      styles[slot+3] = compact ? 1 : 0;
      slot += 4;
    }
    for (let i=0;i<this.marbles.length;i++) {
      const ball=this.marbles[i];
      const z = ball.z || 8, size = clamp((ball.size || 5)*zoom,3,12);
      const x = (ball.x - cameraX)*zoom + halfWidth, y = (ball.y - 0.55*z - cameraY)*zoom + halfHeight;
      rects[slot] = x - size/2;
      rects[slot+1] = y - size/2;
      rects[slot+2] = size;
      rects[slot+3] = size;
      styles[slot] = 1;
      styles[slot+1] = 1;
      styles[slot+2] = 0;
      styles[slot+3] = 0.5-(ball.y*0.55+z)/2000;
      slot += 4;
    }
    const count = slot / 4;
    if (!count) return;
    gl.useProgram(this.programs.overlay);
    const u = this.uniforms.overlay;
    gl.uniform4fv(u['uRects[0]'],rects);
    gl.uniform4fv(u['uStyles[0]'],styles);
    gl.uniform2f(u.uSize,this.width,this.height);
    gl.drawArraysInstanced(gl.TRIANGLES,0,6,count); this.stats.overlayCalls++;
    this.stats.overlayInstances = count;
  }

  dispose() {
    this.disposed = true;
    this.appearanceRequest++;
    const gl=this.gl;
    for (const program of Object.values(this.programs)) gl.deleteProgram(program);
    for (const target of [this.g3,this.g4,this.shadow]) destroyFramebuffer(gl,target);
    this.atlas.forEach(texture=>gl.deleteTexture(texture));
    this.alternateTextures?.forEach(texture=>gl.deleteTexture(texture));
    this.plinthAtlas.forEach(texture=>gl.deleteTexture(texture));
    gl.deleteBuffer(this.bones); gl.deleteBuffer(this.states); gl.deleteBuffer(this.vbo); gl.deleteBuffer(this.ebo); gl.deleteVertexArray(this.vao);
  }
}
