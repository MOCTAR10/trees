import { TreePine, X } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, View } from "react-native";

import { getTimberSheet, TimberSheet, TimberTree } from "../../api/client";
import ProofPreview from "../../components/ProofPreview";
import { dec, frDate } from "../../design/format";
import { useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, KeyValue, Pill, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { openProofFile } from "../../pdf";
import { treeLabel } from "../../utils/trees";

const u = fr.timber;
const RESULT_TONE = { conforme: "ok", reserve: "warn", non_conforme: "risk" } as const;

const moment = (iso: string) =>
  new Date(iso).toLocaleString("fr-FR", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const line = (...parts: (string | null | undefined | false)[]) => parts.filter(Boolean).join(" · ");

function Entry({ title, detail, note, end }: { title: string; detail?: string; note?: string | null; end?: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.entry}>
      <View style={s.flex}>
        <Txt variant="small" bold>
          {title}
        </Txt>
        {detail ? (
          <Txt variant="caption" tone="muted">
            {detail}
          </Txt>
        ) : null}
        {note ? <Txt variant="caption">{note}</Txt> : null}
      </View>
      {end}
    </View>
  );
}

/** The photo taken before the cut: seen in the page on the web, opened on request on the phone. */
function CutPhoto({ id, label }: { id: number; label: string }) {
  const [failed, setFailed] = useState(false);
  const file = { id, file_name: `${label}.jpg`, mime_type: "image/jpeg" };
  return (
    <View testID="tree-photo">
      <ProofPreview file={file} height={280} />
      <Button
        testID="tree-photo-open"
        variant="ghost"
        compact
        label={u.photo}
        onPress={() => {
          setFailed(false);
          openProofFile(file).catch(() => setFailed(true));
        }}
      />
      {failed ? (
        <Txt variant="caption" tone="risk">
          {u.photoError}
        </Txt>
      ) : null}
    </View>
  );
}

function Section({ title, empty, children, testID }: { title: string; empty?: string; children?: React.ReactNode; testID?: string }) {
  const s = useStyles();
  return (
    <View style={s.section} testID={testID}>
      <Txt variant="heading" accessibilityRole="header">
        {title}
      </Txt>
      {React.Children.count(children) ? (
        children
      ) : (
        <Txt variant="small" tone="muted">
          {empty}
        </Txt>
      )}
    </View>
  );
}

function Body({ tree }: { tree: TimberSheet }) {
  const s = useStyles();
  return (
    <>
      {tree.anomalies.length ? (
        <Section title={u.anomalies} testID="tree-anomalies">
          {tree.anomalies.map((a, i) => (
            <Entry
              key={`${a.type}-${i}`}
              title={a.label}
              detail={a.detail}
              end={<Pill label={fr.anomaly.review[a.review_status] ?? a.review_status} tone={a.review_status === "ouverte" ? "risk" : "neutral"} />}
            />
          ))}
        </Section>
      ) : null}
      <View>
        <KeyValue label={u.inventoryDbh} value={tree.measured_dbh_cm != null ? u.cm(dec(tree.measured_dbh_cm)) : "—"} />
        <KeyValue label={u.aac} value={tree.aac_label ?? "—"} />
        <KeyValue label={u.title} value={line(tree.title_type, tree.title_reference, tree.province_name) || "—"} />
        <KeyValue label={u.company} value={tree.org_name ?? "—"} />
        {tree.holder_name && tree.holder_name !== tree.org_name ? <KeyValue label={u.holder} value={tree.holder_name} /> : null}
        {tree.hammer_mark ? <KeyValue label={u.hammer} value={tree.hammer_mark} /> : null}
        {tree.latitude != null && tree.longitude != null ? (
          <KeyValue label={u.position} value={`${dec(tree.latitude, 5)} ; ${dec(tree.longitude, 5)}`} />
        ) : null}
        {tree.felled_at ? <KeyValue label={u.sntbgRef} value={tree.sntbg_ref ?? u.toComplete} /> : null}
        {tree.abandon_label ? <KeyValue label={u.abandoned} value={tree.abandon_label} /> : null}
      </View>
      <Section title={u.history} empty={u.noHistory} testID="tree-history">
        {tree.history.map((h, i) => (
          <React.Fragment key={i}>
            <Entry title={u.events[h.event === "avant_coupe" && !h.photo_id ? "sans_photo" : h.event] ?? h.event} detail={line(moment(h.created_at), h.actor)} note={line(h.note, h.distance_m != null && u.fromInventory(h.distance_m), h.event === "abattu" && tree.unscanned && u.unscanned, h.event === "abattu" && tree.lodged && u.lodged)} />
            {h.photo_id ? <CutPhoto id={h.photo_id} label={treeLabel(tree)} /> : null}
          </React.Fragment>
        ))}
      </Section>
      <Section title={u.scans} empty={u.noScans} testID="tree-scans">
        {tree.scans.map((x) => (
          <Entry
            key={x.id}
            title={line(
              x.measured_dbh_cm != null &&
                [u.cm(dec(x.measured_dbh_cm)), x.dbh_uncertainty_cm != null && u.uncertainty(dec(x.dbh_uncertainty_cm))].filter(Boolean).join(" "),
              x.dbh_method && fr.report.dbhMethods[x.dbh_method],
            )}
            detail={line(moment(x.created_at), x.actor)}
            note={line(
              x.species_scientific_name !== tree.species_scientific_name && x.species_scientific_name,
              x.estimated_height_m != null && u.height(dec(x.estimated_height_m)),
              x.distance_m != null && u.fromInventory(x.distance_m),
            )}
          />
        ))}
      </Section>
      <Section title={u.transports} empty={u.noTransports} testID="tree-transports">
        {tree.transports.map((d) => (
          <Entry
            key={d.id}
            title={line(d.reference, fr.traceability.docTypeLabel[d.doc_type])}
            detail={line(d.org_name && d.destination && u.route(d.org_name, d.destination), d.issued_at && frDate(d.issued_at))}
            end={<Pill label={fr.traceability.transportStatus[d.status] ?? d.status} tone={d.status === "receptionne" ? "ok" : "info"} />}
          />
        ))}
      </Section>
      <Section title={u.controls} empty={u.noControls} testID="tree-controls">
        {tree.controls.map((c) => (
          <Entry
            key={c.id}
            title={fr.ministry.controlTypes[c.control_type] ?? c.control_type}
            detail={line(frDate(c.controlled_at), c.inspector, c.pv_reference && u.pv(c.pv_reference))}
            note={c.notes}
            end={<Pill label={fr.ministry.results[c.result] ?? c.result} tone={RESULT_TONE[c.result as keyof typeof RESULT_TONE] ?? "neutral"} />}
          />
        ))}
      </Section>
      <View style={s.end} />
    </>
  );
}

type SheetHead = Pick<TimberTree, "tree_code" | "painted_number" | "species_scientific_name" | "species_common" | "status" | "kept">;

/** One tree, from its inventory to the mill: what was recorded, by whom and when. */
export default function TreeSheet({ tree, onClose }: { tree: SheetHead; onClose: () => void }) {
  const theme = useTheme();
  const s = useStyles();
  const dialog = useDialog(680, "lg");
  const [full, setFull] = useState<TimberSheet | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let alive = true;
    setFull(null);
    setError(false);
    getTimberSheet(tree.tree_code).then(
      (v) => alive && setFull(v),
      () => alive && setError(true),
    );
    return () => {
      alive = false;
    };
  }, [tree.tree_code, retry]);

  return (
    <Modal visible transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID="tree-sheet">
          <View style={s.head}>
            <TreePine size={26} color={theme.c.goldBright} strokeWidth={1.6} />
            <View style={s.flex}>
              <Txt variant="heading" tone="onForest" accessibilityRole="header">
                {line(treeLabel(tree), tree.species_common ?? tree.species_scientific_name)}
              </Txt>
              <Txt variant="small" style={s.soft}>
                {line(u.stageOne[tree.status], tree.kept && u.keep, tree.species_common ? tree.species_scientific_name : null)}
              </Txt>
            </View>
            <Pressable testID="tree-close" onPress={onClose} accessibilityRole="button" accessibilityLabel={u.close} hitSlop={8} style={s.close}>
              <X size={20} color={theme.c.onForest} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={s.body}>
            {full ? (
              <Body tree={full} />
            ) : error ? (
              <View style={s.section}>
                <Txt tone="risk">{u.loadError}</Txt>
                <Button label={fr.common.retry} variant="secondary" compact onPress={() => setRetry((n) => n + 1)} />
              </View>
            ) : (
              <ActivityIndicator color={theme.c.olive} />
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  soft: { color: th.c.onForestMuted },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: { maxHeight: "90%", backgroundColor: th.c.bg, borderTopLeftRadius: th.radius.xl, borderTopRightRadius: th.radius.xl, overflow: "hidden" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    padding: th.space.lg,
    backgroundColor: th.c.forestDeep,
    borderBottomWidth: 3,
    borderBottomColor: th.c.gold,
  },
  close: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  body: { padding: th.space.lg, gap: th.space.lg },
  section: { gap: th.space.xs },
  entry: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    paddingVertical: th.space.sm,
    borderBottomWidth: 1,
    borderBottomColor: th.c.line,
  },
  end: { height: th.space.sm },
}));
