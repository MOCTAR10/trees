import { Building2, Check, ChevronLeft, ChevronRight, FileText, Landmark, MapPin, Plus, Ruler } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import {
  actOnAac,
  ConventionStatus,
  decideConvention,
  decideTitle,
  getProvinces,
  getTitleSheet,
  InboxQueueKey,
  ProvinceSummary,
  TitleBlock,
  TitleDecision,
  TitleFile,
  TitlePiece,
  TitleSheet,
} from "../../api/client";
import ProofFiles from "../../components/ProofFiles";
import UfaDme from "../../components/UfaDme";
import { frDate } from "../../design/format";
import { useDesktop, useDesktopBleed, useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, EmptyState, Pill, PillTone, ScreenHeader, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { openProofFile } from "../../pdf";
import { CONTENT_MAX_WIDTH } from "../../web/DesktopFrame";
import { PanelAction } from "./OrganisationScreen";
import Panel from "./Panel";
import { QUEUE_ICON } from "./queueIcons";
import { daysSince } from "./shared";
import StickyBand, { THIN_SCROLL, useBandFold, usePinnedColumn } from "./StickyBand";
import { AddAac, AddUnit, EndAct, EndActSheet, ProvincePicker } from "./TitleForms";
import { daysUntil, TYPE_ICON } from "./TitlesScreen";

const t = fr.ministry;
const u = t.titles;

type Step = "demande" | "exploration" | "provisoire" | "actif";
/** What each type of title goes through: a PFA and a PGG are granted at once (art. 112 and 114). */
const STEPS_OF: Record<string, Step[]> = {
  CFAD: ["demande", "exploration", "provisoire", "actif"],
  FC: ["demande", "provisoire", "actif"],
  PFA: ["demande", "actif"],
  PGG: ["demande", "actif"],
};
const ENDED = ["rejete", "retire", "expire"];
/** Titles whose situation follows a verified convention. */
const WITH_CONVENTION = ["CFAD", "FC"];

const PIECE_TONE: Record<string, PillTone> = { valide: "ok", soumis: "gold", complement: "warn", rejete: "risk", expire: "risk" };
const AAC_TONE: Record<string, PillTone> = { ouvert: "ok", autorise: "info", soumis: "gold", prepare: "neutral", ferme: "neutral" };

interface Props {
  id: number;
  onBack: () => void;
  onOpenItem: (type: InboxQueueKey, id: number) => void;
  onOpenOrganisation: (id: number) => void;
}

/** A status centred on its row. */
function Status(props: { tone: PillTone; label: string }) {
  return (
    <View>
      <Pill {...props} />
    </View>
  );
}

/** Opens a filed document. */
function FileLink({ file, label, onError }: { file: TitleFile; label?: string; onError: () => void }) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <Pressable
      testID={`file-${file.file_id}`}
      onPress={() => void openProofFile({ id: file.file_id, file_name: file.file_name, mime_type: file.mime_type }).catch(onError)}
      accessibilityRole="link"
      accessibilityLabel={`${u.openFile} : ${label ?? file.file_name}`}
      hitSlop={6}
      style={(state) => [s.file, (state as { hovered?: boolean }).hovered && s.hover]}
    >
      <FileText size={18} color={theme.c.olive} strokeWidth={1.7} />
    </Pressable>
  );
}

const fileOf = (p: TitlePiece): TitleFile | null =>
  p.file_id != null && p.file_name && p.mime_type ? { file_id: p.file_id, file_name: p.file_name, mime_type: p.mime_type } : null;

