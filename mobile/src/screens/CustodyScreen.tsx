import * as Location from "expo-location";
import { Camera, Check, MapPin, QrCode, ScanLine, Truck } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from "react-native";

import {
  actOnTransportDocument,
  getTreeCustody,
  listTransportDocuments,
  parseScannedCode,
  setSntbgReference,
  TransportDocument,
  TreeCustody,
  nearbyTrees,
} from "../api/client";
import LivePhoto from "../components/LivePhoto";
import QrScanner from "../components/QrScanner";
import TreePicker from "../components/TreePicker";
import { dec } from "../design/format";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, Divider, KeyValue, Pill, ScreenHeader, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import {
  findFellingTree,
  flushFellings,
  loadFellings,
  onFellingsChange,
  QueuedFelling,
  recordFelling,
  removeFelling,
  SavedTree,
  saveFellingTrees,
} from "../storage/fellings";
import { isNetworkError, scanWaits } from "../storage/queue";
import { treeLabel } from "../utils/trees";

const t = fr.custody;
const STEP_STATUS = ["inventorie", "abattu", "transporte", "receptionne", "transforme"];

const findSlip = (docs: TransportDocument[], code: string) =>
  docs.find((d) => d.reference?.trim().toUpperCase() === code.trim().toUpperCase());

interface Props {
  onBack?: () => void;
  /** Scan the diameter of this tree, then come back to it (phone of the agent). */
  onScan?: (tree: { code: string; label: string }) => void;
  /** Tree to open at once: the one just scanned, its number already confirmed. */
  initialCode?: string | null;
  /** The tree was picked in a list: its number on the trunk is still to be confirmed. */
  askNumber?: boolean;
  /** Opened on one tree from a register, which has its own way back. */
  embedded?: boolean;
}

function Steps({ status }: { status: string }) {
  const theme = useTheme();
  const s = useStyles();
  const reached = STEP_STATUS.indexOf(status);
  return (
    <View style={s.steps} testID="custody-steps">
      {t.steps.map((label, i) => {
        const done = reached >= i;
        return (
          <View key={label} style={s.step}>
            <View style={[s.dot, done && { backgroundColor: theme.c.olive, borderColor: theme.c.olive }]}>
              {done ? <Check size={11} color={theme.c.onOlive} strokeWidth={3} /> : null}
            </View>
            <Txt variant="caption" tone={done ? undefined : "muted"} bold={i === reached} style={s.stepLabel}>
              {label}
            </Txt>
          </View>
        );
      })}
    </View>
  );
}

/** What the phone knows of a tree when the server cannot be reached. */
function offlineTree(r: SavedTree, waiting: QueuedFelling[]): TreeCustody {
  const records = waiting.filter((w) => w.tree_code === r.tree_code && !w.refused);
  const felled = records.some((w) => w.event === "abattu");
  const status = felled ? "abattu" : "inventorie";
  return {
    tree_code: r.tree_code,
    painted_number: r.painted_number,
    status,
    status_label: fr.traceability.registryStatus[status] ?? status,
    species_scientific_name: r.species_scientific_name,
    measured_dbh_cm: r.measured_dbh_cm,
    marking_type: r.marking_type,
    hammer_mark: null,
    felled_at: null,
    aac_label: r.aac_label,
    custodian_name: null,
    history: records.map((w) => ({
      event: w.event,
      created_at: w.happened_at,
      note: w.note ?? null,
      sntbg_ref: w.sntbg_ref ?? null,
      transport_document_id: null,
      actor: t.waitingOne,
      latitude: w.latitude ?? null,
      longitude: w.longitude ?? null,
    })),
    transport: null,
    is_holder: true,
    can_receive: false,
    next_event: felled ? null : "abattu",
    felling_refusal: felled ? null : r.felling_refusal,
    felling_warning: felled ? null : r.felling_warning,
    lodged_allowed: felled ? false : r.lodged_allowed,
    scan_dbh_cm: r.scan_dbh_cm,
    sntbg_ref: records.find((w) => w.event === "abattu")?.sntbg_ref ?? null,
  };
}

