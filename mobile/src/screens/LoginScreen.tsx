import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import Constants from "expo-constants";
import { ArrowRight, Eye, EyeOff, Fingerprint, LockKeyhole, LogIn } from "lucide-react-native";

import { checkEmail, EmailCheckResponse, getMe, login, setAuthToken } from "../api/client";
import { fr } from "../i18n/fr";
import { Session } from "../storage/session";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import ContourBackdrop from "../web/ContourBackdrop";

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
  const split = width >= 900 && width > height;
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
  const [showPassword, setShowPassword] = useState(false);
  const [verified, setVerified] = useState(false);
  const [checking, setChecking] = useState(false);
  const [identity, setIdentity] = useState<EmailCheckResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cardWidth = Math.min(width - th.space.xl * 2, split ? 380 : 360);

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
      setError(fr.auth.emailNotFound);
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
            !split && { minHeight: typing ? 0 : Math.round(tallest.current * (tight ? 0.38 : 0.42)), justifyContent: "center" },
            typing && !split && styles.officialTyping,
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
            {split ? <View style={styles.forestShade} /> : null}
          </View>
          <View style={[styles.emblem, compact && styles.emblemCompact]}>
            <Image
              source={LEAF_LOGO}
              style={[
                styles.emblemSeal,
                compact && !split && styles.emblemSealCompact,
                (tight || typing) && !split && styles.emblemSealTight,
                split && styles.emblemSealSplit,
              ]}
              resizeMode="contain"
            />
          </View>
          <Text style={[styles.republicText, split && styles.republicSplit]}>{fr.auth.republic}</Text>
          <Text style={[styles.ministryText, compact && !split && styles.ministryCompact, split && styles.ministrySplit]}>
            {fr.auth.official}
          </Text>
          <View style={[styles.tricolor, compact && !split && styles.tricolorCompact, split && styles.tricolorSplit]}>
            <View style={[styles.tricolorStripe, { backgroundColor: FLAG.green }]} />
            <View style={[styles.tricolorStripe, { backgroundColor: FLAG.gold }]} />
            <View style={[styles.tricolorStripe, { backgroundColor: FLAG.blue }]} />
          </View>
          {split ? null : (
            <View style={styles.goldRule}>
              <View style={styles.goldLine} />
              <View style={styles.goldLine} />
            </View>
          )}
        </View>
  );

  const footer = (
          <View style={[styles.footer, split && styles.footerSplit]} testID="login-footer">
              <View style={[styles.notice, compact && styles.noticeCompact, split && styles.noticeSplit]}>
                <LockKeyhole size={tight ? 14 : 16} color={th.c.muted} strokeWidth={2} />
                <Text style={[styles.noticeText, tight && styles.noticeTextTight]}>{fr.auth.footer}</Text>
              </View>
              <Text style={[styles.version, split && styles.versionSplit]}>{`${fr.auth.version(Constants.expoConfig?.version ?? "—")} · ${fr.auth.copyright}`}</Text>
            </View>
  );

  return (
    <KeyboardAvoidingView
      style={[styles.screen, split && styles.screenSplit, lift > 0 && { paddingBottom: lift }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {split ? header : null}
      <View style={styles.formSide}>
      {split ? <ContourBackdrop fine /> : null}
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[styles.scroll, compact && styles.scrollCompact, split && styles.scrollSplit]}
        keyboardShouldPersistTaps="handled"
        bounces={false}
      >
        {split ? null : header}

        <View style={styles.middle} onLayout={(e) => (formY.current = e.nativeEvent.layout.y)}>
        <View style={[styles.card, compact && styles.cardCompact, split && styles.cardSplit, { width: cardWidth }]}>
          <Text style={[styles.title, compact && styles.titleCompact, split && styles.titleSplit]}>{fr.appTitle}</Text>
          <Text style={[styles.subtitle, compact && styles.subtitleCompact, split && styles.subtitleSplit]}>{fr.auth.subtitle}</Text>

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
            <View style={styles.verifyRow}>
              <TextInput
                style={[styles.input, split && styles.inputSplit, split && verified && styles.inputDone]}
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
                autoFocus={split}
                accessibilityLabel={fr.auth.email}
              />
              {split ? null : (
              <TouchableOpacity
                style={styles.verifyButton}
                testID="verify-button"
                onPress={verifyEmail}
                disabled={checking}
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
              </TouchableOpacity>
              )}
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
                <Text style={[styles.label, styles.passwordLabel, split && styles.labelSplit]}>{fr.auth.password}</Text>
                <View style={styles.passwordRow}>
                  <TextInput
                    style={[styles.passwordInput, split && styles.inputSplit]}
                    autoFocus={split}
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

            {split && !verified ? (
              <TouchableOpacity
                testID="verify-button"
                style={[styles.button, styles.buttonSplit, checking && styles.buttonDisabled]}
                onPress={verifyEmail}
                disabled={checking}
                accessibilityRole="button"
                accessibilityLabel={fr.auth.nextStep}
                accessibilityState={{ disabled: checking }}
              >
                {checking ? (
                  <ActivityIndicator color={th.c.onOlive} />
                ) : (
                  <View style={styles.buttonRow}>
                    <Text style={styles.buttonText}>{fr.auth.nextStep}</Text>
                    <ArrowRight size={18} color={th.c.onOlive} strokeWidth={2} />
                  </View>
                )}
              </TouchableOpacity>
            ) : null}

            {verified ? (
              <TouchableOpacity
                style={[styles.button, split && styles.buttonSplit, busy && styles.buttonDisabled]}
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
              </TouchableOpacity>
            ) : null}
          </View>
        </View>

          {split ? null : footer}
        </View>
        {split ? footer : null}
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
  scrollSplit: { paddingTop: th.space.xxl, paddingHorizontal: th.space.xxl, paddingBottom: th.space.xl },
  cardSplit: { padding: 0, paddingVertical: 0, borderWidth: 0, borderRadius: 0, backgroundColor: "transparent", shadowOpacity: 0, elevation: 0 },
  titleSplit: { fontSize: 30, lineHeight: 36, textAlign: "left" },
  subtitleSplit: { fontSize: 15, lineHeight: 22, textAlign: "left", marginBottom: th.space.xxl },
  labelRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: th.space.sm },
  labelSplit: { color: th.c.ink, fontSize: 14, lineHeight: 20, fontFamily: th.fonts.bodyBold },
  changeText: { color: th.c.olive, fontSize: 13, lineHeight: 20, fontFamily: th.fonts.bodyBold },
  inputSplit: { minHeight: 48, backgroundColor: th.c.surface, outlineColor: th.c.olive },
  versionSplit: { textAlign: "left", alignSelf: "stretch", paddingLeft: 24 },
  inputDone: { backgroundColor: th.c.surface2, color: th.c.muted },
  eyeSplit: { minWidth: 48, paddingHorizontal: th.space.md, backgroundColor: th.c.surface, borderLeftWidth: 0 },
  buttonSplit: { minHeight: 48, marginTop: th.space.xl },
  footerSplit: { alignSelf: "center", width: 380, maxWidth: "100%", marginTop: th.space.xl, paddingTop: th.space.md, borderTopWidth: 1, borderTopColor: th.c.line },
  noticeSplit: { maxWidth: 380, borderWidth: 0, backgroundColor: "transparent", marginHorizontal: 0, paddingHorizontal: 0, alignItems: "flex-start" },
  officialSplit: {
    alignSelf: "stretch",
    width: "56%",
    justifyContent: "center",
    marginBottom: 0,
    paddingHorizontal: th.space.xxl,
    borderRightWidth: 3,
    borderRightColor: th.c.gold,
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
  ministryCompact: { fontSize: 24, lineHeight: 28 },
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
  title: { color: th.c.ink, fontSize: 26, lineHeight: 30, fontFamily: th.fonts.display, textAlign: "center" },
  subtitle: {
    color: th.c.muted,
    fontSize: 15,
    fontFamily: th.fonts.body,
    textAlign: "center",
    marginBottom: th.space.md,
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