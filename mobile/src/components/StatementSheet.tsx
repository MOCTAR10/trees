import React, { useEffect, useState } from "react";
import { ActivityIndicator } from "react-native";

import { fileStatement, getStatement, Statement } from "../api/client";
import { dec } from "../design/format";
import { useTheme } from "../design/ThemeProvider";
import { Divider, KeyValue, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { FormSheet } from "../screens/ministry/FormSheet";
import { serverDetail } from "../utils/serverDetail";

const t = fr.companySpace.statement;

export interface StatementPeriod {
  year: number;
  quarter?: number;
}

/** The figures of the period, read before they are sent to the Ministry. */
export default function StatementSheet({ period, onClose, onSent }: { period: StatementPeriod; onClose: () => void; onSent: (late: boolean) => void }) {
  const theme = useTheme();
  const [data, setData] = useState<Statement | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getStatement(period.year, period.quarter)
      .then((d) => alive && setData(d))
      .catch(() => alive && setError(t.loadError));
    return () => {
      alive = false;
    };
  }, [period]);

  const send = async () => {
    if (busy || !data) return;
    setBusy(true);
    setError(null);
    try {
      onSent((await fileStatement(period.year, period.quarter)).late);
    } catch (err) {
      setError(serverDetail(err, fr.companySpace.fileError));
      setBusy(false);
    }
  };

  return (
    <FormSheet visible title={t.title(period.year, period.quarter)} submitLabel={t.send} onClose={onClose} onSubmit={() => void send()} busy={busy} error={error} testID="statement">
      <Txt variant="small">{t.about}</Txt>
      {data ? (
        <>
          <KeyValue testID="statement-felled" label={t.felled} value={String(data.totals.stems_felled)} />
          <KeyValue label={t.volume} value={`${dec(data.totals.estimated_volume_m3)} m³`} />
          <KeyValue label={t.transport} value={String(data.transport.documents)} />
          {data.by_species.length ? <Divider /> : null}
          {data.by_species.map((x) => (
            <KeyValue key={x.species} label={x.species} value={`${x.stems} · ${x.volume_m3 == null ? "—" : `${dec(x.volume_m3)} m³`}`} />
          ))}
          {data.totals.stems_felled ? null : (
            <Txt variant="small" tone="warn" testID="statement-none">
              {t.none}
            </Txt>
          )}
        </>
      ) : error ? null : (
        <ActivityIndicator color={theme.c.olive} />
      )}
    </FormSheet>
  );
}
