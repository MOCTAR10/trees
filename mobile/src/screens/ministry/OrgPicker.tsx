import { Check } from "lucide-react-native";
import React, { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";

import { OrganisationEntry } from "../../api/client";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { normalize } from "../../utils/text";
import { FormField } from "./FormSheet";
import { THIN_SCROLL } from "./StickyBand";

const t = fr.ministry;

/** One organisation chosen in the directory, found by its name. */
export default function OrgPicker({ orgs, value, onChange }: { orgs: OrganisationEntry[]; value: number | null; onChange: (id: number) => void }) {
  const theme = useTheme();
  const s = useStyles();
  const [query, setQuery] = useState("");
  const q = normalize(query.trim());
  const found = q ? orgs.filter((o) => normalize(o.name).includes(q)) : orgs;
  return (
    <View style={s.picker}>
      <FormField testID="org-pick-search" label={t.users.chooseOrg} placeholder={t.users.searchOrg} value={query} onChangeText={setQuery} />
      <ScrollView style={[s.list, THIN_SCROLL]} nestedScrollEnabled keyboardShouldPersistTaps="handled" accessibilityRole="radiogroup">
        {found.map((o, i) => {
          const on = o.id === value;
          return (
            <Pressable
              key={o.id}
              testID={`org-pick-${o.id}`}
              onPress={() => onChange(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              style={(state) => [s.row, i > 0 && s.rule, (state as { hovered?: boolean }).hovered && s.hover, on && s.on]}
            >
              <View style={s.flex}>
                <Txt variant="small" bold={on} tone={on ? "onForest" : "ink"}>
                  {o.name}
                </Txt>
                <Txt variant="caption" tone="muted" style={on && s.soft}>
                  {o.profile_label ?? t.orgTypeOne[o.org_type]}
                </Txt>
              </View>
              {on ? <Check size={18} color={theme.c.goldBright} /> : null}
            </Pressable>
          );
        })}
        {found.length === 0 ? (
          <Txt variant="small" tone="muted" style={s.empty}>
            {t.users.noOrgFound}
          </Txt>
        ) : null}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  picker: { gap: th.space.sm },
  list: { maxHeight: 212, borderWidth: 1, borderColor: th.c.line, borderRadius: th.radius.md, backgroundColor: th.c.surface },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 52, paddingHorizontal: th.space.md, paddingVertical: 6 },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  hover: { backgroundColor: th.c.surface2 },
  on: { backgroundColor: th.c.forest },
  soft: { color: th.c.onForestMuted },
  empty: { padding: th.space.md },
}));
