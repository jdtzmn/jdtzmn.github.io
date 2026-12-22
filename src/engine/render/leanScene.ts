import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  LinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  UnsignedByteType,
  Vector3,
  Vector4,
  WebGLRenderer,
  type CanvasTexture,
} from 'three';
import type { Bend } from '../geometry/bend';
import type { Sheet } from '../geometry/sheet';
import {
  bendCrossSection,
  computeShadowProfile,
  createShadowProfile,
} from '../geometry/shadowProfile';
import type { Placement, Rect, StackFrame } from '../geometry/stack';
import { createPaperRelief } from './paperTexture';
import {
  DEFAULT_LOOK,
  HIGH_QUALITY,
  type Debug,
  type Look,
  type Quality,
} from './settings';

/** Occluder heights are stored in 8 bits over [0, HEIGHT_RANGE]. */
const HEIGHT_RANGE = 2;
const PROFILE_SIZE = 512;

/** Top-down view of the desk; `halfHeight` is half the visible desk height. */
export type DeskView = {
  centerX: number;
  centerY: number;
  halfHeight: number;
  /** Vertical field of view in radians; small values approach a flat, orthographic look. */
  fov: number;
};

/** The fold casting shadows, in its own frame, and where that frame sits in the stack frame. */
export type ShadowSource = {
  bend: Bend;
  /** Extent of the folding stack across the crease, in the source frame. */
  x0: number;
  x1: number;
  placement: Placement;
};

// Light on the desk plane and on paper lying flat. The fold is the same for every x,
// so the shadow is a 1D profile across the crease plus the sheet's side edges. The
// source frame can be turned relative to the stack (the previous fold's springback).
const planeShadowChunk = /* glsl */ `
uniform sampler2D uProfile;
uniform vec2 uProfileRange;
uniform vec3 uShadowLight;
uniform vec4 uShadowFrame;
uniform vec2 uShadowSides;
uniform float uLightRadius;
uniform float uKeyShare;
uniform float uShadowStrength;

float planeShadow(vec2 p) {
  vec2 d = p - uShadowFrame.zw;
  vec2 q = vec2(uShadowFrame.x * d.x + uShadowFrame.y * d.y, -uShadowFrame.y * d.x + uShadowFrame.x * d.y);
  vec4 profile = texture2D(uProfile, vec2((q.y - uProfileRange.x) / (uProfileRange.y - uProfileRange.x), 0.5));
  float height = profile.b * ${HEIGHT_RANGE.toFixed(1)};
  float halfWidth = 0.5 * (uShadowSides.y - uShadowSides.x);
  float centre = 0.5 * (uShadowSides.y + uShadowSides.x);
  // Shadow of the sheet's side edges: shifted by the light and softened by height.
  float shift = -height * uShadowLight.x / uShadowLight.z;
  float softness = 0.004 + height * uLightRadius / uShadowLight.z;
  float keyX = smoothstep(-softness, softness, halfWidth - abs(q.x - centre - shift));
  // Sky occlusion spills past the sides by about the occluder's height.
  float skySpread = min(0.35, 0.01 + height);
  float skyX = smoothstep(-skySpread, skySpread, halfWidth - abs(q.x - centre));
  float blocked = uKeyShare * profile.r * keyX + (1.0 - uKeyShare) * profile.g * skyX;
  return uShadowStrength * blocked;
}
`;

const paperVertex = /* glsl */ `
attribute vec3 aPlane;
attribute float aCrease;
varying vec2 vUv;
varying vec3 vPlane;
varying float vCrease;
varying vec3 vNormal;
varying vec3 vPosition;

void main() {
  vUv = uv;
  vPlane = aPlane;
  vCrease = aCrease;
  vNormal = normal;
  vPosition = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const paperFragment = /* glsl */ `
${planeShadowChunk}
uniform sampler2D uFront;
uniform sampler2D uBack;
uniform sampler2D uRelief;
uniform vec2 uReliefRepeat;
uniform float uBump;
uniform vec3 uLight;
uniform vec3 uCamera;
uniform float uKey;
uniform float uFill;
uniform float uExposure;
uniform float uTranslucency;
uniform float uShowThrough;
uniform float uGloss;
uniform float uShininess;
uniform float uEdge;
uniform int uFaces;

