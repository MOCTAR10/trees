/**
 * Desktop layout of the web app (web, width ≥ 1024 px): a side menu in the
 * Ministry colours (a rail of icons that slides open over the page under the
 * mouse, or stays open once pinned) and a top bar carrying the
 * page title, the screens of the current area and the signed-in user, instead
 * of the phone's header and bottom bar. On the phone and on narrow windows
 * nothing changes.
 */
import { ArrowUpRight, LogOut, Menu, Pin, ScanLine, TreeDeciduous, Trees } from "lucide-react-native";
import React from "react";
import { Image, Platform, Pressable, ScrollView, Text, useWindowDimensions, View, ViewStyle } from "react-native";

import { AuthUser } from "../api/client";
import { openEarthRanger } from "../data/earthRanger";
import { CompanyForestIcon, EarthRangerMark, GabonIcon, HomeLeafIcon, StampIcon } from "../design/MinistryIcons";
import { ClearPage, makeStyles, useTheme } from "../design/ThemeProvider";
import { fr } from "../i18n/fr";
import { TabKey, tabsForRole } from "../navigation/tabs";
import { haptic } from "../utils/haptics";
import ContourBackdrop from "./ContourBackdrop";

const SEAL = require("../../assets/leaf_logo.jpg");
export const DESKTOP_MIN_WIDTH = 1024;
export const CONTENT_MAX_WIDTH = 1280;
const PINNED_KEY = "fn.sidebar.pinned";
const SIDE_WIDTH = 276;
const RAIL_WIDTH = 76;
/** Second line of the EarthRanger entry. */
const WILDLIFE_EXTRA = 10;

/**
 * Heights of the menu, spread over the window: airy when there is room, tight
 * enough for the whole Ministry menu to show on a laptop (768 px).
 */
function menuRhythm(windowHeight: number, entries: number, titles: number) {
  const at = (k: number) => ({ item: 30 + 8 * k, head: 24 + 16 * k, headFoot: 3 + 3 * k, pad: 4 + 4 * k });
  const needed = (k: number) => {
    const h = at(k);
    return 72 + 4 * h.pad + (entries + 2) * h.item + entries + titles * (h.head + 2);
  };
  const k = (windowHeight - needed(0)) / (needed(1) - needed(0));
  return at(Math.min(1, Math.max(0, k)));
}

/** Crossing the rail does not open it; leaving it by accident does not close it. */
const OPEN_DELAY_MS = 90;
const CLOSE_DELAY_MS = 260;

/** Browser-only styles: no CSS gradient nor transition in React Native. */
const css = (style: object) => style as ViewStyle;
const SIDE_SHADE = css({ backgroundImage: "linear-gradient(180deg, rgba(8,24,14,0.18) 0%, rgba(8,24,14,0.52) 100%)" });
const SIDE_FLOAT = css({ boxShadow: "16px 0 48px rgba(8,24,14,0.28)" });
/** Hairlines and washes of the menu: white at low strength, so gold stays for the active entry and the group names. */
const HAIRLINE = "rgba(255,255,255,0.10)";
const WASH = "rgba(255,255,255,0.09)";
const WASH_HOVER = "rgba(255,255,255,0.05)";