const at = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

/** Follow a log through its chain of custody and record the step that is due. */
export default function CustodyScreen({ onBack, onScan, initialCode, askNumber, embedded }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const [tree, setTree] = useState<TreeCustody | null>(null);
  const [slip, setSlip] = useState<TransportDocument | null>(null);
  const [loading, setLoading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [note, setNote] = useState("");
  const [sntbgRef, setSntbgRef] = useState("");
  const [scanningSntbg, setScanningSntbg] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [cutDone, setCutDone] = useState(false);
  const [lodged, setLodged] = useState(false);
  const [numberSeen, setNumberSeen] = useState(false);
  const [scanWaiting, setScanWaiting] = useState(false);
  const [takingPhoto, setTakingPhoto] = useState(false);
  const [waiting, setWaiting] = useState<QueuedFelling[]>([]);

  useEffect(() => {
    let alive = true;
    const refresh = () => void loadFellings().then((rows) => alive && setWaiting(rows));
    refresh();
    const stop = onFellingsChange(refresh);
    void flushFellings();
    saveFellingTrees().catch(() => undefined);
    return () => {
      alive = false;
      stop();
    };
  }, []);

  useEffect(() => {
    let alive = true;
    setScanWaiting(false);
    if (tree) void scanWaits(tree.tree_code).then((v) => alive && setScanWaiting(v));
    return () => {
      alive = false;
    };
  }, [tree]);

  const open = async (raw: string) => {
    const parsed = parseScannedCode(raw);
    if (!parsed.code) return;
    setLoading(true);
    setError(null);
    setInfo(null);
    setTree(null);
    setSlip(null);
    setSntbgRef("");
    setOffline(false);
    setCutDone(false);
    setLodged(false);
    setNumberSeen(false);
    try {
      if (parsed.kind === "slip") {
        const docs = await listTransportDocuments().catch(() => [] as TransportDocument[]);
        const found = findSlip(docs, parsed.code);
        if (found) setSlip(found);
        else setError(t.slipNotFound);
      } else {
        setTree(await getTreeCustody(parsed.code));
      }
    } catch (err) {
      if (isNetworkError(err)) {
        const known = await findFellingTree(parsed.code);
        if (known) {
          setTree(offlineTree(known, await loadFellings()));
          setOffline(true);
        } else setError(t.offlineUnknown);
        return;
      }
      const slipFound = findSlip(await listTransportDocuments().catch(() => [] as TransportDocument[]), raw);
      if (slipFound) {
        setSlip(slipFound);
        return;
      }
      const found = await nearbyTrees({ q: raw.trim() }).catch(() => []);
      if (found.length === 1) {
        setTree(await getTreeCustody(found[0].tree_code).catch(() => null));
        return;
      }
      setError(err instanceof Error && err.message && !/^Tree \d+$/.test(err.message) ? err.message : t.notFound);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialCode) void open(initialCode).then(() => setNumberSeen(!askNumber));
  }, [initialCode, askNumber]);

  const close = () => {
    setTree(null);
    setSlip(null);
    setError(null);
    setInfo(null);
  };

  const reload = async (code: string) => {
    try {
      setTree(await getTreeCustody(code));
      setOffline(false);
    } catch (err) {
      if (!isNetworkError(err)) throw err;
      const known = await findFellingTree(code);
      if (known) setTree(offlineTree(known, await loadFellings()));
      setOffline(true);
    }
  };

  const record = async (event: "avant_coupe" | "abattu" | "transforme", photo: string | null = null) => {
    if (!tree) return;
    setBusy(true);
    setError(null);
    setInfo(null);
    let coords: { latitude: number; longitude: number } | null = null;
    if (event !== "transforme") {
      try {
        const { status } = await Location.requestForegroundPermissionsAsync();
        if (status === "granted") {
          const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
          coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude };
        }
      } catch {
        coords = null;
      }
    }
    try {
      const { sent, photo: joinedState } = await recordFelling(
        {
          tree_code: tree.tree_code,
          event,
          latitude: coords?.latitude ?? null,
          longitude: coords?.longitude ?? null,
          note: event === "avant_coupe" ? null : note.trim() || null,
          sntbg_ref: event === "abattu" ? sntbgRef.trim() || null : null,
          ...(event === "abattu" && lodged ? { lodged: true } : null),
        },
        offline,
        treeLabel(tree),
        photo,
      );
      if (event !== "avant_coupe") {
        setNote("");
        setSntbgRef("");
      }
      const done = sent ? t.recorded : t.savedOffline;
      setInfo(event === "transforme" ? done : [done, `${coords ? t.gpsAttached : t.gpsMissing}.`, joinedState === "sent" ? t.photoAttached : joinedState === "waiting" ? t.photoLater : null].filter(Boolean).join(" "));
      if (sent) await reload(tree.tree_code);
      else {
        const known = await findFellingTree(tree.tree_code);
        if (known) setTree(offlineTree(known, await loadFellings()));
        setOffline(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : fr.traceability.error);
    } finally {
      setBusy(false);
    }
  };

  const saveSntbgRef = async () => {
    if (!tree || !sntbgRef.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await setSntbgReference(tree.tree_code, sntbgRef.trim());
      setSntbgRef("");
      setInfo(t.sntbgSaved);
      setTree(await getTreeCustody(tree.tree_code));
    } catch (err) {
      setError(err instanceof Error ? err.message : fr.traceability.error);
    } finally {
      setBusy(false);
    }
  };

  const receive = async (docId: number) => {
    setBusy(true);
    setError(null);
    try {
      await actOnTransportDocument(docId, "receptionne");
      setInfo(t.received);
      if (tree) setTree(await getTreeCustody(tree.tree_code));
      if (slip) setSlip({ ...slip, status: "receptionne" });
    } catch (err) {
      setError(err instanceof Error ? err.message : fr.traceability.error);
    } finally {
      setBusy(false);
    }
  };

  const felled = !!tree && tree.history.some((h) => h.event === "abattu");
  const photoAt = tree?.history.filter((h) => h.event === "avant_coupe" && h.photo_id !== null).pop()?.created_at;
  const toFell = tree?.next_event === "abattu";
  const toConfirm = !!tree?.is_holder && tree.status === "inventorie" && !numberSeen;
  const pending = waiting.filter((w) => !w.refused);
  const refused = waiting.filter((w) => w.refused);
  const sntbgField = (
    <View style={s.codeRow}>
      <TextInput
        testID="custody-sntbg-ref"
        style={[s.input, s.flex]}
        value={sntbgRef}
        onChangeText={setSntbgRef}
        placeholder={t.sntbgRef}
        placeholderTextColor={theme.c.muted}
      />
      <Pressable
        testID="custody-sntbg-scan"
        onPress={() => setScanningSntbg(true)}
        accessibilityRole="button"
        accessibilityLabel={t.sntbgScan}
        style={s.squareBtn}
      >
        <QrCode size={20} color={theme.c.onOlive} />
      </Pressable>
    </View>
  );

  return (
    <View style={s.screen} testID="custody-screen">
      {onBack ? <ScreenHeader eyebrow={t.eyebrow} title={t.title} onBack={onBack} backLabel={fr.history.back} /> : null}
      <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
        {embedded && tree ? null : (
          <Txt variant="small" tone="muted">
            {t.intro}
          </Txt>
        )}
        {(tree || slip) && !embedded ? (
          <Button testID="custody-other" variant="secondary" label={t.otherTree} onPress={close} />
        ) : null}

        {loading ? <ActivityIndicator color={theme.c.olive} /> : null}
        {error ? (
          <Txt variant="small" tone="risk" testID="custody-error">
            {error}
          </Txt>
        ) : null}
        {info ? (
          <Txt variant="small" tone="ok" testID="custody-info">
            {info}
          </Txt>
        ) : null}

        {pending.length ? (
          <Card testID="custody-waiting">
            <Txt variant="small" bold>
              {t.waiting(pending.length)}
            </Txt>
            <Button testID="custody-send" variant="secondary" label={t.sendNow} onPress={() => void flushFellings()} />
          </Card>
        ) : null}
        {refused.map((w) => (
          <Card key={w.client_key} testID={`custody-refused-${w.tree_code}`}>
            <Txt variant="small" bold tone="risk">
              {`${w.label ?? w.tree_code} · ${t.events[w.event] ?? w.event} · ${at(w.happened_at)}`}
            </Txt>
            <Txt variant="small">{w.refused}</Txt>
            <Button variant="secondary" label={t.dismiss} onPress={() => void removeFelling(w.client_key)} />
          </Card>
        ))}

        {slip ? (
          <Card raised testID="custody-slip">
            <View style={s.row}>
              <Truck size={18} color={theme.c.olive} />
              <Txt variant="heading" style={s.flex}>
                {`${t.slip} ${slip.reference}`}
              </Txt>
              <Pill
                tone={slip.status === "receptionne" ? "ok" : "info"}
                label={fr.traceability.transportStatus[slip.status] ?? slip.status}
              />
            </View>
            {slip.org_name ? <KeyValue label={fr.traceability.from} value={slip.org_name} /> : null}
            {slip.destination_name ? <KeyValue label={fr.traceability.to} value={slip.destination_name} /> : null}
            <KeyValue label={fr.traceability.stems} value={String(slip.tree_codes.length)} />
            {slip.status === "emis" && slip.direction === "entrant" ? (
              <Button
                testID="custody-receive"
                label={t.receive(slip.reference)}
                loading={busy}
                onPress={() => void receive(slip.id)}
              />
            ) : null}
          </Card>
        ) : null}

        {tree ? (
          <>
            <Card raised testID="custody-tree">
              <View style={s.row}>
                <Txt variant="heading" style={s.flex}>
                  {treeLabel(tree)}
                </Txt>
                <Pill tone={tree.status === "transforme" ? "ok" : "info"} label={tree.status_label} />
              </View>
              {tree.species_scientific_name ? (
                <Txt variant="small" style={s.italic}>
                  {tree.species_scientific_name}
                </Txt>
              ) : null}
              <Steps status={tree.status} />
              {tree.custodian_name ? <KeyValue label={t.holder} value={tree.custodian_name} /> : null}
              {tree.aac_label ? <KeyValue label={t.aac} value={tree.aac_label} /> : null}
              {felled ? (
                <KeyValue label={t.sntbgRef} value={tree.sntbg_ref ? tree.sntbg_ref.slice(0, 60) : t.sntbgMissing} />
              ) : null}
              {tree.hammer_mark ? <KeyValue label={t.hammer} value={tree.hammer_mark} /> : null}
            </Card>

            {tree.transport ? (
              <Card testID="custody-transport">
                <View style={s.row}>
                  <Truck size={16} color={theme.c.olive} />
                  <Txt variant="small" bold style={s.flex}>
                    {[t.inTransport(tree.transport.reference), tree.transport.destination_name ? t.toDestination(tree.transport.destination_name) : null]
                      .filter(Boolean)
                      .join(" ")}
                  </Txt>
                  <Pill tone="info" label={fr.traceability.transportStatus[tree.transport.status] ?? tree.transport.status} />
                </View>
                {tree.can_receive ? (
                  <Button
                    testID="custody-receive"
                    label={t.receive(tree.transport.reference)}
                    loading={busy}
                    onPress={() => void receive(tree.transport!.id)}
                  />
                ) : null}
              </Card>
            ) : null}

            {offline ? (
              <Txt variant="small" tone="warn" testID="custody-offline">
                {t.offline}
              </Txt>
            ) : null}
            {toConfirm ? (
              <Card testID="custody-number">
                <Txt variant="heading">{t.numberAsk(treeLabel(tree))}</Txt>
                <Txt variant="small">{t.numberHint}</Txt>
                <Button testID="custody-number-ok" label={t.numberYes(treeLabel(tree))} onPress={() => setNumberSeen(true)} />
                <Button testID="custody-number-no" variant="secondary" label={t.numberNo} onPress={close} />
              </Card>
            ) : tree.is_holder && tree.felling_refusal && !cutDone ? (
              <Card testID="custody-cannot-cut">
                <Txt variant="heading" tone="risk">
                  {t.cannotCut}
                </Txt>
                <Txt variant="small">{tree.felling_refusal}</Txt>
                {toFell && tree.lodged_allowed ? (
                  <>
                    <Txt variant="small">{t.lodgedHint}</Txt>
                    <Button
                      testID="custody-lodged"
                      variant="secondary"
                      label={t.lodged}
                      onPress={() => {
                        setLodged(true);
                        setCutDone(true);
                      }}
                    />
                  </>
                ) : null}
                {toFell ? <Button testID="custody-already-cut" variant="ghost" label={t.alreadyCut} onPress={() => setCutDone(true)} /> : null}
              </Card>
            ) : tree.is_holder && tree.next_event ? (
              <Card testID="custody-action">
                {toFell && !cutDone ? (
                  <>
                    <Txt variant="heading" tone={tree.felling_warning ? "warn" : "ok"}>
                      {tree.felling_warning ? t.measureFirst : t.canCut}
                    </Txt>
                    {scanWaiting ? (
                      <Txt variant="small" testID="custody-scan-waiting">
                        {t.scanWaiting}
                      </Txt>
                    ) : tree.felling_warning ? (
                      <View style={s.warning} testID="custody-warning">
                        <Txt variant="small">{tree.felling_warning}</Txt>
                        <Txt variant="small" bold>
                          {t.measureHint}
                        </Txt>
                      </View>
                    ) : tree.scan_dbh_cm === null ? (
                      <View style={s.warning} testID="custody-no-scan">
                        <Txt variant="small" bold>
                          {t.noScan}
                        </Txt>
                        <Txt variant="small">{t.noScanHint}</Txt>
                      </View>
                    ) : tree.scan_dbh_cm !== undefined ? (
                      <Txt variant="small" testID="custody-scan-done">
                        {t.scanDone(dec(tree.scan_dbh_cm))}
                      </Txt>
                    ) : null}
                    {onScan && !scanWaiting && (tree.felling_warning || tree.scan_dbh_cm === null) ? (
                      <Button
                        testID="custody-scan-tree"
                        label={t.scanTree}
                        disabled={busy}
                        onPress={() => onScan({ code: tree.tree_code, label: treeLabel(tree) })}
                        icon={<ScanLine size={16} color={theme.c.onOlive} />}
                      />
                    ) : null}
                    {photoAt ? <Pill label={t.photoTaken(at(photoAt))} tone="info" testID="custody-photo-taken" /> : null}
                    <Button
                      testID="custody-photo-add"
                      variant="secondary"
                      label={photoAt ? t.photoAgain : t.photoAdd}
                      disabled={busy}
                      onPress={() => setTakingPhoto(true)}
                      icon={<Camera size={16} color={theme.c.olive} />}
                    />
                    <Divider />
                  </>
                ) : null}
                {lodged ? (
                  <Txt variant="small" bold testID="custody-lodged-noted">
                    {t.lodgedNoted}
                  </Txt>
                ) : null}
                <Txt variant="small">{toFell ? t.cutHint : t.recordHint[tree.next_event]}</Txt>
                {toFell ? sntbgField : null}
                <TextInput
                  testID="custody-note"
                  style={s.input}
                  value={note}
                  onChangeText={setNote}
                  placeholder={t.notePlaceholder}
                  placeholderTextColor={theme.c.muted}
                />
                <Button
                  testID="custody-record"
                  label={t.record[tree.next_event]}
                  loading={busy}
                  disabled={busy}
                  onPress={() => void record(tree.next_event as "abattu" | "transforme")}
                  icon={toFell ? <MapPin size={16} color={theme.c.onOlive} /> : undefined}
                />
              </Card>
            ) : (
              <Txt variant="caption" tone="muted" testID="custody-no-action">
                {!tree.is_holder ? t.readOnly : tree.status === "abattu" ? t.transportHint : t.noAction}
              </Txt>
            )}

            {felled && tree.is_holder && !tree.sntbg_ref && !offline ? (
              <Card testID="custody-sntbg-missing">
                <Txt variant="small">{t.sntbgStepHint}</Txt>
                {sntbgField}
                <Button
                  testID="custody-sntbg-save"
                  variant="secondary"
                  label={t.sntbgSave}
                  loading={busy}
                  disabled={busy || !sntbgRef.trim()}
                  onPress={() => void saveSntbgRef()}
                />
              </Card>
            ) : null}

            <Card>
              <Txt variant="label" tone="muted">
                {t.history}
              </Txt>
              {tree.history.length === 0 ? (
                <Txt variant="small" tone="muted">
                  {t.noHistory}
                </Txt>
              ) : (
                tree.history.map((h, i) => (
                  <View key={`${h.event}-${i}`}>
                    {i > 0 ? <Divider /> : null}
                    <View style={s.historyRow} testID={`custody-history-${h.event}`}>
                      <Txt variant="small" bold style={s.flex}>
                        {t.events[h.event === "avant_coupe" && h.photo_id === null ? "sans_photo" : h.event] ?? h.event}
                      </Txt>
                      <Txt variant="caption" tone="muted">
                        {[
                          new Date(h.created_at).toLocaleString("fr-FR", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          }),
                          h.actor,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </Txt>
                    </View>
                    {h.note ? (
                      <Txt variant="caption" tone="muted">
                        {h.note}
                      </Txt>
                    ) : null}
                  </View>
                ))
              )}
            </Card>
          </>
        ) : null}
        {!tree && !slip && !loading ? (
          <Card>
            <TreePicker onPick={(r) => void open(r.tree_code)} onSubmit={(text) => void open(text)} refresh={waiting.length} />
            <Divider />
            <Txt variant="caption" tone="muted">
              {t.sntbgOptional}
            </Txt>
            <Button
              testID="custody-scan"
              variant="secondary"
              label={t.scanQr}
              icon={<QrCode size={18} color={theme.c.olive} />}
              onPress={() => setScanning(true)}
            />
          </Card>
        ) : null}
      </ScrollView>
      {scanning ? (
        <QrScanner
          testID="custody-qr"
          hint={t.scanHint}
          cancelLabel={t.scanCancel}
          onCode={(value) => {
            setScanning(false);
            void open(value);
          }}
          onClose={() => setScanning(false)}
        />
      ) : null}
      {takingPhoto ? (
        <LivePhoto
          testID="custody-camera"
          hint={t.photoHint}
          onPhoto={(uri) => {
            setTakingPhoto(false);
            void record("avant_coupe", uri);
          }}
          onClose={() => setTakingPhoto(false)}
        />
      ) : null}
      {scanningSntbg ? (
        <QrScanner
          testID="custody-sntbg-qr"
          hint={t.sntbgScanHint}
          cancelLabel={t.scanCancel}
          onCode={(value) => {
            setScanningSntbg(false);
            setSntbgRef(value.trim());
          }}
          onClose={() => setScanningSntbg(false)}
        />
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.bg },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  flex: { flex: 1 },
  warning: { gap: th.space.xs, paddingLeft: th.space.md, borderLeftWidth: 3, borderLeftColor: th.c.gold },
  italic: { fontStyle: "italic" },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  codeRow: { flexDirection: "row", gap: th.space.sm, alignItems: "center" },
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
  squareBtn: {
    width: 48,
    height: 48,
    borderRadius: th.radius.md,
    backgroundColor: th.c.olive,
    alignItems: "center",
    justifyContent: "center",
  },
  steps: { flexDirection: "row", justifyContent: "space-between", paddingVertical: th.space.sm },
  step: { alignItems: "center", flex: 1, gap: 4 },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: th.c.line,
    alignItems: "center",
    justifyContent: "center",
  },
  stepLabel: { textAlign: "center" },
  historyRow: { flexDirection: "row", alignItems: "center", gap: th.space.sm, paddingVertical: th.space.xs },
}));
