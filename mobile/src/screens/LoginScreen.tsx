import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  PressableStateCallbackType,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  ViewStyle,
  useWindowDimensions,
} from "react-native";
import Constants from "expo-constants";
import { Eye, EyeOff, Fingerprint, LockKeyhole, LogIn } from "lucide-react-native";

import { checkEmail, EmailCheckResponse, getMe, login, setAuthToken } from "../api/client";
import { fr } from "../i18n/fr";
import { Session } from "../storage/session";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import ContourBackdrop from "../web/ContourBackdrop";
import { motion } from "../web/DesktopFrame";
import { BAND_RULE } from "./ministry/SectionHead";

/** Browser effects; the phone app keeps the plain colours underneath. */
const css = (style: object) => (Platform.OS === "web" ? style : {}) as ViewStyle;
/** Light of the computer page (browser only): sun from the canopy, darker behind the titles and at the foot. */
const CANOPY = css({
  backgroundColor: "transparent",
  backgroundImage:
    "radial-gradient(60% 45% at 50% 0%, rgba(214,190,96,0.20), rgba(214,190,96,0) 75%), radial-gradient(75% 60% at 50% 52%, rgba(7,27,16,0.58), rgba(7,27,16,0) 100%), linear-gradient(180deg, rgba(9,33,20,0.42) 0%, rgba(9,33,20,0.60) 45%, rgba(6,22,13,0.90) 100%)",
});
const EDGE = css({ backgroundColor: "transparent", backgroundImage: "linear-gradient(180deg, rgba(201,154,30,0.25), #C99A1E 22%, #E9CB6C 50%, #C99A1E 78%, rgba(201,154,30,0.25))" });
const TITLE_FADE = css({ backgroundColor: "transparent", backgroundImage: "linear-gradient(90deg, #C99A1E, #E9CB6C 45%, rgba(233,203,108,0))" });
const SEAL_LIGHT = css({ boxShadow: "0 0 0 1px rgba(233,203,108,0.55), 0 0 0 6px rgba(255,255,255,0.07), 0 24px 48px rgba(3,14,8,0.55)" });
const GOLD_LIGHT = css({ backgroundImage: "linear-gradient(160deg, #E3BE55 0%, #C99A1E 62%, #B98B17 100%)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.45), 0 4px 12px rgba(138,106,14,0.28)" });
const GOLD_HOVER = css({ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.45), 0 8px 20px rgba(138,106,14,0.40)", transform: [{ translateY: -1 }] });
const OLIVE_LIGHT = css({ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.16), 0 6px 16px rgba(47,58,22,0.24)" });
const OLIVE_HOVER = css({ boxShadow: "inset 0 1px 0 rgba(255,255,255,0.16), 0 10px 24px rgba(47,58,22,0.36)", transform: [{ translateY: -1 }] });
const hovered = (state: PressableStateCallbackType) => (state as { hovered?: boolean }).hovered === true;

/** Gabonese flag colours (fixed, not themed). */
const FLAG = { green: "#009E60", gold: "#FEED01", blue: "#4664B2" };

const LEAF_LOGO = require("../../assets/leaf_logo.jpg");
const FOREST = require("../../assets/login-forest.jpg");
const GREENLEAVE_LOGO = require("../../assets/greenleave_logo.png");

interface Props {
  onLogin: (session: Session) => void;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen({ onLogin }: Props) {
  const th = useTheme();
  const styles = useStyles();
  const { width, height } = useWindowDimensions();
  // Fit the whole login (password step included) on screen without scrolling: the
  // official header keeps its full size; the notice and version sit right under the
  // form. Only small phones (< 700 px) get a compact header. The tallest height seen
  // is used, so the on-screen keyboard (which shrinks the window) changes nothing.
  const tallest = useRef(height);
  tallest.current = Math.max(tallest.current, height);
  // Landscape computer screens: the official header becomes a full-height panel on the
  // left (large seal and titles) and the form sits on the right — no shrinking needed.
  // A phone held sideways gets the same two sides, at a smaller scale (`low`).
  const split = width >= 640 && width > height;
  const low = split && height < 560;
  // The name of the Ministry stays on one line, down to the smallest phones.
  const ministrySize = Math.min(tallest.current < 700 ? 24 : 30, Math.floor((width - th.space.xl * 2) / 11.6));
  const narrow = split && width < 1180;
  const compact = tallest.current < 700;
  const tight = tallest.current < 620;

  const [band, setBand] = useState({ width: 0, height: 0 });
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);
  const [kb, setKb] = useState(0);
  useEffect(() => {
    if (Platform.OS === "web") return undefined;
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => {
      setKb(e.endCoordinates?.height ?? 0);
      [80, 380].forEach((ms) =>
        setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(formY.current - 12, 0), animated: true }), ms),
      );
    });
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKb(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  const typing = kb > 0 && Platform.OS !== "web";
  const windowShrank = height < tallest.current - 80;
  const lift = Platform.OS === "android" && typing && !windowShrank ? kb : 0;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [focused, setFocused] = useState<"email" | "password" | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [verified, setVerified] = useState(false);
  const [checking, setChecking] = useState(false);
  const [identity, setIdentity] = useState<EmailCheckResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The password step needs the room: on a short phone the header folds.
  const short = !split && verified && tallest.current < 800;
  const cardWidth = Math.min((split ? width * (narrow ? 0.54 : 0.44) : width) - th.space.lg * 2, split ? 432 : 440);

  const verifyEmail = async () => {
    const value = email.trim();
    if (!EMAIL_RE.test(value)) {
      setError(fr.auth.emailInvalid);
      return;
    }
    setChecking(true);
    setError(null);
    try {
      const found = await checkEmail(value);
      setIdentity(found);
      setVerified(true);
    } catch (err) {
      console.error("check-email failed", err);
      setIdentity(null);
      setVerified(false);
      const status = (err as { status?: number }).status;
      setError(status === 404 ? fr.auth.emailNotFound : status === 403 ? fr.auth.suspended : fr.auth.unreachable);
    } finally {
      setChecking(false);
    }
  };

  const changeEmail = () => {
    setVerified(false);
    setIdentity(null);
    setPassword("");
    setError(null);
  };

  const submit = async () => {
    if (busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    try {
      const resp = await login(email.trim(), password);
      setAuthToken(resp.access_token);
      const user = await getMe();
      onLogin({ token: resp.access_token, user });
    } catch (err) {
      console.error("login failed", err);
      setAuthToken(null);
      setError(fr.auth.error);
    } finally {
      setBusy(false);
    }
  };

  const roleLabel = identity
    ? (fr.roles[identity.role as keyof typeof fr.roles] ?? identity.role)
    : null;

  const header = (
        <View
          style={[
            styles.officialSection,
            compact && !split && styles.officialCompact,
            split && styles.officialSplit,
            split && narrow && styles.officialNarrow,
            !split && { minHeight: typing || short ? 0 : Math.round(tallest.current * (tight ? 0.38 : 0.42)), justifyContent: "center" },
            (typing || short) && !split && styles.officialTyping,
          ]}
          testID="login-header"
          onLayout={(e) => {
            const { width: w, height: h } = e.nativeEvent.layout;
            setBand((prev) => (Math.abs(prev.width - w) < 1 && Math.abs(prev.height - h) < 1 ? prev : { width: w, height: h }));
          }}
        >
          <View style={styles.forestClip} pointerEvents="none">
            <Image
              source={FOREST}
              style={[
                styles.forest,
                split ? styles.forestSplit : styles.forestPhone,
                band.width > 0 ? { width: band.width, height: band.height } : null,
              ]}
              resizeMode="cover"
              accessibilityElementsHidden
              importantForAccessibility="no"
              testID="login-forest"
            />
            {split ? <View style={[styles.forestShade, CANOPY]} /> : null}
          </View>
          <View style={[styles.emblem, compact && styles.emblemCompact, split && SEAL_LIGHT, split && !low && styles.emblemSplit]}>
            <Image
              source={LEAF_LOGO}
              style={[
                styles.emblemSeal,
                compact && !split && styles.emblemSealCompact,
                (tight || typing || short) && !split && styles.emblemSealTight,
                split && styles.emblemSealSplit,
                split && narrow && styles.emblemSealCompact,
              ]}
              resizeMode="contain"
            />
          </View>
          <Text style={[styles.republicText, split && styles.republicSplit]}>{fr.auth.republic}</Text>
          <Text style={[styles.ministryText, split ? styles.ministrySplit : { fontSize: ministrySize, lineHeight: ministrySize + 5 }, split && narrow && styles.ministryNarrow]}>
            {fr.auth.official}
          </Text>
          <View style={[styles.tricolor, compact && !split && styles.tricolorCompact, split && styles.tricolorSplit, low && styles.tricolorCompact]}>
            <View style={[styles.tricolorStripe, { backgroundColor: FLAG.green }]} />
            <View style={[styles.tricolorStripe, { backgroundColor: FLAG.gold }]} />
            <View style={[styles.tricolorStripe, { backgroundColor: FLAG.blue }]} />
          </View>
          {split ? (
            <View style={[styles.edge, EDGE]} />
          ) : (
            <View style={styles.goldRule}>
              <View style={styles.goldLine} />
              <View style={styles.goldLine} />
            </View>
          )}
        </View>
  );

  const footer = (
          <View style={[styles.footer, split && styles.footerSplit, low && styles.footerLow]} testID="login-footer">
              <View style={[styles.notice, compact && styles.noticeCompact, split && styles.noticeSplit]}>
                <LockKeyhole size={tight ? 14 : 16} color={th.c.muted} strokeWidth={2} />
                <Text style={[styles.noticeText, tight && styles.noticeTextTight]}>{fr.auth.footer}</Text>
              </View>
              <Text style={styles.version}>{`${fr.auth.version(Constants.expoConfig?.version ?? "—")} · ${fr.auth.copyright}`}</Text>
            </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.screen, split && styles.screenSplit, lift > 0 && { paddingBottom: lift }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {split ? header : null}
      <View style={styles.formSide}>
      <ContourBackdrop fine edges={split} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.scroll, compact && styles.scrollCompact, split && styles.scrollSplit, low && styles.scrollLow]}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        {split ? null : header}

        <View style={styles.middle} onLayout={(e) => (formY.current = e.nativeEvent.layout.y)}>
        <View style={[styles.card, styles.cardPhone, compact && styles.cardCompact, split && styles.cardSplit, split && narrow && styles.cardNarrow, low && styles.cardLow, { width: cardWidth }]}>
          <View style={[styles.cardRule, BAND_RULE]} />
          <Text style={[styles.title, compact && styles.titleCompact, split && styles.titleSplit, split && narrow && styles.titleNarrow]} accessibilityRole="header">
            {fr.appTitle.split(" ")[0]} <Text style={styles.titleAccent}>{fr.appTitle.split(" ").slice(1).join(" ")}</Text>
          </Text>
          <View style={[styles.titleRule, split ? TITLE_FADE : styles.titleRulePhone, low && styles.titleRuleLow]} />
          {low ? null : (
            <Text style={[styles.subtitle, compact && styles.subtitleCompact, split && styles.subtitleSplit]}>{fr.auth.subtitle}</Text>
          )}

          <View style={styles.form}>
            {split ? (
              <View style={styles.labelRow}>
                <Text style={styles.labelSplit}>{fr.auth.email}</Text>
                {verified ? (
                  <TouchableOpacity testID="change-email" onPress={changeEmail} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.changeText}>{fr.auth.backStep}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}
            <View style={[styles.verifyRow, split && styles.rowSplit]}>
              <TextInput
                style={[styles.input, split && styles.inputSplit, split && motion("border-color, box-shadow", 180), split && focused === "email" && styles.fieldOn, split && verified && styles.inputDone]}
                onFocus={() => setFocused("email")}
                onBlur={() => setFocused(null)}
                placeholder={split ? fr.auth.emailExample : fr.auth.email}
                placeholderTextColor={th.c.muted}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                value={email}
                onChangeText={setEmail}
                onSubmitEditing={verifyEmail}
                editable={!checking && !(split && verified)}
                autoFocus={split && !low}
                accessibilityLabel={fr.auth.email}
              />
              <Pressable
                style={(state) => [
                  styles.verifyButton,
                  split && [GOLD_LIGHT, motion("box-shadow, transform", 180)],
                  split && hovered(state) && !verified && GOLD_HOVER,
                  state.pressed && styles.pressed,
                ]}
                testID="verify-button"
                onPress={verifyEmail}
                disabled={checking || (split && verified)}
                accessibilityRole="button"
                accessibilityLabel={fr.auth.verify}
                accessibilityState={{ disabled: checking }}
              >
                {checking ? (
                  <ActivityIndicator color="#1B2114" size="small" />
                ) : identity ? (
                  <View style={styles.checkCircle}>
                    <Text style={styles.checkMark}>✓</Text>
                  </View>
                ) : (
                  <Fingerprint size={30} color="#1B2114" strokeWidth={2.25} />
                )}
              </Pressable>
            </View>

            {identity ? (
              <View style={styles.identityRow}>
                <View style={styles.checkCircle}>
                  <Text style={styles.checkMark}>✓</Text>
                </View>
                <View style={styles.identityTexts}>
                  <Text style={styles.identityText}>
                    {fr.auth.roleFound} · {roleLabel}
                  </Text>
                  {identity.organization ? (
                    <Text style={styles.identityOrg} testID="identity-organization">
                      {fr.auth.linkedTo} · {identity.organization}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            {verified ? (
              <>
                <Text style={[styles.label, styles.passwordLabel, split && styles.labelSplit, low && styles.passwordLow]}>{fr.auth.password}</Text>
                <View style={[styles.passwordRow, split && [styles.passwordSplit, motion("border-color, box-shadow", 180)], split && focused === "password" && styles.fieldOn]}>
                  <TextInput
                    style={[styles.passwordInput, split && styles.passwordBare]}
                    onFocus={() => setFocused("password")}
                    onBlur={() => setFocused(null)}
                    autoFocus={split && !low}
                    placeholder={split ? "" : fr.auth.password}
                    placeholderTextColor={th.c.muted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    textContentType="password"
                    value={password}
                    onChangeText={setPassword}
                    onSubmitEditing={submit}
                    accessibilityLabel={fr.auth.password}
                  />
                  <TouchableOpacity
                    style={[styles.eye, split && styles.eyeSplit]}
                    onPress={() => setShowPassword((v) => !v)}
                    accessibilityRole="button"
                    accessibilityLabel={showPassword ? fr.auth.hidePassword : fr.auth.showPassword}
                  >
                    {showPassword ? (
                      <EyeOff size={18} color={th.c.olive} strokeWidth={2} />
                    ) : (
                      <Eye size={18} color={th.c.olive} strokeWidth={2} />
                    )}
                  </TouchableOpacity>
                </View>
              </>
            ) : null}

            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}

            {verified ? (
              <Pressable
                style={(state) => [
                  styles.button,
                  split && [styles.buttonSplit, OLIVE_LIGHT, motion("box-shadow, transform", 180)],
                  low && styles.buttonLow,
                  split && hovered(state) && !busy && OLIVE_HOVER,
                  busy && styles.buttonDisabled,
                  state.pressed && styles.pressed,
                ]}
                onPress={submit}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={fr.auth.submit}
                accessibilityState={{ disabled: busy }}
              >
                {busy ? (
                  <ActivityIndicator color={th.c.onOlive} />
                ) : (
                  <View style={styles.buttonRow}>
                    <LogIn size={18} color={th.c.onOlive} strokeWidth={2} />
                    <Text style={styles.buttonText}>{fr.auth.submit}</Text>
                  </View>
                )}
              </Pressable>
            ) : null}
          </View>
        </View>

          {split ? footer : null}
        </View>
        {split ? null : footer}
      </ScrollView>
      </View>
    </KeyboardAvoidingView>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.bg },
  scroll: {
    flexGrow: 1,
    alignItems: "center",
    paddingBottom: th.space.lg,
  },
  scrollCompact: { paddingBottom: th.space.sm },
  officialTyping: { paddingTop: th.space.md, paddingBottom: th.space.md, marginBottom: th.space.sm },
  screenSplit: { flexDirection: "row" },
  formSide: { flex: 1 },
  forestClip: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" },
  forest: { width: "100%", height: "100%", opacity: 0.22 },
  forestPhone: { opacity: 0.28 },
  forestSplit: { opacity: 1 },
  forestShade: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(9,33,20,0.72)" },
  scrollLow: { paddingTop: th.space.md, paddingHorizontal: th.space.md, paddingBottom: th.space.sm },
  officialNarrow: { width: "46%", paddingHorizontal: th.space.lg },
  ministryNarrow: { fontSize: 28, lineHeight: 33 },
  cardPhone: { padding: th.space.xl, paddingVertical: th.space.xl, overflow: "hidden" },
  cardNarrow: { padding: th.space.lg + 4, paddingVertical: th.space.lg + 4 },
  cardLow: { padding: th.space.lg, paddingVertical: th.space.lg },
  buttonLow: { marginTop: th.space.md },
  passwordLow: { marginTop: th.space.sm },
  titleNarrow: { fontSize: 28, lineHeight: 33 },
  titleRulePhone: { width: 56, alignSelf: "center", backgroundColor: th.c.gold },
  titleRuleLow: { marginTop: th.space.xs, marginBottom: th.space.sm },
  footerLow: { marginTop: th.space.sm },
  scrollSplit: { paddingTop: th.space.xxl, paddingHorizontal: th.space.xxl, paddingBottom: th.space.xl },
  cardSplit: {
    padding: 40,
    paddingVertical: 40,
    borderColor: th.scheme === "dark" ? th.c.line : "rgba(27,33,20,0.06)",
    overflow: "hidden",
    ...css({ boxShadow: th.scheme === "dark" ? "0 28px 64px rgba(0,0,0,0.55)" : "0 1px 2px rgba(27,33,20,0.06), 0 12px 28px rgba(27,33,20,0.08), 0 36px 72px rgba(27,33,20,0.12)" }),
  },
  cardRule: { position: "absolute", top: 0, left: 0, right: 0, height: 3, backgroundColor: th.c.gold },
  titleSplit: { fontSize: 39, lineHeight: 44, letterSpacing: -0.4, textAlign: "left" },
  titleAccent: { color: th.c.olive },
  titleRule: { backgroundColor: th.c.gold, width: 120, height: 3, borderRadius: 2, marginTop: th.space.sm, marginBottom: th.space.md },
  subtitleSplit: { fontSize: 15, lineHeight: 22, textAlign: "left", marginBottom: th.space.xl },
  rowSplit: { gap: th.space.xs },
  pressed: { opacity: 0.85 },
  fieldOn: { borderColor: th.c.olive, ...css({ boxShadow: th.scheme === "dark" ? "0 0 0 4px rgba(163,184,106,0.20)" : "0 0 0 4px rgba(79,95,42,0.14)" }) },
  edge: { position: "absolute", top: 0, bottom: 0, right: 0, width: 3, backgroundColor: th.c.gold },
  emblemSplit: { marginBottom: th.space.xl },
  passwordSplit: { borderWidth: 1, borderColor: th.c.line, borderRadius: 12, backgroundColor: th.c.bg },
  passwordBare: { minHeight: 50, borderWidth: 0, backgroundColor: "transparent", ...css({ outlineStyle: "none" }) },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: th.space.sm },
  labelSplit: { color: th.c.ink, fontSize: 14, lineHeight: 20, fontFamily: th.fonts.bodyBold },
  changeText: { color: th.c.olive, fontSize: 13, lineHeight: 20, fontFamily: th.fonts.bodyBold },
  inputSplit: { ...css({ outlineStyle: "none" }) },
  inputDone: { backgroundColor: th.c.surface2, color: th.c.muted },
  eyeSplit: { minWidth: 52, paddingHorizontal: th.space.md, borderWidth: 0, backgroundColor: "transparent" },
  buttonSplit: { marginTop: th.space.xl },
  footerSplit: { marginTop: th.space.xl },
  noticeSplit: { maxWidth: 432, borderWidth: 0, backgroundColor: "transparent", marginHorizontal: 0 },
  officialSplit: {
    alignSelf: "stretch",
    width: "56%",
    justifyContent: "center",
    marginBottom: 0,
    paddingHorizontal: th.space.xxl,
    overflow: "hidden",
  },
  emblemSealSplit: { width: 250, height: 168 },
  republicSplit: { fontSize: 16, marginTop: th.space.md },
  ministrySplit: { fontSize: 46, lineHeight: 52 },
  tricolorSplit: { width: 180, height: 6, marginTop: th.space.xl },
  officialCompact: { paddingTop: th.space.lg, paddingBottom: th.space.lg, marginBottom: th.space.lg },
  emblemCompact: { marginBottom: th.space.sm },
  emblemSealCompact: { width: 132, height: 88 },
  emblemSealTight: { width: 108, height: 72 },
  tricolorCompact: { marginTop: th.space.sm, height: 4 },
  cardCompact: { paddingVertical: th.space.md },
  titleCompact: { fontSize: 22, lineHeight: 26 },
  subtitleCompact: { marginBottom: th.space.sm },
  middle: { flexGrow: 1, justifyContent: "center", alignItems: "center", alignSelf: "stretch" },
  footer: { alignItems: "center", alignSelf: "stretch", gap: th.space.xs, marginTop: th.space.md },
  noticeCompact: { paddingVertical: th.space.xs },
  noticeTextTight: { fontSize: 11 },
  versionCompact: { marginTop: th.space.sm },
  brandFooterCompact: { marginTop: th.space.sm },
  officialSection: {
    alignSelf: "stretch",
    alignItems: "center",
    backgroundColor: th.c.forest,
    overflow: "hidden",
    paddingTop: th.space.xxl,
    paddingBottom: th.space.xl + 4,
    paddingHorizontal: th.space.xl,
    marginBottom: th.space.xl,
  },
  emblem: {
    borderRadius: th.radius.md,
    overflow: "hidden",
    marginBottom: th.space.lg,
  },
  emblemSeal: { width: 210, height: 142 },
  republicText: {
    color: th.c.gold,
    fontSize: 14,
    fontFamily: th.fonts.displaySemi,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    textAlign: "center",
  },
  ministryText: {
    color: th.c.onForest,
    fontSize: 30,
    lineHeight: 35,
    fontFamily: th.fonts.display,
    textAlign: "center",
    marginTop: th.space.xs,
  },
  tricolor: {
    flexDirection: "row",
    width: 132,
    height: 6,
    borderRadius: 3,
    overflow: "hidden",
    marginTop: th.space.lg,
  },
  tricolorStripe: { flex: 1 },
  goldRule: { position: "absolute", left: 0, right: 0, bottom: 0, height: 4, justifyContent: "space-between" },
  goldLine: { height: 1.5, backgroundColor: th.c.gold },
  card: {
    backgroundColor: th.c.surface,
    borderColor: th.c.line,
    borderWidth: 1,
    borderRadius: th.radius.xl,
    padding: th.space.lg,
    alignItems: "stretch",
    shadowColor: th.c.shadow,
    shadowOpacity: th.scheme === "dark" ? 0.4 : 0.08,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  title: { color: th.c.ink, fontSize: 30, lineHeight: 35, fontFamily: th.fonts.display, textAlign: "center" },
  subtitle: {
    color: th.c.muted,
    fontSize: 15,
    fontFamily: th.fonts.body,
    textAlign: "center",
    marginBottom: th.space.lg,
  },
  form: { alignItems: "stretch" },
  label: {
    color: th.c.ink,
    fontSize: 12,
    fontFamily: th.fonts.bodyBold,
    marginBottom: 6,
  },
  passwordLabel: { marginTop: th.space.lg },
  verifyRow: { flexDirection: "row", alignItems: "stretch" },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    backgroundColor: th.c.bg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: th.c.line,
    color: th.c.ink,
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.sm,
    fontSize: 15,
    fontFamily: th.fonts.body,
  },
  verifyButton: {
    justifyContent: "center",
    alignItems: "center",
    marginLeft: th.space.sm,
    borderRadius: th.radius.md,
    backgroundColor: th.c.gold,
    width: 52,
    minHeight: 52,
  },
  checkCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: th.c.ok,
    alignItems: "center",
    justifyContent: "center",
  },
  checkMark: { color: "#FFFFFF", fontSize: 13, fontFamily: th.fonts.bodyBold, lineHeight: 15 },
  identityRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: th.space.sm,
    gap: th.space.sm,
  },
  identityTexts: { flex: 1 },
  identityText: { color: th.c.ok, fontSize: 12, fontFamily: th.fonts.bodyBold },
  identityOrg: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body, marginTop: 2 },
  passwordRow: { flexDirection: "row", alignItems: "stretch" },
  passwordInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    backgroundColor: th.c.bg,
    borderTopLeftRadius: 12,
    borderBottomLeftRadius: 12,
    borderWidth: 1,
    borderRightWidth: 0,
    borderColor: th.c.line,
    color: th.c.ink,
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.sm,
    fontSize: 15,
    fontFamily: th.fonts.body,
  },
  eye: {
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: th.c.bg,
    borderTopRightRadius: 12,
    borderBottomRightRadius: 12,
    borderWidth: 1,
    borderColor: th.c.line,
    paddingHorizontal: th.space.lg,
    minWidth: 72,
  },
  error: {
    color: th.c.risk,
    fontSize: 12,
    fontFamily: th.fonts.body,
    textAlign: "center",
    marginTop: th.space.sm,
  },
  button: {
    backgroundColor: th.c.olive,
    borderRadius: th.radius.md,
    minHeight: 52,
    justifyContent: "center",
    alignItems: "center",
    marginTop: th.space.lg,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonRow: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  buttonText: { color: th.c.onOlive, fontSize: 15, fontFamily: th.fonts.bodyBold },
  notice: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    alignSelf: "center",
    maxWidth: 340,
    marginHorizontal: th.space.xl,
    paddingVertical: th.space.sm,
    paddingHorizontal: th.space.lg,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface2,
  },
  noticeText: {
    flex: 1,
    color: th.c.muted,
    fontSize: 12,
    fontFamily: th.fonts.body,
    lineHeight: 18,
  },
  version: {
    color: th.c.muted,
    fontSize: 11,
    fontFamily: th.fonts.body,
    textAlign: "center",
  },
  brandFooter: {
    marginTop: th.space.xxl,
    alignItems: "center",
    paddingHorizontal: th.space.xl,
    width: "100%",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: th.space.xs,
  },
  brandLogo: { width: 22, height: 22, marginRight: th.space.sm },
  brandName: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.bodyBold },
  copyright: { color: th.c.muted, fontSize: 11, fontFamily: th.fonts.body, textAlign: "center", lineHeight: 16 },
}));