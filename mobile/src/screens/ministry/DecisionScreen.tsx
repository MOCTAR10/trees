import { Check, ChevronLeft, ChevronRight, CircleAlert, ExternalLink, FilePlus2, FileText, LucideIcon, X } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, useWindowDimensions, View } from "react-native";

import { CheckLevel, decideInbox, getInboxDetail, InboxDetail, InboxItem, InboxQueueKey } from "../../api/client";
import LinkedDocuments from "../../components/LinkedDocuments";
import ProofFiles from "../../components/ProofFiles";
import ProofPreview from "../../components/ProofPreview";
import { frDate } from "../../design/format";
import { useDesktop, useDesktopBleed } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Card, EmptyState, Pill, PillTone, ScreenHeader, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { openProofFile } from "../../pdf";
import { haptic } from "../../utils/haptics";
import { CONTENT_MAX_WIDTH, enter, motion } from "../../web/DesktopFrame";
import CertificateActions from "./CertificateActions";
import Panel from "./Panel";
import { QUEUE_ICON } from "./queueIcons";
import { daysSince, dueOf } from "./shared";
import { ActFieldsForm, readFields } from "./TitleForms";
import StickyBand, { THIN_SCROLL, useBandFold, usePinnedColumn } from "./StickyBand";

const t = fr.ministry;
const d = t.documents;

interface Props {
  type: InboxQueueKey;
  id: number;
  onBack: () => void;
  onDecided: (outcome: string, label: string) => void;
  /** The row it was opened from: its title shows before the file is read. */
  preview?: InboxItem;
  /** Its place in the list it was opened from. */
  place?: { at: number; total: number; onPrev?: () => void; onNext?: () => void };
  /** The result just recorded on the file before this one. */
  last?: { outcome: string; label: string } | null;
  onOpenItem?: (type: InboxQueueKey, id: number) => void;
  now?: Date;
}

const ahead = new Map<string, Promise<InboxDetail>>();

/** Reads the next file while this one is being decided. */
export function prefetchDetail(type: InboxQueueKey, id: number) {
  const reading = getInboxDetail(type, id);
  reading.catch(() => undefined);
  ahead.clear();
  ahead.set(`${type}-${id}`, reading);
}

export function CheckRow({ level, label }: { level: CheckLevel; label: string }) {
  const theme = useTheme();
  const s = useStyles();
  const color = level === "ok" ? theme.c.ok : level === "ko" ? theme.c.risk : theme.c.warn;
  const Icon = level === "ok" ? Check : level === "ko" ? X : CircleAlert;
  return (
    <View style={s.check} testID={`check-${level}`}>
      <View style={[s.checkIcon, { backgroundColor: color }]}>
        <Icon size={12} color="#FFFFFF" strokeWidth={3} />
      </View>
      <Txt variant="small" style={s.flex}>
        {label}
      </Txt>
    </View>
  );
}

type Outcome = "approve" | "reject" | "complement";
const OUTCOME_ICON: Record<Outcome, LucideIcon> = { approve: Check, reject: X, complement: FilePlus2 };

