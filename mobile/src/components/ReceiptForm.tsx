import React, { useEffect, useState } from "react";
import { View } from "react-native";

import { attachProofFile, InventoryFile, recordTax, settleTaxDue, TaxDue, TaxType } from "../api/client";
import { makeStyles } from "../design/ThemeProvider";
import { Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { Chip, FormField, FormSheet } from "../screens/ministry/FormSheet";
import { isoFromFr } from "../utils/dates";
import { serverDetail } from "../utils/serverDetail";
import DateField from "./DateField";
import FileField from "./FileField";

const t = fr.taxes;
const TAX_TYPES: TaxType[] = ["superficie", "abattage", "surveillance", "transformation", "renouvellement", "transfert", "fermage"];

interface Props {
  visible: boolean;
  /** The due this receipt answers; without it the company picks the tax and the year. */
  due?: TaxDue | null;
  onClose: () => void;
  onDone: (attached: boolean) => void;
}

/** The company files the receipt it was given, with its document; the Ministry verifies it. */
export default function ReceiptForm({ visible, due, onClose, onDone }: Props) {
  const s = useStyles();
  const [taxType, setTaxType] = useState<TaxType>("superficie");
  const [year, setYear] = useState("");
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [paidAt, setPaidAt] = useState("");
  const [file, setFile] = useState<InventoryFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setTaxType(due?.tax_type ?? "superficie");
    setYear(String(due?.period_year ?? new Date().getFullYear()));
    setAmount("");
    setReference("");
    setPaidAt("");
    setFile(null);
    setError(null);
  }, [visible, due]);

  const submit = async () => {
    if (busy) return;
    const value = parseFloat(amount.replace(/\s/g, "").replace(",", "."));
    const day = isoFromFr(paidAt);
    const period = parseInt(year, 10);
    const problem = !(value > 0) ? t.amountRequired : !period ? t.needYear : !reference.trim() ? t.needReference : !day ? t.needDate : !file ? t.needFile : null;
    if (problem || !file || !day) return setError(problem);
    setBusy(true);
    setError(null);
    try {
      const input = { amount_fcfa: value, receipt_ref: reference.trim(), paid_at: day };
      const id = due ? (await settleTaxDue(due.id, input)).receipt_id : (await recordTax({ ...input, tax_type: taxType, period_year: period })).id;
      const attached = id != null && (await attachProofFile("tax_receipt", id, file).then(() => true, () => false));
      onDone(attached);
    } catch (err) {
      setError(serverDetail(err, t.error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <FormSheet
      visible={visible}
      title={due ? `${t.add} · ${t.type[due.tax_type] ?? due.tax_type} ${due.period_year}` : t.add}
      submitLabel={t.send}
      onClose={onClose}
      onSubmit={() => void submit()}
      busy={busy}
      error={error}
      testID="receipt"
    >
      <Txt variant="small">{t.about}</Txt>
      {due ? null : (
        <>
          <Txt variant="caption" tone="muted">
            {fr.fiscal.taxType}
          </Txt>
          <View style={s.chips}>
            {TAX_TYPES.map((key) => (
              <Chip key={key} testID={`tax-${key}`} label={t.type[key]} on={taxType === key} onPress={() => setTaxType(key)} />
            ))}
          </View>
          <FormField label={t.period} value={year} onChangeText={setYear} keyboardType="numeric" />
        </>
      )}
      <FormField testID="receipt-reference" label={t.receiptRef} value={reference} onChangeText={setReference} autoCapitalize="characters" />
      <FormField testID="receipt-amount" label={t.receiptAmount} value={amount} onChangeText={setAmount} keyboardType="numeric" />
      {visible ? <DateField testID="receipt-date" label={t.paidOn} value={paidAt} onChange={setPaidAt} /> : null}
      <FileField testID="receipt-file" label={t.file} file={file} onChange={setFile} disabled={busy} />
    </FormSheet>
  );
}

const useStyles = makeStyles((th) => ({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
}));
