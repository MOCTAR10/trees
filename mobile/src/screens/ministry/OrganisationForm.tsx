import { Factory, Layers, LucideIcon, Ship, TreePine, Trees, Users } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { createOrganisation, listOrgProfiles, OrganisationEntry, OrganisationInput, OrgProfileDefinition, updateOrganisation } from "../../api/client";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { FormField, FormSheet } from "./FormSheet";

const t = fr.ministry;
const f = t.orgForm;

const PROFILE_ICON: Record<string, LucideIcon> = {
  exploitant_forestier: TreePine,
  transformateur: Factory,
  integre: Trees,
  negoce_export: Ship,
  foret_communautaire: Users,
};

type Field = "name" | "legal_form" | "tax_id" | "registration_no" | "email" | "phone" | "address";
const BLANK: Record<Field, string> = { name: "", legal_form: "", tax_id: "", registration_no: "", email: "", phone: "", address: "" };

interface Props {
  visible: boolean;
  /** The organisation to correct; without it the form registers a new one. */
  org?: OrganisationEntry;
  onClose: () => void;
  onDone: (id: number) => void;
}

/** Identity of an organisation: the same form registers it and corrects it. */
export default function OrganisationForm({ visible, org, onClose, onDone }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const [profiles, setProfiles] = useState<OrgProfileDefinition[]>([]);
  const [values, setValues] = useState(BLANK);
  const [profile, setProfile] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setValues(
      org
        ? {
            name: org.name,
            legal_form: org.legal_form ?? "",
            tax_id: org.tax_id ?? "",
            registration_no: org.registration_no ?? "",
            email: org.email ?? "",
            phone: org.phone ?? "",
            address: org.address ?? "",
          }
        : BLANK,
    );
    setProfile(org?.profile_code ?? null);
    setError(null);
    listOrgProfiles()
      .then(setProfiles)
      .catch(() => setError(f.profilesError));
  }, [visible, org]);

  const submit = async () => {
    if (!values.name.trim() || !profile) {
      setError(values.name.trim() ? f.profileRequired : f.nameRequired);
      return;
    }
    setBusy(true);
    setError(null);
    const input: OrganisationInput = { profile_code: profile };
    (Object.keys(BLANK) as Field[]).forEach((key) => {
      input[key] = values[key].trim() || null;
    });
    try {
      const id = org ? (await updateOrganisation(org.id, input), org.id) : (await createOrganisation({ ...input, name: values.name.trim() })).organization.id;
      onClose();
      onDone(id);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.saveError);
    } finally {
      setBusy(false);
    }
  };

  const field = (key: Field, label: string, more: object = {}) => (
    <FormField testID={`org-form-${key}`} label={label} value={values[key]} onChangeText={(v) => setValues((all) => ({ ...all, [key]: v }))} {...more} />
  );
  const offered = org ? profiles.filter((p) => p.org_type === org.org_type) : profiles;

  return (
    <FormSheet
      visible={visible}
      title={org ? f.edit : t.newOrg}
      onClose={onClose}
      onSubmit={() => void submit()}
      busy={busy}
      error={error}
      testID="org-form"
      submitLabel={org ? f.save : t.create}
    >
      {field("name", t.orgName)}
      <Txt variant="caption" tone="muted">
        {t.orgProfile}
      </Txt>
      <View style={s.profiles} accessibilityRole="radiogroup" accessibilityLabel={t.orgProfile}>
        {offered.map((p) => {
          const on = profile === p.code;
          const Icon = PROFILE_ICON[p.code] ?? Layers;
          return (
            <Pressable
              key={p.code}
              testID={`org-form-profile-${p.code}`}
              onPress={() => setProfile(p.code)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={(state) => [s.profile, (state as { hovered?: boolean }).hovered && s.profileHover, on && s.profileOn]}
            >
              <Icon size={20} color={on ? theme.c.goldBright : theme.c.olive} strokeWidth={1.7} />
              <View style={s.flex}>
                <Txt variant="small" bold tone={on ? "onForest" : "ink"}>
                  {p.label}
                </Txt>
                {p.description ? (
                  <Txt variant="caption" tone="muted" style={on && s.soft}>
                    {p.description}
                  </Txt>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      {org && profile !== org.profile_code ? (
        <Txt variant="caption" tone="muted" testID="org-form-profile-note">
          {f.profileNote}
        </Txt>
      ) : null}
      <Txt variant="caption" bold style={s.optional}>
        {f.optional}
      </Txt>
      <View style={s.pair}>
        <View style={s.half}>{field("tax_id", f.taxId, { autoCapitalize: "characters" })}</View>
        <View style={s.half}>{field("registration_no", f.registration, { autoCapitalize: "characters" })}</View>
      </View>
      <View style={s.pair}>
        <View style={s.half}>{field("legal_form", f.legalForm, { placeholder: f.legalFormHint })}</View>
        <View style={s.half}>{field("phone", f.phone, { keyboardType: "phone-pad" })}</View>
      </View>
      {field("email", f.email, { autoCapitalize: "none", keyboardType: "email-address" })}
      {field("address", f.address)}
    </FormSheet>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  soft: { color: th.c.onForestMuted },
  profiles: { gap: th.space.xs },
  profile: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    padding: th.space.md,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  profileHover: { borderColor: th.c.gold },
  profileOn: { backgroundColor: th.c.forest, borderColor: th.c.forest },
  optional: { marginTop: th.space.sm },
  pair: { flexDirection: "row", gap: th.space.md },
  half: { flex: 1, minWidth: 0 },
}));
