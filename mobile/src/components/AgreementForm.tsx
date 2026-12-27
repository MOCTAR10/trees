import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { attachProofFile, Community, createCommunityAgreement, ForestTitle, InventoryFile, listCommunities } from "../api/client";
import { makeStyles } from "../design/ThemeProvider";
import { Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { Chip, FormField, FormSheet } from "../screens/ministry/FormSheet";
import { isoFromFr } from "../utils/dates";
import { serverDetail } from "../utils/serverDetail";
import DateField from "./DateField";
import FileField from "./FileField";

const t = fr.fiscal;
const number = (text: string): number | null => {
  const value = parseFloat(text.replace(/\s/g, "").replace(",", "."));
  return value > 0 ? value : null;
};

interface Props {
  visible: boolean;
  titles: ForestTitle[];
  onClose: () => void;
  onDone: (attached: boolean) => void;
}

/** The company files the agreement signed with a community; the figures are those of the document. */
export default function AgreementForm({ visible, titles, onClose, onDone }: Props) {
  const s = useStyles();
  const [communities, setCommunities] = useState<Community[]>([]);
  const [titleId, setTitleId] = useState<number | null>(null);
  const [communityId, setCommunityId] = useState<number | null>(null);
  const [reference, setReference] = useState("");
  const [signedAt, setSignedAt] = useState("");
  const [rate, setRate] = useState("");
  const [volume, setVolume] = useState("");
  const [file, setFile] = useState<InventoryFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setTitleId(titles.length === 1 ? titles[0].id : null);
    setCommunityId(null);
    setReference("");
    setSignedAt("");
    setRate("");
    setVolume("");
    setFile(null);
    setError(null);
    listCommunities().then(
      (list) => {
        setCommunities(list);
        if (list.length === 1) setCommunityId(list[0].id);
      },
      () => setError(t.error),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const submit = async () => {
    if (busy) return;
    const day = isoFromFr(signedAt);
    const problem = titleId == null ? t.titleRequired : communityId == null ? t.needCommunity : !day ? t.needSignature : !file ? t.needAgreementFile : null;
    if (problem || !file || titleId == null || communityId == null) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const created = await createCommunityAgreement({
        title_id: titleId,
        community_org_id: communityId,
        ccc_ref: reference.trim() || null,
        ccc_signed_at: day,
        fdl_rate_fcfa_m3: number(rate),
        annual_volume_m3: number(volume),
      });
      onDone(await attachProofFile("agreement", created.id, file).then(() => true, () => false));
    } catch (err) {
      setError(serverDetail(err, t.error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet visible={visible} title={t.newAgreement} submitLabel={fr.taxes.send} onClose={onClose} onSubmit={() => void submit()} busy={busy} error={error} testID="agreement">
      <Txt variant="small">{t.agreementAbout}</Txt>
      <Txt variant="caption" tone="muted">
        {t.title}
      </Txt>
      <View style={s.chips}>
        {titles.map((x) => (
          <Chip key={x.id} testID={`title-${x.id}`} label={x.reference ?? `${t.title} n° ${x.id}`} on={titleId === x.id} onPress={() => setTitleId(x.id)} />
        ))}
      </View>
      <Txt variant="caption" tone="muted">
        {t.community}
      </Txt>
      <View style={s.chips}>
        {communities.map((c) => (
          <Chip key={c.id} testID={`community-${c.id}`} label={c.name} on={communityId === c.id} onPress={() => setCommunityId(c.id)} />
        ))}
      </View>
      <FormField label={t.cccRef} value={reference} onChangeText={setReference} autoCapitalize="characters" />
      {visible ? <DateField testID="agreement-date" label={t.signedOn} value={signedAt} onChange={setSignedAt} /> : null}
      <FormField testID="agreement-rate" label={t.fdlRate} value={rate} onChangeText={setRate} keyboardType="numeric" />
      <FormField label={t.annualVolume} value={volume} onChangeText={setVolume} keyboardType="numeric" />
      <FileField testID="agreement-file" label={t.agreementFile} file={file} onChange={setFile} disabled={busy} />
    </FormSheet>
  );
}

const useStyles = makeStyles((th) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
}));
