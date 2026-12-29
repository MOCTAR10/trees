import { Linking } from "react-native";

/** Our own EarthRanger (wildlife, satellite alerts): a separate site, with its own accounts. */
export const EARTHRANGER_URL = "https://earthranger.greenleaves.ga";

/** Teal of its emblem. */
export const EARTHRANGER_TEAL = "#008586";

/** A new tab in the browser, the browser itself on the phone. */
export const openEarthRanger = () => void Linking.openURL(EARTHRANGER_URL).catch(() => undefined);