/** One filed document: what it is, until when, and the result of its verification. `past`: its cut block is closed, nothing to renew. */
function PieceRow({ piece: p, first, past, onError }: { piece: TitlePiece; first: boolean; past?: boolean; onError: () => void }) {
  const s = useStyles();
  const file = fileOf(p);
  const until = p.expires_at && !p.finished ? (p.status === "expire" ? u.expiredOn(frDate(p.expires_at)) : u.validTo(frDate(p.expires_at))) : null;
  return (
    <View style={[s.piece, !first && s.rule]} testID={`piece-${p.record_type}-${p.record_id}`}>
      {file ? <FileLink file={file} label={p.label} onError={onError} /> : <View style={s.file} />}
      <View style={s.flex}>
        <Txt variant="small" bold>
          {p.label}
        </Txt>
        <Txt variant="caption" tone="muted">
          {[p.reference, until, file ? null : u.noFile].filter(Boolean).join(" · ")}
        </Txt>
        {p.motif ? <Txt variant="caption">{p.motif}</Txt> : null}
      </View>
      <Status tone={p.finished || (past && p.status === "expire") ? "neutral" : PIECE_TONE[p.status]} label={p.finished ? u.finished : (u.piece[p.status] ?? p.status)} />
    </View>
  );
}

/** Where the title stands on the way to its right. */
function Steps({ data }: { data: TitleSheet }) {
  const theme = useTheme();
  const s = useStyles();
  const all = [...new Set([...(STEPS_OF[data.title_type] ?? STEPS_OF.CFAD), data.status as Step])].sort(
    (a, b) => STEPS_OF.CFAD.indexOf(a) - STEPS_OF.CFAD.indexOf(b),
  );
  const at = all.indexOf(data.status as Step);
  const start = (kind: string) => data.conventions.find((c) => c.convention_type === kind)?.start_date ?? null;
  const dates: Record<Step, string | null> = {
    demande: at === 0 ? data.created_at : null,
    exploration: data.exploration_start,
    provisoire: start("provisoire"),
    actif: start("definitive") ?? data.grant_date ?? null,
  };
  const steps = all.filter((k, i) => k !== "exploration" || i >= at || dates.exploration);
  return (
    <View style={s.steps} accessibilityLabel={`${u.state} : ${u.stateOne[data.status] ?? data.status}`} testID="title-steps">
      {steps.map((key, n) => {
        const i = all.indexOf(key);
        const done = i < at || (i === at && key === "actif");
        const here = i === at;
        const date = i <= at ? dates[key] : null;
        return (
          <View key={key} style={s.step}>
            <View style={s.stepTrack}>
              <View style={[s.stepLine, i <= at && s.stepLineOn, n === 0 && s.clear]} />
              <View style={[s.stepDot, done && s.stepDone, here && !done && s.stepHere]}>
                {done ? <Check size={14} color={theme.c.surface} strokeWidth={3} /> : null}
              </View>
              <View style={[s.stepLine, i < at && s.stepLineOn, n === steps.length - 1 && s.clear]} />
            </View>
            <Txt variant="small" bold={here} tone={i <= at ? "ink" : "muted"} style={s.centered}>
              {u.steps[key]}
            </Txt>
            {date ? (
              <Txt variant="caption" tone="muted" style={s.centered}>
                {key === "demande" ? u.filedOn(frDate(date)) : u.since(frDate(date))}
              </Txt>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/** One title for the Ministry: its right, its UFA and cut blocks, its documents, what waits for a decision. */
export default function TitleScreen({ id, onBack, onOpenItem, onOpenOrganisation }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width } = useWindowDimensions();
  const { folded, onScroll } = useBandFold();
  const pinned = usePinnedColumn();
  const dmeDialog = useDialog(720, "lg");
  useDesktopBleed();
  const [data, setData] = useState<TitleSheet | null>(null);
  const [provinces, setProvinces] = useState<ProvinceSummary[]>([]);
  const [error, setError] = useState(false);
  const [fileError, setFileError] = useState(false);
  const [addUnit, setAddUnit] = useState(false);
  const [aacFor, setAacFor] = useState<number | null>(null);
  const [dmeFor, setDmeFor] = useState<{ id: number; label: string } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [act, setAct] = useState<EndAct | null>(null);

  const load = useCallback(async () => {
    setError(false);
    try {
      setData(await getTitleSheet(id));
    } catch {
      setError(true);
    }
  }, [id]);

  useEffect(() => {
    void load();
    getProvinces()
      .then(setProvinces)
      .catch(() => setProvinces([]));
  }, [load]);

  const name = data ? `${data.title_type} · ${data.reference ?? `n° ${data.id}`}` : u.title;
  const eyebrow = data ? (fr.titles.typeLabel[data.title_type] ?? data.title_type) : t.domains.titres;
  const where = data ? [data.holder_name ?? u.noHolder, data.province_name, u.domain(t.zones[data.zone] ?? data.zone)].filter(Boolean).join(" · ") : "";
  const figures = data
    ? [
        { label: u.area, value: data.surface_ha ? t.surface(data.surface_ha) : "—", late: false },
        { label: u.aacOpen, value: data.aac ? u.ofAac(data.aac_open, data.aac) : "—", late: false },
        { label: u.ends, value: data.ends_at ? frDate(data.ends_at) : "—", late: !!data.ends_at && daysUntil(data.ends_at) < 0 },
      ]
    : [];
  const Icon = data ? (TYPE_ICON[data.title_type] ?? Landmark) : Landmark;

  const header = desktop ? (
    <StickyBand folded={folded}>
      <Pressable
        testID="title-back"
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={fr.history.back}
        style={(state) => [s.back, (state as { hovered?: boolean }).hovered && s.onBandHover]}
      >
        <ChevronLeft size={20} color={theme.c.onForest} />
      </Pressable>
      <View style={[s.seal, folded && s.hidden]}>
        <Icon size={26} color={theme.c.goldBright} strokeWidth={1.5} />
      </View>
      <View style={s.flex}>
        <Txt variant="label" style={[s.gold, folded && s.hidden]} numberOfLines={1}>
          {eyebrow}
        </Txt>
        <Txt variant={folded ? "heading" : "title"} tone="onForest" accessibilityRole="header" numberOfLines={1}>
          {name}
        </Txt>
        <Txt variant={folded ? "caption" : "small"} style={s.soft} numberOfLines={1}>
          {where}
        </Txt>
      </View>
      {figures.length ? (
        <View style={s.cells}>
          {figures.map((f, i) => (
            <View key={f.label} style={[s.cell, i > 0 && s.cellRule, folded && s.cellFolded]}>
              <Txt variant="caption" style={s.soft}>
                {f.label}
              </Txt>
              <Txt variant={folded ? "body" : "heading"} numeric tone="onForest" numberOfLines={1} style={f.late && s.late}>
                {f.value}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
    </StickyBand>
  ) : (
    <ScreenHeader eyebrow={eyebrow} title={name} onBack={onBack} backLabel={fr.history.back} />
  );

  if (!data) {
    return (
      <View style={s.screen}>
        {header}
        {error ? (
          <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
        ) : (
          <ActivityIndicator style={s.loader} color={theme.c.olive} />
        )}
      </View>
    );
  }

  const failed = () => setFileError(true);
  const empty = (text: string) => (
    <Txt variant="small" tone="muted" style={s.empty}>
      {text}
    </Txt>
  );
  const ended = ENDED.includes(data.status);
  const withConvention = WITH_CONVENTION.includes(data.title_type);
  const inForce = data.conventions.find((c) => c.status === "active");
  const pieceOf = (docId: number | null | undefined) => {
    const p = docId == null ? undefined : data.pieces.find((x) => x.record_type === "document" && x.record_id === docId);
    return p ? fileOf(p) : null;
  };

  const canGrant = !withConvention && ["exploration", "provisoire"].includes(data.status);
  const canEnd = ["exploration", "provisoire", "actif"].includes(data.status);
  const grant = () =>
    setAct({
      title: u.toActif,
      hint: u.stepHint,
      confirm: u.toActif,
      fields: [
        { key: "reference", label: u.grantNumber, type: "text" },
        { key: "issued_at", label: u.grantDay, type: "date" },
      ],
      run: (_choice, _motif, act) => decideTitle(data.id, "actif", null, act),
    });
  const end = () =>
    setAct({
      title: u.endTitle,
      hint: u.endHint,
      confirm: u.endTitle,
      reason: true,
      choices: [{ key: "retire", label: u.endChoices.retire }, ...(data.status === "actif" ? [] : [{ key: "rejete", label: u.endChoices.rejete }])],
      run: (choice, motif) => decideTitle(data.id, choice as TitleDecision, motif),
    });
  const endConvention = (c: TitleSheet["conventions"][number]) =>
    setAct({
      title: u.endConventionTitle(fr.titles.convention.type[c.convention_type] ?? c.convention_type),
      hint: c.convention_type === "definitive" && data.status === "actif" ? u.endDefinitiveHint : u.endProvisoireHint,
      confirm: fr.titles.convention.terminate,
      reason: true,
      choices: (["resiliee", "expiree"] as const).map((key) => ({ key, label: fr.titles.convention.status[key] })),
      run: (choice, motif) => decideConvention(data.id, c.id, choice as ConventionStatus, motif),
    });
  const moveAac = (b: TitleBlock, action: "ouvrir" | "fermer") =>
    setAct({
      title: action === "ouvrir" ? u.openAacTitle(b.label) : u.closeAacTitle(b.label),
      hint: action === "ouvrir" ? u.openAacHint : u.closeAacHint,
      confirm: action === "ouvrir" ? u.openAac : u.closeAac,
      fields: [{ key: "on", label: action === "ouvrir" ? u.openDay : u.closeDay, type: "date" }],
      run: (_choice, _motif, { on }) => actOnAac(b.id, { action, on }),
    });

  const right = (
    <Panel official padded={false} title={u.right} testID="title-right">
      {ended ? (
        <View style={s.ended} testID="title-ended">
          <Txt variant="heading" tone="risk">
            {[u.ended[data.status], data.decided_at ? frDate(data.decided_at) : null].filter(Boolean).join(" · ")}
          </Txt>
          {data.decision_motif ? <Txt variant="small">{data.decision_motif}</Txt> : null}
        </View>
      ) : (
        <Steps data={data} />
      )}
      {data.act || data.grant_ref ? (
        <View style={[s.piece, s.rule]}>
          {data.act ? <FileLink file={data.act} label={u.act} onError={failed} /> : <View style={s.file} />}
          <View style={s.flex}>
            <Txt variant="small" bold>
              {data.grant_ref ? u.grantRef : u.act}
            </Txt>
            <Txt variant="caption" tone="muted">
              {[data.grant_ref ?? data.reference, data.grant_date ? frDate(data.grant_date) : null].filter(Boolean).join(" · ")}
            </Txt>
          </View>
        </View>
      ) : null}
      {data.conventions.map((c) => {
        const file = pieceOf(c.document_id);
        const attestation = pieceOf(c.attestation_document_id);
        const lapsed = !!c.end_date && daysUntil(c.end_date) < 0;
        const replaced = c.status === "active" && inForce?.id !== c.id;
        const kind = fr.titles.convention.type[c.convention_type] ?? c.convention_type;
        return (
          <View key={c.id} style={s.rule} testID={`convention-${c.id}`}>
            <View style={s.piece}>
              {file ? <FileLink file={file} label={kind} onError={failed} /> : <View style={s.file} />}
              <View style={s.flex}>
                <Txt variant="small" bold>
                  {kind}
                </Txt>
                <Txt variant="caption" tone="muted">
                  {[c.reference, c.start_date && c.end_date ? u.period(frDate(c.start_date), frDate(c.end_date)) : c.signed_at ? u.signed(frDate(c.signed_at)) : null]
                    .filter(Boolean)
                    .join(" · ")}
                </Txt>
                {c.decision_motif ? <Txt variant="caption">{c.decision_motif}</Txt> : null}
              </View>
              {replaced ? (
                <Status tone="neutral" label={u.replaced} />
              ) : c.status === "active" && lapsed ? (
                <Status tone="risk" label={u.lapsed} />
              ) : (
                <Status tone={c.status === "active" ? "ok" : "risk"} label={fr.titles.convention.status[c.status] ?? c.status} />
              )}
              {c.status === "active" && !replaced && !ended ? (
                <Button testID={`convention-end-${c.id}`} label={u.endConvention} variant="secondary" compact onPress={() => endConvention(c)} />
              ) : null}
            </View>
            {c.attestation_ref ? (
              <View style={[s.piece, s.sub]}>
                {attestation ? <FileLink file={attestation} label={u.attestation(c.attestation_ref)} onError={failed} /> : <View style={s.file} />}
                <Txt variant="small" style={s.flex}>
                  {u.attestation(c.attestation_ref)}
                </Txt>
                {c.attestation_issued_at ? (
                  <Txt variant="caption" tone="muted">
                    {frDate(c.attestation_issued_at)}
                  </Txt>
                ) : null}
              </View>
            ) : null}
          </View>
        );
      })}
      {ended ? null : (
        <View style={[s.foot, s.rule]}>
          <Txt variant="caption" tone="muted" style={s.flex}>
            {withConvention ? (data.conventions.length ? u.conventionHint : `${u.noConvention} ${u.conventionHint}`) : u.noConventionType}
          </Txt>
          {canGrant ? <Button testID="title-advance" label={u.toActif} compact onPress={grant} /> : null}
          {canEnd ? <Button testID="title-end" label={u.endTitle} variant="secondary" compact onPress={end} /> : null}
        </View>
      )}
    </Panel>
  );

  const block = (b: TitleBlock) => {
    const pieces = data.pieces.filter((p) => p.aac_id === b.id);
    const dates =
      b.status === "ouvert" && b.opened_at
        ? [u.openedOn(frDate(b.opened_at)), b.close_by ? u.closeBy(frDate(b.close_by)) : null].filter(Boolean).join(", ")
        : b.status === "ferme" && b.closed_at
          ? u.closedOn(frDate(b.closed_at))
          : null;
    return (
      <View key={b.id} style={s.block} testID={`aac-${b.id}`}>
        <View style={s.blockHead}>
          <View style={s.flex}>
            <Txt bold>{b.label}</Txt>
            <Txt variant="caption" tone="muted">
              {[
                b.campaign_year ? u.campaign(b.campaign_year) : null,
                b.surface_ha ? t.surface(b.surface_ha) : null,
                b.possibility_m3 ? u.possibility(b.possibility_m3.toLocaleString("fr-FR")) : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </Txt>
            {dates ? (
              <Txt variant="caption" tone={b.close_by && daysUntil(b.close_by) < 0 ? "risk" : "muted"}>
                {dates}
              </Txt>
            ) : null}
            {b.status === "prepare" && b.pao_motif ? <Txt variant="caption">{fr.titles.paoRefused(b.pao_motif)}</Txt> : null}
            {b.status === "autorise" && !b.permit_verified ? <Txt variant="caption">{u.needsPermit}</Txt> : null}
          </View>
          <Status tone={AAC_TONE[b.status]} label={fr.titles.aacStatus[b.status] ?? b.status} />
          {b.status === "autorise" && b.permit_verified ? (
            <Button testID={`aac-open-${b.id}`} label={u.openAac} compact onPress={() => moveAac(b, "ouvrir")} />
          ) : null}
          {b.status === "ouvert" ? (
            <Button testID={`aac-close-${b.id}`} label={u.closeAac} variant="secondary" compact onPress={() => moveAac(b, "fermer")} />
          ) : null}
        </View>
        {pieces.map((p, i) => (
          <PieceRow key={`${p.record_type}-${p.record_id}`} piece={p} first={i === 0} past={b.status === "ferme"} onError={failed} />
        ))}
        {b.status === "ouvert" || b.status === "ferme" ? (
          <View testID={`aac-log-${b.id}`}>
            <Txt variant="caption" tone="muted">
              {fr.felling.logTitle}
            </Txt>
            <ProofFiles type="aac_felling_log" id={b.id} />
          </View>
        ) : null}
      </View>
    );
  };

  const units = (
    <Panel
      official
      padded={false}
      title={u.units}
      testID="title-units"
      action={ended ? undefined : <PanelAction onForest testID="title-add-unit" label={u.newUnit} Icon={Plus} onPress={() => setAddUnit(true)} />}
    >
      {data.units.length === 0 ? empty(u.noUnits) : null}
      {data.units.map((unit, i) => {
        const own = data.pieces.filter((p) => p.ufa_id === unit.id && p.aac_id == null);
        return (
          <View key={unit.id} style={[s.unit, i > 0 && s.rule]} testID={`unit-${unit.id}`}>
            <View style={s.unitHead}>
              <View style={s.flex}>
                <Txt variant="heading">{unit.label}</Txt>
                <Txt variant="caption" tone="muted">
                  {[unit.surface_ha ? t.surface(unit.surface_ha) : null, unit.plan_amenagement_ref ? u.plan(unit.plan_amenagement_ref) : null].filter(Boolean).join(" · ")}
                </Txt>
              </View>
              <PanelAction testID={`unit-dme-${unit.id}`} label={u.dme} Icon={Ruler} onPress={() => setDmeFor({ id: unit.id, label: unit.label })} />
              {ended ? null : <PanelAction testID={`unit-add-aac-${unit.id}`} label={u.newAac} Icon={Plus} onPress={() => setAacFor(unit.id)} />}
            </View>
            {own.length ? (
              <View style={s.block}>
                {own.map((p, n) => (
                  <PieceRow key={`${p.record_type}-${p.record_id}`} piece={p} first={n === 0} onError={failed} />
                ))}
              </View>
            ) : null}
            {unit.aacs.length === 0 ? (
              <Txt variant="small" tone="muted">
                {u.noAacs}
              </Txt>
            ) : (
              unit.aacs.map(block)
            )}
          </View>
        );
      })}
    </Panel>
  );

  const shownAbove = new Set(data.conventions.flatMap((c) => [c.document_id, c.attestation_document_id]));
  const own = data.pieces.filter((p) => p.ufa_id == null && p.aac_id == null && !(p.record_type === "document" && shownAbove.has(p.record_id)));
  const documents = (
    <Panel padded={false} title={u.documents} testID="title-documents">
      {own.length === 0 ? empty(u.noDocuments) : null}
      {own.map((p, i) => (
        <PieceRow key={`${p.record_type}-${p.record_id}`} piece={p} first={i === 0} onError={failed} />
      ))}
    </Panel>
  );

  const pending = (
    <Panel official={desktop} padded={false} title={u.toVerify} testID="title-pending">
      {data.pending.length === 0 ? (
        <View style={s.piece}>
          <View style={[s.disc, { backgroundColor: theme.c.okSoft }]}>
            <Check size={16} color={theme.c.ok} strokeWidth={2.5} />
          </View>
          <Txt variant="small" bold style={s.flex}>
            {u.nothingPending}
          </Txt>
        </View>
      ) : null}
      {data.pending.map((item, i) => {
        const ItemIcon = QUEUE_ICON[item.type] ?? FileText;
        const days = daysSince(item.created_at);
        return (
          <Pressable
            key={`${item.type}-${item.id}`}
            testID={`title-pending-${item.type}-${item.id}`}
            onPress={() => onOpenItem(item.type, item.id)}
            accessibilityRole="button"
            style={(state) => [s.piece, i > 0 && s.rule, (state as { hovered?: boolean }).hovered && s.hover]}
          >
            <View style={[s.disc, { backgroundColor: theme.c.goldSoft }]}>
              <ItemIcon size={16} color={theme.c.goldInk} strokeWidth={1.8} />
            </View>
            <View style={s.flex}>
              <Txt variant="small" bold>
                {item.label}
              </Txt>
              <Txt variant="caption" tone="muted">
                {[t.types[item.type], days == null ? null : t.age(days)].filter(Boolean).join(" · ")}
              </Txt>
            </View>
            <ChevronRight size={16} color={theme.c.muted} />
          </Pressable>
        );
      })}
    </Panel>
  );

  const holderId = data.holder_org_id;
  const holder = (
    <Panel padded={false} title={u.holder} testID="title-holder">
      <Pressable
        testID="title-open-holder"
        disabled={holderId == null}
        onPress={() => holderId != null && onOpenOrganisation(holderId)}
        accessibilityRole="button"
        style={(state) => [s.piece, (state as { hovered?: boolean }).hovered && s.hover]}
      >
        <View style={s.disc}>
          <Building2 size={16} color={theme.c.olive} strokeWidth={1.8} />
        </View>
        <Txt variant="small" bold style={s.flex}>
          {data.holder_name ?? u.noHolder}
        </Txt>
        {holderId != null ? <ChevronRight size={16} color={theme.c.muted} /> : null}
      </Pressable>
      <Pressable
        testID="title-province"
        onPress={() => setPlacing(true)}
        accessibilityRole="button"
        accessibilityLabel={t.chooseProvince}
        style={(state) => [s.piece, s.rule, (state as { hovered?: boolean }).hovered && s.hover]}
      >
        <View style={s.disc}>
          <MapPin size={16} color={theme.c.olive} strokeWidth={1.8} />
        </View>
        <View style={s.flex}>
          <Txt variant="small" bold>
            {data.province_name ?? u.noProvince}
          </Txt>
          {data.province_name ? (
            <Txt variant="caption" tone="muted">
              {data.province_source === "manuel" ? t.provinceManual : t.provinceGeom}
            </Txt>
          ) : null}
        </View>
        <Txt variant="caption" bold tone="olive">
          {data.province_name ? t.orgs.changeProvince : t.chooseProvince}
        </Txt>
      </Pressable>
    </Panel>
  );

  const notice = fileError ? (
    <Txt variant="small" tone="risk">
      {fr.proofs.openError}
    </Txt>
  ) : null;
  const dialogs = (
    <>
      <AddUnit titleId={data.id} visible={addUnit} onClose={() => setAddUnit(false)} onDone={() => void load()} />
      <AddAac ufaId={aacFor} onClose={() => setAacFor(null)} onDone={() => void load()} />
      <EndActSheet act={act} onClose={() => setAct(null)} onDone={() => void load()} />
      <ProvincePicker titleId={placing ? data.id : null} provinces={provinces} onClose={() => setPlacing(false)} onDone={() => void load()} />
      <Modal visible={dmeFor != null} transparent={desktop} animationType={dmeDialog.animation} onRequestClose={() => setDmeFor(null)}>
        <View style={desktop ? [s.backdrop, dmeDialog.backdrop] : s.full}>
          <View style={desktop ? [s.dialog, dmeDialog.sheet] : s.full} testID="title-dme">
            <ScreenHeader eyebrow={dmeFor?.label} title={u.dme} onBack={() => setDmeFor(null)} backLabel={fr.history.back} />
            <ScrollView contentContainerStyle={s.dialogBody}>{dmeFor ? <UfaDme ufaId={dmeFor.id} mode="admin" /> : null}</ScrollView>
          </View>
        </View>
      </Modal>
    </>
  );

  if (desktop) {
    return (
      <View style={s.screen} testID="title-screen">
        <ScrollView style={[s.flex, THIN_SCROLL]} onScroll={onScroll} scrollEventThrottle={16}>
          {header}
          <View style={s.desk}>
            <View style={[s.flex, s.column]}>
              {notice}
              {right}
              {units}
              {documents}
            </View>
            <View style={[s.side, width >= 1240 && s.sideWide, s.column, pinned.style]} onLayout={pinned.onLayout}>
              {pending}
              {holder}
            </View>
          </View>
        </ScrollView>
        {dialogs}
      </View>
    );
  }

  return (
    <View style={s.screen} testID="title-screen">
      {header}
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.kpis}>
          {figures.map((f) => (
            <View key={f.label} style={s.kpi}>
              <Txt variant="body" numeric tone={f.late ? "risk" : "ink"}>
                {f.value}
              </Txt>
              <Txt variant="caption" tone="muted" style={s.centered}>
                {f.label}
              </Txt>
            </View>
          ))}
        </View>
        {notice}
        {pending}
        {right}
        {units}
        {documents}
        {holder}
      </ScrollView>
      {dialogs}
    </View>
  );
}

const ON_BAND_LINE = "rgba(255,255,255,0.18)";

const useStyles = makeStyles((th) => ({
  full: { flex: 1, backgroundColor: th.c.bg },
  screen: { flex: 1, backgroundColor: th.c.page },
  loader: { flex: 1 },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  flex: { flex: 1, minWidth: 0 },
  centered: { textAlign: "center" },
  gold: { color: th.c.goldBright },
  soft: { color: th.c.onForestMuted },
  late: { color: th.c.riskOnForest },
  hidden: { display: "none" },
  hover: { backgroundColor: th.c.oliveSoft },
  onBandHover: { backgroundColor: "rgba(255,255,255,0.12)" },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  empty: { padding: th.space.lg },
  back: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: ON_BAND_LINE, alignItems: "center", justifyContent: "center" },
  seal: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: th.c.forest,
    borderWidth: 1.5,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  cells: { flexDirection: "row", borderWidth: 1, borderColor: ON_BAND_LINE, borderRadius: th.radius.md },
  cell: { gap: 2, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  cellFolded: { flexDirection: "row", alignItems: "baseline", gap: th.space.sm, paddingVertical: 6 },
  cellRule: { borderLeftWidth: 1, borderLeftColor: ON_BAND_LINE },
  desk: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: th.space.xl,
    padding: th.space.xl,
    paddingBottom: 56,
  },
  column: { gap: th.space.lg },
  side: { width: 300 },
  sideWide: { width: 360 },
  kpis: { flexDirection: "row", gap: th.space.sm },
  kpi: {
    flex: 1,
    alignItems: "center",
    backgroundColor: th.c.surface,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    paddingVertical: th.space.sm,
  },
  steps: { flexDirection: "row", paddingHorizontal: th.space.sm, paddingVertical: th.space.lg },
  step: { flex: 1, minWidth: 0, alignItems: "center", gap: 2 },
  stepTrack: { flexDirection: "row", alignItems: "center", alignSelf: "stretch", marginBottom: 4 },
  stepLine: { flex: 1, height: 2, backgroundColor: th.c.line },
  stepLineOn: { backgroundColor: th.c.ok },
  clear: { backgroundColor: "transparent" },
  stepDot: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 2,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  stepDone: { backgroundColor: th.c.ok, borderColor: th.c.ok },
  stepHere: { borderColor: th.c.gold, borderWidth: 7 },
  ended: { gap: th.space.xs, padding: th.space.lg, backgroundColor: th.c.riskSoft },
  piece: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 52, paddingHorizontal: th.space.lg, paddingVertical: th.space.sm },
  sub: { minHeight: 40, paddingTop: 0, paddingLeft: th.space.lg + 44 },
  file: { width: 32, height: 32, borderRadius: th.radius.sm, alignItems: "center", justifyContent: "center" },
  foot: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.md, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  unit: { gap: th.space.md, padding: th.space.lg },
  unitHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  block: { borderWidth: 1, borderColor: th.c.line, borderRadius: th.radius.md, overflow: "hidden", backgroundColor: th.c.surface },
  blockHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.md, padding: th.space.md, paddingHorizontal: th.space.lg, backgroundColor: th.c.surface2 },
  disc: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: th.c.oliveSoft },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  dialog: { backgroundColor: th.c.bg, overflow: "hidden" },
  dialogBody: { padding: th.space.lg },
}));
