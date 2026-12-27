import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import { FellingAacOption, listFellingAacOptions } from "../api/client";
import { frDate } from "../design/format";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, Pill, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import ProofFiles from "./ProofFiles";

const t = fr.felling;

function Aac({ aac }: { aac: FellingAacOption }) {
  const s = useStyles();
  const permit = aac.authorization;
  return (
    <Card testID={`felling-aac-${aac.id}`}>
      <View style={s.head}>
        <Txt variant="heading" style={s.flex}>
          {aac.label}
        </Txt>
        <Pill label={aac.blocker ? t.blockedAac : t.aacAllowed} tone={aac.blocker ? "warn" : "ok"} />
      </View>
      <Txt variant="small" tone="muted">
        {[aac.title_type, aac.title_reference, aac.ufa_label, aac.campaign_year].filter(Boolean).join(" · ")}
      </Txt>
      {aac.blocker ? (
        <Txt variant="small" tone="warn">
          {t.blockers[aac.blocker] ?? aac.blocker}
        </Txt>
      ) : permit ? (
        <Txt variant="small">
          {[fr.titles.auth.type[permit.authorization_type], permit.reference, permit.valid_to && t.validTo(frDate(permit.valid_to))]
            .filter(Boolean)
            .join(" · ")}
        </Txt>
      ) : null}
      <Txt variant="small" bold>
        {aac.to_fell + aac.kept + aac.felled ? t.counts(aac.to_fell, aac.kept, aac.felled) : t.noInventory}
      </Txt>
      {aac.felled ? (
        <View testID={`felling-log-${aac.id}`}>
          <Txt variant="small" bold>
            {t.logTitle}
          </Txt>
          <Txt variant="caption" tone="muted">
            {t.logHint}
          </Txt>
          <ProofFiles type="aac_felling_log" id={aac.id} canAttach />
        </View>
      ) : null}
    </Card>
  );
}

/** Felling, block by block: the authorization gives the right, the inventory gives the trees. */
export default function CompanyFelling({ onImport, onFollow }: { onImport: () => void; onFollow: () => void }) {
  const s = useStyles();
  const theme = useTheme();
  const [aacs, setAacs] = useState<FellingAacOption[] | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setError(false);
    try {
      setAacs(await listFellingAacOptions());
    } catch {
      setError(true);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <ScrollView contentContainerStyle={s.content} testID="company-felling">
      <Txt variant="small" tone="muted">
        {t.intro}
      </Txt>
      <View style={s.actions}>
        <Button label={t.importInventory} onPress={onImport} testID="import-inventory" />
        <Button variant="secondary" label={t.followTrees} onPress={onFollow} testID="felling-follow" />
      </View>
      {error ? (
        <Card>
          <Txt tone="risk">{t.error}</Txt>
          <Button variant="secondary" label={fr.common.retry} onPress={() => void load()} />
        </Card>
      ) : !aacs ? (
        <ActivityIndicator color={theme.c.olive} />
      ) : aacs.length ? (
        <CardGrid>
          {aacs.map((aac) => (
            <Aac key={aac.id} aac={aac} />
          ))}
        </CardGrid>
      ) : (
        <Txt tone="muted">{t.aacNone}</Txt>
      )}
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  flex: { flex: 1 },
}));