/** One possible result of the verification: chosen here, recorded by the button below. */
function OutcomeChoice({
  outcome,
  label,
  on,
  disabled,
  compact,
  onPress,
}: {
  outcome: Outcome;
  label: string;
  on: boolean;
  disabled: boolean;
  /** Phone: icon over its word, side by side. */
  compact?: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  const s = useStyles();
  const color = { approve: theme.c.ok, reject: theme.c.risk, complement: theme.c.warn }[outcome];
  const soft = { approve: theme.c.okSoft, reject: theme.c.riskSoft, complement: theme.c.warnSoft }[outcome];
  const Icon = OUTCOME_ICON[outcome];
  return (
    <Pressable
      testID={`decision-${outcome}`}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: on, disabled }}
      style={(state) => [
        s.outcome,
        compact && s.outcomeCompact,
        motion("background-color, border-color", 160),
        (state as { hovered?: boolean }).hovered && !disabled && { borderColor: color },
        on && { borderColor: color, backgroundColor: soft },
        disabled && s.outcomeOff,
      ]}
    >
      <View style={[s.outcomeIcon, { backgroundColor: on ? color : soft }]}>
        <Icon size={18} color={on ? theme.c.surface : color} strokeWidth={2.2} />
      </View>
      {compact ? (
        <Txt variant="small" bold numberOfLines={1}>
          {label}
        </Txt>
      ) : (
        <>
          <View style={s.flex}>
            <Txt bold>{label}</Txt>
            <Txt variant="caption" tone="muted">
              {t.outcomeHints[outcome]}
            </Txt>
          </View>
          <View style={[s.radio, on && { borderColor: color }]}>{on ? <View style={[s.radioOn, { backgroundColor: color }]} /> : null}</View>
        </>
      )}
    </Pressable>
  );
}

const RESULT_TONE: Record<string, PillTone> = { valide: "ok", actif: "ok", complement: "warn", suspendu: "warn", rejete: "risk", expire: "risk" };

/** Words of a verified file, by queue: a certificate has its own states. */
const RESULT_WORDS: Partial<Record<InboxQueueKey, { stateOne: Record<string, string>; next: Record<string, string> }>> = {
  certifications: t.certificates,
};

/** What the Ministry concluded on a file, and what the organisation has to do next. */
function ResultPanel({ result: r, type, id, onChanged }: { result: NonNullable<InboxDetail["result"]>; type: InboxQueueKey; id: number; onChanged: () => Promise<void> }) {
  const s = useStyles();
  const words = RESULT_WORDS[type] ?? d;
  const next = r.finished ? d.finishedHint : words.next[r.status];
  const suspended = r.status === "suspendu";
  return (
    <Panel official title={d.result} testID="decision-result">
      <View style={s.result}>
        <Pill tone={r.finished ? "neutral" : RESULT_TONE[r.status]} label={r.finished ? d.finished : (words.stateOne[r.status] ?? r.status)} />
        {r.verified_at ? (
          <Txt variant="small" tone="muted">
            {[(suspended ? t.certificates.suspendedOn : d.verifiedOn)(frDate(r.verified_at)), r.verified_by && d.by(r.verified_by)].filter(Boolean).join(" ")}
          </Txt>
        ) : null}
        {r.motif ? (
          <View style={s.motif}>
            <Txt variant="caption" tone="muted">
              {r.status === "rejete" || r.status === "complement" || suspended ? d.motif : d.observation}
            </Txt>
            <Txt>{r.motif}</Txt>
          </View>
        ) : null}
        {next ? <Txt variant="small">{next}</Txt> : null}
        {type === "certifications" ? <CertificateActions id={id} status={r.status} onChanged={onChanged} /> : null}
      </View>
    </Panel>
  );
}

/** Moves to the file before or after, in the order of the list. */
function Place({ place, onBand }: { place: NonNullable<Props["place"]>; onBand?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  const color = onBand ? theme.c.onForest : theme.c.olive;
  const step = (Icon: LucideIcon, label: string, testID: string, onPress?: () => void) => (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !onPress }}
      hitSlop={6}
      style={(state) => [s.step, onBand && s.stepOnBand, (state as { hovered?: boolean }).hovered && !!onPress && (onBand ? s.backHover : s.stepHover), !onPress && s.outcomeOff]}
    >
      <Icon size={18} color={color} />
    </Pressable>
  );
  return (
    <View style={s.place} testID="decision-place">
      {step(ChevronLeft, t.prevFile, "decision-prev", place.onPrev)}
      <Txt variant="small" bold numeric tone={onBand ? "onForest" : "ink"} style={s.placeText}>
        {t.place(place.at + 1, place.total)}
      </Txt>
      {step(ChevronRight, t.nextFile, "decision-next", place.onNext)}
    </View>
  );
}

