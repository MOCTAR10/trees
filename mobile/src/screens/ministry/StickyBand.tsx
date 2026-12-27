import React, { useCallback, useState } from "react";
import { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, useWindowDimensions, View, ViewStyle } from "react-native";

import { makeStyles } from "../../design/ThemeProvider";
import { CONTENT_MAX_WIDTH, motion } from "../../web/DesktopFrame";
import { BAND_LIGHT, BAND_RULE } from "./SectionHead";

const FULL = 140;
const SLIM = 60;
const RULE = 3;
const FOLD_AT = 24;

/** Where what is pinned under the folded band begins. */
export const PIN_TOP = SLIM + RULE;

/** Browser-only styles: React Native has neither sticky positions nor scrollbar styles. */
const css = (style: object) => style as ViewStyle;

export const THIN_SCROLL = css({ scrollbarWidth: "thin", scrollbarColor: "rgba(79,95,42,0.35) transparent" });

/** Keeps an element at this height while the page moves. */
export const pinnedAt = (top: number): ViewStyle => css({ position: "sticky", top });

const TOP_BAR = 69;

/**
 * A side column that stays in place while the page moves. It never scrolls by
 * itself nor hides anything: taller than the window, it is held by its lower
 * end, so its last button stays in reach.
 */
export function usePinnedColumn() {
  const { height: windowHeight } = useWindowDimensions();
  const [height, setHeight] = useState(0);
  const onLayout = useCallback((e: LayoutChangeEvent) => setHeight(Math.round(e.nativeEvent.layout.height)), []);
  return { onLayout, style: pinnedAt(Math.min(PIN_TOP + 24, windowHeight - TOP_BAR - height - 24)) };
}

/** Kept free under the page: the column ends with the table. */
const PAGE_END = 56;

/**
 * The card of the filters, whole under the band while the page moves. Longer
 * than the window, its choices scroll inside it (`FILTER_SCROLL_CSS`) and its
 * title stays.
 */
export const pinnedFilters = (width: number): ViewStyle =>
  css({ position: "sticky", top: PIN_TOP + 24, width, maxHeight: `calc(100vh - ${TOP_BAR + PIN_TOP + 24 + PAGE_END}px)` });

/** Browser: hairline bar of the filter column. */
export const FILTER_SCROLL_CSS = [
  "[data-filterscroll]{overflow-y:auto;scrollbar-width:auto;scrollbar-color:auto}",
  "[data-filterscroll]::-webkit-scrollbar{width:4px}",
  "[data-filterscroll]::-webkit-scrollbar-track{background:transparent}",
  "[data-filterscroll]::-webkit-scrollbar-thumb{background:rgba(120,130,95,0.38);border-radius:2px}",
  "[data-filterscroll]::-webkit-scrollbar-thumb:hover{background:rgba(120,130,95,0.7)}",
  "@supports not selector(::-webkit-scrollbar){[data-filterscroll]{scrollbar-width:thin;scrollbar-color:rgba(120,130,95,0.45) transparent}}",
].join("");

/** Scroll position showing the top of the content right under the folded band. */
export const CONTENT_TOP = FULL - SLIM;

/** Folds the band as soon as the page moves. */
export function useBandFold() {
  const [folded, setFolded] = useState(false);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => setFolded(e.nativeEvent.contentOffset.y > FOLD_AT), []);
  return { folded, onScroll };
}

/**
 * Forest band of a desktop page: tall at the top, a slim bar once the page
 * moves. Its place in the page keeps the full height, so folding never makes
 * the content jump.
 */
export default function StickyBand({ folded, children }: { folded: boolean; children: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={[s.place, css({ position: "sticky", top: 0 })]} pointerEvents="box-none">
      <View style={[s.band, BAND_LIGHT, motion("height, box-shadow", 260), { height: folded ? SLIM : FULL }]}>
        <View style={s.inner}>{children}</View>
      </View>
      <View style={[s.rule, BAND_RULE, motion("box-shadow", 260), folded && css({ boxShadow: "0 10px 24px rgba(8,24,14,0.18)" })]} />
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  place: { height: FULL + RULE, zIndex: 10 },
  band: { backgroundColor: th.c.forestDeep, overflow: "hidden", justifyContent: "center" },
  rule: { backgroundColor: th.c.forestDeep },
  inner: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.lg,
    paddingHorizontal: th.space.xl,
  },
}));
