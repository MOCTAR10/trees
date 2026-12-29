import React from "react";
import { Modal, Pressable, ScrollView, TextInput, TextInputProps, View } from "react-native";

import { useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Button, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";

export function Chip({ label, on, onPress, testID }: { label: string; on: boolean; onPress: () => void; testID?: string }) {
  const s = useStyles();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      style={[s.chip, on && s.chipOn]}
      hitSlop={4}
    >
      <Txt variant="caption" bold={on} tone={on ? "onOlive" : "muted"}>
        {label}
      </Txt>
    </Pressable>
  );
}

/** A labelled text input of a form. */
export function FormField({ label, ...input }: { label: string } & TextInputProps) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <View style={s.field}>
      <Txt variant="caption" tone="muted">
        {label}
      </Txt>
      <TextInput style={s.input} accessibilityLabel={label} placeholderTextColor={theme.c.muted} {...input} />
    </View>
  );
}

/** Creation form: bottom sheet on the phone, centred dialog on the desktop. */
export function FormSheet({
  visible,
  title,
  onClose,
  onSubmit,
  busy,
  error,
  testID,
  submitLabel = fr.ministry.create,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  onSubmit: () => void;
  busy: boolean;
  error: string | null;
  testID: string;
  submitLabel?: string;
  children: React.ReactNode;
}) {
  const dialog = useDialog(640, "lg");
  const s = useStyles();
  return (
    <Modal visible={visible} transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID={testID}>
          <Txt variant="heading">{title}</Txt>
          <ScrollView contentContainerStyle={s.form} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {error ? (
            <Txt variant="small" tone="risk">
              {error}
            </Txt>
          ) : null}
          <View style={s.actions}>
            <Button label={fr.ministry.cancel} variant="secondary" onPress={onClose} style={s.action} />
            <Button testID={`${testID}-submit`} label={submitLabel} loading={busy} onPress={onSubmit} style={s.action} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  action: { flexGrow: 1, flexBasis: "auto" },
  chip: {
    minHeight: 32,
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.pill,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  chipOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
  sheet: {
    maxHeight: "90%",
    backgroundColor: th.c.bg,
    borderTopLeftRadius: th.radius.xl,
    borderTopRightRadius: th.radius.xl,
    padding: th.space.lg,
    gap: th.space.md,
  },
  form: { gap: th.space.sm },
  field: { gap: 4 },
  input: {
    minHeight: 48,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface2,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 15,
    paddingHorizontal: th.space.md,
  },
  actions: { flexDirection: "row", gap: th.space.sm },
}));
