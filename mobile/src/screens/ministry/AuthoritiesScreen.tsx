import { Compass } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, RefreshControl, ScrollView, View } from "react-native";

import { AuthorityEntry, getAuthorityCompass } from "../../api/client";
import { CardGrid } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Bullet, Card, EmptyState, Pill, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

const t = fr.authorities;

/** Legal compass: the documents each administration delivers, their legal basis, what to verify. */
export default function AuthoritiesScreen() {
  const theme = useTheme();
  const s = useStyles();
  const [rows, setRows] = useState<AuthorityEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const data = await getAuthorityCompass();
      setRows(data.authorities);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={loading && rows.length > 0} onRefresh={() => void load()} />}
      testID="authorities-screen"
    >
      <View style={s.intro}>
        <Compass size={20} color={theme.c.goldInk} />
        <Txt variant="small" style={s.flex}>
          {t.intro}
        </Txt>
      </View>
      {loading && rows.length === 0 ? <ActivityIndicator color={theme.c.olive} /> : null}
      {error ? (
        <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
      ) : null}
      <CardGrid gap={theme.space.md} minColumnWidth={440} maxColumns={2}>
      {rows.map((a) => (
        <Card key={a.code} testID={`authority-${a.code}`}>
          <View style={s.row}>
            <Txt variant="heading" style={s.code}>
              {a.code}
            </Txt>
            <Pill tone={a.pending ? "warn" : "neutral"} label={t.pending(a.pending)} />
          </View>
          <Txt variant="small" bold>
            {a.name}
          </Txt>
          <Txt variant="caption" tone="muted">
            {a.mission}
          </Txt>
          {a.documents.length ? (
            <View testID={`authority-docs-${a.code}`}>
              <Txt variant="label" tone="muted" style={s.section}>
                {t.documents}
              </Txt>
              {a.documents.map((d) => (
                <View key={d.code} style={s.doc}>
                  <Txt variant="small" style={s.flex}>
                    {d.label}
                  </Txt>
                  <Txt variant="caption" tone="muted" style={s.ref}>
                    {[d.legal_ref, d.validity_months ? t.validity(d.validity_months) : null].filter(Boolean).join(" · ")}
                  </Txt>
                </View>
              ))}
            </View>
          ) : null}
          <Txt variant="label" tone="muted" style={s.section}>
            {t.actions}
          </Txt>
          {a.actions.map((x) => (
            <Bullet key={x}>{x}</Bullet>
          ))}
          {a.controls.length ? (
            <Txt variant="caption" tone="muted">
              {`${t.controls} : ${a.controls.map((c) => fr.ministry.controlTypes[c as keyof typeof fr.ministry.controlTypes] ?? c).join(", ")}`}
            </Txt>
          ) : null}
        </Card>
      ))}
      </CardGrid>
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.bg },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  flex: { flex: 1 },
  intro: {
    flexDirection: "row",
    gap: th.space.sm,
    alignItems: "flex-start",
    backgroundColor: th.c.goldSoft,
    borderColor: th.c.gold,
    borderWidth: 1,
    borderRadius: th.radius.md,
    padding: th.space.md,
  },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: th.space.sm },
  code: { letterSpacing: 0.5 },
  section: { marginTop: th.space.xs },
  doc: { flexDirection: "row", alignItems: "baseline", gap: th.space.md, paddingVertical: 5, borderTopWidth: 1, borderTopColor: th.c.line },
  ref: { textAlign: "right", flexShrink: 0, maxWidth: "45%" },
}));
