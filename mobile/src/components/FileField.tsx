import { Paperclip } from "lucide-react-native";
import React from "react";

import { InventoryFile } from "../api/client";
import { useTheme } from "../design/ThemeProvider";
import { Button, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { pickProof } from "../utils/pickProof";

interface Props {
  label: string;
  file: InventoryFile | null;
  onChange: (file: InventoryFile) => void;
  disabled?: boolean;
  testID: string;
}

/** The document of a form, chosen before it is sent. */
export default function FileField({ label, file, onChange, disabled, testID }: Props) {
  const theme = useTheme();
  return (
    <>
      <Txt variant="caption" tone="muted">
        {label}
      </Txt>
      {file ? (
        <Txt variant="small" bold testID={`${testID}-name`}>
          {file.name}
        </Txt>
      ) : null}
      <Button
        testID={testID}
        variant="secondary"
        label={file ? fr.proofs.change : fr.proofs.choose}
        icon={<Paperclip size={17} color={theme.c.olive} strokeWidth={1.8} />}
        disabled={disabled}
        onPress={() => void pickProof().then((picked) => picked && onChange(picked))}
      />
    </>
  );
}