export function motion(property: string, ms = 220): ViewStyle | null {
  if (Platform.OS !== "web") return null;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
  return css({ transitionProperty: property, transitionDuration: `${ms}ms`, transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)" });
}

/** Browser: what appears comes in softly, unless the user asked for no motion. */
export function enter(ms = 260): ViewStyle | null {
  if (!motion("opacity", ms)) return null;
  return css({
    animationKeyframes: [{ from: { opacity: 0, transform: "translateY(8px)" }, to: { opacity: 1, transform: "translateY(0px)" } }],
    animationDuration: `${ms}ms`,
    animationTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
}

/** A thin, discreet scrollbar for the side menu (the browser default is wide and grey). */
const SIDE_SCROLL_CSS = [
  "[data-sidescroll]{scrollbar-width:thin;scrollbar-color:rgba(255,255,255,0.2) transparent}",
  "[data-sidescroll]::-webkit-scrollbar{width:6px}",
  "[data-sidescroll]::-webkit-scrollbar-track{background:transparent}",
  "[data-sidescroll]::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.18);border-radius:3px}",
  "[data-sidescroll]::-webkit-scrollbar-thumb:hover{background:rgba(255,255,255,0.32)}",
].join("");

function useSideScrollStyle(enabled: boolean): void {
  React.useEffect(() => {
    if (!enabled || Platform.OS !== "web" || typeof document === "undefined") return;
    if (document.getElementById("fn-side-scroll")) return;
    const style = document.createElement("style");
    style.id = "fn-side-scroll";
    style.textContent = SIDE_SCROLL_CSS;
    document.head.appendChild(style);
  }, [enabled]);
}

function readPinned(): boolean {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(PINNED_KEY) === "1";
  } catch {
    return false;
  }
}

function storePinned(pinned: boolean): void {
  try {
    if (typeof localStorage !== "undefined") localStorage.setItem(PINNED_KEY, pinned ? "1" : "0");
  } catch {
    // Private window or blocked storage: the menu simply folds again next time.
  }
}

/** Open while the mouse is over the menu, or while the keyboard moves through it. */
function useHoverOpen() {
  const [over, setOver] = React.useState(false);
  const [focused, setFocused] = React.useState(false);
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const later = (next: boolean, ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOver(next), ms);
  };
  React.useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const handlers = {
    onMouseEnter: () => later(true, OPEN_DELAY_MS),
    onMouseLeave: () => later(false, CLOSE_DELAY_MS),
    onFocus: (e: { target?: unknown }) => {
      const el = e.target as { matches?: (selector: string) => boolean } | undefined;
      if (el?.matches?.(":focus-visible")) setFocused(true);
    },
    onBlur: () => setFocused(false),
  };
  return { open: over || focused, handlers: handlers as object };
}

type IconComponent = React.ComponentType<{ size?: number; color?: string; strokeWidth?: number }>;
const ICONS: Record<TabKey, IconComponent> = {
  home: HomeLeafIcon,
  species: TreeDeciduous,
  identify: ScanLine,
  map: GabonIcon,
  history: Trees,
  inbox: StampIcon,
  orgs: CompanyForestIcon,
  menu: Menu,
};

/** True on the web when the window is wide enough for the desktop layout. */
export function useDesktop(): boolean {
  const { width } = useWindowDimensions();
  return Platform.OS === "web" && width >= DESKTOP_MIN_WIDTH;
}

export interface SideSection {
  key: string;
  label: string;
  icon: IconComponent;
  active: boolean;
  onPress: () => void;
}

export interface SideGroup {
  key: string;
  title: string;
  items: SideSection[];
}

/** A screen of the current area, shown as a tab in the desktop top bar. */
export interface TopTab {
  key: string;
  label: string;
  active: boolean;
  /** A green dot: the screen follows what happens now. */
  live?: boolean;
  onPress: () => void;
}

const TopTabsContext = React.createContext<((owner: object, tabs: TopTab[] | null) => void) | null>(null);

/**
 * Puts the screens of the current area in the desktop top bar. Returns true
 * when a top bar took them (the caller then renders no tab row of its own).
 */
export function useDesktopTopTabs(tabs: TopTab[] | null): boolean {
  const set = React.useContext(TopTabsContext);
  const owner = React.useRef({}).current;
  const latest = React.useRef(tabs);
  latest.current = tabs;
  const signature = tabs ? tabs.map((tab) => `${tab.key}:${tab.label}:${tab.active ? 1 : 0}`).join("|") : "";
  React.useEffect(() => {
    set?.(owner, latest.current);
  }, [set, owner, signature]);
  React.useEffect(() => () => set?.(owner, null), [set, owner]);
  return set != null;
}

const BleedContext = React.createContext<((bleed: boolean) => void) | null>(null);

/** Lets the current page use the full width beside the menu (it then centres its own content). */
export function useDesktopBleed(): void {
  const set = React.useContext(BleedContext);
  React.useLayoutEffect(() => {
    set?.(true);
    return () => set?.(false);
  }, [set]);
}

interface Props {
  enabled: boolean;
  /** Role-specific areas shown first (company: Accueil, Exploitation…); they replace the « home » entry. */
  sections?: SideSection[];
  sectionsTitle?: string;
  /** Title of the entries every page shares (Accueil, Carte…). */
  tabsTitle?: string;
  /** Shows the way to EarthRanger under the shared entries (Ministry). */
  earthRanger?: boolean;
  groups?: SideGroup[];
  hiddenTabs?: TabKey[];
  /** Pending files shown beside an entry, by entry key. */
  badges?: Record<string, number>;
  /** Contour lines behind the pages (Ministry space). */
  contours?: boolean;
  user: AuthUser;
  active: string;
  roleLabel: string;
  orgName?: string | null;
  online?: boolean;
  /** Name of a page that has no entry of its own in the menu. */
  page?: { eyebrow: string; title: string };
  /** Whether the screens registered by the current page belong in the top bar now. */
  showTopTabs?: boolean;
  onChange: (key: string) => void;
  onLogout: () => void;
  onOpenProfile?: () => void;
  children: React.ReactNode;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export default function DesktopFrame({
  enabled,
  sections,
  sectionsTitle,
  tabsTitle,
  earthRanger = false,
  groups,
  hiddenTabs,
  badges,
  contours = false,
  user,
  active,
  roleLabel,
  orgName,
  online,
  page,
  showTopTabs = true,
  onChange,
  onLogout,
  onOpenProfile,
  children,
}: Props) {
  const t = useTheme();
  const s = useStyles();
  const [tabStack, setTabStack] = React.useState<{ owner: object; tabs: TopTab[] }[]>([]);
  const setTopTabs = React.useCallback(
    (owner: object, tabs: TopTab[] | null) =>
      setTabStack((prev) => {
        const known = prev.some((e) => e.owner === owner);
        if (!tabs) return known ? prev.filter((e) => e.owner !== owner) : prev;
        return known ? prev.map((e) => (e.owner === owner ? { owner, tabs } : e)) : [...prev, { owner, tabs }];
      }),
    [],
  );
  const topTabs = tabStack[tabStack.length - 1]?.tabs;
  const [wide, setWide] = React.useState(0);
  const setBleed = React.useCallback((on: boolean) => setWide((n) => n + (on ? 1 : -1)), []);
  const bleed = wide > 0;
  const [pinned, setPinned] = React.useState(readPinned);
  const hover = useHoverOpen();
  const open = pinned || hover.open;
  const { height } = useWindowDimensions();
  useSideScrollStyle(enabled);
  if (!enabled) return <>{children}</>;
  const togglePin = () => {
    haptic("tap");
    storePinned(!pinned);
    setPinned(!pinned);
  };
  const name = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.display_name;
  const tabs = tabsForRole(user.role).filter((tab) => !(sections?.length && tab.key === "home") && !hiddenTabs?.includes(tab.key));
  const tabLabel = (key: TabKey, label: string) => fr.web.tabLabels[key] ?? label;
  const activeTab = tabs.find((tab) => tab.key === active);
  const pageTitle =
    page?.title ??
    sections?.find((sec) => sec.active)?.label ??
    groups?.flatMap((g) => g.items).find((sec) => sec.active)?.label ??
    (activeTab ? tabLabel(activeTab.key, activeTab.label) : undefined) ??
    roleLabel;
  const eyebrow = page?.eyebrow ?? sectionsTitle ?? groups?.find((g) => g.items.some((sec) => sec.active))?.title ?? tabsTitle ?? roleLabel;
  const shownTabs = showTopTabs && topTabs && topTabs.length > 1 ? topTabs : null;

  const entries = tabs.length + (earthRanger ? 1.3 : 0) + (sections?.length ?? 0) + (groups?.reduce((n, g) => n + g.items.length, 0) ?? 0);
  const rhythm = menuRhythm(height, entries, 1 + (groups?.length ?? 0) + (sections?.length ? 1 : 0));
  const rowHeight = { height: rhythm.item };

  const fade = [motion("opacity", 160), { opacity: open ? 1 : 0 }];
  const item = (key: string, testID: string, label: string, Icon: IconComponent, on: boolean, onPress: () => void) => {
    const count = badges?.[key] ?? 0;
    const main = key === "inbox";
    return (
      <Pressable
        key={key}
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={count > 0 ? `${label} (${count})` : label}
        accessibilityState={{ selected: on }}
        onPress={onPress}
        style={[s.item, rowHeight]}
      >
        {(state) => {
          const hovered = (state as { hovered?: boolean }).hovered && !on;
          return (
            <>
              <View style={[s.plate, motion("width"), { width: open ? SIDE_WIDTH - 20 : RAIL_WIDTH - 20 }, on && s.plateOn, hovered && s.itemHover]} />
              <View style={[s.mark, on && s.markOn]} />
              <View style={s.iconBox}>
                <Icon size={19} color={on ? t.c.goldBright : hovered ? t.c.onForest : t.c.onForestMuted} strokeWidth={1.6} />
                {count > 0 ? <View style={[s.railDot, !main && s.railDotSoft, motion("opacity", 160), { opacity: open ? 0 : 1 }]} /> : null}
              </View>
              <View style={[s.itemText, ...fade]}>
                <Text style={[s.itemLabel, (on || hovered) && s.itemLabelOn]} numberOfLines={1}>
                  {label}
                </Text>
                {count > 0 ? (
                  <View style={[s.badge, main && s.badgeMain]} testID={`${testID}-badge`}>
                    <Text style={[s.badgeText, main && s.badgeTextMain]}>{count > 99 ? "99+" : count}</Text>
                  </View>
                ) : null}
              </View>
            </>
          );
        }}
      </Pressable>
    );
  };
  /** Another site: its own colour, never selected, opened beside this one. */
  const wildlife = (
    <Pressable
      testID="side-earthranger"
      accessibilityRole="link"
      accessibilityLabel={fr.ministry.earthRanger.open}
      onPress={openEarthRanger}
      style={[s.item, { height: rhythm.item + WILDLIFE_EXTRA }]}
    >
      {(state) => (
        <>
          <View
            style={[
              s.plate,
              s.wildlifePlate,
              motion("width, background-color"),
              { width: open ? SIDE_WIDTH - 20 : RAIL_WIDTH - 20 },
              (state as { hovered?: boolean }).hovered && s.wildlifeHover,
            ]}
          />
          <View style={s.iconBox}>
            <EarthRangerMark size={28} />
          </View>
          <View style={[s.itemText, ...fade]}>
            <View style={s.wildlifeText}>
              <Text style={s.wildlifeLabel} numberOfLines={1}>
                {fr.ministry.earthRanger.label}
              </Text>
              <Text style={s.wildlifeAbout} numberOfLines={1}>
                {fr.ministry.earthRanger.about}
              </Text>
            </View>
            <ArrowUpRight size={15} color={t.c.onForest} strokeWidth={1.8} />
          </View>
        </>
      )}
    </Pressable>
  );
  /** Bottom actions: a setting and the way out, drawn apart from the pages. */
  const footPlate = (hovered: boolean | undefined, extra?: object) => (
    <View style={[s.plate, motion("width"), { width: open ? SIDE_WIDTH - 20 : RAIL_WIDTH - 20 }, extra, hovered && s.itemHover]} />
  );
  const pinSwitch = (
    <Pressable
      testID="sidebar-toggle"
      accessibilityRole="switch"
      accessibilityLabel={fr.web.pinMenu}
      accessibilityState={{ checked: pinned }}
      onPress={togglePin}
      style={[s.item, rowHeight]}
    >
      {(state) => (
        <>
          {footPlate((state as { hovered?: boolean }).hovered)}
          <View style={s.iconBox}>
            <Pin size={17} color={pinned ? t.c.goldBright : t.c.onForestMuted} strokeWidth={1.6} />
          </View>
          <View style={[s.itemText, ...fade]}>
            <Text style={s.footLabel} numberOfLines={1}>
              {fr.web.pinMenu}
            </Text>
            <View style={[s.track, motion("background-color"), pinned && s.trackOn]}>
              <View style={[s.thumb, motion("transform"), pinned && s.thumbOn]} />
            </View>
          </View>
        </>
      )}
    </Pressable>
  );
  const logout = (
    <Pressable
      testID="side-logout"
      accessibilityRole="button"
      accessibilityLabel={fr.common.logout}
      onPress={onLogout}
      style={[s.item, rowHeight]}
    >
      {(state) => {
        const hovered = (state as { hovered?: boolean }).hovered;
        return (
          <>
            {footPlate(false, hovered ? s.logoutHover : undefined)}
            <View style={s.iconBox}>
              <LogOut size={17} color={hovered ? t.c.riskOnForest : t.c.onForestMuted} strokeWidth={1.6} />
            </View>
            <View style={[s.itemText, ...fade]}>
              <Text style={[s.footLabel, hovered && s.logoutText]} numberOfLines={1}>
                {fr.common.logout}
              </Text>
            </View>
          </>
        );
      }}
    </Pressable>
  );
  const groupTitle = (title: string) => (
    <View style={[s.groupHead, { height: rhythm.head, paddingBottom: rhythm.headFoot }]}>
      <View style={[s.groupRule, motion("opacity", 160), { opacity: open ? 0 : 1 }]} />
      <View style={[s.groupTitle, ...fade]}>
        <Text style={s.sectionTitle} numberOfLines={1}>
          {title}
        </Text>
      </View>
    </View>
  );

  return (
    <TopTabsContext.Provider value={setTopTabs}>
      <View style={s.row} testID="desktop-frame">
        <View style={[motion("width"), { width: pinned ? SIDE_WIDTH : RAIL_WIDTH }]} />
        <View
          style={[s.side, SIDE_SHADE, motion("width, box-shadow"), { width: open ? SIDE_WIDTH : RAIL_WIDTH }, open && !pinned && SIDE_FLOAT]}
          testID="desktop-side"
          accessibilityState={{ expanded: open }}
          {...hover.handlers}
        >
          <View style={s.sideInner}>
            <View style={s.brand}>
              <View style={s.brandSeal}>
                <Image source={SEAL} style={s.flag} resizeMode="contain" accessibilityLabel={fr.header.ministry} />
              </View>
              <View style={[s.brandText, ...fade]}>
                <Text style={s.appName} numberOfLines={1}>
                  {fr.appTitle}
                </Text>
                <Text style={s.ministry} numberOfLines={2} testID="side-ministry">
                  {fr.header.ministry}
                </Text>
              </View>
            </View>
            <ScrollView style={s.scroll} contentContainerStyle={[s.sideContent, { paddingVertical: rhythm.pad }]} {...({ dataSet: { sidescroll: "1" } } as object)}>
              {sections?.length ? (
                <View style={s.nav}>
                  {sectionsTitle ? groupTitle(sectionsTitle) : null}
                  {sections.map((sec) => item(sec.key, `side-section-${sec.key}`, sec.label, sec.icon, sec.active, sec.onPress))}
                </View>
              ) : null}
              <View style={s.nav}>
                {sections?.length ? groupTitle(fr.web.tools) : tabsTitle ? groupTitle(tabsTitle) : null}
                {tabs.map((tab) =>
                  item(tab.key, `side-${tab.key}`, tabLabel(tab.key, tab.label), ICONS[tab.key], active === tab.key, () => onChange(tab.key)),
                )}
                {earthRanger ? wildlife : null}
              </View>
              {groups?.map((g) => (
                <View key={g.key} style={s.nav}>
                  {groupTitle(g.title)}
                  {g.items.map((sec) => item(sec.key, `side-domain-${sec.key}`, sec.label, sec.icon, sec.active, sec.onPress))}
                </View>
              ))}
            </ScrollView>
            <View style={[s.footer, { paddingVertical: rhythm.pad }]}>
              {pinSwitch}
              {logout}
            </View>
          </View>
        </View>
        <View style={s.main}>
          <View style={s.topbar} testID="desktop-topbar">
            <View style={s.topInner}>
              <View style={s.topLeft}>
                <View style={s.titleBlock}>
                  <Text style={s.topEyebrow} numberOfLines={1}>
                    {eyebrow.toUpperCase()}
                  </Text>
                  <Text style={s.topTitle} numberOfLines={1} testID="topbar-title">
                    {pageTitle}
                  </Text>
                </View>
                {shownTabs ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.tabs}>
                    {shownTabs.map((tab) => (
                      <Pressable
                        key={tab.key}
                        testID={`topbar-tab-${tab.key}`}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: tab.active }}
                        onPress={tab.onPress}
                        style={(state) => [
                          s.tab,
                          (state as { hovered?: boolean }).hovered && !tab.active && s.tabHover,
                        ]}
                      >
                        {tab.live ? <View style={[s.dot, { backgroundColor: t.c.ok }]} /> : null}
                        <Text style={[s.tabLabel, tab.active && s.tabLabelOn]} numberOfLines={1}>
                          {tab.label}
                        </Text>
                        {tab.active ? <View style={s.tabMark} /> : null}
                      </Pressable>
                    ))}
                  </ScrollView>
                ) : null}
              </View>
              <View style={s.topRight}>
                <View style={[s.status, online === false && s.statusOff]} testID="topbar-status">
                  <View style={[s.dot, { backgroundColor: online === false ? t.c.risk : t.c.ok }]} />
                  <Text style={[s.statusText, { color: online === false ? t.c.risk : t.c.ok }]}>
                    {online === false ? fr.header.offline : fr.header.online}
                  </Text>
                </View>
                <Pressable
                  testID="topbar-user"
                  accessibilityRole={onOpenProfile ? "button" : undefined}
                  disabled={!onOpenProfile}
                  onPress={onOpenProfile}
                  style={(state) => [s.userBox, (state as { hovered?: boolean }).hovered && onOpenProfile ? s.userHover : null]}
                >
                  <View style={s.avatar}>
                    <Text style={s.avatarText}>{initials(name)}</Text>
                  </View>
                  <View style={s.userText}>
                    <Text style={s.user} numberOfLines={1}>
                      {name}
                    </Text>
                    <Text style={s.role} numberOfLines={1}>
                      {[roleLabel, orgName && orgName !== name ? orgName : null].filter(Boolean).join(" · ")}
                    </Text>
                  </View>
                </Pressable>
              </View>
            </View>
          </View>
          <View style={s.stage}>
            {contours ? <ContourBackdrop /> : null}
            <View style={[s.content, bleed && s.contentBleed]}>
              <BleedContext.Provider value={setBleed}>{contours ? <ClearPage>{children}</ClearPage> : children}</BleedContext.Provider>
            </View>
          </View>
        </View>
      </View>
    </TopTabsContext.Provider>
  );
}