/** One file, every queue: facts, automatic checks, items, then the decision. */
export default function DecisionScreen({ type, id, onBack, onDecided, preview, place, last, onOpenItem, now }: Props) {
  const desktop = useDesktop();
  const { width, height } = useWindowDimensions();
  useDesktopBleed();
  const { folded, onScroll } = useBandFold();
  const pinned = usePinnedColumn();
  const theme = useTheme();
  const s = useStyles();
  const [data, setData] = useState<InboxDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [motif, setMotif] = useState("");
  const [motifError, setMotifError] = useState(false);
  const [busy, setBusy] = useState<"approve" | "reject" | "complement" | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [openFailed, setOpenFailed] = useState(false);
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [decideError, setDecideError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    const key = `${type}-${id}`;
    const early = ahead.get(key);
    ahead.delete(key);
    try {
      if (early) setData(await early.catch(() => null));
      setData(await getInboxDetail(type, id));
    } catch {
      if (early) setData(null);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [type, id]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (approve: boolean, complement = false) => {
    if ((!approve || complement) && !motif.trim()) {
      setMotifError(true);
      return;
    }
    const act = approve && data?.fields?.length ? readFields(data.fields, typed) : undefined;
    if (typeof act === "string") {
      setDecideError(t.titles.fieldRequired(act));
      return;
    }
    setBusy(complement ? "complement" : approve ? "approve" : "reject");
    setDecideError(null);
    try {
      await decideInbox(type, id, approve, motif.trim() || null, complement, ...(act ? [act] : []));
      onDecided(complement ? fr.docs.complement : approve ? (data?.approve_label ?? "") : t.reject, data?.label ?? typeName);
    } catch (err) {
      setDecideError(err instanceof Error && err.message ? err.message : t.decideError);
      setBusy(null);
    }
  };

  const resultPanel = data?.result ? (
    <ResultPanel result={data.result} type={type} id={id} onChanged={load} />
  ) : null;
  const Icon = QUEUE_ICON[type] ?? FileText;
  const typeName = t.types[type] ?? type;
  const head = data ?? preview;
  const days = head ? daysSince(head.created_at, now) : null;
  const header = desktop ? (
    <StickyBand folded={folded}>
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={fr.history.back}
            style={(state) => [s.back, (state as { hovered?: boolean }).hovered && s.backHover]}
          >
            <ChevronLeft size={20} color={theme.c.onForest} />
          </Pressable>
          <View style={[s.seal, folded && s.hidden]}>
            <Icon size={24} color={theme.c.goldBright} strokeWidth={1.5} />
          </View>
          <View style={s.flex}>
            <Txt variant="label" style={[s.gold, folded && s.hidden]}>
              {t.decisionEyebrow(typeName)}
            </Txt>
            <Txt variant={folded ? "heading" : "title"} tone="onForest" accessibilityRole="header" numberOfLines={folded ? 1 : 2}>
              {head?.label ?? typeName}
            </Txt>
            {head?.org_name ? (
              <Txt variant={folded ? "caption" : "small"} style={s.soft} numberOfLines={1}>
                {[head.org_name, head.province_name].filter(Boolean).join(" · ")}
              </Txt>
            ) : null}
          </View>
          {head ? (
            <View style={s.cells}>
              <View style={[s.cell, folded && s.cellFolded]}>
                <Txt variant="caption" style={s.soft}>
                  {t.queueCols.authority}
                </Txt>
                <Txt bold tone="onForest" numberOfLines={2}>
                  {head.authority}
                </Txt>
              </View>
              {data?.result?.verified_at ? (
                <View style={[s.cell, s.cellRule, folded && s.cellFolded]}>
                  <Txt variant="caption" style={s.soft}>
                    {d.verified}
                  </Txt>
                  <Txt bold tone="onForest">
                    {frDate(data.result.verified_at)}
                  </Txt>
                </View>
              ) : head.answer_due && !data?.result ? (
                <View style={[s.cell, s.cellRule, folded && s.cellFolded]}>
                  <Txt variant="caption" style={s.soft}>
                    {t.answerLimit}
                  </Txt>
                  <Txt bold style={{ color: dueOf(head) === "soon" ? theme.c.riskOnForest : theme.c.goldBright }}>
                    {frDate(head.answer_due)}
                  </Txt>
                </View>
              ) : days != null && !data?.result ? (
                <View style={[s.cell, s.cellRule, folded && s.cellFolded]}>
                  <Txt variant="caption" style={s.soft}>
                    {t.inbox.wait}
                  </Txt>
                  <Txt bold tone="onForest">
                    {t.waitDays(days)}
                  </Txt>
                </View>
              ) : null}
            </View>
          ) : null}
          {place ? <Place place={place} onBand /> : null}
    </StickyBand>
  ) : (
    <>
      <ScreenHeader eyebrow={t.decisionEyebrow(typeName)} title={head?.label ?? typeName} onBack={onBack} backLabel={fr.history.back} />
      {place ? (
        <View style={s.placeBar}>
          <Place place={place} />
        </View>
      ) : null}
    </>
  );
  const recorded = last ? (
    <View style={[s.recorded, enter()]} accessibilityLiveRegion="polite" testID="decision-last">
      <Check size={16} color={theme.c.ok} strokeWidth={2.6} />
      <View style={s.flex}>
        <Txt variant="small" bold>
          {t.lastRecorded(last.outcome)}
        </Txt>
        <Txt variant="caption" tone="muted" numberOfLines={1}>
          {last.label}
        </Txt>
      </View>
    </View>
  ) : null;

  if (!data) {
    return (
      <View style={s.screen}>
        {header}
        {loading ? (
          desktop ? (
            <View style={s.desk} testID="decision-loading">
              <View style={[s.flex, s.column]}>
                <View style={[s.ghost, { height: 96 }]} />
                <View style={[s.ghost, { height: Math.max(440, height - 400) }]}>
                  <ActivityIndicator color={theme.c.olive} />
                </View>
              </View>
              <View style={[s.side, width >= 1240 && s.sideWide]}>
                <View style={[s.ghost, { height: 420 }]} />
              </View>
            </View>
          ) : (
            <ActivityIndicator style={s.loader} color={theme.c.olive} testID="decision-loading" />
          )
        ) : error ? (
          <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
        ) : null}
      </View>
    );
  }

  const current = data.proof?.files.find((file) => !file.superseded_at);
  const missingFile = !!data.proof && !current;
  const reason = (
    <View style={s.reason}>
      {desktop ? (
        <Txt variant="small" bold>
          {outcome === "approve" ? t.noteAsk : t.motifAsk}
        </Txt>
      ) : null}
      <TextInput
        testID="decision-motif"
        accessibilityLabel={t.motifLabel}
        style={[s.input, desktop && s.inputDesktop, motifError && s.inputError]}
        value={motif}
        onChangeText={(v) => {
          setMotif(v);
          setMotifError(false);
        }}
        placeholder={desktop ? undefined : outcome === "approve" ? t.noteAsk : t.motifAsk}
        placeholderTextColor={theme.c.muted}
        multiline
      />
      {motifError ? (
        <Txt variant="caption" tone="risk">
          {t.motifRequired}
        </Txt>
      ) : null}
    </View>
  );
  const actForm =
    data.fields?.length && !data.result ? (
      <View style={s.reason}>
        <Txt variant="small" bold>
          {t.actTitle}
        </Txt>
        <ActFieldsForm fields={data.fields} values={typed} onChange={setTyped} testID="decision" />
      </View>
    ) : null;
  const notes = (
    <>
      {data.blocking ? (
        <View style={s.blocking}>
          <CircleAlert size={16} color={theme.c.risk} />
          <Txt variant="caption" tone="risk" testID="decision-blocking" style={s.flex}>
            {t.blockingNote}
          </Txt>
        </View>
      ) : null}
      {missingFile ? (
        <Txt variant="caption" tone="warn">
          {t.decisionNeedsFile}
        </Txt>
      ) : null}
      {decideError ? (
        <Txt variant="caption" tone="risk" testID="decision-error">
          {decideError}
        </Txt>
      ) : null}
    </>
  );

  const facts = [
    ...(desktop
      ? []
      : [
          ...(data.org_name ? [{ label: t.organisation, value: data.org_name }] : []),
          ...(data.province_name ? [{ label: t.province, value: data.province_name }] : []),
          { label: t.authority, value: data.authority },
        ]),
    ...(days != null && !data.result && (!desktop || data.answer_due) ? [{ label: t.submitted, value: t.age(days) }] : []),
    ...(data.answer_due && !data.result && desktop && data.answer_ref ? [{ label: t.answerBasis, value: data.answer_ref }] : []),
    ...(data.answer_due && !data.result && !desktop ? [{ label: t.answerLimit, value: `${frDate(data.answer_due)}${data.answer_ref ? ` · ${data.answer_ref}` : ""}` }] : []),
    ...data.facts.filter((fact) => fact.value !== data.label),
  ];
  const openLarge = async () => {
    if (!current) return;
    setOpenFailed(false);
    try {
      await openProofFile(current);
    } catch {
      setOpenFailed(true);
    }
  };
  const replaced = data.proof?.files.filter((file) => file.superseded_at) ?? [];
  const proofCard = !data.proof ? null : desktop && current ? (
    <Card style={s.panel} testID="decision-proof">
      <View style={s.toolbar}>
        <View style={s.fileSeal}>
          <FileText size={20} color={theme.c.goldBright} strokeWidth={1.6} />
        </View>
        <View style={s.flex}>
          <Txt bold tone="onForest" numberOfLines={1}>
            {current.file_name}
          </Txt>
          <Txt variant="caption" style={s.soft}>
            {fr.proofs.filed(frDate(current.created_at))}
          </Txt>
        </View>
        <Pressable
          testID={`proof-open-${current.id}`}
          onPress={() => void openLarge()}
          accessibilityRole="link"
          accessibilityLabel={`${fr.proofs.openLarge} : ${current.file_name}`}
          style={(state) => [s.openLarge, (state as { hovered?: boolean }).hovered && s.backHover]}
        >
          <ExternalLink size={16} color={theme.c.goldBright} strokeWidth={1.8} />
          <Txt variant="small" bold tone="onForest">
            {fr.proofs.openLarge}
          </Txt>
        </Pressable>
      </View>
      <ProofPreview file={current} height={Math.max(440, height - 300)} />
      {openFailed || replaced.length ? (
        <View style={s.panelBody}>
          {openFailed ? (
            <Txt variant="caption" tone="risk">
              {fr.proofs.openError}
            </Txt>
          ) : null}
          {replaced.length ? <ProofFiles optional type={data.proof.record_type} id={data.proof.record_id} files={replaced} /> : null}
        </View>
      ) : null}
    </Card>
  ) : (
    <Panel official title={data.result ? d.document : fr.proofs.decisionTitle} testID="decision-proof">
      <ProofFiles type={data.proof.record_type} id={data.proof.record_id} files={data.proof.files} />
    </Panel>
  );
  const factsCard = facts.length && desktop ? (
    <Card style={s.sheet} testID="decision-facts">
      {facts.map((fact) => (
        <View key={fact.label} style={s.sheetCell}>
          <Txt variant="caption" tone="muted">
            {fact.label}
          </Txt>
          <Txt variant="small" bold>
            {fact.value}
          </Txt>
        </View>
      ))}
    </Card>
  ) : facts.length ? (
    <Panel title={t.factsTitle} padded={false}>
      {facts.map((fact, i) => (
        <View key={fact.label} style={[s.fact, i > 0 && s.rule]}>
          <Txt variant="small" tone="muted" style={s.factLabel}>
            {fact.label}
          </Txt>
          <Txt variant="small" bold style={s.factValue}>
            {fact.value}
          </Txt>
        </View>
      ))}
    </Panel>
  ) : null;
  const rank: Record<CheckLevel, number> = { ko: 0, warn: 1, ok: 2 };
  const warned = data.checks.filter((c) => c.level === "warn").length;
  const blocked = data.checks.some((c) => c.level === "ko");
  const verdict = data.result ? null : (
    <Pill tone={blocked ? "risk" : warned ? "warn" : "ok"} label={blocked ? t.inbox.blocked : warned ? t.inbox.points(warned) : t.inbox.ready} />
  );
  const relatedCard = data.related?.length ? (
    <View style={s.related} testID="decision-related">
      <Txt variant="caption" bold tone="muted">
        {t.relatedTitle}
      </Txt>
      {data.related.map((r) => (
        <Pressable
          key={`${r.type}-${r.id}`}
          testID={`related-${r.type}-${r.id}`}
          onPress={() => onOpenItem?.(r.type, r.id)}
          disabled={!onOpenItem}
          accessibilityRole="link"
          style={(state) => [s.relatedRow, (state as { hovered?: boolean }).hovered && s.stepHover]}
        >
          <View style={s.flex}>
            <Txt variant="small" bold>
              {r.label}
            </Txt>
            <Txt variant="caption" tone="muted">
              {[t.types[r.type], r.reference].filter(Boolean).join(" · ")}
            </Txt>
          </View>
          <ChevronRight size={16} color={theme.c.muted} />
        </Pressable>
      ))}
    </View>
  ) : null;
  const checks = [...data.checks].sort((a, b) => rank[a.level] - rank[b.level]).map((c, i) => <CheckRow key={`${c.label}-${i}`} level={c.level} label={c.label} />);
  const linksCard =
    data.links && (data.links.requires.length || data.links.required_by.length) ? (
      <Card style={s.links} testID="decision-links">
        <LinkedDocuments links={data.links} />
      </Card>
    ) : null;
  const itemsCard = data.items.length ? (
    <Panel title={t.itemsTitle(data.items.length)} padded={false}>
      {data.items.map((it, i) => (
        <View key={`${it.label}-${i}`} style={[s.item, i > 0 && s.rule]}>
          <View style={s.flex}>
            <Txt variant="small" bold>
              {it.label}
            </Txt>
            {it.detail ? (
              <Txt variant="caption" tone="muted">
                {it.detail}
              </Txt>
            ) : null}
          </View>
        </View>
      ))}
    </Panel>
  ) : null;

  const outcomes: { key: Outcome; label: string }[] = [
    { key: "approve", label: data.approve_label },
    ...(data.can_complement ? [{ key: "complement" as const, label: fr.docs.complement }] : []),
    { key: "reject", label: t.reject },
  ];
  const chosen = outcomes.find((o) => o.key === outcome);
  const choices = outcomes.map((o) => (
    <OutcomeChoice
      key={o.key}
      outcome={o.key}
      label={o.label}
      on={outcome === o.key}
      compact={!desktop}
      disabled={busy != null || (o.key === "approve" && missingFile)}
      onPress={() => {
        haptic("select");
        setOutcome(o.key);
        setMotifError(false);
        setDecideError(null);
      }}
    />
  ));
  const confirm = (
    <Button
      testID="decision-confirm"
      label={chosen ? t.outcomeConfirm(chosen.label) : t.outcomeChoose}
      loading={busy != null}
      disabled={!chosen || busy != null}
      onPress={() => void decide(outcome === "approve", outcome === "complement")}
      style={s.confirm}
    />
  );

  if (desktop) {
    return (
      <ScrollView style={[s.screen, THIN_SCROLL]} onScroll={onScroll} scrollEventThrottle={16} testID="decision-screen">
        {header}
        <View style={[s.desk, enter()]}>
          <View style={[s.flex, s.column]}>
            {factsCard}
            {proofCard}
            {itemsCard}
            {linksCard}
          </View>
          <View style={[s.side, width >= 1240 && s.sideWide, pinned.style]} onLayout={pinned.onLayout} testID="decision-side">
            {recorded}
            {resultPanel ?? (
              <Panel official title={t.decisionPanel}>
                {checks.length ? (
                  <View style={s.checks} testID="decision-checks">
                    <View style={s.checksHead}>
                      <Txt variant="label" tone="muted" style={s.flex}>
                        {t.checksTitle}
                      </Txt>
                      {verdict}
                    </View>
                    {checks}
                    {relatedCard}
                  </View>
                ) : null}
                {notes}
                <View style={s.outcomes} accessibilityRole="radiogroup" accessibilityLabel={t.decisionPanel}>
                  {choices}
                </View>
                {outcome === "approve" ? actForm : null}
                {chosen ? reason : null}
                {confirm}
              </Panel>
            )}
          </View>
        </View>
      </ScrollView>
    );
  }

  return (
    <KeyboardAvoidingView style={s.screen} behavior={Platform.OS === "ios" ? "padding" : undefined} testID="decision-screen">
      {header}
      <ScrollView style={s.flex} contentContainerStyle={s.content}>
        {recorded}
        {resultPanel}
        {proofCard}
        {data.result ? null : (
          <Panel title={t.checksTitle} testID="decision-checks" action={<View style={s.verdict}>{verdict}</View>}>
            {checks}
            {relatedCard}
          </Panel>
        )}
        {factsCard}
        {linksCard}
        {itemsCard}
      </ScrollView>
      {data.result ? null : (
        <View style={s.bar}>
          {notes}
          <View style={s.choices} accessibilityRole="radiogroup" accessibilityLabel={t.decisionPanel}>
            {choices}
          </View>
          {outcome === "approve" ? actForm : null}
          {chosen ? reason : null}
          {confirm}
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

const ON_BAND_LINE = "rgba(255,255,255,0.18)";

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  loader: { flex: 1 },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xl },
  flex: { flex: 1, minWidth: 0 },
  gold: { color: th.c.goldBright },
  soft: { color: th.c.onForestMuted },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: ON_BAND_LINE,
    alignItems: "center",
    justifyContent: "center",
  },
  backHover: { backgroundColor: "rgba(255,255,255,0.12)" },
  seal: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  cells: { flexDirection: "row", borderWidth: 1, borderColor: ON_BAND_LINE, borderRadius: th.radius.md },
  cell: { gap: 2, maxWidth: 200, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  cellFolded: { flexDirection: "row", alignItems: "baseline", gap: th.space.sm, maxWidth: 300, paddingVertical: 6 },
  hidden: { display: "none" },
  cellRule: { borderLeftWidth: 1, borderLeftColor: ON_BAND_LINE },
  desk: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: th.space.xl,
    paddingHorizontal: th.space.xl,
    paddingTop: th.space.xl,
    paddingBottom: th.space.xxl,
  },
  column: { gap: th.space.lg },
  side: { width: 340, borderRadius: th.radius.md },
  sideWide: { width: 400 },
  panel: {
    padding: 0,
    gap: 0,
    borderRadius: th.radius.md,
    overflow: "hidden",
    shadowColor: th.c.shadow,
    shadowOpacity: th.scheme === "dark" ? 0.3 : 0.07,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
  },
  toolbar: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    minHeight: 64,
    paddingHorizontal: th.space.lg,
    backgroundColor: th.c.forestDeep,
  },
  fileSeal: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: ON_BAND_LINE,
    alignItems: "center",
    justifyContent: "center",
  },
  openLarge: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 38,
    paddingHorizontal: th.space.md,
    borderWidth: 1,
    borderColor: ON_BAND_LINE,
    borderRadius: th.radius.pill,
  },
  outcomes: { gap: th.space.sm },
  choices: { flexDirection: "row", gap: th.space.sm },
  outcomeCompact: { flex: 1, minWidth: 0, flexDirection: "column", gap: 4, paddingHorizontal: 4 },
  place: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  placeText: { minWidth: 60, textAlign: "center" },
  placeBar: { alignItems: "center", paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: th.c.line, backgroundColor: th.c.surface },
  step: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: th.c.line,
    alignItems: "center",
    justifyContent: "center",
  },
  stepOnBand: { borderColor: ON_BAND_LINE },
  stepHover: { backgroundColor: th.c.surface2 },
  recorded: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    padding: th.space.md,
    marginBottom: th.space.md,
    borderRadius: th.radius.md,
    backgroundColor: th.c.okSoft,
  },
  ghost: { borderRadius: th.radius.md, backgroundColor: th.c.surface2, alignItems: "center", justifyContent: "center" },
  sheet: { flexDirection: "row", flexWrap: "wrap", columnGap: th.space.lg, rowGap: th.space.md, padding: th.space.lg, borderRadius: th.radius.md },
  sheetCell: { width: "22.5%", minWidth: 150, gap: 2 },
  checksHead: { flexDirection: "row", alignItems: "center", gap: th.space.sm, marginBottom: 4 },
  verdict: { alignSelf: "center" },
  related: { gap: 4, marginTop: th.space.sm },
  relatedRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    padding: th.space.sm + 2,
    borderWidth: 1,
    borderColor: th.c.line,
    borderRadius: th.radius.sm,
  },
  result: { alignItems: "flex-start", gap: th.space.md },
  motif: { alignSelf: "stretch", gap: 2, paddingLeft: th.space.md, borderLeftWidth: 3, borderLeftColor: th.c.gold },
  outcome: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    paddingVertical: th.space.sm,
    paddingHorizontal: th.space.md,
    borderWidth: 1.5,
    borderColor: th.c.line,
    borderRadius: th.radius.md,
    backgroundColor: th.c.surface,
  },
  outcomeOff: { opacity: 0.45 },
  outcomeIcon: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1.5, borderColor: th.c.line, alignItems: "center", justifyContent: "center" },
  radioOn: { width: 8, height: 8, borderRadius: 4 },
  confirm: { minHeight: 48, marginTop: th.space.xs },
  panelBody: { padding: th.space.lg, gap: th.space.sm },
  links: { borderRadius: th.radius.md },
  reason: { gap: th.space.sm },
  blocking: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    padding: th.space.sm + 2,
    borderRadius: th.radius.sm,
    backgroundColor: th.c.riskSoft,
  },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: th.space.lg, paddingHorizontal: th.space.lg, paddingVertical: th.space.sm + 2 },
  factLabel: { flexShrink: 0, maxWidth: "45%" },
  factValue: { flexShrink: 1, textAlign: "right" },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  checks: { paddingBottom: th.space.md, marginBottom: th.space.xs, borderBottomWidth: 1, borderBottomColor: th.c.line },
  check: { flexDirection: "row", alignItems: "flex-start", gap: th.space.sm, paddingVertical: 3 },
  checkIcon: { width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", marginTop: 1 },
  item: { flexDirection: "row", alignItems: "center", gap: th.space.md, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  bar: {
    backgroundColor: th.c.surface,
    borderTopWidth: 1,
    borderTopColor: th.c.line,
    padding: th.space.lg,
    gap: th.space.sm,
  },
  input: {
    minHeight: 48,
    maxHeight: 110,
    borderRadius: th.radius.md,
    borderWidth: 1.5,
    borderColor: th.c.line,
    backgroundColor: th.c.surface2,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 15,
    paddingHorizontal: th.space.md,
    paddingVertical: th.space.sm,
    textAlignVertical: "top",
  },
  inputDesktop: { minHeight: 72 },
  inputError: { borderColor: th.c.risk },
}));
