import { ChevronLeft, Plus } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, ScrollView, View } from "react-native";

import {
  actOnAac,
  AnnualCutBlock,
  attachProofFile,
  ForestTitle,
  InventoryFile,
  listAacs,
  listTitles,
  listUnits,
  ManagementUnit,
  myOrganization,
  Organization,
  requestTitle,
  TitleType,
  TitleZone,
} from "../api/client";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, EmptyState, SectionTitle, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import InventoryImportScreen from "../screens/InventoryImportScreen";
import { Chip, FormField, FormSheet } from "../screens/ministry/FormSheet";
import { serverDetail } from "../utils/serverDetail";
import { permittedTypes, TITLE_TYPES } from "../utils/titleTypes";
import AacAuthorizations from "./AacAuthorizations";
import Badge, { aacTone, titleTone } from "./Badge";
import FileField from "./FileField";
import ProofFiles from "./ProofFiles";
import TitleConventions from "./TitleConventions";
import TitleStudies from "./TitleStudies";
import UfaDme from "./UfaDme";

const TYPE_ZONE: Record<TitleType, TitleZone> = { CFAD: "permanent", PFA: "permanent", PGG: "rural", FC: "rural" };

const fmtSurface = (ha: number | null) =>
  ha == null ? null : `${ha.toLocaleString("fr-FR")} ${fr.titles.ha}`;

