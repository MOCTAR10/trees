import { BookOpen, ChevronRight, Info, LockKeyhole, LogOut, LucideIcon, Pencil } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { AccountSecurity, AuthUser, changeMyPassword, getMySecurity, updateMyNames } from "../api/client";
import AccountPage, { AccountBand, AccountKey } from "../components/AccountPage";
import { rankForRole } from "../components/RoleHeader";
import { frDate } from "../design/format";
import { SplitPane, useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Bullet, Button, KeyValue, RankStripes, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { FormField } from "./ministry/FormSheet";
import Panel from "./ministry/Panel";

const t = fr.profile;

interface Props {
  user: AuthUser;
  onLogout: () => void;
  onBack: () => void;
  onUserUpdate?: (user: AuthUser) => void;
  /** The session opened by a change of password replaces the current one. */
  onNewToken?: (token: string) => void | Promise<void>;
  onOpen?: (page: AccountKey) => void;
  /** Company or Ministry the account belongs to. */
  orgName?: string | null;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export default function ProfileScreen({ user, onLogout, onBack, onUserUpdate, onNewToken, onOpen, orgName }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const rank = rankForRole(user.role);
  const [editing, setEditing] = useState(false);
  const [first, setFirst] = useState(user.first_name ?? "");
  const [last, setLast] = useState(user.last_name ?? "");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(" ") || user.display_name;

  const save = async () => {
    if (!first.trim() || !last.trim()) {
      setMessage({ text: t.namesRequired, error: true });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const updated = await updateMyNames(first.trim(), last.trim());
      onUserUpdate?.({
        ...user,
        first_name: updated.first_name,
        last_name: updated.last_name,
        display_name: updated.display_name,
      });
      setEditing(false);
      setMessage({ text: t.namesSaved, error: false });
    } catch {
      setMessage({ text: t.namesError, error: true });
    } finally {
      setSaving(false);
    }
  };

  const identity = (
    <Panel title={t.identity}>
      {editing ? (
        <View style={s.form}>
          <FormField testID="profile-first-name" label={t.firstName} value={first} onChangeText={setFirst} autoCapitalize="words" autoComplete="given-name" />
          <FormField testID="profile-last-name" label={t.lastName} value={last} onChangeText={setLast} autoCapitalize="words" autoComplete="family-name" />
          <View style={s.actions}>
            <Button label={t.cancel} variant="secondary" compact onPress={() => setEditing(false)} />
            <Button testID="profile-save-names" label={t.saveNames} compact loading={saving} onPress={() => void save()} />
          </View>
        </View>
      ) : (
        <>
          <KeyValue label={t.firstName} value={user.first_name || "—"} />
          <KeyValue label={t.lastName} value={user.last_name || "—"} />
          <KeyValue label={t.email} value={user.email} />
          {user.matricule || user.role !== "company" ? <KeyValue label={t.matricule} value={user.matricule || t.matriculeNone} /> : null}
          <KeyValue label={t.organisation} value={orgName || "—"} testID="profile-org" />
          <Txt variant="caption" tone="muted">
            {t.correct[user.role]}
          </Txt>
          <Button
            testID="profile-edit-names"
            label={t.editNames}
            variant="secondary"
            compact
            onPress={() => {
              setFirst(user.first_name ?? "");
              setLast(user.last_name ?? "");
              setEditing(true);
              setMessage(null);
            }}
            icon={<Pencil size={16} color={theme.c.olive} />}
            style={s.start}
          />
        </>
      )}
      {message ? (
        <Txt variant="small" tone={message.error ? "risk" : "ok"} testID="profile-message">
          {message.text}
        </Txt>
      ) : null}
    </Panel>
  );

  const links = onOpen && !desktop ? (
    <Panel title={t.help} padded={false}>
      <LinkRow testID="profile-glossary" Icon={BookOpen} label={fr.glossary.entry} hint={fr.glossary.entryHint} onPress={() => onOpen("glossary")} />
      <LinkRow testID="profile-about" Icon={Info} label={fr.about.entry} hint={fr.about.entryHint} onPress={() => onOpen("about")} ruled />
    </Panel>
  ) : null;

  return (
    <AccountPage page="profile" onBack={onBack} onOpen={onOpen} testID="profile-screen">
      <AccountBand
        title={fullName}
        titleTestID="profile-name"
        mark={
          <View style={s.avatar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Txt variant="title" style={s.avatarText}>
              {initials(fullName)}
            </Txt>
          </View>
        }
      >
        <View style={s.roleRow}>
          {rank > 0 ? <RankStripes count={rank} color={theme.c.goldBright} /> : null}
          <Txt variant="small" style={s.soft}>
            {orgName && user.role !== "admin" ? `${fr.roles[user.role]} · ${orgName}` : orgName || fr.roles[user.role]}
          </Txt>
        </View>
      </AccountBand>
      <SplitPane
        gap={theme.space.lg}
        main={
          <>
            {identity}
            {onNewToken ? <SecurityPanel onNewToken={onNewToken} /> : null}
          </>
        }
        side={
          <>
            <Panel title={t.space} testID="profile-space">
              {t.can[user.role].map((line) => (
                <Bullet key={line}>{line}</Bullet>
              ))}
            </Panel>
            {links}
            <Button
              testID="profile-logout"
              label={fr.common.logout}
              variant="secondary"
              onPress={onLogout}
              icon={<LogOut size={18} color={theme.c.olive} />}
            />
          </>
        }
      />
    </AccountPage>
  );
}

function LinkRow({ Icon, label, hint, onPress, testID, ruled }: { Icon: LucideIcon; label: string; hint: string; onPress: () => void; testID: string; ruled?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [s.link, ruled && s.ruled, pressed && s.pressed]}>
      <View style={s.disc}>
        <Icon size={20} color={theme.c.olive} strokeWidth={1.7} />
      </View>
      <View style={s.flex}>
        <Txt bold>{label}</Txt>
        <Txt variant="caption" tone="muted">
          {hint}
        </Txt>
      </View>
      <ChevronRight size={18} color={theme.c.muted} />
    </Pressable>
  );
}

/** Everyone replaces the password they were given; their other devices sign in again. */
function SecurityPanel({ onNewToken }: { onNewToken: (token: string) => void | Promise<void> }) {
  const theme = useTheme();
  const s = useStyles();
  const p = t.password;
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  const [facts, setFacts] = useState<AccountSecurity | null | undefined>(undefined);
  const load = useCallback(async () => {
    try {
      setFacts(await getMySecurity());
    } catch {
      setFacts(null);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const fact = (value: string | null | undefined, none: string) =>
    facts === undefined ? "…" : facts === null ? t.securityError : value ? frDate(value) : none;

  const toggle = (value: boolean) => {
    setOpen(value);
    setCurrent("");
    setNext("");
    setAgain("");
  };
  const save = async () => {
    if (next.length < 8 || next !== again) {
      setMessage({ text: next.length < 8 ? p.short : p.differ, error: true });
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const { access_token: token } = await changeMyPassword(current, next);
      await onNewToken(token);
      toggle(false);
      setMessage({ text: p.done, error: false });
      void load();
    } catch (err) {
      setMessage({ text: err instanceof Error && err.message ? err.message : p.error, error: true });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel title={t.security} testID="profile-security">
      <KeyValue label={t.lastLogin} value={fact(facts?.last_login_at, t.lastLoginNone)} testID="security-last-login" />
      <KeyValue label={t.passwordChanged} value={fact(facts?.password_changed_at, t.passwordNever)} testID="security-password-date" />
      <Txt variant="caption" tone="muted">
        {t.securityNote}
      </Txt>
      {open ? (
        <View style={s.form}>
          <FormField testID="password-current" label={p.current} value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" />
          <FormField testID="password-next" label={p.next} value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" />
          <FormField testID="password-again" label={p.again} value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" />
          <View style={s.actions}>
            <Button label={t.cancel} variant="secondary" compact onPress={() => toggle(false)} />
            <Button testID="password-save" label={p.save} compact disabled={!current || !next} loading={saving} onPress={() => void save()} />
          </View>
        </View>
      ) : (
        <Button
          testID="password-open"
          label={p.change}
          variant="secondary"
          compact
          onPress={() => {
            toggle(true);
            setMessage(null);
          }}
          icon={<LockKeyhole size={16} color={theme.c.olive} />}
          style={s.start}
        />
      )}
      {message ? (
        <Txt variant="small" tone={message.error ? "risk" : "ok"} testID="password-message">
          {message.text}
        </Txt>
      ) : null}
    </Panel>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: th.c.forest,
    borderWidth: 2,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { color: th.c.goldBright },
  roleRow: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  soft: { color: th.c.onForestMuted, flexShrink: 1 },
  form: { gap: th.space.md, width: "100%", maxWidth: 460 },
  actions: { flexDirection: "row", gap: th.space.sm },
  start: { alignSelf: "flex-start", marginTop: th.space.xs },
  link: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 64, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  ruled: { borderTopWidth: 1, borderTopColor: th.c.line },
  pressed: { opacity: 0.7 },
  disc: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: th.c.oliveSoft },
}));
