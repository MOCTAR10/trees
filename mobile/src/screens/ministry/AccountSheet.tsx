import { Building2, ChevronRight, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";

import { AdminUser, OrganisationEntry, updateUser } from "../../api/client";
import { frDate } from "../../design/format";
import { useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, KeyValue, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { FormField } from "./FormSheet";
import OrgPicker from "./OrgPicker";
import OrgSeal from "./OrgSeal";

const t = fr.ministry;
const u = t.users;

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
  const [busy, setBusy] = useState<"link" | "access" | "password" | null>(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setOrg(null);
    setPassword("");
    setDone(false);
    setError(null);
  }, [user.id]);

  const save = async (kind: "link" | "access" | "password", changes: Parameters<typeof updateUser>[1]) => {
    setBusy(kind);
    setError(null);
    setDone(false);
    try {
      await updateUser(user.id, changes);
      if (kind === "password") {
        setPassword("");
        setDone(true);
      } else onChanged();
    } catch {
      setError(t.saveError);
    } finally {
      setBusy(null);
    }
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
            <View>
              <KeyValue label={u.email} value={user.email} />
              {user.matricule ? <KeyValue label={u.matricule} value={user.matricule} /> : null}
              {user.created_at ? <KeyValue label={u.since} value={frDate(user.created_at)} /> : null}
            </View>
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
                  setDone(false);
                }}
                secureTextEntry
                autoComplete="new-password"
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
              {done ? (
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
                  label={user.is_active ? u.suspend : u.restore}
                  variant={user.is_active ? "danger" : "primary"}
                  compact
                  loading={busy === "access"}
                  onPress={() => void save("access", { is_active: !user.is_active })}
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
