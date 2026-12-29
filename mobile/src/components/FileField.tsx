import { Paperclip } from "lucide-react-native";
import React, { useState } from "react";

import { InventoryFile } from "../api/client";
import { useTheme } from "../design/ThemeProvider";
import { Button, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { pickProof } from "../utils/pickProof";
import { refusedFile } from "../utils/refusedFile";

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
  const [refused, setRefused] = useState<string | null>(null);
  const pick = async () => {
    const picked = await pickProof();
    if (!picked) return;
    const why = await refusedFile(picked);
    setRefused(why);
    if (!why) onChange(picked);
  };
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
        onPress={() => void pick()}
      />
      {refused ? (
        <Txt variant="small" tone="risk" testID={`${testID}-refused`}>
          {refused}
        </Txt>
      ) : null}
    </>
  );
}
