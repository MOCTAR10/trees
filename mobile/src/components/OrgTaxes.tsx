import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TouchableOpacity, View } from "react-native";

import { listTaxes, TaxReceipt } from "../api/client";
import { fr } from "../i18n/fr";
import Badge, { taxTone } from "./Badge";
import ProofFiles from "./ProofFiles";
import ReceiptForm from "./ReceiptForm";
import { frDate } from "../design/format";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";

/** Company view: forest tax / royalty receipts, each with its document, and what the Ministry concluded. */
export default function OrgTaxes() {
  const styles = useStyles();
  const theme = useTheme();
  const [taxes, setTaxes] = useState<TaxReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setTaxes(await listTaxes());
    } catch (err) {
      console.error("taxes load failed", err);
      setError(fr.taxes.error);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) {
    return <ActivityIndicator style={styles.center} color={theme.c.olive} />;
  }
  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
        <TouchableOpacity onPress={load}>
          <Text style={styles.link}>{fr.common.retry}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.list}>
      <TouchableOpacity
        style={styles.newBtn}
        onPress={() => {
          setMessage(null);
          setAdding(true);
        }}
        testID="new-tax"
      >
        <Text style={styles.newBtnText}>+ {fr.taxes.add}</Text>
      </TouchableOpacity>

      {message ? <Text style={styles.success}>{message}</Text> : null}

      {taxes.length === 0 ? (
        <Text style={styles.dim}>{fr.taxes.noTaxes}</Text>
      ) : (
        <CardGrid>
          {taxes.map((tax) => (
            <View key={tax.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.title}>
                  {fr.taxes.type[tax.tax_type] ?? tax.tax_type}
                  {tax.period_year ? ` · ${tax.period_year}` : ""}
                </Text>
                <Badge label={fr.taxes.status[tax.status] ?? tax.status} tone={taxTone(tax.status)} />
              </View>
              <Text style={styles.meta}>
                {tax.amount_fcfa != null ? `${Math.round(tax.amount_fcfa).toLocaleString("fr-FR")} FCFA` : "—"}
                {tax.receipt_ref ? ` · ${tax.receipt_ref}` : ""}
              </Text>
              {tax.paid_at ? <Text style={styles.meta}>{`${fr.fiscal.paidOn} ${frDate(tax.paid_at)}`}</Text> : null}
              {tax.decision_motif ? <Text style={styles.reason}>{`${fr.fiscal.motif} : ${tax.decision_motif}`}</Text> : null}
              <ProofFiles type="tax_receipt" id={tax.id} canAttach={tax.status === "a_verifier"} />
            </View>
          ))}
        </CardGrid>
      )}

      <ReceiptForm
        visible={adding}
        onClose={() => setAdding(false)}
        onDone={(attached) => {
          setAdding(false);
          setMessage(attached ? fr.taxes.saved : fr.taxes.savedNoFile);
          void load();
        }}
      />
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: th.space.lg,
    padding: th.space.xl,
  },
  error: { color: th.c.risk, fontSize: 15, textAlign: "center", fontFamily: th.fonts.body },
  link: { color: th.c.olive, fontSize: 15, fontFamily: th.fonts.bodyBold },
  list: { padding: th.space.lg, gap: th.space.sm, paddingBottom: th.space.xxl },
  newBtn: {
    backgroundColor: th.c.olive,
    borderRadius: 10,
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: th.space.xl,
    alignItems: "center",
    alignSelf: "flex-start",
  },
  newBtnText: { color: th.c.onOlive, fontSize: 15, fontFamily: th.fonts.bodyBold },
  card: {
    backgroundColor: th.c.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.lg,
    gap: th.space.xs,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: th.space.sm,
  },
  title: { color: th.c.ink, fontSize: 15, flex: 1, fontFamily: th.fonts.bodyBold },
  meta: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body },
  dim: { color: th.c.muted, fontSize: 15, marginTop: th.space.sm, fontFamily: th.fonts.body },
  success: { color: th.c.ok, fontSize: 15, fontFamily: th.fonts.bodyBold },
  reason: { color: th.c.risk, fontSize: 13, fontFamily: th.fonts.body },
}));