/** Company view: own titles; one opened at a time, with its acts, studies, UFA and AAC. */
export default function CompanyTitles() {
  const s = useStyles();
  const theme = useTheme();
  const [titles, setTitles] = useState<ForestTitle[] | null>(null);
  const [error, setError] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [creating, setCreating] = useState(false);
  const [org, setOrg] = useState<Organization | null>(null);
  const types = permittedTypes(org);

  const single = React.useRef(false);
  const load = useCallback(async () => {
    setError(false);
    try {
      const rows = await listTitles();
      if (rows?.length === 1 && !single.current) setOpenId(rows[0].id);
      single.current = true;
      setTitles(rows);
    } catch (err) {
      console.error("titles load failed", err);
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
    Promise.resolve(myOrganization())
      .then((d) => setOrg(d?.organization ?? null))
      .catch((err) => console.error("organisation load failed", err));
  }, [load]);

  if (error) return <EmptyState tone="risk" message={fr.titles.requestError} action={{ label: fr.common.retry, onPress: () => void load() }} />;
  if (!titles) return <ActivityIndicator style={s.flex} color={theme.c.olive} />;
  const opened = titles.find((x) => x.id === openId);

  return (
    <ScrollView key={openId ?? "all"} contentContainerStyle={s.content}>
      {opened ? (
        <TitleDetail title={opened} onBack={() => setOpenId(null)} />
      ) : (
        <>
          <View style={s.head}>
            <Txt variant="small" tone="muted" style={s.about}>
              {types.length ? fr.titles.titlesAbout : fr.titles.noTypeAllowed(org?.profile_label)}
            </Txt>
            {types.length ? (
              <Button
                testID="new-title"
                compact
                label={fr.titles.newTitle}
                icon={<Plus size={16} color={theme.c.onOlive} />}
                onPress={() => {
                  setMessage(null);
                  setCreating(true);
                }}
              />
            ) : null}
          </View>
          {message ? (
            <Txt variant="small" tone="ok">
              {message}
            </Txt>
          ) : null}
          {titles.length === 0 ? (
            <EmptyState message={fr.titles.noTitles} />
          ) : (
            <CardGrid>
              {titles.map((title) => (
                <Card key={title.id}>
                  <TitleHead title={title} />
                  <ProofFiles type="title" id={title.id} canAttach={title.status === "demande"} optional={title.status === "provisoire" || title.status === "actif"} />
                  <Button testID={`title-${title.id}`} compact variant="secondary" style={s.left} label={fr.titles.openTitle} onPress={() => setOpenId(title.id)} />
                </Card>
              ))}
            </CardGrid>
          )}
        </>
      )}
      {creating ? (
        <NewTitleForm
          types={types}
          profile={org?.profile_label}
          onClose={() => setCreating(false)}
          onCreated={(attached) => {
            setCreating(false);
            setMessage(attached ? fr.titles.requested : fr.taxes.savedNoFile);
            void load();
          }}
        />
      ) : null}
    </ScrollView>
  );
}

function TitleHead({ title }: { title: ForestTitle }) {
  const s = useStyles();
  return (
    <>
      <View style={s.row}>
        <Txt variant="heading" style={s.flex}>
          {[title.title_type, title.reference].filter(Boolean).join(" · ")}
        </Txt>
        <Badge label={fr.titles.status[title.status] ?? title.status} tone={titleTone(title.status)} />
      </View>
      <Txt variant="caption" tone="muted">
        {[fr.titles.typeLabel[title.title_type], title.zone ? fr.titles.zoneLabel[title.zone] : null, fmtSurface(title.surface_ha)].filter(Boolean).join(" · ")}
      </Txt>
      {title.status === "rejete" && title.decision_motif ? (
        <Txt variant="small" tone="risk" testID={`title-motif-${title.id}`}>
          {fr.titles.motifOf(title.decision_motif)}
        </Txt>
      ) : null}
    </>
  );
}

function TitleDetail({ title, onBack }: { title: ForestTitle; onBack: () => void }) {
  const s = useStyles();
  const theme = useTheme();
  const [units, setUnits] = useState<ManagementUnit[] | null>(null);
  const [aacs, setAacs] = useState<Record<number, AnnualCutBlock[]>>({});
  const [failed, setFailed] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dmeOf, setDmeOf] = useState<number | null>(null);
  const [paoFor, setPaoFor] = useState<AnnualCutBlock | null>(null);
  const [inventoryFor, setInventoryFor] = useState<number | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const rows = (await listUnits(title.id)) ?? [];
      const blocks = await Promise.all(rows.map((u) => listAacs(u.id)));
      setAacs(Object.fromEntries(rows.map((u, i) => [u.id, blocks[i] ?? []])));
      setUnits(rows);
    } catch (err) {
      console.error("title detail load failed", err);
      setFailed(true);
    }
  }, [title.id]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <>
      <Button testID="titles-back" compact variant="secondary" style={s.left} label={fr.titles.allTitles} icon={<ChevronLeft size={16} color={theme.c.olive} />} onPress={onBack} />
      <Card raised>
        <TitleHead title={title} />
        <ProofFiles type="title" id={title.id} canAttach={title.status === "demande"} optional={title.status === "provisoire" || title.status === "actif"} />
      </Card>
      {message ? (
        <Txt variant="small" tone="ok">
          {message}
        </Txt>
      ) : null}
      <CardGrid maxColumns={2}>
        <Card>
          <TitleConventions titleId={title.id} titleType={title.title_type} mode="company" />
        </Card>
        <Card>
          <TitleStudies titleId={title.id} mode="company" />
        </Card>
      </CardGrid>
      <SectionTitle title={fr.titles.unitsAndAacs} />
      {failed ? (
        <EmptyState tone="risk" message={fr.titles.requestError} action={{ label: fr.common.retry, onPress: () => void load() }} />
      ) : !units ? (
        <ActivityIndicator color={theme.c.olive} />
      ) : units.length === 0 ? (
        <Txt variant="small" tone="muted">
          {fr.titles.noUnits}
        </Txt>
      ) : (
        units.map((unit) => (
          <View key={unit.id} style={s.unit} testID={`unit-${unit.id}`}>
            <View style={s.unitHead}>
              <Txt variant="small" bold style={s.unitName}>
                {[unit.label, fmtSurface(unit.surface_ha)].filter(Boolean).join(" · ")}
              </Txt>
              <Button
                testID={`dme-toggle-${unit.id}`}
                compact
                variant="ghost"
                label={dmeOf === unit.id ? fr.titles.hideDme : fr.titles.showDme}
                onPress={() => setDmeOf(dmeOf === unit.id ? null : unit.id)}
              />
            </View>
            {dmeOf === unit.id ? (
              <Card>
                <UfaDme ufaId={unit.id} mode="company" />
              </Card>
            ) : null}
            {(aacs[unit.id] ?? []).length === 0 ? (
              <Txt variant="small" tone="muted">
                {fr.titles.noAacs}
              </Txt>
            ) : (
              <CardGrid>
                {aacs[unit.id].map((aac) => (
                  <Card key={aac.id} testID={`aac-card-${aac.id}`}>
                    <View style={s.row}>
                      <Txt variant="small" bold style={s.flex}>
                        {aac.label}
                      </Txt>
                      <Badge label={fr.titles.aacStatus[aac.status] ?? aac.status} tone={aacTone(aac.status)} />
                    </View>
                    <Txt variant="caption" tone="muted">
                      {[
                        aac.campaign_year ? `${fr.titles.campaign} ${aac.campaign_year}` : null,
                        aac.possibility_m3 != null ? `${fr.titles.possibility} ${aac.possibility_m3.toLocaleString("fr-FR")} ${fr.titles.m3}` : null,
                        fr.titles.origin[aac.origin] ?? aac.origin,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Txt>
                    {aac.pao_reference ? (
                      <>
                        <Txt variant="caption" tone="muted">
                          {`PAO : ${aac.pao_reference}`}
                        </Txt>
                        <ProofFiles type="pao" id={aac.id} canAttach={aac.status === "soumis"} />
                      </>
                    ) : null}
                    {aac.status === "prepare" && aac.pao_motif ? (
                      <Txt variant="caption" tone="risk" testID={`pao-refused-${aac.id}`}>
                        {fr.titles.paoRefused(aac.pao_motif)}
                      </Txt>
                    ) : null}
                    {aac.status === "autorise" ? (
                      <Txt variant="caption" tone="muted" testID={`permit-hint-${aac.id}`}>
                        {fr.titles.permitHint}
                      </Txt>
                    ) : null}
                    <View style={s.actions}>
                      {aac.status === "prepare" ? (
                        <Button
                          testID={`pao-${aac.id}`}
                          compact
                          label={fr.titles.submitPao}
                          onPress={() => {
                            setMessage(null);
                            setPaoFor(aac);
                          }}
                        />
                      ) : null}
                      {aac.status !== "ferme" ? (
                        <Button testID={`inventory-${aac.id}`} compact variant="secondary" label={fr.inventory.open} onPress={() => setInventoryFor(aac.id)} />
                      ) : null}
                    </View>
                    <AacAuthorizations aacId={aac.id} mode="company" closed={aac.status === "ferme"} community={title.title_type === "FC"} />
                  </Card>
                ))}
              </CardGrid>
            )}
          </View>
        ))
      )}

      <Modal visible={inventoryFor != null} animationType="slide" onRequestClose={() => setInventoryFor(null)}>
        {inventoryFor != null ? <InventoryImportScreen initialAacId={inventoryFor} onBack={() => setInventoryFor(null)} /> : null}
      </Modal>
      {paoFor ? (
        <PaoForm
          aac={paoFor}
          onClose={() => setPaoFor(null)}
          onSaved={(attached) => {
            setPaoFor(null);
            setMessage(attached ? fr.titles.paoSubmitted : fr.taxes.savedNoFile);
            void load();
          }}
        />
      ) : null}
    </>
  );
}

