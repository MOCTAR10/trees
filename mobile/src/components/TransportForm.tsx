import { QrCode } from "lucide-react-native";
import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, TextInput, View } from "react-native";

import {
  actOnTransportDocument,
  createTransportDocument,
  listRegistryTrees,
  listTransportDestinations,
  RegistryTree,
  TransportDestination,
  TransportDocType,
} from "../api/client";
import { useDialog } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import QrScanner from "./QrScanner";
import { normalize as plain } from "../utils/text";
import { treeLabel } from "../utils/trees";

const t = fr.traceability;
const DOC_TYPES: TransportDocType[] = ["bordereau_roulage", "feuille_route", "specification"];
const SHOWN = 100;

interface Props {
  onClose: () => void;
  onSaved: (message: string) => void;
  /** Logs already on a slip that has not arrived. */
  busyCodes: Set<string>;
}

function Chip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const s = useStyles();
  return (
    <Pressable testID={testID} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.chip, on && s.chipOn]}>
      <Txt variant="small" bold tone={on ? "onOlive" : "muted"}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** Attaches a slip made in the SNTBG to the logs it carries: logs are picked by their number. */
export default function TransportForm({ onClose, onSaved, busyCodes }: Props) {
  const dialog = useDialog();
  const s = useStyles();
  const theme = useTheme();
  const [docType, setDocType] = useState<TransportDocType>("bordereau_roulage");
  const [reference, setReference] = useState("");
  const [logs, setLogs] = useState<RegistryTree[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [aac, setAac] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [destinations, setDestinations] = useState<TransportDestination[]>([]);
  const [destination, setDestination] = useState<number | null>(null);
  const [toLabel, setToLabel] = useState("");
  const [transporter, setTransporter] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [scanning, setScanning] = useState(false);
  const [exported, setExported] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([listRegistryTrees("abattu"), listRegistryTrees("receptionne")]).then(
      ([felled, received]) => alive && setLogs([...felled, ...received]),
      () => {
        if (!alive) return;
        setLogs([]);
        setError(t.error);
      },
    );
    listTransportDestinations().then(
      (d) => alive && setDestinations(d),
      () => undefined,
    );
    return () => {
      alive = false;
    };
  }, []);

  const ready = useMemo(() => (logs ?? []).filter((l) => !busyCodes.has(l.tree_code)), [logs, busyCodes]);
  const aacs = useMemo(() => [...new Set(ready.map((l) => l.aac_label).filter((a): a is string => !!a))], [ready]);
  const shown = useMemo(() => {
    const q = plain(query.replace(/^\s*n[°o]?\s*(?=\d)/i, "").trim());
    return ready.filter(
      (l) =>
        (!aac || l.aac_label === aac) &&
        (!q || [l.painted_number, l.species_common, l.species_scientific_name].some((v) => v && plain(v).includes(q))),
    );
  }, [ready, aac, query]);
  const all = shown.length > 0 && shown.every((l) => picked.has(l.tree_code));

  const toggle = (code: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(code)) next.add(code);
      return next;
    });
  const toggleAll = () =>
    setPicked((prev) => {
      const next = new Set(prev);
      shown.forEach((l) => (all ? next.delete(l.tree_code) : next.add(l.tree_code)));
      return next;
    });

  const scanned = (raw: string) => {
    setScanning(false);
    setError(null);
    setReference(raw.trim());
  };

  const submit = async () => {
    if (busy) return;
    if (!reference.trim()) return setError(t.referenceRequired);
    if (!picked.size) return setError(t.codesRequired);
    const chosen = ready.filter((l) => picked.has(l.tree_code));
    const origins = [...new Set(chosen.map((l) => l.aac_label).filter(Boolean))];
    const aacIds = [...new Set(chosen.map((l) => l.aac_id ?? null))];
    setBusy(true);
    setError(null);
    try {
      const doc = await createTransportDocument({
        reference: reference.trim(),
        doc_type: docType,
        tree_codes: chosen.map((l) => l.tree_code),
        from_label: origins.join(", ") || null,
        aac_id: aacIds.length === 1 ? aacIds[0] : null,
        to_label: destinations.find((d) => d.id === destination)?.name ?? (toLabel.trim() || null),
        transporter: transporter.trim() || null,
        vehicle_ref: vehicle.trim() || null,
        destination_org_id: destination,
        is_export: exported,
      });
      const left = await actOnTransportDocument(doc.id, "emis").then(
        () => true,
        () => false,
      );
      onSaved(left ? t.departed : t.notDeparted);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.error);
      setBusy(false);
    }
  };

  const field = (value: string, onChange: (v: string) => void, label: string, testID: string) => (
    <TextInput
      testID={testID}
      style={s.input}
      value={value}
      onChangeText={onChange}
      placeholder={label}
      accessibilityLabel={label}
      placeholderTextColor={theme.c.muted}
    />
  );
  return (
    <Modal visible transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.modal, dialog.sheet]}>
          <Txt variant="title">{t.newDocument}</Txt>
          <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
            <Txt bold>{t.stepSlip}</Txt>
            <Txt variant="small" tone="muted">
              {t.sntbgNote}
            </Txt>
            <View style={s.row}>
              {field(reference, setReference, t.referenceSntbg, "transport-reference")}
              <Pressable testID="transport-scan-slip" onPress={() => setScanning(true)} accessibilityRole="button" accessibilityLabel={t.scanSlip} style={s.scan}>
                <QrCode size={20} color={theme.c.onOlive} />
              </Pressable>
            </View>
            <View style={s.chips}>
              {DOC_TYPES.map((d) => (
                <Chip key={d} label={t.docTypeLabel[d]} on={docType === d} onPress={() => setDocType(d)} />
              ))}
            </View>

            <Txt bold>{t.stepLogs}</Txt>
            <Txt variant="small" tone="muted">
              {t.logsNote}
            </Txt>
            <View style={s.row}>{field(query, setQuery, t.searchLog, "transport-search")}</View>
            {aacs.length > 1 ? (
              <View style={s.chips}>
                <Chip label={t.filterAll} on={!aac} onPress={() => setAac(null)} />
                {aacs.map((a) => (
                  <Chip key={a} label={a} on={aac === a} onPress={() => setAac(aac === a ? null : a)} />
                ))}
              </View>
            ) : null}
            {!logs ? (
              <ActivityIndicator color={theme.c.olive} />
            ) : !ready.length ? (
              <Txt tone="muted">{t.noLogReady}</Txt>
            ) : (
              <>
                <View style={s.between}>
                  <Txt variant="small" bold tone="olive" testID="transport-picked">
                    {t.picked(picked.size)}
                  </Txt>
                  {shown.length ? (
                    <Pressable testID="transport-pick-all" onPress={toggleAll} accessibilityRole="button">
                      <Txt variant="small" bold tone="olive">
                        {all ? t.pickNone : t.pickAll(shown.length)}
                      </Txt>
                    </Pressable>
                  ) : null}
                </View>
                <ScrollView style={s.logs} nestedScrollEnabled>
                  {shown.slice(0, SHOWN).map((l) => {
                    const on = picked.has(l.tree_code);
                    return (
                      <Pressable
                        key={l.tree_code}
                        testID={`transport-log-${l.tree_code}`}
                        onPress={() => toggle(l.tree_code)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: on }}
                        style={[s.log, on && s.logOn]}
                      >
                        <View style={[s.box, on && s.boxOn]}>{on ? <Txt variant="caption" tone="onOlive">✓</Txt> : null}</View>
                        <View style={s.flex}>
                          <Txt variant="small" bold>
                            {treeLabel(l)}
                          </Txt>
                          <Txt variant="caption" tone="muted">
                            {[l.species_common ?? l.species_scientific_name, l.measured_dbh_cm != null ? `Ø ${l.measured_dbh_cm} cm` : null, l.aac_label].filter(Boolean).join(" · ")}
                          </Txt>
                        </View>
                      </Pressable>
                    );
                  })}
                  {shown.length > SHOWN ? (
                    <Txt variant="caption" tone="muted">
                      {t.moreLogs(shown.length - SHOWN)}
                    </Txt>
                  ) : null}
                </ScrollView>
              </>
            )}

            <Txt bold>{t.stepDestination}</Txt>
            <Pressable
              testID="transport-export"
              onPress={() => setExported(!exported)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: exported }}
              style={[s.log, exported && s.logOn]}
            >
              <View style={[s.box, exported && s.boxOn]}>{exported ? <Txt variant="caption" tone="onOlive">✓</Txt> : null}</View>
              <Txt variant="small" style={s.flex}>
                {t.export}
              </Txt>
            </Pressable>
            <View style={s.chips}>
              {destinations.map((d) => (
                <Chip
                  key={d.id}
                  testID={`transport-dest-${d.id}`}
                  label={d.name}
                  on={destination === d.id}
                  onPress={() => setDestination(destination === d.id ? null : d.id)}
                />
              ))}
            </View>
            {destination == null ? <View style={s.row}>{field(toLabel, setToLabel, t.otherDestination, "transport-to")}</View> : null}
            <View style={s.row}>
              {field(transporter, setTransporter, t.transporter, "transport-carrier")}
              {field(vehicle, setVehicle, t.vehicle, "transport-vehicle")}
            </View>
          </ScrollView>
          {error ? (
            <Txt variant="small" tone="risk">
              {error}
            </Txt>
          ) : null}
          <View style={s.actions}>
            <Button label={fr.admin.cancel} variant="secondary" onPress={onClose} disabled={busy} />
            <View style={s.flex}>
              <Button testID="transport-submit" label={t.attach} onPress={() => void submit()} loading={busy} disabled={busy} />
            </View>
          </View>
        </View>
      </View>
      {scanning ? (
        <QrScanner
          safeArea
          testID="transport-scanner"
          hint={t.scanSlip}
          cancelLabel={fr.admin.cancel}
          onCode={scanned}
          onClose={() => setScanning(false)}
        />
      ) : null}
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  backdrop: { flex: 1, backgroundColor: "rgba(14,21,18,0.8)", justifyContent: "flex-end" },
  modal: {
    backgroundColor: th.c.surface,
    borderTopLeftRadius: th.radius.xl,
    borderTopRightRadius: th.radius.xl,
    padding: th.space.xl,
    maxHeight: "90%",
    gap: th.space.sm,
  },
  form: { gap: th.space.sm, paddingBottom: th.space.sm },
  flex: { flex: 1 },
  row: { flexDirection: "row", gap: th.space.sm },
  between: { flexDirection: "row", justifyContent: "space-between", gap: th.space.sm },
  input: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    backgroundColor: th.c.bg,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    color: th.c.ink,
    paddingHorizontal: th.space.lg,
    fontSize: 15,
    fontFamily: th.fonts.body,
  },
  scan: { width: 44, height: 44, borderRadius: th.radius.md, backgroundColor: th.c.olive, alignItems: "center", justifyContent: "center" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.xs },
  chip: {
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.bg,
  },
  chipOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  logs: { maxHeight: 220, borderWidth: 1, borderColor: th.c.line, borderRadius: th.radius.md },
  log: { flexDirection: "row", alignItems: "center", gap: th.space.md, padding: th.space.sm, borderBottomWidth: 1, borderBottomColor: th.c.line },
  logOn: { backgroundColor: th.c.surface2 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: th.c.olive, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: th.c.olive },
  actions: { flexDirection: "row", gap: th.space.sm, alignItems: "center" },
}));
