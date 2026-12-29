import { Paperclip } from "lucide-react-native";
import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { attachProofFile, Certification, CertScheme, CertType, declareCertification, ForestTitle, InventoryFile } from "../api/client";
import { useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { Chip, FormField, FormSheet } from "../screens/ministry/FormSheet";
import { isoFromFr } from "../utils/dates";
import { pickProof } from "../utils/pickProof";
import { refusedFile } from "../utils/refusedFile";
import { serverDetail } from "../utils/serverDetail";
import DateField from "./DateField";

const t = fr.cert;
const SCHEMES: CertScheme[] = ["FSC", "PAFC", "PEFC", "OLB", "LS", "TLV"];
const TYPES: CertType[] = ["gestion_durable", "legalite_plus"];
/** What each scheme usually attests; the company can still change it. */
const USUAL_TYPE: Record<CertScheme, CertType> = {
  FSC: "gestion_durable",
  PAFC: "gestion_durable",
  PEFC: "gestion_durable",
  OLB: "legalite_plus",
  LS: "legalite_plus",
  TLV: "legalite_plus",
};

const titleName = (title: ForestTitle) => `${title.title_type} · ${title.reference ?? `n° ${title.id}`}`;

interface Props {
  visible: boolean;
  titles: ForestTitle[];
  /** Certificate being replaced: its scheme, title and area are kept. */
  previous?: Certification | null;
  onClose: () => void;
  onDone: (attached: boolean) => void;
}

/** The company files the certificate it received, with its document. */
export default function CertificateForm({ visible, titles, previous, onClose, onDone }: Props) {
  const s = useStyles();
  const theme = useTheme();
  const desktop = useDesktop();
  const [scheme, setScheme] = useState<CertScheme>("FSC");
  const [type, setType] = useState<CertType>("gestion_durable");
  const [reference, setReference] = useState("");
  const [titleId, setTitleId] = useState<number | null>(null);
  const [surface, setSurface] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [file, setFile] = useState<InventoryFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    const only = titles.length === 1 ? titles[0] : null;
    const area = previous ? previous.surface_ha : only?.surface_ha;
    setScheme(previous?.scheme ?? "FSC");
    setType(previous?.cert_type ?? "gestion_durable");
    setReference("");
    setTitleId(previous ? previous.title_id : (only?.id ?? null));
    setSurface(area ? String(area).replace(".", ",") : "");
    setFrom("");
    setTo("");
    setFile(null);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, previous]);

  const chooseTitle = (title: ForestTitle | null) => {
    setTitleId(title?.id ?? null);
    setSurface(title?.surface_ha ? String(title.surface_ha).replace(".", ",") : "");
  };
  const choose = async () => {
    const picked = await pickProof();
    if (!picked) return;
    const why = await refusedFile(picked);
    setError(why);
    if (!why) setFile(picked);
  };

  const submit = async () => {
    if (busy) return;
    const start = isoFromFr(from);
    const end = isoFromFr(to);
    const problem = !reference.trim()
      ? t.needReference
      : type === "gestion_durable" && titles.length > 0 && titleId == null
        ? t.needTitle
        : from.trim() && !start
          ? t.badStart
          : !end
            ? t.needDates
            : start && end <= start
              ? t.badOrder
              : !file
                ? t.needFile
                : null;
    if (problem || !file) {
      setError(problem);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const ha = parseFloat(surface.replace(/\s/g, "").replace(",", "."));
      const created = await declareCertification({
        scheme,
        cert_type: type,
        certificate_ref: reference.trim(),
        title_id: titleId,
        surface_ha: ha > 0 ? ha : null,
        valid_from: start,
        valid_to: end,
      });
      const attached = await attachProofFile("certification", created.id, file).then(
        () => true,
        () => false,
      );
      onDone(attached);
    } catch (err) {
      setError(serverDetail(err, t.error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet visible={visible} title={t.newCert} submitLabel={t.submit} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="certificate-form">
      <Txt variant="caption" tone="muted">
        {t.scheme}
      </Txt>
      <View style={s.chips}>
        {SCHEMES.map((key) => (
          <Chip
            key={key}
            testID={`cert-scheme-${key}`}
            label={key}
            on={scheme === key}
            onPress={() => {
              setScheme(key);
              setType(USUAL_TYPE[key]);
            }}
          />
        ))}
      </View>
      <Txt variant="caption">{t.schemes[scheme]}</Txt>
      <Txt variant="caption" tone="muted">
        {t.certType}
      </Txt>
      <View style={s.chips}>
        {TYPES.map((key) => (
          <Chip key={key} testID={`cert-type-${key}`} label={t.type[key]} on={type === key} onPress={() => setType(key)} />
        ))}
      </View>
      <Txt variant="caption">{t.typeHint[type]}</Txt>
      {titles.length ? (
        <>
          <Txt variant="caption" tone="muted">
            {t.title}
          </Txt>
          <View style={s.chips}>
            {titles.map((title) => (
              <Chip key={title.id} testID={`cert-title-${title.id}`} label={titleName(title)} on={titleId === title.id} onPress={() => chooseTitle(title)} />
            ))}
            {type === "legalite_plus" ? <Chip testID="cert-title-none" label={t.noTitle} on={titleId == null} onPress={() => chooseTitle(null)} /> : null}
          </View>
        </>
      ) : null}
      <View style={desktop ? s.pair : s.stack}>
        <View style={desktop ? s.flex : null}>
          <FormField testID="cert-reference" label={t.reference} value={reference} onChangeText={setReference} autoCapitalize="characters" />
        </View>
        <View style={desktop ? s.flex : null}>
          <FormField testID="cert-surface" label={t.surface} value={surface} onChangeText={setSurface} keyboardType="numeric" />
        </View>
      </View>
      {visible ? (
        <View style={desktop ? s.pair : s.stack}>
          <View style={desktop ? s.flex : null}>
            <DateField testID="cert-from" label={t.validFrom} value={from} onChange={setFrom} />
          </View>
          <View style={desktop ? s.flex : null}>
            <DateField testID="cert-to" label={t.validTo} value={to} onChange={setTo} />
          </View>
        </View>
      ) : null}
      <Txt variant="caption" tone="muted">
        {t.file}
      </Txt>
      {file ? (
        <Txt variant="small" bold testID="cert-file-name">
          {file.name}
        </Txt>
      ) : null}
      <Button
        testID="cert-file"
        variant="secondary"
        label={file ? t.changeFile : t.chooseFile}
        icon={<Paperclip size={17} color={theme.c.olive} strokeWidth={1.8} />}
        disabled={busy}
        onPress={() => void choose()}
      />
    </FormSheet>
  );
}

const useStyles = makeStyles((th) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  pair: { flexDirection: "row", gap: th.space.md },
  stack: { gap: th.space.sm },
  flex: { flex: 1, minWidth: 0 },
}));
