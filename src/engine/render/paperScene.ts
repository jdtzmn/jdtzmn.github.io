import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  Color,
  DirectionalLight,
  FrontSide,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  Mesh,
  MeshStandardMaterial,
  NeutralToneMapping,
  OrthographicCamera,
  PCFShadowMap,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import type { FoldParams } from '../geometry/fold';
import { createFoldedSheet, foldSheet, type Sheet } from '../geometry/sheet';
import { createPaperFace, createPaperRelief } from './paperTexture';
import {
  DEFAULT_LOOK,
  HIGH_QUALITY,
  type CameraView,
  type Debug,
  type Look,
  type Quality,
} from './settings';

type PaperUniforms = {
  translucency: { value: number };
  showThrough: { value: number };
};

/**
 * Adds what a stock material lacks for thin paper: crease occlusion on the concave
 * side, light transmitted through the sheet when it is lit from behind, and faint
 * show-through of the ink printed on the other side.
 */
function paperShader(
  material: MeshStandardMaterial,
  otherSide: Texture,
  uniforms: PaperUniforms,
  occlusion: boolean,
): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms, {
      otherSide: { value: otherSide },
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute float occlusion;
varying float vOcclusion;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vOcclusion = ${occlusion ? 'occlusion' : '1.0'};`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying float vOcclusion;
uniform sampler2D otherSide;
uniform float translucency;
uniform float showThrough;`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float ink = 1.0 - dot(texture2D(otherSide, vMapUv).rgb, vec3(0.333));
diffuseColor.rgb *= 1.0 - showThrough * smoothstep(0.55, 0.85, ink);
diffuseColor.rgb *= vOcclusion;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
#if NUM_DIR_LIGHTS > 0
float behind = saturate(-dot(normal, directionalLights[0].direction));
reflectedLight.indirectDiffuse += directionalLights[0].color * behind * translucency * diffuseColor.rgb * vec3(1.0, 0.98, 0.95);
#endif`,
      );
  };
}

