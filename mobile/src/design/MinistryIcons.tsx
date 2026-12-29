import React from "react";
import { View } from "react-native";
import Svg, { Circle, Ellipse, Path, Polygon, Rect } from "react-native-svg";

import { EARTHRANGER_TEAL } from "../data/earthRanger";

import { Drawing, IconProps } from "./WoodIcons";

/** Accueil: the house of the forest, a leaf at its heart. */
export function HomeLeafIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M3.5 10.6 12 3.5l8.5 7.1V20a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1Z" />
      <Path d="M9.3 17c-.6-3.6 1.5-5.8 5.7-5.8.3 3.9-1.7 6.2-5.7 5.8Zm0 0 2.7-2.8" />
    </Drawing>
  );
}

/** À traiter: the stamp of the decision. */
export function StampIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M9.7 14c.5-1.9.2-3.3-.8-4.5a4 4 0 1 1 6.2 0c-1 1.2-1.3 2.6-.8 4.5" />
      <Rect x={4} y={14} width={16} height={3.8} rx={1.2} />
      <Path d="M6 21.3h12" />
    </Drawing>
  );
}

/** Carte: the outline of Gabon. */
export function GabonIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M10.3 2.5h6.2v2.8l3.2-.3.9 2.8-1.9 2.2 1.5 5.3-2.8 1.5-2.7-1.5-2 2.6-1.7 3.6L7.4 18.4 2.8 11.7l2.5-2.5-.6-2.5h5.6Z" />
      <Circle cx={12} cy={11} r={1.6} />
    </Drawing>
  );
}

/** Organisations: a company beside the forest it works. */
export function CompanyForestIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M3.5 21V5a1 1 0 0 1 1-1h6.5a1 1 0 0 1 1 1v16" />
      <Path d="M6.7 8.3h2.1M6.7 12.3h2.1M6.7 16.3h2.1" />
      <Circle cx={17.5} cy={11.5} r={3.3} />
      <Path d="M17.5 14.8V21M2 21h20" />
    </Drawing>
  );
}

/** Comptes: a forestry officer in a cap. */
export function OfficerIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M7.2 7.3C7.2 4.5 9.3 3 12 3s4.8 1.5 4.8 4.3Z" />
      <Path d="M8.6 7.3v1.2a3.4 3.4 0 0 0 6.8 0V7.3" />
      <Path d="M4 21c0-4.2 3.2-6.3 8-6.3s8 2.1 8 6.3Z" />
      <Path d="M14.3 18.2h2.5" />
    </Drawing>
  );
}

/** Titres: the deed of a forest. */
export function ForestTitleIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M14.5 2.5H6a1.5 1.5 0 0 0-1.5 1.5v16A1.5 1.5 0 0 0 6 21.5h12a1.5 1.5 0 0 0 1.5-1.5V7.5Z" />
      <Circle cx={12} cy={11} r={3} />
      <Path d="M12 14v4M9.5 18h5" />
    </Drawing>
  );
}

/** Documents légaux: the papers filed, checked. */
export function CheckedPapersIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M7.5 5.5V4A1.5 1.5 0 0 1 9 2.5h10A1.5 1.5 0 0 1 20.5 4v12a1.5 1.5 0 0 1-1.5 1.5h-1.5" />
      <Rect x={3.5} y={6.5} width={13} height={15} rx={1.5} />
      <Path d="m7 14.3 2.2 2.2 4-4.5" />
    </Drawing>
  );
}

/** Traçabilité du bois: a log and the marks painted on it. */
export function MarkedLogIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Ellipse cx={6} cy={12} rx={3.3} ry={5.3} />
      <Path d="M6 6.7h12.2c1.8 0 3.3 2.4 3.3 5.3s-1.5 5.3-3.3 5.3H6" />
      <Path d="M6 12h.01M13 10.3v3.4M16.5 10.3v3.4" />
    </Drawing>
  );
}

/** Suivi du SNTBG: the watchtower over the forest. */
export function WatchTowerIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M4.5 6.5 12 2.5l7.5 4Z" />
      <Path d="M6.8 6.5V12M17.2 6.5V12M5 12h14" />
      <Path d="M8 12 5.5 21.5M16 12l2.5 9.5M7.2 15.5l9.3 3.5M16.8 15.5 7.5 19" />
    </Drawing>
  );
}

/** Contrôles de terrain: the inspector's glass. */
export function FieldCheckIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Circle cx={10.5} cy={10.5} r={7.5} />
      <Path d="m16 16 5.3 5.3M7.3 10.7l2.3 2.3 4.1-4.6" />
    </Drawing>
  );
}

/** Anomalies: the warning sign. */
export function ForestAlertIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M10.6 3.8 2.7 17.5a1.6 1.6 0 0 0 1.4 2.5h15.8a1.6 1.6 0 0 0 1.4-2.5L13.4 3.8a1.6 1.6 0 0 0-2.8 0Z" />
      <Path d="M12 9v4.2M12 16.5h.01" />
    </Drawing>
  );
}

/** Fiscalité: what the forest pays. */
export function ForestCoinsIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Ellipse cx={8} cy={13.5} rx={5.5} ry={2.3} />
      <Path d="M2.5 13.5v5c0 1.3 2.5 2.3 5.5 2.3s5.5-1 5.5-2.3v-5M2.5 16c0 1.3 2.5 2.3 5.5 2.3s5.5-1 5.5-2.3" />
      <Circle cx={16.5} cy={7} r={4.8} />
      <Path d="M16.5 9.3V5.2M16.5 7.4l1.5-1.3" />
    </Drawing>
  );
}

/** Boussole documentaire: a compass whose needle is a leaf. */
export function LeafCompassIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Circle cx={12} cy={12} r={9.3} />
      <Path d="M16.3 7.7c.3 5-2.7 8.7-8.6 8.6-.3-5 2.7-8.7 8.6-8.6ZM7.7 16.3l4.8-4.8" />
    </Drawing>
  );
}

/** Espèces: a leaf and its veins. */
export function VeinedLeafIcon(props: IconProps) {
  return (
    <Drawing {...props}>
      <Path d="M12 2.5c4.3 3 6.5 6.3 6.5 9.6 0 3.4-2.6 5.6-6.5 5.6s-6.5-2.2-6.5-5.6c0-3.3 2.2-6.6 6.5-9.6Z" />
      <Path d="M12 7.5v14M12 11.5l2.8-2.2M12 14.8l-3-2.4" />
    </Drawing>
  );
}

/** Faune - EarthRanger: the emblem of EarthRanger, white on its own teal. */
export function EarthRangerMark({ size = 30 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.27, backgroundColor: EARTHRANGER_TEAL, alignItems: "center", justifyContent: "center" }}>
      <Svg width={size * 0.62} height={size * 0.62} viewBox="-8 3 100 102" fill="#FFFFFF">
        <Polygon points="42.2 3.9 6.1 9.8 7.7 30.5 76.6 30.5 78.3 9.8" />
        <Polygon points="68.4 36 7.7 36.1 7.7 61.8 68.4 61.8" />
        <Path d="M76.6,68.1V70c0,6.2-1.2,13.3-9.8,18.4L42.2,103.9,16.6,88.4C7.7,82.9,7.7,73.5,7.7,70V68.2Z" />
      </Svg>
    </View>
  );
}
