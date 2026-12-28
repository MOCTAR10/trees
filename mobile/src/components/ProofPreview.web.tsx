import React, { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";

import type { ProofFile } from "../api/client";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Txt } from "../design/ui";
import { enter } from "../web/DesktopFrame";
import { fr } from "../i18n/fr";
import { loadProofFile } from "../pdf";

/** The document read inside the page, beside the decision it is needed for. */
export default function ProofPreview({ file, height }: { file: Pick<ProofFile, "id" | "file_name" | "mime_type">; height: number }) {
  const s = useStyles();
  const theme = useTheme();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const { id, file_name, mime_type } = file;

  useEffect(() => {
    let live = true;
    let url: string | null = null;
    setUri(null);
    setFailed(false);
    loadProofFile({ id, file_name })
      .then((loaded) => {
        if (!live) {
          URL.revokeObjectURL(loaded);
          return;
        }
        url = loaded;
        setUri(loaded);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, file_name]);

  return (
    <View style={[s.frame, { height }]} testID="proof-preview">
      {uri ? null : failed ? null : <View style={s.paper} />}
      {uri && mime_type === "application/pdf" ? (
        <View style={[s.fill, enter(320)]}>
          <iframe title={file_name} src={`${uri}#toolbar=0&navpanes=0&view=FitH`} style={{ border: 0, width: "100%", height: "100%" }} />
        </View>
      ) : uri ? (
        <img alt={file_name} src={uri} style={{ width: "100%", height: "100%", objectFit: "contain" }} />
      ) : failed ? (
        <Txt variant="small" tone="risk">
          {fr.proofs.loadError}
        </Txt>
      ) : (
        <ActivityIndicator color={theme.c.olive} />
      )}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  fill: { width: "100%", height: "100%" },
  paper: { position: "absolute", top: th.space.xl, bottom: 0, width: "72%", backgroundColor: th.c.surface, borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  frame: {
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: th.c.surface2,
  },
}));
