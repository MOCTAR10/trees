import { Building2, ChevronRight, Pencil, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";

import { AdminUser, OrganisationEntry, Role, updateUser, UserChanges } from "../../api/client";
import { frDate } from "../../design/format";
import { useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, KeyValue, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { EMAIL } from "./CreateAccount";
import { Chip, FormField } from "./FormSheet";
import OrgPicker from "./OrgPicker";
import OrgSeal from "./OrgSeal";

const t = fr.ministry;
const u = t.users;

type Action = "link" | "access" | "password" | "identity";
type Draft = { first: string; last: string; email: string; matricule: string; role: Role };

interface Props {
  user: AdminUser;
  /** The signed-in person's own account. */
  self: boolean;
  orgs: OrganisationEntry[];
  onClose: () => void;
  onChanged: () => void;
  onOpenOrganisation?: (id: number) => void;
}

/** One account: who holds it, for which organisation, and its access. */
export default function AccountSheet({ user, self, orgs, onClose, onChanged, onOpenOrganisation }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const dialog = useDialog(560, "lg");
  const [org, setOrg] = useState<number | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<Action | null>(null);
  const [done, setDone] = useState<"password" | "identity" | null>(null);
  const [asking, setAsking] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOrg(null);
    setPassword("");
    setDone(null);
    setAsking(false);
    setDraft(null);
    setError(null);
  }, [user.id]);

  const save = async (kind: Action, changes: UserChanges) => {
    setBusy(kind);
    setError(null);
    setDone(null);
    try {
      await updateUser(user.id, changes);
      if (kind === "password") {
        setPassword("");
        setDone(kind);
      } else {
        if (kind === "identity") {
          setDraft(null);
          setDone(kind);
        }
        setAsking(false);
        onChanged();
      }
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.saveError);
    } finally {
      setBusy(null);
    }
  };

  const edit = () => {
    const words = user.display_name.split(" ");
    setDone(null);
    setError(null);
    setDraft({
      first: user.first_name ?? words[0] ?? "",
      last: user.last_name ?? words.slice(1).join(" "),
      email: user.email,
      matricule: user.matricule ?? "",
      role: user.role,
    });
  };
  const saveIdentity = (d: Draft) => {
    const first = d.first.trim();
    const last = d.last.trim();
    if (!first || !last || !EMAIL.test(d.email.trim())) {
      setError(first && last ? u.missing.email : u.missing.name);
      return;
    }
    void save("identity", {
      first_name: first,
      last_name: last,
      display_name: `${first} ${last}`,
      email: d.email.trim(),
      matricule: d.matricule.trim(),
      ...(d.role !== user.role ? { role: d.role } : null),
    });
  };

  const ministry = user.role === "admin";
  const orgId = user.organization_id;

  return (
    <Modal visible transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID="account-sheet">
          <View style={s.head}>
            <OrgSeal name={user.display_name} />
            <View style={s.flex}>
              <Txt variant="heading" tone="onForest" accessibilityRole="header">
                {user.display_name}
              </Txt>
              <Txt variant="small" style={s.soft}>
                {self ? `${u.roles[user.role]} · ${u.you}` : u.roles[user.role]}
              </Txt>
            </View>
            <Pressable testID="account-close" onPress={onClose} accessibilityRole="button" accessibilityLabel={u.close} hitSlop={8} style={s.close}>
              <X size={20} color={theme.c.onForest} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            {draft ? (
              <View style={s.block}>
                <View style={s.pair}>
                  <View style={s.flex}>
                    <FormField testID="account-edit-first" label={t.firstName} value={draft.first} onChangeText={(first) => setDraft({ ...draft, first })} autoCapitalize="words" />
                  </View>
                  <View style={s.flex}>
                    <FormField testID="account-edit-last" label={t.lastName} value={draft.last} onChangeText={(last) => setDraft({ ...draft, last })} autoCapitalize="words" />
                  </View>
                </View>
                <FormField
                  testID="account-edit-email"
                  label={t.accountEmail}
                  value={draft.email}
                  onChangeText={(email) => setDraft({ ...draft, email })}
                  autoCapitalize="none"
                  keyboardType="email-address"
                />
                <FormField testID="account-edit-matricule" label={t.matricule} value={draft.matricule} onChangeText={(matricule) => setDraft({ ...draft, matricule })} autoCapitalize="characters" />
                {ministry || orgId == null ? null : (
                  <View style={s.chips} accessibilityLabel={t.accountRole}>
                    {(["operator", "company"] as Role[]).map((role) => (
                      <Chip key={role} testID={`account-edit-role-${role}`} label={u.roles[role]} on={draft.role === role} onPress={() => setDraft({ ...draft, role })} />
                    ))}
                  </View>
                )}
                <View style={s.pair}>
                  <Button label={t.cancel} variant="secondary" compact onPress={() => setDraft(null)} style={s.flex} />
                  <Button testID="account-edit-save" label={u.save} compact loading={busy === "identity"} onPress={() => saveIdentity(draft)} style={s.flex} />
                </View>
              </View>
            ) : (
              <View style={s.block}>
                <View>
                  <KeyValue label={u.email} value={user.email} />
                  {user.matricule ? <KeyValue label={u.matricule} value={user.matricule} /> : null}
                  {user.created_at ? <KeyValue label={u.since} value={frDate(user.created_at)} /> : null}
                  <KeyValue label={u.lastLogin} value={user.last_login_at ? frDate(user.last_login_at) : u.neverIn} testID="account-last-login" />
                </View>
                <Button testID="account-edit" label={u.edit} variant="secondary" compact icon={<Pencil size={16} color={theme.c.olive} />} onPress={edit} style={s.start} />
                {done === "identity" ? (
                  <Txt variant="small" tone="ok">
                    {u.saved}
                  </Txt>
                ) : null}
              </View>
            )}
            {ministry ? null : orgId != null ? (
              <Pressable
                testID="account-org"
                disabled={!onOpenOrganisation}
                onPress={() => onOpenOrganisation?.(orgId)}
                accessibilityRole="button"
                accessibilityLabel={`${u.openOrg} : ${user.organization_name}`}
                style={(state) => [s.org, (state as { hovered?: boolean }).hovered && s.orgHover]}
              >
                <Building2 size={20} color={theme.c.olive} strokeWidth={1.7} />
                <View style={s.flex}>
                  <Txt variant="small" bold>
                    {user.organization_name}
                  </Txt>
                  {onOpenOrganisation ? (
                    <Txt variant="caption" tone="muted">
                      {u.openOrg}
                    </Txt>
                  ) : null}
                </View>
                {onOpenOrganisation ? <ChevronRight size={16} color={theme.c.muted} /> : null}
              </Pressable>
            ) : (
              <View style={s.block}>
                <Txt variant="small">{u.linkHint}</Txt>
                <OrgPicker orgs={orgs} value={org} onChange={setOrg} />
                <Button
                  testID="account-link"
                  label={u.link}
                  compact
                  disabled={org == null}
                  loading={busy === "link"}
                  onPress={() => org != null && void save("link", { organization_id: org })}
                />
              </View>
            )}
            <View style={s.block}>
              <FormField
                testID="account-password"
                label={u.password}
                placeholder={u.passwordHint}
                value={password}
                onChangeText={(v) => {
                  setPassword(v);
                  setDone(null);
                }}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
              />
              {password ? (
                <Button
                  testID="account-password-save"
                  label={u.passwordSave}
                  variant="secondary"
                  compact
                  disabled={password.length < 8}
                  loading={busy === "password"}
                  onPress={() => void save("password", { password })}
                />
              ) : null}
              {done === "password" ? (
                <Txt variant="small" tone="ok">
                  {u.passwordDone}
                </Txt>
              ) : null}
            </View>
            <View style={s.block}>
              <Txt variant="caption" tone="muted">
                {self ? u.selfHint : user.is_active ? u.suspendHint : u.restoreHint}
              </Txt>
              {self ? null : (
                <Button
                  testID="account-access"
                  label={!user.is_active ? u.restore : asking ? u.suspendAsk : u.suspend}
                  variant={!user.is_active ? "primary" : asking ? "danger" : "secondary"}
                  compact
                  loading={busy === "access"}
                  onPress={() => (user.is_active && !asking ? setAsking(true) : void save("access", { is_active: !user.is_active }))}
                />
              )}
            </View>
          </ScrollView>
          {error ? (
            <Txt variant="small" tone="risk" style={s.error}>
              {error}
            </Txt>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  soft: { color: th.c.onForestMuted },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "90%", backgroundColor: th.c.bg, borderTopLeftRadius: th.radius.xl, borderTopRightRadius: th.radius.xl, overflow: "hidden" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    padding: th.space.lg,
    backgroundColor: th.c.forestDeep,
    borderBottomWidth: 3,
    borderBottomColor: th.c.gold,
  },
  close: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  body: { padding: th.space.lg, gap: th.space.lg },
  block: { gap: th.space.sm },
  pair: { flexDirection: "row", gap: th.space.md },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.xs },
  start: { alignSelf: "flex-start" },
  org: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    padding: th.space.md,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  orgHover: { borderColor: th.c.gold, backgroundColor: th.c.surface2 },
  error: { paddingHorizontal: th.space.lg, paddingBottom: th.space.lg },
}));
