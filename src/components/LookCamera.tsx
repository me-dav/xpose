import {
  FilterMode,
  MipmapMode,
  Skia,
  TileMode,
  type SkImage,
  type SkRuntimeEffect,
} from '@shopify/react-native-skia';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import {
  Camera,
  type CameraController,
  type CameraDevice,
  type CameraOutput,
  type CameraRef,
  type FocusOptions,
  type Frame,
  type Point,
} from 'react-native-vision-camera';
import { SkiaCamera, type SkiaCameraRef, type SkiaOnFrameState } from 'react-native-vision-camera-skia';

import { lutImageAsync, type LutRef } from '../../modules/photo-look';

/** What CameraScreen needs from either camera view (focus + white balance). */
export interface CameraHandle {
  focusTo(viewPoint: Point, options?: FocusOptions): Promise<void>;
  resetFocus(): Promise<void>;
  controller: CameraController | undefined;
}

// Trilinear 3D LUT lookup. The LUT arrives as a strip image: blue picks one of `size` tiles
// along x, red is x inside the tile and green is y. Two bilinear taps (neighbouring blue
// tiles) mixed by the blue fraction give the trilinear result.
const LUT_SHADER = `
uniform shader src;
uniform shader lut;
uniform float intensity;
uniform float size;

half4 main(float2 xy) {
  half4 color = src.eval(xy);
  float3 c = clamp(float3(color.rgb), 0.0, 1.0) * (size - 1.0);
  float b0 = floor(c.b);
  float b1 = min(b0 + 1.0, size - 1.0);
  float fb = c.b - b0;
  float2 p0 = float2(b0 * size + c.r + 0.5, c.g + 0.5);
  float2 p1 = float2(b1 * size + c.r + 0.5, c.g + 0.5);
  half3 graded = mix(lut.eval(p0).rgb, lut.eval(p1).rgb, half(fb));
  return half4(mix(color.rgb, graded, half(intensity)), color.a);
}
`;

let cachedEffect: SkRuntimeEffect | null | undefined;
function lutEffect(): SkRuntimeEffect | null {
  if (cachedEffect === undefined) {
    cachedEffect = Skia.RuntimeEffect.Make(LUT_SHADER);
    if (!cachedEffect) console.warn('[Xpose] LUT shader failed to compile');
  }
  return cachedEffect;
}

interface LutTexture {
  lut: LutRef;
  image: SkImage;
  size: number;
}

/** Loads the LUT strip as a Skia image; null while loading or when no look is set. */
function useLutTexture(lut: LutRef | null): LutTexture | null {
  const [texture, setTexture] = useState<LutTexture | null>(null);
  useEffect(() => {
    if (!lut) return;
    let cancelled = false;
    (async () => {
      const strip = await lutImageAsync(lut);
      const data = await Skia.Data.fromURI(strip.uri);
      const image = Skia.Image.MakeImageFromEncoded(data);
      if (!image) throw new Error('Could not decode the LUT strip');
      if (!cancelled) setTexture({ lut, image, size: strip.size });
    })().catch((e: unknown) => console.warn('[Xpose] live look unavailable', e));
    return () => {
      cancelled = true;
    };
  }, [lut]);
  return texture && texture.lut === lut ? texture : null;
}

interface Props {
  cameraRef: React.RefObject<CameraHandle | null>;
  style: StyleProp<ViewStyle>;
  device: CameraDevice;
  isActive: boolean;
  outputs: CameraOutput[];
  zoom: number;
  exposure: number;
  /** Look to preview live; null shows the plain (native) preview. */
  lut: LutRef | null;
  intensity: number;
}

/**
 * The viewfinder. Without a look it is VisionCamera's native preview; with one, frames go
 * through Skia so the LUT is visible live. Either way the photo output captures untouched
 * sensor pixels: the look is applied to the saved file afterwards, with the same LUT.
 */
export function LookCamera({ cameraRef, lut, intensity, ...props }: Props) {
  const texture = useLutTexture(lut);
  const effect = useMemo(() => (lut ? lutEffect() : null), [lut]);

  const setHandle = useCallback(
    (handle: CameraRef | SkiaCameraRef | null) => {
      cameraRef.current = handle;
    },
    [cameraRef],
  );

  if (lut && texture && effect) {
    return (
      <SkiaLookCamera
        {...props}
        setHandle={setHandle}
        effect={effect}
        lutImage={texture.image}
        lutSize={texture.size}
        intensity={intensity}
      />
    );
  }

  return (
    <Camera
      ref={setHandle}
      style={props.style}
      isActive={props.isActive}
      device={props.device}
      outputs={props.outputs}
      resizeMode="cover"
      zoom={props.zoom}
      exposure={props.exposure}
      enableNativeTapToFocusGesture={false}
      enableNativeZoomGesture={false}
    />
  );
}

interface SkiaLookCameraProps extends Omit<Props, 'cameraRef' | 'lut' | 'intensity'> {
  setHandle: (handle: SkiaCameraRef | null) => void;
  effect: SkRuntimeEffect;
  lutImage: SkImage;
  lutSize: number;
  intensity: number;
}

function SkiaLookCamera({
  setHandle,
  effect,
  lutImage,
  lutSize,
  intensity,
  style,
  device,
  isActive,
  outputs,
  zoom,
  exposure,
}: SkiaLookCameraProps) {
  const onFrame = useCallback(
    (frame: Frame, render: (onDraw: (state: SkiaOnFrameState) => void) => void) => {
      'worklet';
      render(({ frameTexture, canvas }) => {
        const width = frameTexture.width();
        const height = frameTexture.height();
        const source = frameTexture.makeShaderOptions(
          TileMode.Clamp,
          TileMode.Clamp,
          FilterMode.Linear,
          MipmapMode.None,
        );
        const table = lutImage.makeShaderOptions(
          TileMode.Clamp,
          TileMode.Clamp,
          FilterMode.Linear,
          MipmapMode.None,
        );
        const paint = Skia.Paint();
        paint.setShader(effect.makeShaderWithChildren([intensity, lutSize], [source, table]));
        canvas.drawRect(Skia.XYWHRect(0, 0, width, height), paint);
      });
      frame.dispose();
    },
    [effect, lutImage, lutSize, intensity],
  );

  return (
    <SkiaCamera
      ref={setHandle}
      style={style}
      isActive={isActive}
      device={device}
      outputs={outputs}
      orientationSource="device"
      zoom={zoom}
      exposure={exposure}
      onFrame={onFrame}
    />
  );
}
