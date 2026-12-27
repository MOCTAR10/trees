/** Props of `react-native-maps` our browser maps understand. */
import type React from "react";

export type LatLng = { latitude: number; longitude: number };
export type Region = LatLng & { latitudeDelta: number; longitudeDelta: number };
export type PressEvent = { nativeEvent: { coordinate: LatLng } };
export type OnPress = ((e: PressEvent) => void) | undefined;

export type MapViewProps = {
  style?: unknown;
  initialRegion?: Region;
  region?: Region;
  mapType?: string;
  onPress?: (e: PressEvent) => void;
  onLongPress?: (e: PressEvent) => void;
  onRegionChangeComplete?: (r: Region) => void;
  testID?: string;
  children?: React.ReactNode;
};

export type MapViewHandle = {
  animateToRegion: (r: Region, duration?: number) => void;
  fitToCoordinates: (coords: LatLng[], opts?: { edgePadding?: { top?: number; right?: number; bottom?: number; left?: number } }) => void;
};

export type MarkerProps = {
  coordinate: LatLng;
  title?: string;
  description?: string;
  pinColor?: string;
  onPress?: (e: PressEvent) => void;
  zIndex?: number;
  /** Number of places gathered under one mark. */
  badge?: number;
  /** What the gathered places are made of: drawn as a ring of colours. */
  parts?: { color: string; n: number }[];
  /** A place on a stem, above the trees standing at the same spot. */
  raised?: boolean;
  children?: React.ReactNode;
  [key: string]: unknown;
};

export type PathProps = {
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
  onPress?: (e: PressEvent) => void;
  zIndex?: number;
  [key: string]: unknown;
};
