import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { createOrganisationAccount, createUser, OrganisationEntry, Role } from "../../api/client";
import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { Chip, FormField, FormSheet } from "./FormSheet";
import OrgPicker from "./OrgPicker";

const t = fr.ministry;
export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

interface Props {
  visible: boolean;
  /** Organisation of the account; without it the form asks for it, and can also open a Ministry account. */
  orgId?: number;
  orgs?: OrganisationEntry[];
  onClose: () => void;
  onDone: () => void;
}

/** Opens a login. An agent or a manager always belongs to an organisation. */
export default function CreateAccount({ visible, orgId, orgs = [], onClose, onDone }: Props) {
  const s = useStyles();
  const [role, setRole] = useState<Role>("operator");
  const [org, setOrg] = useState<number | null>(null);
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [matricule, setMatricule] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const roles: Role[] = orgId == null ? ["operator", "company", "admin"] : ["operator", "company"];

  useEffect(() => {
    if (!visible) return;
    setRole("operator");
    setOrg(null);
    setFirst("");
    setLast("");
    setEmail("");
    setPassword("");
    setMatricule("");
    setError(null);
  }, [visible]);

  const submit = async () => {
    const holder = orgId ?? org;
    const m = t.users.missing;
    const missing =
      role !== "admin" && holder == null
        ? m.org
        : !first.trim() || !last.trim()
          ? m.name
          : !EMAIL.test(email.trim())
            ? m.email
            : password.length < 8
              ? m.password
              : null;
    if (missing) {
      setError(missing);
      return;
    }
    setBusy(true);
    setError(null);
    const person = {
      email: email.trim(),
      password,
      first_name: first.trim() || undefined,
      last_name: last.trim() || undefined,
      matricule: matricule.trim() || undefined,
    };
    try {
      if (role === "admin") await createUser({ ...person, role });
      else if (holder != null) await createOrganisationAccount(holder, { ...person, role });
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.saveError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet visible={visible} title={t.createAccount} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="account-create">
      <Txt variant="caption" tone="muted">
        {t.accountRole}
      </Txt>
      <View style={s.chips}>
        {roles.map((k) => (
          <Chip key={k} testID={`account-create-role-${k}`} label={t.users.roles[k]} on={role === k} onPress={() => setRole(k)} />
        ))}
      </View>
      <Txt variant="caption" tone="muted">
        {t.users.roleHints[role]}
      </Txt>
      {orgId == null && role !== "admin" ? <OrgPicker orgs={orgs} value={org} onChange={setOrg} /> : null}
      <View style={s.pair}>
        <View style={s.half}>
          <FormField testID="account-create-first" label={t.firstName} value={first} onChangeText={setFirst} autoCapitalize="words" />
        </View>
        <View style={s.half}>
          <FormField testID="account-create-last" label={t.lastName} value={last} onChangeText={setLast} autoCapitalize="words" />
        </View>
      </View>
      <FormField
        testID="account-create-email"
        label={t.accountEmail}
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        keyboardType="email-address"
        autoComplete="off"
      />
      <FormField
        testID="account-create-password"
        label={t.accountPassword}
        value={password}
        onChangeText={setPassword}
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="off"
      />
      <FormField testID="account-create-matricule" label={t.matricule} value={matricule} onChangeText={setMatricule} autoCapitalize="characters" />
    </FormSheet>
  );
}

const useStyles = makeStyles((th) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.xs },
  pair: { flexDirection: "row", gap: th.space.md },
  half: { flex: 1, minWidth: 0 },
}));