varying vec2 vUv;
varying vec3 vPlane;
varying float vCrease;
varying vec3 vNormal;
varying vec3 vPosition;

// Fine tooth from a tiled height map, as three.js bump mapping does it: no tangents needed.
vec3 tooth(vec3 normal, float faceDirection) {
  vec2 uv = vUv * uReliefRepeat;
  vec2 dSTdx = dFdx(uv);
  vec2 dSTdy = dFdy(uv);
  float h = texture2D(uRelief, uv).r;
  vec2 dH = uBump * vec2(texture2D(uRelief, uv + dSTdx).r - h, texture2D(uRelief, uv + dSTdy).r - h);
  vec3 sigmaX = dFdx(vPosition);
  vec3 sigmaY = dFdy(vPosition);
  vec3 r1 = cross(sigmaY, normal);
  vec3 r2 = cross(normal, sigmaX);
  float det = dot(sigmaX, r1) * faceDirection;
  vec3 gradient = sign(det) * (dH.x * r1 + dH.y * r2);
  return normalize(abs(det) * normal - gradient);
}

void main() {
  bool front = gl_FrontFacing;
  if ((uFaces == 1 && !front) || (uFaces == 2 && front)) discard;

  vec3 albedo = (front ? texture2D(uFront, vUv) : texture2D(uBack, vUv)).rgb;
  // Ink printed on the other side shows through faintly.
  vec3 other = (front ? texture2D(uBack, vUv) : texture2D(uFront, vUv)).rgb;
  float ink = 1.0 - dot(other, vec3(0.3333));
  albedo *= 1.0 - uShowThrough * smoothstep(0.55, 0.85, ink);

  float faceDirection = front ? 1.0 : -1.0;
  vec3 normal = normalize(vNormal) * faceDirection;
  normal = tooth(normal, faceDirection);

  float facing = dot(normal, uLight);
  float key = max(facing, 0.0) + uTranslucency * max(-facing, 0.0);
  // Fill from the room above plus bounce from the pale desk below.
  float sky = 0.5 + 0.5 * normal.z + 0.8 * (0.5 - 0.5 * normal.z);
  // The concave side of the live crease sees less of the room.
  sky *= 1.0 - (front ? max(vCrease, 0.0) : max(-vCrease, 0.0));

  vec3 light = vec3(uKey * key + uFill * sky);
  // Light passing through the paper is barely tinted by it.
  if (facing < 0.0) light *= mix(vec3(1.0), vec3(1.0, 0.98, 0.95), uTranslucency);
  vec3 color = albedo * light * uExposure;

  // Broad, faint sheen of uncoated stock.
  vec3 view = normalize(uCamera - vPosition);
  vec3 halfway = normalize(uLight + view);
  color += uGloss * pow(max(dot(normal, halfway), 0.0), uShininess) * uKey * uExposure * step(0.0, facing);

  // Paper lying flat receives the lifted flap's shadow.
  color *= 1.0 - (1.0 - vPlane.z) * planeShadow(vPlane.xy);

  // The cut edge catches a little less light than the face: a hairline that keeps
  // white-on-white layers readable.
  vec2 pixels = min(vUv, 1.0 - vUv) / max(fwidth(vUv), vec2(1e-6));
  color *= 1.0 - uEdge * (1.0 - smoothstep(0.0, 1.5, min(pixels.x, pixels.y)));

  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
`;

const catcherVertex = /* glsl */ `
varying vec2 vDesk;
void main() {
  vDesk = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

// Draws only darkness, as premultiplied alpha over the CSS desk behind the canvas.
const catcherFragment = /* glsl */ `
${planeShadowChunk}
uniform float uContact;
uniform vec4 uBounds;
uniform float uLiftFrom;
uniform float uLifted;
uniform vec3 uShadowColor;
varying vec2 vDesk;

void main() {
  float shadow = planeShadow(vDesk);
  // Thin contact shadow where the paper meets the desk, and a broader one because
  // real paper never lies perfectly flat. Below the live crease the outline is
  // lifting away, so its contact fades.
  vec2 outside = max(max(uBounds.xy - vDesk, vDesk - uBounds.zw), vec2(0.0));
  float resting = length(vec2(outside.x, max(uLiftFrom - vDesk.y, outside.y)));
  float distance = mix(length(outside), resting, uLifted);
  float contact = uContact * (0.55 * exp(-distance / 0.006) + 0.3 * exp(-distance / 0.05));
  float alpha = clamp(1.0 - (1.0 - shadow) * (1.0 - contact), 0.0, 1.0);
  gl_FragColor = vec4(uShadowColor * alpha, alpha);
}
`;

function dynamic(array: Float32Array, size: number): BufferAttribute {
  const attribute = new BufferAttribute(array, size);
  attribute.setUsage(DynamicDrawUsage);
  return attribute;
}

export function createLeanScene(
  canvas: HTMLCanvasElement,
  quality: Quality = HIGH_QUALITY,
) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: quality.antialias,
    alpha: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const camera = new PerspectiveCamera(18, 1, 0.05, 40);
  // Everything that folds lives in the stack frame, placed on the desk by this group.
  const stackGroup = new Group();
  scene.add(stackGroup);

  const profile = createShadowProfile(PROFILE_SIZE, -3, 3);
  const profileData = new Uint8Array(PROFILE_SIZE * 4);
  const profileTexture = new DataTexture(
    profileData,
    PROFILE_SIZE,
    1,
    RGBAFormat,
    UnsignedByteType,
  );
  profileTexture.magFilter = LinearFilter;
  profileTexture.minFilter = LinearFilter;

  // The key light is fixed on the desk; shading happens in the stack frame.
  const deskLight = new Vector3(0, 0, 1);
  const stackLight = new Vector3(0, 0, 1);
  const shadowLight = new Vector3(0, 0, 1);
  const cameraInStack = new Vector3();

  const shared = {
    uProfile: { value: profileTexture },
    uProfileRange: { value: [profile.yMin, profile.yMax] },
    uShadowLight: { value: shadowLight },
    uShadowFrame: { value: new Vector4(1, 0, 0, 0) },
    uShadowSides: { value: [-1, 1] },
    uLightRadius: { value: 0.08 },
    uKeyShare: { value: 0.6 },
    uShadowStrength: { value: DEFAULT_LOOK.shadowStrength },
  };

  const relief = createPaperRelief(512, 7);
  const paperMaterial = new ShaderMaterial({
    vertexShader: paperVertex,
    fragmentShader: paperFragment,
    side: DoubleSide,
    uniforms: {
      ...shared,
      uFront: { value: null },
      uBack: { value: null },
      uRelief: { value: relief },
      uReliefRepeat: { value: [1, 1] },
      uBump: { value: 0 },
      uLight: { value: stackLight },
      uCamera: { value: cameraInStack },
      uKey: { value: 1 },
      uFill: { value: 1 },
      uExposure: { value: 1 },
      uTranslucency: { value: DEFAULT_LOOK.translucency },
      uShowThrough: { value: DEFAULT_LOOK.showThrough },
      uGloss: { value: 0.04 },
      uShininess: { value: 10 },
      uEdge: { value: 0.06 },
      uFaces: { value: 0 },
    },
  });

  const catcherMaterial = new ShaderMaterial({
    vertexShader: catcherVertex,
    fragmentShader: catcherFragment,
    // Transparent objects draw after opaque ones, so the catcher sits just below the
    // desk plane and relies on the depth test to stay hidden under the paper.
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    uniforms: {
      ...shared,
      uContact: { value: 0.35 },
      uBounds: { value: new Vector4(-1, -1, 1, 1) },
      uLiftFrom: { value: 0 },
      uLifted: { value: 0 },
      uShadowColor: { value: [0.09, 0.1, 0.12] },
    },
  });
  const catcherGeometry = new PlaneGeometry(12, 12);
  const catcher = new Mesh(catcherGeometry, catcherMaterial);
  catcher.position.z = -0.002;
  stackGroup.add(catcher);

  let paper: Mesh | null = null;
  let geometry: BufferGeometry | null = null;
  let faces: CanvasTexture[] = [];
  let source: ShadowSource | null = null;
  let profileKey = '';
  const view: DeskView = { centerX: 0, centerY: 0, halfHeight: 1, fov: 0.3 };
  let aspect = 1;

  function updateProfile(): void {
    const key =
      source === null
        ? 'none'
        : `${JSON.stringify(source)}|${shadowLight.toArray().join()}|${shared.uLightRadius.value}`;
    if (key === profileKey) return;
    profileKey = key;
    if (source === null) {
      profileData.fill(0);
    } else {
      computeShadowProfile(
        bendCrossSection(source.bend, (source.x1 - source.x0) / 2),
        {
          direction: [shadowLight.x, shadowLight.y, shadowLight.z],
          angularRadius: shared.uLightRadius.value,
        },
        profile,
      );
      for (let bin = 0; bin < PROFILE_SIZE; bin++) {
        profileData[bin * 4] = Math.round((profile.coverage[bin] ?? 0) * 255);
        profileData[bin * 4 + 1] = Math.round(
          Math.min(1, profile.occlusion[bin] ?? 0) * 255,
        );
        profileData[bin * 4 + 2] = Math.round(
          Math.min(1, (profile.height[bin] ?? 0) / HEIGHT_RANGE) * 255,
        );
        profileData[bin * 4 + 3] = 255;
      }
    }
    profileTexture.needsUpdate = true;
  }

  /** Light directions are fixed on the desk; re-express them as the stack turns. */
  function orientLights(): void {
    const turn = stackGroup.rotation.z;
    stackLight.copy(deskLight).applyAxisAngle(new Vector3(0, 0, 1), -turn);
    shadowLight
      .copy(stackLight)
      .applyAxisAngle(new Vector3(0, 0, 1), -(source?.placement.angle ?? 0));
    const local = camera.position.clone();
    stackGroup.worldToLocal(local);
    cameraInStack.copy(local);
  }

  function placeCamera(): void {
    camera.fov = (view.fov * 180) / Math.PI;
    camera.aspect = aspect;
    const distance = view.halfHeight / Math.tan(view.fov / 2);
    camera.position.set(view.centerX, view.centerY, distance);
    camera.up.set(0, 1, 0);
    camera.lookAt(view.centerX, view.centerY, 0);
    camera.near = distance * 0.2;
    camera.far = distance * 2;
    camera.updateProjectionMatrix();
  }

  return {
    /** Replaces the sheet and the faces printed on it. */
    setSheet(sheet: Sheet, front: CanvasTexture, back: CanvasTexture): void {
      if (paper !== null) stackGroup.remove(paper);
      geometry?.dispose();
      for (const texture of faces) texture.dispose();
      faces = [front, back];

      geometry = new BufferGeometry();
      const count = sheet.vertexCount;
      geometry.setAttribute(
        'position',
        dynamic(new Float32Array(count * 3), 3),
      );
      geometry.setAttribute('normal', dynamic(new Float32Array(count * 3), 3));
      geometry.setAttribute('aPlane', dynamic(new Float32Array(count * 3), 3));
      geometry.setAttribute('aCrease', dynamic(new Float32Array(count), 1));
      geometry.setAttribute('uv', new BufferAttribute(sheet.uv, 2));
      geometry.setIndex(new BufferAttribute(sheet.index, 1));
      paperMaterial.uniforms.uFront!.value = front;
      paperMaterial.uniforms.uBack!.value = back;
      // About three tiles across a phone-width sheet: each tooth is a fraction of a point.
      paperMaterial.uniforms.uReliefRepeat!.value = [
        sheet.width * 3,
        sheet.height * 3,
      ];
      paper = new Mesh(geometry, paperMaterial);
      paper.frustumCulled = false;
      stackGroup.add(paper);
    },

    /** Uploads one evaluation of the stack. */
    setStack(frame: StackFrame): void {
      if (geometry === null) return;
      const update = (name: string, values: Float32Array) => {
        const attribute = geometry!.getAttribute(name) as BufferAttribute;
        (attribute.array as Float32Array).set(values);
        attribute.needsUpdate = true;
      };
      update('position', frame.positions);
      update('normal', frame.normals);
      update('aPlane', frame.plane);
      update('aCrease', frame.crease);
    },

    /**
     * Outline of the stack in its frame and where the live fold lifts it, for the
     * contact shadow. `lifted` is 0 while everything rests on the desk.
     */
    setOutline(bounds: Rect, liftFrom: number, lifted: number): void {
      const uniforms = catcherMaterial.uniforms;
      (uniforms.uBounds!.value as Vector4).set(
        bounds.x0,
        bounds.y0,
        bounds.x1,
        bounds.y1,
      );
      uniforms.uLiftFrom!.value = liftFrom;
      uniforms.uLifted!.value = lifted;
    },

    setShadowSource(next: ShadowSource | null): void {
      source = next;
      const placement = next?.placement ?? { angle: 0, x: 0, y: 0 };
      (shared.uShadowFrame.value as Vector4).set(
        Math.cos(placement.angle),
        Math.sin(placement.angle),
        placement.x,
        placement.y,
      );
      shared.uShadowSides.value = next === null ? [-1, 1] : [next.x0, next.x1];
    },

    /** Where the stack frame sits on the desk. */
    setPlacement(placement: Placement): void {
      stackGroup.rotation.z = placement.angle;
      stackGroup.position.set(placement.x, placement.y, 0);
      stackGroup.updateMatrixWorld();
    },

    setView(next: DeskView): void {
      Object.assign(view, next);
      placeCamera();
    },

    /** Desk units per CSS pixel at the desk plane. */
    unitsPerPixel(cssHeight: number): number {
      return (2 * view.halfHeight) / cssHeight;
    },

    setLook(look: Look): void {
      const { lightAzimuth: azimuth, lightElevation: elevation } = look;
      deskLight.set(
        Math.cos(elevation) * Math.cos(azimuth),
        Math.cos(elevation) * Math.sin(azimuth),
        Math.sin(elevation),
      );
      // A flat, unshadowed sheet renders exactly its texture colours.
      const flat = look.keyIntensity * deskLight.z + look.fillIntensity;
      const uniforms = paperMaterial.uniforms;
      uniforms.uKey!.value = look.keyIntensity;
      uniforms.uFill!.value = look.fillIntensity;
      uniforms.uExposure!.value = flat > 0 ? 1 / flat : 1;
      uniforms.uTranslucency!.value = look.translucency;
      uniforms.uShowThrough!.value = look.showThrough;
      uniforms.uShininess!.value = 4 + (1 - look.roughness) * 60;
      uniforms.uGloss!.value = 0.02 + (1 - look.roughness) * 0.25;
      uniforms.uBump!.value = look.bump * 0.003;
      uniforms.uEdge!.value = look.edge;
      shared.uKeyShare.value =
        flat > 0 ? (look.keyIntensity * deskLight.z) / flat : 0;
      shared.uShadowStrength.value = look.shadowStrength;
      shared.uLightRadius.value = 0.02 + look.shadowSoftness * 0.03;
    },

    /** Shadows here are analytic and cheap; turning them off only zeroes their strength. */
    setShadows(enabled: boolean): void {
      catcher.visible = enabled;
      if (!enabled) shared.uShadowStrength.value = 0;
    },

    setDebug(debug: Debug): void {
      paperMaterial.wireframe = debug.wireframe;
      paperMaterial.uniforms.uFaces!.value =
        debug.view === 'front' ? 1 : debug.view === 'back' ? 2 : 0;
    },

    /** Returns the pixel ratio actually used for the drawing buffer. */
    resize(width: number, height: number, pixelRatio: number): number {
      const ratio = Math.min(pixelRatio, quality.maxPixelRatio);
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      aspect = width / height;
      placeCamera();
      return ratio;
    },

    render(): void {
      orientLights();
      updateProfile();
      renderer.render(scene, camera);
    },

    dispose(): void {
      geometry?.dispose();
      catcherGeometry.dispose();
      paperMaterial.dispose();
      catcherMaterial.dispose();
      for (const texture of [...faces, relief, profileTexture])
        texture.dispose();
      renderer.dispose();
    },
  };
}

export type LeanScene = ReturnType<typeof createLeanScene>;
