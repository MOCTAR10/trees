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

export type Camera = {
  center: [number, number];
  zoom: number;
  pitch: number;
  bearing: number;
  padding: { left: number; right: number; top: number; bottom: number };
};

export type MapViewHandle = {
  /** `beside`: a card covers the left of the map (its bottom on a phone); the place is centred beside it. */
  animateToRegion: (region: Region, duration?: number, beside?: boolean) => void;
  fitToCoordinates: (coords: LatLng[], opts?: { edgePadding?: { top?: number; right?: number; bottom?: number; left?: number } }) => void;
  /** Brings a place into the free part of the map without zooming; nothing moves when it is already there. */
  reveal?: (spot: LatLng, beside?: boolean) => void;
  /** The view as it stands, to come back to it. */
  camera?: () => Camera | null;
  backTo?: (camera: Camera) => void;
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
  /** Short text written in the mark, such as the number of a tree. */
  tag?: string;
  selected?: boolean;
  /** A place on a stem, above the trees standing at the same spot. */
  raised?: boolean;
  /** The gathered places hold an open project: a small gold mark on their circle. */
  holds?: boolean;
  children?: React.ReactNode;
  [key: string]: unknown;
};

export type PathProps = {
  strokeColor?: string;
  fillColor?: string;
  strokeWidth?: number;
  lineDashPattern?: number[];
  /** Shown under the pointer. */
  title?: string;
  description?: string;
  onPress?: (e: PressEvent) => void;
  zIndex?: number;
  [key: string]: unknown;
};
