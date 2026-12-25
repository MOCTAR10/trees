import { Link2 } from "lucide-react-native";
import React from "react";
import { View } from "react-native";

import type { DocumentLinks, LinkedDocument } from "../api/client";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import Badge, { docTone } from "./Badge";

const t = fr.proofs;

function Row({ doc, alert }: { doc: LinkedDocument; alert: boolean }) {
  const s = useStyles();
  return (
    <View style={[s.row, alert && s.alert]} testID={`link-${doc.code}`}>
      <View style={s.flex}>
        <Txt variant="small" bold>
          {doc.label}
        </Txt>
        <Txt variant="caption" tone="muted">
          {[doc.legal_ref, doc.reference, doc.optional ? t.linksOptional : null].filter(Boolean).join(" · ")}
        </Txt>
      </View>
      <Badge
        label={fr.docs.status[doc.status] ?? doc.status}
        tone={alert && doc.status === "manquant" ? "danger" : doc.status === "expire" && alert ? "danger" : docTone(doc.status)}
      />
    </View>
  );
}

/** The documents a document rests on (with the article) and those filed upon it. */
export default function LinkedDocuments({ links }: { links?: DocumentLinks | null }) {
  const s = useStyles();
  const theme = useTheme();
  if (!links || (!links.requires.length && !links.required_by.length)) return null;
  return (
    <View style={s.wrap} testID="linked-documents">
      <View style={s.head}>
        <Link2 size={15} color={theme.c.gold} />
        <Txt variant="label" tone="gold">
          {t.linksTitle}
        </Txt>
      </View>
      {links.requires.length ? (
        <>
          <Txt variant="caption" tone="muted">
            {t.linksRequires}
          </Txt>
          {links.requires.map((d) => (
            <Row key={d.code} doc={d} alert={!d.satisfied} />
          ))}
        </>
      ) : null}
      {links.required_by.length ? (
        <>
          <Txt variant="caption" tone="muted">
            {t.linksRequiredBy}
          </Txt>
          {links.required_by.map((d) => (
            <Row key={d.code} doc={d} alert={false} />
          ))}
        </>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  wrap: { gap: th.space.xs },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.xs },
  flex: { flex: 1 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    paddingVertical: th.space.xs,
    paddingLeft: th.space.sm,
    borderLeftWidth: 3,
    borderLeftColor: th.c.line,
  },
  alert: { borderLeftColor: th.c.risk },
}));
