import React, { useEffect, useState } from "react";
import { Modal, View } from "react-native";

import { createAac, createUnit, OrganisationEntry, ProvinceSummary, registerTitle, setTitleProvince } from "../../api/client";
import { useDialog } from "../../design/layout";
import { makeStyles } from "../../design/ThemeProvider";
import { Button, PillTone, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { serverDetail } from "../../utils/serverDetail";
import { Chip, FormField, FormSheet } from "./FormSheet";
import OrgPicker from "./OrgPicker";

const t = fr.ministry;
const TITLE_TYPES = ["CFAD", "PFA", "PGG", "FC"] as const;
const STATUSES = ["actif", "provisoire", "exploration", "demande"] as const;

export function titleTone(status: string): PillTone {
  if (status === "actif") return "ok";
  if (["rejete", "retire", "expire", "suspendu"].includes(status)) return "risk";
  return status === "demande" ? "info" : "warn";
}

const figure = (text: string): number | null => {
  const n = parseFloat(text.replace(/\s/g, "").replace(",", "."));
  return n > 0 ? n : null;
};

/** The Ministry records an existing title; without `orgId` the form asks for the holder. */
export function RegisterTitle({
  visible,
  orgId,
  orgs = [],
  provinces,
  onClose,
  onDone,
}: {
  visible: boolean;
  orgId?: number;
  orgs?: OrganisationEntry[];
  provinces: ProvinceSummary[];
  onClose: () => void;
  onDone: (id: number) => void;
}) {
  const s = useStyles();
  const [org, setOrg] = useState<number | null>(null);
  const [type, setType] = useState<(typeof TITLE_TYPES)[number]>("CFAD");
  const [reference, setReference] = useState("");
  const [surface, setSurface] = useState("");
  const [status, setStatus] = useState<(typeof STATUSES)[number]>("actif");
  const [province, setProvince] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setOrg(null);
    setType("CFAD");
    setReference("");
    setSurface("");
    setStatus("actif");
    setProvince(null);
    setError(null);
  }, [visible]);

  const submit = async () => {
    const holder = orgId ?? org;
    if (holder == null) {
      setError(t.titles.holderRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ha = parseFloat(surface.replace(",", "."));
      const created = await registerTitle({
        holder_org_id: holder,
        title_type: type,
        reference: reference.trim() || null,
        zone: type === "FC" || type === "PGG" ? "rural" : "permanent",
        surface_ha: ha > 0 ? ha : null,
        status,
        province_code: province,
      });
      onDone(created.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t.saveError);
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet visible={visible} title={t.registerTitle} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="title-register">
      {orgId == null ? <OrgPicker orgs={orgs} value={org} onChange={setOrg} /> : null}
      <Txt variant="caption" tone="muted">
        {t.titleType}
      </Txt>
      <View style={s.chips}>
        {TITLE_TYPES.map((k) => (
          <Chip key={k} testID={`title-register-type-${k}`} label={k} on={type === k} onPress={() => setType(k)} />
        ))}
      </View>
      <Txt variant="caption" tone="muted">
        {fr.titles.typeLabel[type]}
      </Txt>
      <FormField testID="title-register-ref" label={t.titleRef} value={reference} onChangeText={setReference} />
      <FormField testID="title-register-surface" label={t.titleSurface} value={surface} onChangeText={setSurface} keyboardType="numeric" />
      <Txt variant="caption" tone="muted">
        {t.titleStatus}
      </Txt>
      <View style={s.chips}>
        {STATUSES.map((k) => (
          <Chip key={k} testID={`title-register-status-${k}`} label={t.titleStatuses[k]} on={status === k} onPress={() => setStatus(k)} />
        ))}
      </View>
      <Txt variant="caption" tone="muted">
        {t.titleProvince}
      </Txt>
      <View style={s.chips}>
        {provinces.map((p) => (
          <Chip
            key={p.code}
            testID={`title-register-province-${p.code}`}
            label={p.name}
            on={province === p.code}
            onPress={() => setProvince(province === p.code ? null : p.code)}
          />
        ))}
      </View>
    </FormSheet>
  );
}

/** Province of a title: chosen, or left to its geometry. */
export function ProvincePicker({
  titleId,
  provinces,
  onClose,
  onDone,
}: {
  titleId: number | null;
  provinces: ProvinceSummary[];
  onClose: () => void;
  onDone: () => void;
}) {
  const dialog = useDialog(640, "lg");
  const s = useStyles();
  const [busy, setBusy] = useState(false);
  const choose = async (code: string | null) => {
    if (titleId == null) return;
    setBusy(true);
    try {
      await setTitleProvince(titleId, code);
      onDone();
      onClose();
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={titleId != null} transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID="province-picker">
          <Txt variant="heading">{t.chooseProvince}</Txt>
          <View style={s.chips}>
            {provinces.map((p) => (
              <Chip key={p.code} testID={`province-pick-${p.code}`} label={p.name} on={false} onPress={() => void choose(p.code)} />
            ))}
          </View>
          <View style={s.actions}>
            <Button label={t.cancel} variant="secondary" onPress={onClose} style={s.flex} disabled={busy} />
            <Button label={t.provinceGeom} variant="ghost" onPress={() => void choose(null)} style={s.flex} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

/** A management unit of a title. */
export function AddUnit({ titleId, visible, onClose, onDone }: { titleId: number; visible: boolean; onClose: () => void; onDone: () => void }) {
  const [label, setLabel] = useState("");
  const [surface, setSurface] = useState("");
  const [plan, setPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setLabel("");
    setSurface("");
    setPlan("");
    setError(null);
  }, [visible]);

  const submit = async () => {
    if (!label.trim()) {
      setError(t.titles.nameRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createUnit(titleId, { label: label.trim(), surface_ha: figure(surface), plan_amenagement_ref: plan.trim() || null });
      onDone();
      onClose();
    } catch (err) {
      setError(serverDetail(err, fr.titles.createError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet visible={visible} title={fr.titles.addUnit} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="unit-create">
      <FormField testID="unit-create-label" label={fr.titles.unitLabel} value={label} onChangeText={setLabel} />
      <FormField testID="unit-create-surface" label={fr.titles.surface} value={surface} onChangeText={setSurface} keyboardType="numeric" />
      <FormField testID="unit-create-plan" label={t.titles.planRef} value={plan} onChangeText={setPlan} />
    </FormSheet>
  );
}

/** An annual cut block of a management unit. */
export function AddAac({ ufaId, onClose, onDone }: { ufaId: number | null; onClose: () => void; onDone: () => void }) {
  const s = useStyles();
  const [label, setLabel] = useState("");
  const [year, setYear] = useState("");
  const [surface, setSurface] = useState("");
  const [possibility, setPossibility] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ufaId == null) return;
    setLabel("");
    setYear(String(new Date().getFullYear()));
    setSurface("");
    setPossibility("");
    setError(null);
  }, [ufaId]);

  const submit = async () => {
    if (ufaId == null) return;
    if (!label.trim()) {
      setError(t.titles.nameRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createAac(ufaId, {
        label: label.trim(),
        campaign_year: parseInt(year, 10) || null,
        surface_ha: figure(surface),
        possibility_m3: figure(possibility),
        origin: "plan_amenagement",
      });
      onDone();
      onClose();
    } catch (err) {
      setError(serverDetail(err, fr.titles.createError));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet visible={ufaId != null} title={fr.titles.addAac} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="aac-create">
      <FormField testID="aac-create-label" label={fr.titles.aacLabel} value={label} onChangeText={setLabel} />
      <FormField testID="aac-create-year" label={fr.titles.campaign} value={year} onChangeText={setYear} keyboardType="numeric" />
      <View style={s.pair}>
        <View style={s.flex}>
          <FormField testID="aac-create-surface" label={fr.titles.surface} value={surface} onChangeText={setSurface} keyboardType="numeric" />
        </View>
        <View style={s.flex}>
          <FormField testID="aac-create-possibility" label={`${fr.titles.possibility} (${fr.titles.m3})`} value={possibility} onChangeText={setPossibility} keyboardType="numeric" />
        </View>
      </View>
    </FormSheet>
  );
}

export interface EndAct {
  title: string;
  hint: string;
  confirm: string;
  /** Ways of ending it; the first is proposed. */
  choices?: { key: string; label: string }[];
  /** A reason goes to the holder. */
  reason?: boolean;
  run: (choice: string, motif: string | null) => Promise<unknown>;
}

/** Confirmation of an act that ends or changes a right. */
export function EndActSheet({ act, onClose, onDone }: { act: EndAct | null; onClose: () => void; onDone: () => void }) {
  const dialog = useDialog(560, "lg");
  const s = useStyles();
  const [choice, setChoice] = useState("");
  const [motif, setMotif] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setChoice(act?.choices?.[0]?.key ?? "");
    setMotif("");
    setError(null);
  }, [act]);

  if (!act) return null;
  const confirm = async () => {
    if (act.reason && !motif.trim()) {
      setError(t.titles.motifRequired);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await act.run(choice, motif.trim() || null);
      onDone();
      onClose();
    } catch (err) {
      setError(serverDetail(err, t.saveError));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID="end-act">
          <Txt variant="heading" accessibilityRole="header">
            {act.title}
          </Txt>
          <Txt variant="small" tone="muted">
            {act.hint}
          </Txt>
          {act.choices && act.choices.length > 1 ? (
            <View style={s.chips}>
              {act.choices.map((c) => (
                <Chip key={c.key} testID={`end-act-${c.key}`} label={c.label} on={choice === c.key} onPress={() => setChoice(c.key)} />
              ))}
            </View>
          ) : null}
          {act.reason ? <FormField testID="end-act-motif" label={t.motifAsk} value={motif} onChangeText={setMotif} multiline /> : null}
          {error ? (
            <Txt variant="small" tone="risk">
              {error}
            </Txt>
          ) : null}
          <View style={s.actions}>
            <Button label={t.cancel} variant="secondary" onPress={onClose} disabled={busy} style={s.flex} />
            <Button testID="end-act-confirm" label={act.confirm} variant={act.reason ? "danger" : "primary"} loading={busy} onPress={() => void confirm()} style={s.flex} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  pair: { flexDirection: "row", gap: th.space.md },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.xs },
  actions: { flexDirection: "row", gap: th.space.sm },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    maxHeight: "90%",
    backgroundColor: th.c.bg,
    borderTopLeftRadius: th.radius.xl,
    borderTopRightRadius: th.radius.xl,
    padding: th.space.lg,
    gap: th.space.md,
  },
}));