function NewTitleForm({ types, profile, onClose, onCreated }: { types: TitleType[]; profile?: string | null; onClose: () => void; onCreated: (attached: boolean) => void }) {
  const s = useStyles();
  const [titleType, setTitleType] = useState<TitleType>(types[0]);
  const [reference, setReference] = useState("");
  const [surface, setSurface] = useState("");
  const [file, setFile] = useState<InventoryFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    if (!reference.trim()) return setError(fr.titles.referenceRequired);
    if (!file) return setError(fr.proofs.required);
    setBusy(true);
    setError(null);
    try {
      const ha = parseFloat(surface.replace(/\s/g, "").replace(",", "."));
      const title = await requestTitle({
        title_type: titleType,
        reference: reference.trim(),
        zone: TYPE_ZONE[titleType],
        surface_ha: Number.isFinite(ha) ? ha : null,
      });
      onCreated(await attachProofFile("title", title.id, file).then(() => true, () => false));
    } catch (err) {
      console.error("title request failed", err);
      setError(serverDetail(err, fr.titles.requestError));
      setBusy(false);
    }
  };

  return (
    <FormSheet visible title={fr.titles.newTitle} submitLabel={fr.docs.submit} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="title">
      <Txt variant="caption" tone="muted">
        {fr.titles.titleType}
      </Txt>
      <View style={s.actions}>
        {types.map((x) => (
          <Chip key={x} label={x} on={titleType === x} onPress={() => setTitleType(x)} />
        ))}
      </View>
      <Txt variant="small" bold testID="title-type-name">
        {fr.titles.typeLabel[titleType]}
      </Txt>
      {types.length < TITLE_TYPES.length ? (
        <Txt variant="caption" tone="muted" testID="title-types-note">
          {fr.titles.typesOf(profile)}
        </Txt>
      ) : null}
      <Txt variant="caption" tone="muted" testID="title-zone">
        {fr.titles.zoneFromType(fr.titles.zoneLabel[TYPE_ZONE[titleType]])}
      </Txt>
      <FormField testID="title-reference" label={fr.titles.reference} value={reference} onChangeText={setReference} autoCapitalize="characters" />
      <FormField label={fr.titles.surface} value={surface} onChangeText={setSurface} keyboardType="numeric" />
      <Txt variant="caption" tone="muted" testID="title-surface-hint">
        {fr.titles.surfaceHint[titleType]}
      </Txt>
      <FileField testID="title-file" label={fr.docs.file} file={file} onChange={setFile} disabled={busy} />
    </FormSheet>
  );
}

function PaoForm({ aac, onClose, onSaved }: { aac: AnnualCutBlock; onClose: () => void; onSaved: (attached: boolean) => void }) {
  const [reference, setReference] = useState("");
  const [file, setFile] = useState<InventoryFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (busy) return;
    if (!reference.trim()) return setError(fr.titles.paoRequired);
    if (!file) return setError(fr.proofs.required);
    setBusy(true);
    setError(null);
    try {
      await actOnAac(aac.id, { action: "soumettre_pao", pao_reference: reference.trim() });
      onSaved(await attachProofFile("pao", aac.id, file).then(() => true, () => false));
    } catch (err) {
      console.error("pao submit failed", err);
      setError(serverDetail(err, fr.titles.paoError));
      setBusy(false);
    }
  };

  return (
    <FormSheet visible title={`${fr.titles.submitPao} · ${aac.label}`} submitLabel={fr.docs.submit} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="pao">
      <FormField testID="pao-reference" label={fr.titles.paoRef} value={reference} onChangeText={setReference} autoCapitalize="characters" />
      <FileField testID="pao-file" label={fr.titles.paoFile} file={file} onChange={setFile} disabled={busy} />
    </FormSheet>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm },
  about: { flexGrow: 1, flexBasis: 320 },
  unitHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.xs },
  unitName: { flexGrow: 1, flexBasis: 220 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  left: { alignSelf: "flex-start" },
  unit: { gap: th.space.sm },
}));