const useStyles = makeStyles((th) => ({
  row: { flex: 1, flexDirection: "row", backgroundColor: th.c.bg, position: "relative" },
  side: {
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    zIndex: 30,
    overflow: "hidden",
    backgroundColor: th.c.forest,
  },
  sideInner: { width: SIDE_WIDTH, flex: 1 },
  scroll: { flex: 1 },
  sideContent: { gap: 2 },
  brand: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 68,
    borderBottomWidth: 1,
    borderBottomColor: HAIRLINE,
  },
  brandSeal: { width: RAIL_WIDTH, alignItems: "center" },
  brandText: { flex: 1, minWidth: 0, gap: 1, paddingRight: th.space.md },
  flag: { width: 52, height: 35, borderRadius: 4 },
  appName: { color: th.c.onForest, fontFamily: th.fonts.displaySemi, fontSize: 18.5, lineHeight: 23, letterSpacing: 0.2 },
  ministry: { color: th.c.onForestMuted, fontFamily: th.fonts.body, fontSize: 12, lineHeight: 15 },
  nav: { gap: 1 },
  groupHead: { justifyContent: "flex-end" },
  groupRule: { position: "absolute", left: 28, top: "50%", width: 20, height: 1, backgroundColor: "rgba(255,255,255,0.18)" },
  groupTitle: { paddingLeft: 28, paddingRight: 20 },
  sectionTitle: { color: "#D8C48A", fontFamily: th.fonts.displayMedium, fontSize: 14, lineHeight: 18, letterSpacing: 0.3 },
  item: { flexDirection: "row", alignItems: "center", position: "relative" },
  plate: { position: "absolute", left: 10, top: 0, bottom: 0, borderRadius: th.radius.md },
  plateOn: { backgroundColor: WASH },
  itemHover: { backgroundColor: WASH_HOVER },
  mark: { position: "absolute", left: 10, top: 9, bottom: 9, width: 2, borderRadius: 1 },
  markOn: { backgroundColor: th.c.goldBright },
  iconBox: { width: RAIL_WIDTH, alignItems: "center", justifyContent: "center" },
  itemText: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: th.space.sm, marginLeft: -8, paddingRight: 22 },
  itemLabel: { flex: 1, color: "rgba(255,255,255,0.82)", fontFamily: th.fonts.body, fontSize: 14.5 },
  itemLabelOn: { color: th.c.onForest },
  badge: { minWidth: 24, paddingHorizontal: 6, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  badgeMain: { backgroundColor: th.c.goldBright },
  badgeText: { color: th.c.onForestMuted, fontFamily: th.fonts.displaySemi, fontSize: 12.5, fontVariant: ["tabular-nums"] },
  badgeTextMain: { color: "#1B2114" },
  railDot: { position: "absolute", top: -2, right: 24, width: 6, height: 6, borderRadius: 3, backgroundColor: th.c.goldBright },
  railDotSoft: { backgroundColor: th.c.onForestMuted },
  wildlifePlate: { backgroundColor: "rgba(0,133,134,0.38)", borderWidth: 1, borderColor: "rgba(77,190,190,0.55)" },
  wildlifeText: { flex: 1, minWidth: 0 },
  wildlifeLabel: { color: th.c.onForest, fontFamily: th.fonts.body, fontSize: 14.5, lineHeight: 18 },
  wildlifeAbout: { color: "#A9E0DE", fontFamily: th.fonts.displayMedium, fontSize: 12.5, lineHeight: 15, letterSpacing: 0.4 },
  wildlifeHover: { backgroundColor: "rgba(0,133,134,0.68)" },
  footer: {
    gap: 1,
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
  },
  footLabel: { flex: 1, color: th.c.onForestMuted, fontFamily: th.fonts.body, fontSize: 13.5 },
  logoutText: { color: th.c.riskOnForest },
  logoutHover: { backgroundColor: "rgba(242,154,145,0.10)" },
  track: { width: 30, height: 16, borderRadius: 8, padding: 2, backgroundColor: "rgba(255,255,255,0.18)" },
  trackOn: { backgroundColor: th.c.goldBright },
  thumb: { width: 12, height: 12, borderRadius: 6, backgroundColor: "#FFFFFF" },
  thumbOn: { transform: [{ translateX: 14 }] },
  main: { flex: 1, minWidth: 0, alignItems: "stretch" },
  topbar: {
    backgroundColor: th.c.surface,
    borderBottomWidth: 1,
    borderBottomColor: th.c.line,
    shadowColor: th.c.shadow,
    shadowOpacity: th.scheme === "dark" ? 0.35 : 0.08,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    zIndex: 2,
  },
  topInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.lg,
    minHeight: 68,
    paddingHorizontal: th.space.xl,
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
  },
  topLeft: { flex: 1, flexDirection: "row", alignItems: "center", gap: th.space.lg, minWidth: 0 },
  titleBlock: { gap: 1, flexShrink: 0, maxWidth: 260 },
  topEyebrow: { color: th.c.goldInk, fontFamily: th.fonts.displaySemi, fontSize: 11, letterSpacing: 1.2 },
  topTitle: { color: th.c.ink, fontFamily: th.fonts.display, fontSize: 22, lineHeight: 26 },
  tabs: { flexDirection: "row", alignItems: "stretch", gap: 2, paddingLeft: th.space.sm, borderLeftWidth: 1, borderLeftColor: th.c.line },
  tab: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 40, paddingHorizontal: th.space.md, borderRadius: th.radius.sm + 2 },
  tabHover: { backgroundColor: th.c.surface2 },
  tabLabel: { color: th.c.muted, fontFamily: th.fonts.body, fontSize: 14.5 },
  tabLabelOn: { color: th.c.ink, fontFamily: th.fonts.bodyBold },
  tabMark: { position: "absolute", left: th.space.md, right: th.space.md, bottom: 2, height: 2, borderRadius: 1, backgroundColor: th.c.gold },
  topRight: { flexDirection: "row", alignItems: "center", gap: th.space.md, flexShrink: 0 },
  status: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: th.radius.pill,
    backgroundColor: th.c.okSoft,
  },
  statusOff: { backgroundColor: th.c.riskSoft },
  dot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontFamily: th.fonts.displaySemi, fontSize: 12.5 },
  userBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    paddingVertical: 6,
    paddingLeft: 6,
    paddingRight: th.space.md,
    borderRadius: th.radius.pill,
    borderWidth: 1,
    borderColor: th.c.line,
    maxWidth: 320,
  },
  userHover: { backgroundColor: th.c.surface2 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: th.c.forest,
    borderWidth: 2,
    borderColor: th.c.gold,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: th.c.onForest, fontFamily: th.fonts.display, fontSize: 14 },
  userText: { flexShrink: 1 },
  user: { color: th.c.ink, fontFamily: th.fonts.bodyBold, fontSize: 14 },
  role: { color: th.c.muted, fontFamily: th.fonts.body, fontSize: 12 },
  stage: { flex: 1, minHeight: 0 },
  content: { flex: 1, width: "100%", maxWidth: CONTENT_MAX_WIDTH, alignSelf: "center" },
  contentBleed: { maxWidth: "100%" },
}));
