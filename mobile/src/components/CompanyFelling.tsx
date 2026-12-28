import { Check, Users } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, View } from "react-native";

import { AacTeam, CompanyAgent, FellingAacOption, listAacTeams, listFellingAacOptions, listMyAgents, setAacTeam } from "../api/client";
import { frDate } from "../design/format";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, Pill, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import ProofFiles from "./ProofFiles";

const t = fr.felling;

/** Who works on the AAC, and how many of its trees a scan has measured. */
function Team({ aac, agents, closed, onOpen, onSaved }: { aac: AacTeam; agents: CompanyAgent[]; closed: boolean; onOpen: () => void; onSaved: () => Promise<void> }) {
  const s = useStyles();
  const theme = useTheme();
  const [picked, setPicked] = useState<number[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const save = async () => {
    setBusy(true);
    setError(false);
    try {
      await setAacTeam(aac.id, picked ?? []);
      await onSaved();
      setPicked(null);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={s.team} testID={`aac-team-${aac.id}`}>
      <View style={s.head}>
        <Users size={16} color={theme.c.olive} />
        <Txt variant="small" bold style={s.flex}>
          {t.team(aac.team.length)}
        </Txt>
        <Txt variant="caption" tone="muted">
          {fr.home.aacProgress(aac.measured, aac.trees)}
        </Txt>
      </View>
      {picked ? (
        <>
          <Txt variant="caption" tone="muted">
            {agents.length ? t.teamHint : t.noAgents}
          </Txt>
          {agents.map((a) => {
            const on = picked.includes(a.id);
            return (
              <Pressable
                key={a.id}
                testID={`team-${aac.id}-agent-${a.id}`}
                onPress={() => setPicked(on ? picked.filter((x) => x !== a.id) : [...picked, a.id])}
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
                style={s.agent}
              >
                <View style={[s.box, on && s.boxOn]}>{on ? <Check size={14} color={theme.c.onOlive} strokeWidth={3} /> : null}</View>
                <Txt variant="small">{a.display_name}</Txt>
              </Pressable>
            );
          })}
          {error ? (
            <Txt variant="small" tone="risk">
              {t.error}
            </Txt>
          ) : null}
          <View style={s.actions}>
            <Button compact variant="ghost" label={fr.common.cancel} disabled={busy} onPress={() => setPicked(null)} />
            {agents.length ? <Button compact label={t.saveTeam} loading={busy} onPress={() => void save()} testID={`team-save-${aac.id}`} /> : null}
          </View>
        </>
      ) : (
        <>
          {aac.team.length ? <Txt variant="small">{aac.team.map((m) => m.display_name).join(", ")}</Txt> : null}
          <View style={s.actions}>
            {closed ? null : (
              <Button compact variant="secondary" label={t.editTeam} onPress={() => setPicked(aac.team.map((m) => m.user_id))} testID={`team-edit-${aac.id}`} />
            )}
            {aac.trees ? <Button compact variant="ghost" label={t.seeTrees} onPress={onOpen} testID={`aac-open-${aac.id}`} /> : null}
          </View>
        </>
      )}
    </View>
  );
}

function Aac({ aac, children }: { aac: FellingAacOption; children?: React.ReactNode }) {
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
      {children}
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
export default function CompanyFelling({ onImport, onFollow, onOpenAac }: { onImport: () => void; onFollow: () => void; onOpenAac: (id: number) => void }) {
  const s = useStyles();
  const theme = useTheme();
  const [aacs, setAacs] = useState<FellingAacOption[] | null>(null);
  const [teams, setTeams] = useState<AacTeam[]>([]);
  const [agents, setAgents] = useState<CompanyAgent[]>([]);
  const [error, setError] = useState(false);

  const loadTeams = useCallback(async () => setTeams(await listAacTeams()), []);
  const load = useCallback(async () => {
    setError(false);
    try {
      const [options, own] = await Promise.all([listFellingAacOptions(), listMyAgents(), loadTeams()]);
      setAacs(options);
      setAgents(own.filter((a) => a.is_active));
    } catch {
      setError(true);
    }
  }, [loadTeams]);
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
          {aacs.map((aac) => {
            const team = teams.find((x) => x.id === aac.id);
            return (
              <Aac key={aac.id} aac={aac}>
                {team ? <Team aac={team} agents={agents} closed={aac.status === "ferme"} onOpen={() => onOpenAac(aac.id)} onSaved={loadTeams} /> : null}
              </Aac>
            );
          })}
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
  team: { gap: th.space.sm, paddingTop: th.space.sm, borderTopWidth: 1, borderTopColor: th.c.line },
  agent: { flexDirection: "row", alignItems: "center", gap: th.space.sm, minHeight: 40 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: th.c.line, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
}));
