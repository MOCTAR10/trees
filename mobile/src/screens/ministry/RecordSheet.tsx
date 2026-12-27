import { X } from "lucide-react-native";
import React from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";

import { useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { IconProps } from "../../design/WoodIcons";
import { fr } from "../../i18n/fr";

/** File of one record: forest head, its content, its actions at the foot. */
export default function RecordSheet({
  Icon,
  title,
  subtitle,
  onClose,
  footer,
  testID,
  children,
}: {
  Icon: React.ComponentType<IconProps>;
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: React.ReactNode;
  testID: string;
  children: React.ReactNode;
}) {
  const theme = useTheme();
  const s = useStyles();
  const dialog = useDialog(680, "lg");
  return (
    <Modal visible transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID={testID}>
          <View style={s.head}>
            <Icon size={26} color={theme.c.goldBright} strokeWidth={1.6} />
            <View style={s.flex}>
              <Txt variant="heading" tone="onForest" accessibilityRole="header">
                {title}
              </Txt>
              {subtitle ? (
                <Txt variant="small" style={s.soft}>
                  {subtitle}
                </Txt>
              ) : null}
            </View>
            <Pressable testID={`${testID}-close`} onPress={onClose} accessibilityRole="button" accessibilityLabel={fr.timber.close} hitSlop={8} style={s.close}>
              <X size={20} color={theme.c.onForest} />
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={s.footer}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  soft: { color: th.c.onForestMuted },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(8,24,14,0.55)" },
  sheet: { maxHeight: "90%", backgroundColor: th.c.bg, borderTopLeftRadius: th.radius.xl, borderTopRightRadius: th.radius.xl, overflow: "hidden" },
  head: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    padding: th.space.lg,
    backgroundColor: th.c.forestDeep,
    borderBottomWidth: 3,
    borderBottomColor: th.c.gold,
  },
  close: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  body: { padding: th.space.lg, gap: th.space.lg },
  footer: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: th.space.sm,
    padding: th.space.lg,
    borderTopWidth: 1,
    borderTopColor: th.c.line,
    backgroundColor: th.c.surface,
  },
}));
