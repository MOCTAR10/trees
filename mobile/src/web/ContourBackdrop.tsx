import React from "react";
import { Image } from "react-native";

import { useTheme } from "../design/ThemeProvider";

const LINES = {
  light: require("../../assets/login-contours-light.webp"),
  dark: require("../../assets/login-contours-dark.webp"),
};

/** Contour lines behind the page: drawn in the browser (ContourBackdrop.web.tsx), a still image of them on the sign-in page of the phone app. */
export default function ContourBackdrop({ fine = false }: { fine?: boolean; edges?: boolean }) {
  const theme = useTheme();
  if (!fine) return null;
  return (
    <Image
      source={theme.scheme === "dark" ? LINES.dark : LINES.light}
      style={{ position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }}
      resizeMode="cover"
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