export function createPaperScene(
  canvas: HTMLCanvasElement,
  sheet: Sheet,
  quality: Quality = HIGH_QUALITY,
) {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: quality.antialias,
    powerPreference: 'high-performance',
  });
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  // PCF rather than VSM: VSM bands across the curved bend (light bleeding between depth layers).
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  scene.background = new Color('#e9e9eb');

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 30);
  const view: CameraView = {
    pitch: 0.42,
    yaw: 0,
    targetY: 0,
    halfHeight: 1.3,
  };
  let aspect = 1;

  // Lights are fixed in world space so the paper's shading changes only because it moves.
  const key = new DirectionalLight('#fff4e2', DEFAULT_LOOK.keyIntensity);
  key.castShadow = true;
  key.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
  key.shadow.camera.left = -2.2;
  key.shadow.camera.right = 2.2;
  key.shadow.camera.top = 2.2;
  key.shadow.camera.bottom = -2.2;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 11;
  // Normal offset keeps the curved bend from shadowing itself (acne shows up as arcs).
  key.shadow.normalBias = 0.02;
  key.shadow.bias = -0.0002;
  scene.add(key);

  function placeKey(azimuth: number, elevation: number): void {
    const distance = 6;
    key.position.set(
      distance * Math.cos(elevation) * Math.cos(azimuth),
      distance * Math.cos(elevation) * Math.sin(azimuth),
      distance * Math.sin(elevation),
    );
  }

  const fill = new HemisphereLight('#fffaf0', '#c9b89c', 1);
  scene.add(fill);

  const desk = new Mesh(
    new PlaneGeometry(14, 14),
    new MeshStandardMaterial({ color: '#e9e9eb', roughness: 1 }),
  );
  desk.position.z = -0.003;
  desk.receiveShadow = true;
  scene.add(desk);

  const geometry = new BufferGeometry();
  const folded = createFoldedSheet(sheet);
  const positionAttribute = new BufferAttribute(folded.positions, 3);
  const normalAttribute = new BufferAttribute(folded.normals, 3);
  const occlusionAttribute = new BufferAttribute(folded.ao, 1);
  geometry.setAttribute('position', positionAttribute);
  geometry.setAttribute('normal', normalAttribute);
  geometry.setAttribute('occlusion', occlusionAttribute);
  geometry.setAttribute('uv', new BufferAttribute(sheet.uv, 2));
  geometry.setIndex(new BufferAttribute(sheet.index, 1));

  const relief = createPaperRelief(512, 7);
  const frontMap = createPaperFace(
    quality.textureSize,
    11,
    {
      heading: 'Jacob',
      body: [
        'PLACEHOLDER introduction.',
        'Replace with real copy and a one-sentence philosophy.',
      ],
      headingY: 0.17,
    },
    true,
  );
  // Seen from behind after the fold the sheet is flipped in y, so v = 0 is the top and the canvas is not flipped.
  const backMap = createPaperFace(
    quality.textureSize,
    23,
    {
      heading: 'Projects',
      body: [
        'PLACEHOLDER chapter.',
        'Printed on the back so it is revealed by the fold.',
      ],
      headingY: 0.17,
    },
    false,
  );

  const uniforms: PaperUniforms = {
    translucency: { value: DEFAULT_LOOK.translucency },
    showThrough: { value: DEFAULT_LOOK.showThrough },
  };

  const materialFor = (
    map: Texture,
    side: typeof FrontSide | typeof BackSide,
  ) =>
    new MeshStandardMaterial({
      map,
      bumpMap: relief,
      bumpScale: DEFAULT_LOOK.bump,
      roughness: DEFAULT_LOOK.roughness,
      metalness: 0,
      side,
    });

  const frontMaterial = materialFor(frontMap, FrontSide);
  const backMaterial = materialFor(backMap, BackSide);
  paperShader(frontMaterial, backMap, uniforms, true);
  paperShader(backMaterial, frontMap, uniforms, false);

  // Only one face casts, using three's default back-face shadow pass, so the sheet never
  // shadows itself at the surface it is drawn on.
  const front = new Mesh(geometry, frontMaterial);
  front.castShadow = true;
  front.receiveShadow = true;
  front.frustumCulled = false;
  const back = new Mesh(geometry, backMaterial);
  back.receiveShadow = true;
  back.frustumCulled = false;
  scene.add(front, back);

  const creaseGeometry = new BufferGeometry().setFromPoints(
    Array.from(
      sheet.creaseRow,
      (vertex) => new Vector3(sheet.rest[vertex * 2] ?? 0, 0, 0.003),
    ),
  );
  const crease = new Line(
    creaseGeometry,
    new LineBasicMaterial({ color: '#d1380f' }),
  );
  crease.visible = false;
  scene.add(crease);

  function placeCamera(): void {
    const distance = 12;
    camera.position.set(
      distance * Math.sin(view.pitch) * Math.sin(view.yaw),
      view.targetY - distance * Math.sin(view.pitch) * Math.cos(view.yaw),
      distance * Math.cos(view.pitch),
    );
    camera.up.set(0, 1, 0);
    camera.lookAt(0, view.targetY, 0);
    camera.top = view.halfHeight;
    camera.bottom = -view.halfHeight;
    camera.right = view.halfHeight * aspect;
    camera.left = -view.halfHeight * aspect;
    camera.updateProjectionMatrix();
  }

  const materials = [frontMaterial, backMaterial];

  return {
    vertexCount: sheet.vertexCount,

    setFold(params: FoldParams): void {
      foldSheet(sheet, params, folded);
      positionAttribute.needsUpdate = true;
      normalAttribute.needsUpdate = true;
      occlusionAttribute.needsUpdate = true;
    },

    setCamera(next: CameraView): void {
      Object.assign(view, next);
      placeCamera();
    },

    setLook(look: Look): void {
      placeKey(look.lightAzimuth, look.lightElevation);
      key.intensity = look.keyIntensity;
      key.shadow.radius = look.shadowSoftness;
      key.shadow.intensity = look.shadowStrength;
      fill.intensity = look.fillIntensity;
      uniforms.translucency.value = look.translucency;
      uniforms.showThrough.value = look.showThrough;
      for (const material of materials) {
        material.bumpScale = look.bump;
        material.roughness = look.roughness;
      }
    },

    /** Shadows on or off; switching recompiles the materials, so do not call it per frame. */
    setShadows(enabled: boolean): void {
      if (renderer.shadowMap.enabled === enabled) return;
      renderer.shadowMap.enabled = enabled;
      key.castShadow = enabled;
      for (const material of [...materials, desk.material])
        material.needsUpdate = true;
    },

    setDebug(debug: Debug): void {
      for (const material of materials) material.wireframe = debug.wireframe;
      crease.visible = debug.creaseLine;
      front.visible = debug.view !== 'back';
      back.visible = debug.view !== 'front';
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
      renderer.render(scene, camera);
    },

    dispose(): void {
      geometry.dispose();
      creaseGeometry.dispose();
      for (const material of materials) material.dispose();
      for (const map of [relief, frontMap, backMap]) map.dispose();
      renderer.dispose();
    },
  };
}

export type PaperScene = ReturnType<typeof createPaperScene>;
