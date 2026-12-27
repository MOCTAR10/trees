import * as Location from "expo-location";
import { FileDown, MapPin, Plus, QrCode, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, TextInput, View } from "react-native";

import {
  ControlFollowup,
  ControlLookup,
  ControlResult,
  ControlType,
  createFieldControl,
  FieldControl,
  listFieldControls,
  listOpenFollowups,
  lookupControlCode,
  nearbyTrees,
} from "../../api/client";
import ControlFollowups from "./ControlFollowups";
import QrScanner from "../../components/QrScanner";
import TreePicker from "../../components/TreePicker";
import { exportControlPdf, sharePdf } from "../../pdf";
import { frDate } from "../../design/format";
import { useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, KeyValue, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { CheckRow } from "./DecisionScreen";
import { Chip } from "./FormSheet";
import RecordSheet from "./RecordSheet";
import { activeFilters } from "./FilterPanel";
import RegisterPage, { NameCell, StateDot, TextCell } from "./RegisterPage";
import { haptic } from "../../utils/haptics";
import { treeLabel } from "../../utils/trees";

const t = fr.ministry;
const TYPES: ControlType[] = ["marquage", "visa_df10", "route", "transformation"];
const RESULTS: ControlResult[] = ["conforme", "reserve", "non_conforme"];

const RESULT_ICON = { conforme: ShieldCheck, reserve: ShieldAlert, non_conforme: ShieldX };
const onTree = (c: FieldControl) => (c.tree_code ? t.controlledTree(treeLabel({ tree_code: c.tree_code, painted_number: c.painted_number })) : null);

/** One control: its finding, the report as PDF and the follow-ups given to it. */
function ControlSheet({
  control: c,
  followups,
  onChanged,
  onClose,
}: {
  control: FieldControl;
  followups: ControlFollowup[];
  onChanged: () => void;
  onClose: () => void;
}) {
  const theme = useTheme();
  const [exporting, setExporting] = useState(false);
  const [error, setError] = useState(false);
  const exportPdf = async () => {
    setExporting(true);
    setError(false);
    try {
      await sharePdf(await exportControlPdf(c.id, c.pv_reference));
    } catch {
      setError(true);
    } finally {
      setExporting(false);
    }
  };
  return (
    <RecordSheet
      Icon={RESULT_ICON[c.result]}
      title={t.controlTypes[c.control_type]}
      subtitle={`${t.results[c.result]} · ${frDate(c.controlled_at)}`}
      onClose={onClose}
      testID="control-sheet"
      footer={
        <Button
          testID={`control-pdf-${c.id}`}
          label={t.pvPdf}
          variant="secondary"
          compact
          loading={exporting}
          onPress={() => void exportPdf()}
          icon={<FileDown size={16} color={theme.c.olive} />}
        />
      }
    >
      <View>
        {onTree(c) ? <KeyValue label={t.controlledItem} value={onTree(c) ?? ""} /> : null}
        {c.aac_label ? <KeyValue label={fr.timber.aac} value={c.aac_label} /> : null}
        {c.org_name ? <KeyValue label={t.cols.org} value={c.org_name} /> : null}
        {c.controlled_by_name ? <KeyValue label={t.controlledBy} value={c.controlled_by_name} /> : null}
        {c.pv_reference ? <KeyValue label={t.pvNumber} value={c.pv_reference} /> : null}
        {c.competent_codes?.length ? <KeyValue label={t.competence} value={c.competent_codes.join(" / ")} /> : null}
      </View>
      {c.notes ? <Txt>{c.notes}</Txt> : null}
      {c.result !== "conforme" && c.org_id ? <ControlFollowups controlId={c.id} followups={followups} onChanged={onChanged} /> : null}
      {error ? <Txt tone="risk">{fr.timber.exportError}</Txt> : null}
    </RecordSheet>
  );
}

/** Register of the field controls: what was found, where, and what follows. */
export default function ControlsScreen() {
  const theme = useTheme();
  const [data, setData] = useState<{ rows: FieldControl[]; followups: ControlFollowup[] } | null>(null);
  const [type, setType] = useState<ControlType | null>(null);
  const [result, setResult] = useState<ControlResult | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [creating, setCreating] = useState(false);
  const [openedId, setOpenedId] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [rows, followups] = await Promise.all([listFieldControls(), listOpenFollowups()]);
      setData({ rows: rows ?? [], followups: followups ?? [] });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const rows = data?.rows ?? [];
  const followups = data?.followups ?? [];
  const q = query.trim().toLowerCase();
  const found = q
    ? rows.filter((c) => [onTree(c), c.aac_label, c.org_name, c.pv_reference, c.controlled_by_name].some((v) => v?.toLowerCase().includes(q)))
    : rows;
  const select = (k: ControlType | null, r: ControlResult | null) => found.filter((c) => (!k || c.control_type === k) && (!r || c.result === r));
  const shown = select(type, result);
  const opened = rows.find((c) => c.id === openedId) ?? null;
  const color: Record<ControlResult, string> = { conforme: theme.c.ok, reserve: theme.c.gold, non_conforme: theme.c.risk };
  const onBand: Record<ControlResult, string> = { conforme: theme.c.okOnForest, reserve: theme.c.goldBright, non_conforme: theme.c.riskOnForest };
  const pick = (k: ControlType | null, r: ControlResult | null) => {
    haptic("select");
    setType(k);
    setResult(r);
  };
  const name = (c: FieldControl) => (
    <NameCell
      Icon={RESULT_ICON[c.result]}
      tone={c.result === "non_conforme" ? "risk" : "forest"}
      title={t.controlTypes[c.control_type]}
      detail={[onTree(c), c.aac_label].filter(Boolean).join(" · ")}
    />
  );
  const state = (c: FieldControl) => <StateDot color={color[c.result]} label={t.results[c.result]} />;
  const pending = (c: FieldControl) => followups.filter((f) => f.control_id === c.id).length;

  return (
    <RegisterPage
      testID="controls-screen"
      total={String(rows.length)}
      heading={t.controlsCount(data ? rows.length : 2)}
      note={followups.length ? t.followupsOpen(followups.length) : undefined}
      cells={{
        title: t.resultLabel,
        selected: result,
        onSelect: (key) => pick(type, result === key ? null : key),
        items: RESULTS.map((key) => ({ key, testID: `control-result-${key}`, label: t.resultsMany[key], count: select(type, key).length, color: onBand[key] })),
      }}
      sides={[
        {
          title: t.controlKind,
          options: [
            { key: "all", testID: "control-filter-all", label: t.allControls, count: select(null, result).length, on: !type, onPress: () => pick(null, result) },
            ...TYPES.map((key) => ({
              key,
              testID: `control-filter-${key}`,
              label: t.controlTypes[key],
              count: select(key, result).length,
              on: type === key,
              onPress: () => pick(type === key ? null : key, result),
            })),
          ],
        },
      ]}
      title={q || type || result ? fr.ministry.panel.results(shown.length) : t.allControls}
      active={activeFilters(
        ["type", type && t.controlTypes[type], () => pick(null, result)],
        ["result", result && t.resultsMany[result], () => pick(type, null)],
      )}
      onClear={
        q || type || result
          ? () => {
              pick(null, null);
              setQuery("");
            }
          : undefined
      }
      search={{ value: query, onChange: setQuery, placeholder: t.searchControl }}
      action={
        <Button testID="control-new" label={t.newControl} compact onPress={() => setCreating(true)} icon={<Plus size={16} color={theme.c.onOlive} />} style={{ minHeight: 44 }} />
      }
      rows={shown}
      rowKey={(c) => String(c.id)}
      rowTestID={(c) => `control-${c.id}`}
      onOpen={(c) => setOpenedId(c.id)}
      columns={[
        { key: "control", title: t.controlKind, flex: 2.2, sortValue: (c) => t.controlTypes[c.control_type], render: name },
        {
          key: "org",
          title: t.cols.org,
          flex: 1.6,
          sortValue: (c) => c.org_name,
          render: (c) => <TextCell text={c.org_name} note={pending(c) ? t.followupsOpen(pending(c)) : null} />,
        },
        { key: "date", title: t.controlledOn, flex: 1.1, sortValue: (c) => c.controlled_at, render: (c) => <TextCell numeric text={frDate(c.controlled_at)} note={c.controlled_by_name} /> },
        { key: "state", title: t.resultLabel, width: 136, sortValue: (c) => RESULTS.indexOf(c.result), render: state },
      ]}
      phoneRow={(c) => (
        <>
          {name(c)}
          <Txt variant="caption" tone="muted">
            {[c.org_name, frDate(c.controlled_at), c.controlled_by_name].filter(Boolean).join(" · ")}
          </Txt>
          {state(c)}
        </>
      )}
      ready={data != null}
      loading={loading}
      error={error}
      onReload={() => void load()}
      empty={rows.length ? fr.fiscal.noMatch : t.noControls}
    >
      {opened ? (
        <ControlSheet
          control={opened}
          followups={followups.filter((f) => f.control_id === opened.id)}
          onChanged={() => void load()}
          onClose={() => setOpenedId(null)}
        />
      ) : null}
      <NewControl visible={creating} onClose={() => setCreating(false)} onDone={() => void load()} />
    </RegisterPage>
  );
}

function NewControl({ visible, onClose, onDone }: { visible: boolean; onClose: () => void; onDone: () => void }) {
  const dialog = useDialog(640, "lg");
  const theme = useTheme();
  const s = useStyles();
  const [type, setType] = useState<ControlType>("route");
  const [lookup, setLookup] = useState<ControlLookup | null>(null);
  const [checking, setChecking] = useState(false);
  const [result, setResult] = useState<ControlResult>("conforme");
  const [notes, setNotes] = useState("");
  const [pv, setPv] = useState("");
  const [gps, setGps] = useState<{ latitude: number; longitude: number } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setType("route");
    setLookup(null);
    setResult("conforme");
    setNotes("");
    setPv("");
    setError(null);
    setGps(null);
    void (async () => {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status !== "granted") return;
        const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        setGps({ latitude: pos.coords.latitude, longitude: pos.coords.longitude });
      } catch {
        setGps(null);
      }
    })();
  }, [visible]);

  const check = async (value: string) => {
    const v = value.trim();
    if (!v) return;
    setChecking(true);
    setError(null);
    try {
      let found = await lookupControlCode(v);
      if (found.kind === "unknown") {
        const trees = await nearbyTrees({ q: v });
        if (trees.length === 1) found = await lookupControlCode(trees[0].tree_code);
      }
      setLookup(found);
      if (found.checks.some((c) => c.level === "ko")) setResult("non_conforme");
    } catch {
      setLookup(null);
      setError(t.unknownCode);
    } finally {
      setChecking(false);
    }
  };

  const submit = async () => {
    if (!lookup || lookup.kind === "unknown") {
      setError(t.needLookup);
      return;
    }
    if (result !== "conforme" && !notes.trim()) {
      setError(t.needFindings);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createFieldControl({
        control_type: type,
        result,
        tree_code: lookup.tree?.tree_code ?? null,
        transport_document_id: lookup.transport?.id ?? null,
        aac_id: lookup.tree?.aac_id ?? lookup.transport?.aac_id ?? null,
        org_id: lookup.tree?.org_id ?? lookup.transport?.org_id ?? null,
        notes: notes.trim() || null,
        pv_reference: pv.trim() || null,
        latitude: gps?.latitude ?? null,
        longitude: gps?.longitude ?? null,
      });
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.saveError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID="control-form">
          <Txt variant="heading">{t.newControl}</Txt>
          <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
            <View style={s.chips}>
              {TYPES.map((k) => (
                <Chip key={k} testID={`control-type-${k}`} label={t.controlTypes[k]} on={type === k} onPress={() => setType(k)} />
              ))}
            </View>
            <Txt variant="caption" tone="muted">
              {t.controlHints[type]}
            </Txt>
            {lookup ? (
              <Button testID="control-other" compact variant="secondary" label={t.otherCode} onPress={() => setLookup(null)} />
            ) : checking ? (
              <ActivityIndicator color={theme.c.olive} />
            ) : (
              <>
                <Txt variant="caption" tone="muted">
                  {t.codeLabel}
                </Txt>
                <TreePicker showOrg position={gps} onPick={(r) => void check(r.tree_code)} onSubmit={(text) => void check(text)} />
                <Button
                  testID="control-scan"
                  compact
                  variant="secondary"
                  label={t.scanQr}
                  icon={<QrCode size={18} color={theme.c.olive} />}
                  onPress={() => setScanning(true)}
                />
              </>
            )}
            {lookup ? (
              <View style={s.lookup} testID="control-lookup">
                {lookup.tree ? (
                  <Txt variant="small" bold>
                    {[treeLabel(lookup.tree), lookup.tree.species_scientific_name, lookup.tree.aac_label, lookup.tree.org_name]
                      .filter(Boolean)
                      .join(" · ")}
                  </Txt>
                ) : lookup.transport ? (
                  <Txt variant="small" bold>{`${lookup.transport.reference} · ${lookup.transport.status}`}</Txt>
                ) : null}
                {lookup.checks.map((c, i) => (
                  <CheckRow key={`${c.label}-${i}`} level={c.level} label={c.label} />
                ))}
              </View>
            ) : null}
            <Txt variant="caption" tone="muted">
              {t.resultLabel}
            </Txt>
            <View style={s.chips}>
              {RESULTS.map((k) => (
                <Chip key={k} testID={`control-set-${k}`} label={t.results[k]} on={result === k} onPress={() => setResult(k)} />
              ))}
            </View>
            <TextInput
              testID="control-notes"
              style={[s.input, s.multiline]}
              value={notes}
              onChangeText={setNotes}
              placeholder={t.findings}
              placeholderTextColor={theme.c.muted}
              multiline
            />
            <TextInput
              testID="control-pv"
              style={s.input}
              value={pv}
              onChangeText={setPv}
              placeholder={t.pvRef}
              placeholderTextColor={theme.c.muted}
            />
            <View style={s.gps}>
              <MapPin size={14} color={gps ? theme.c.ok : theme.c.muted} />
              <Txt variant="caption" tone={gps ? "ok" : "muted"}>
                {gps ? t.gpsAttached : t.gpsMissing}
              </Txt>
            </View>
            {error ? (
              <Txt variant="small" tone="risk" testID="control-error">
                {error}
              </Txt>
            ) : null}
          </ScrollView>
          <View style={s.actions}>
            <Button label={t.cancel} variant="secondary" onPress={onClose} style={s.flex} />
            <Button testID="control-submit" label={t.record} loading={busy} onPress={() => void submit()} style={s.flex} />
          </View>
        </View>
      </View>
      {scanning ? (
        <QrScanner
          safeArea
          testID="control-qr"
          hint={t.scanHint}
          cancelLabel={t.scanCancel}
          onCode={(value) => {
            setScanning(false);
            void check(value);
          }}
          onClose={() => setScanning(false)}
        />
      ) : null}
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.xs },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    maxHeight: "92%",
    backgroundColor: th.c.bg,
    borderTopLeftRadius: th.radius.xl,
    borderTopRightRadius: th.radius.xl,
    padding: th.space.lg,
    gap: th.space.md,
  },
  form: { gap: th.space.sm },
  input: {
    minHeight: 48,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface2,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 15,
    paddingHorizontal: th.space.md,
  },
  multiline: { minHeight: 72, textAlignVertical: "top", paddingVertical: th.space.sm },
  lookup: {
    backgroundColor: th.c.surface,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.md,
    gap: 2,
  },
  gps: { flexDirection: "row", alignItems: "center", gap: 6 },
  actions: { flexDirection: "row", gap: th.space.sm },
}));
