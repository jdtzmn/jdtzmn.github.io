export type CameraView = {
  /** Angle from straight-down in radians; 0 looks directly at the sheet. */
  pitch: number;
  yaw: number;
  /** World y the camera looks at. */
  targetY: number;
  /** Half of the visible height in world units. */
  halfHeight: number;
};

export type Look = {
  /** Direction the key light comes from around the z axis, in radians (0 = +x). */
  lightAzimuth: number;
  /** Key light height above the desk in radians; pi/2 is straight overhead. */
  lightElevation: number;
  keyIntensity: number;
  fillIntensity: number;
  /** How much of the key light passes through the sheet when it is lit from behind. */
  translucency: number;
  /** How strongly ink on the other side shows through. */
  showThrough: number;
  bump: number;
  roughness: number;
  /** Penumbra width; larger is a softer, larger light source. */
  shadowSoftness: number;
  /** 0 = no shadow, 1 = only the fill light reaches shadowed areas. */
  shadowStrength: number;
  /** Darkening of the hairline along the sheet's cut edges. */
  edge: number;
};

export type Debug = {
  wireframe: boolean;
  creaseLine: boolean;
  view: 'both' | 'front' | 'back';
};

export const DEFAULT_LOOK: Look = {
  // A large softbox almost overhead, slightly left: soft, short, neutral shadows.
  lightAzimuth: 1.85,
  lightElevation: 1.35,
  keyIntensity: 1.4,
  fillIntensity: 2.2,
  translucency: 0.3,
  showThrough: 0.02,
  bump: 0.12,
  roughness: 0.88,
  shadowSoftness: 6,
  shadowStrength: 0.45,
  edge: 0.06,
};

export const DEFAULT_DEBUG: Debug = {
  wireframe: false,
  creaseLine: false,
  view: 'both',
};

export type Quality = {
  /** Upper bound on device pixel ratio. */
  maxPixelRatio: number;
  /** MSAA; fixed when the WebGL context is created. */
  antialias: boolean;
  textureSize: number;
  shadowMapSize: number;
};

export const HIGH_QUALITY: Quality = {
  maxPixelRatio: 2,
  antialias: true,
  textureSize: 2048,
  shadowMapSize: 2048,
};

// Phones are typically 3x; rendering below native density is upscaled by the browser and looks soft.
export const MOBILE_QUALITY: Quality = {
  maxPixelRatio: 3,
  antialias: true,
  textureSize: 2048,
  shadowMapSize: 1024,
};
