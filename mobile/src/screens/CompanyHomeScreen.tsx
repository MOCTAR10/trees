import { AlertTriangle, ChevronRight, CircleAlert, CircleCheck, CircleX, ClipboardList, Hourglass, Info, ShieldAlert } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, View } from "react-native";

import { CompanyAreas, CompanyDecision, CompanySpace, CompanySummary, getCompanySpace } from "../api/client";
import StatementSheet, { StatementPeriod } from "../components/StatementSheet";
import { frDate } from "../design/format";
import { SplitPane } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, Divider, EmptyState, Pill, Txt } from "../design/ui";
import { fr } from "../i18n/fr";

const t = fr.companySpace;

interface Props {
  onOpen: (target: string) => void;
  /** Work areas of the organisation, known once its space is loaded. */
  onAreas?: (areas: CompanyAreas) => void;
}

const SHOWN_DECISIONS = 6;

function fmtDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short", year: "numeric" });
}

interface Figure {
  key: string;
  value: string;
  label: string;
  note?: string;
  late?: boolean;
  target: string;
}

function figuresOf(x: CompanySummary, areas: CompanyAreas): Figure[] {
  const f = t.figures;
  const late = !!x.dues.next_due && x.dues.next_due < new Date().toISOString().slice(0, 10);
  return [
    ...(areas.felling
      ? [
          { key: "blocks", value: `${x.blocks_open} / ${x.blocks}`, label: f.blocks, target: "abattage" },
          { key: "toFell", value: String(x.to_fell), label: f.toFell, target: "grumes" },
        ]
      : []),
    areas.mill && !areas.felling
      ? { key: "toProcess", value: String(x.to_process), label: f.toProcess, target: "usine" }
      : { key: "inStock", value: String(x.in_stock), label: f.inStock, target: "grumes" },
    { key: "pieces", value: `${x.pieces_ok} / ${x.pieces}`, label: f.pieces, target: "documents" },
    {
      key: "dues",
      value: x.dues.count ? Math.round(x.dues.amount_fcfa).toLocaleString("fr-FR") : "0",
      label: x.dues.count ? f.dues : f.noDues,
      note: x.dues.next_due ? (late ? f.late : f.before)(frDate(x.dues.next_due)) : undefined,
      late,
      target: "taxes",
    },
  ];
}

