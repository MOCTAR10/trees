import { Linking } from "react-native";

/** Our own EarthRanger (wildlife, satellite alerts): a separate site, with its own accounts. */
export const EARTHRANGER_URL = "https://earthranger.greenleaves.ga";

/** Teal of its emblem. */
export const EARTHRANGER_TEAL = "#008586";

/** The same teal for text, readable (WCAG AA) on the cards of each theme. */
export const EARTHRANGER_INK = { light: "#007778", dark: "#4DBEBE" };

/** A new tab in the browser, the browser itself on the phone. */
export const openEarthRanger = () => void Linking.openURL(EARTHRANGER_URL).catch(() => undefined);