/** Company home: actions due, Ministry decisions received and anomalies. */
export default function CompanyHomeScreen({ onOpen, onAreas }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const [data, setData] = useState<CompanySpace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [period, setPeriod] = useState<StatementPeriod | null>(null);
  const [allDecisions, setAllDecisions] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const space = await getCompanySpace();
      setData(space);
      if (space.areas) onAreas?.(space.areas);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [onAreas]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!data) {
    return (
      <View style={s.screen}>
        {loading ? (
          <ActivityIndicator style={s.loader} color={theme.c.olive} />
        ) : error ? (
          <EmptyState message={fr.company.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
        ) : null}
      </View>
    );
  }
  if (!data.organization) {
    return (
      <View style={s.screen}>
        <EmptyState message={t.noOrg} tone="warn" />
      </View>
    );
  }

  const levelIcon = (level: string) =>
    level === "risk" ? (
      <AlertTriangle size={16} color={theme.c.risk} />
    ) : level === "warn" ? (
      <ShieldAlert size={16} color={theme.c.warn} />
    ) : (
      <Info size={16} color={theme.c.info} />
    );

  const returned = data.decisions.filter((d) => d.outcome !== "accord");
  const conform = data.decisions.filter((d) => d.outcome === "accord");
  const shownConform = allDecisions ? conform : conform.slice(0, Math.max(0, SHOWN_DECISIONS - returned.length));
  const waiting = data.waiting ?? [];
  const decisionRow = (d: CompanyDecision, i: number) => (
    <View key={`${d.kind}-${d.id}`} testID={`decision-${d.kind}-${d.id}`}>
      {i > 0 ? <Divider /> : null}
      <View style={s.decision}>
        {d.outcome === "rejet" ? (
          <CircleX size={18} color={theme.c.risk} />
        ) : d.outcome === "complement" ? (
          <CircleAlert size={18} color={theme.c.warn} />
        ) : (
          <CircleCheck size={18} color={theme.c.ok} />
        )}
        <View style={s.flex}>
          <Txt variant="small" bold>
            {d.kind === "documents" ? d.label : `${t.kinds[d.kind] ?? d.kind} · ${d.label}`}
          </Txt>
          {d.motif ? (
            <Txt variant="caption" tone={d.outcome === "rejet" ? "risk" : d.outcome === "complement" ? "warn" : "muted"}>
              {t.motif(d.motif)}
            </Txt>
          ) : null}
          <Txt variant="caption" tone="muted">
            {[fmtDate(d.decided_at), d.competent_codes.length ? `${fr.authorities.banner} · ${d.competent_codes.join(" / ")}` : fr.authorities.banner]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
        </View>
        <Pill tone={d.outcome === "rejet" ? "risk" : d.outcome === "complement" ? "warn" : "ok"} label={t[d.outcome]} />
      </View>
    </View>
  );

  return (
    <ScrollView
      style={s.screen}
      contentContainerStyle={s.content}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void load()} />}
      testID="company-home"
    >
      <View style={s.band} testID="company-band">
        <Txt variant="title" tone="onForest">
          {data.organization.name}
        </Txt>
        {data.summary ? (
          <View style={s.figures}>
            {figuresOf(data.summary, data.areas ?? { felling: true, mill: true }).map((f) => (
              <Pressable key={f.key} testID={`figure-${f.key}`} accessibilityRole="button" onPress={() => onOpen(f.target)} style={({ pressed }) => [s.figure, pressed && s.pressed]}>
                <Txt variant="title" tone="onForest" numeric>
                  {f.value}
                </Txt>
                <Txt variant="caption" style={s.onBand}>
                  {f.label}
                </Txt>
                {f.note ? (
                  <Txt variant="caption" bold={f.late} style={f.late ? s.lateOnBand : s.onBand}>
                    {f.note}
                  </Txt>
                ) : null}
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      <SplitPane
        testID="company-home-layout"
        main={
          <>
            <Card raised testID="company-todo">
              <View style={s.row}>
                <ClipboardList size={18} color={theme.c.olive} />
                <Txt variant="heading" style={s.flex}>
                  {t.todoTitle}
                </Txt>
                {data.todo.length ? <Pill tone="warn" label={String(data.todo.length)} /> : null}
              </View>
              {notice ? (
                <Txt variant="small" tone="ok" testID="company-notice">
                  {notice}
                </Txt>
              ) : null}
              {data.todo.length === 0 ? (
                <Txt variant="small" tone="muted">
                  {t.todoEmpty}
                </Txt>
              ) : (
                data.todo.map((item, i) => (
                  <View key={`${item.kind}-${i}`}>
                    {i > 0 ? <Divider /> : null}
                    <Pressable
                      testID={`todo-${item.kind}-${i}`}
                      onPress={() => onOpen(item.target)}
                      accessibilityRole="button"
                      style={({ pressed }) => [s.todoRow, pressed && s.pressed]}
                    >
                      {levelIcon(item.level)}
                      <View style={s.flex}>
                        <Txt variant="small" bold={item.level === "risk"}>
                          {item.label}
                        </Txt>
                        {item.motif ? (
                          <Txt variant="caption" tone="muted">
                            {t.motif(item.motif)}
                          </Txt>
                        ) : null}
                      </View>
                      <ChevronRight size={16} color={theme.c.muted} />
                    </Pressable>
                    {(item.kind === "statement" || item.kind === "quarter") && item.year ? (
                      <Button
                        testID={`file-statement-${item.year}${item.quarter ? `-${item.quarter}` : ""}`}
                        label={t.fileStatement(item.year, item.quarter)}
                        compact
                        variant="secondary"
                        style={s.fileButton}
                        onPress={() => {
                          setNotice(null);
                          setPeriod({ year: item.year as number, quarter: item.quarter });
                        }}
                      />
                    ) : null}
                  </View>
                ))
              )}
            </Card>

            <Card testID="company-decisions">
              <Txt variant="label" tone="gold">
                {t.decisionsTitle}
              </Txt>
              {data.decisions.length === 0 ? (
                <Txt variant="small" tone="muted">
                  {t.decisionsEmpty}
                </Txt>
              ) : (
                <>
                  {returned.length ? (
                    <Txt variant="caption" tone="muted">
                      {t.returnedTitle}
                    </Txt>
                  ) : null}
                  {returned.map(decisionRow)}
                  {returned.length && shownConform.length ? (
                    <Txt variant="caption" tone="muted" style={s.group}>
                      {t.conformTitle}
                    </Txt>
                  ) : null}
                  {shownConform.map(decisionRow)}
                  {allDecisions || shownConform.length < conform.length ? (
                    <Button
                      testID="decisions-all"
                      compact
                      variant="ghost"
                      label={allDecisions ? t.lessDecisions : t.allDecisions(data.decisions.length)}
                      onPress={() => setAllDecisions(!allDecisions)}
                    />
                  ) : null}
                </>
              )}
            </Card>
          </>
        }
        side={
          <>
            <Card testID="company-waiting">
              <View style={s.row}>
                <Hourglass size={16} color={theme.c.olive} />
                <Txt variant="label" tone="muted" style={s.flex}>
                  {t.waitingTitle}
                </Txt>
                {waiting.length ? <Pill tone="info" label={String(waiting.length)} /> : null}
              </View>
              <Txt variant="caption" tone="muted">
                {waiting.length ? t.waitingHint : t.waitingEmpty}
              </Txt>
              {waiting.map((w) => (
                <View key={`${w.kind}-${w.id}`} style={s.anomaly} testID={`waiting-${w.kind}-${w.id}`}>
                  <Txt variant="small" bold>
                    {w.kind === "documents" ? w.label : `${t.kinds[w.kind] ?? w.kind} · ${w.label}`}
                  </Txt>
                  {w.sent_at ? (
                    <Txt variant="caption" tone="muted">
                      {t.sentOn(frDate(w.sent_at))}
                    </Txt>
                  ) : null}
                </View>
              ))}
            </Card>
            <Card testID="company-anomalies">
              <Txt variant="label" tone="muted">
                {t.anomaliesTitle}
              </Txt>
              {data.anomalies.length === 0 ? (
                <Txt variant="small" tone="muted">
                  {t.anomaliesEmpty}
                </Txt>
              ) : (
                <>
                  <Txt variant="caption" tone="muted">
                    {t.anomaliesHint}
                  </Txt>
                  {data.anomalies.map((a, i) => (
                    <View key={`${a.type}-${i}`} style={s.anomaly}>
                      <Pill tone={a.severity === "hard" ? "risk" : "warn"} label={a.label} />
                      <Txt variant="caption" tone="muted">
                        {[a.subject, a.detail].filter(Boolean).join(" · ")}
                      </Txt>
                    </View>
                  ))}
                </>
              )}
            </Card>
          </>
        }
      />
      {period ? (
        <StatementSheet
          period={period}
          onClose={() => setPeriod(null)}
          onSent={(late) => {
            setPeriod(null);
            setNotice(late ? t.filedLate : t.filed);
            void load();
          }}
        />
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.bg },
  loader: { flex: 1 },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  flex: { flex: 1 },
  pressed: { opacity: 0.7 },
  band: { backgroundColor: th.c.forest, borderRadius: th.radius.lg, padding: th.space.lg, gap: th.space.md },
  figures: { flexDirection: "row", flexWrap: "wrap", gap: th.space.md },
  figure: { flexGrow: 1, flexBasis: 140, minWidth: 0, gap: 2, borderLeftWidth: 2, borderLeftColor: th.c.gold, paddingLeft: th.space.md },
  onBand: { color: th.c.onForestMuted },
  lateOnBand: { color: th.c.riskOnForest },
  fileButton: { alignSelf: "flex-start", marginBottom: th.space.sm, marginLeft: 24 },
  group: { marginTop: th.space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  todoRow: { flexDirection: "row", alignItems: "center", gap: th.space.sm, paddingVertical: th.space.sm },
  decision: { flexDirection: "row", alignItems: "flex-start", gap: th.space.sm, paddingVertical: th.space.sm },
  anomaly: { gap: 2, paddingVertical: th.space.xs, alignItems: "flex-start" },
}));
