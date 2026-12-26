import React from "react";
import { View } from "react-native";

import { makeStyles } from "../../design/ThemeProvider";
import { Card, Txt } from "../../design/ui";

/** A block of a file. What carries the file has the forest bar; what supports it stays quiet. */
export default function Panel({
  title,
  children,
  testID,
  padded = true,
  official,
  action,
}: {
  title: string;
  children: React.ReactNode;
  testID?: string;
  padded?: boolean;
  official?: boolean;
  /** At the end of the title bar. */
  action?: React.ReactNode;
}) {
  const s = useStyles();
  return (
    <Card style={s.panel} testID={testID}>
      <View style={[s.panelHead, official && s.panelHeadOfficial]}>
        <View style={s.mark} />
        <Txt variant="heading" tone={official ? "onForest" : "ink"} numberOfLines={1} accessibilityRole="header" style={s.title}>
          {title}
        </Txt>
        {action}
      </View>
      <View style={padded ? s.panelBody : null}>{children}</View>
    </Card>
  );
}

const useStyles = makeStyles((th) => ({
  panel: {
    padding: 0,
    gap: 0,
    borderRadius: th.radius.md,
    overflow: "hidden",
    shadowColor: th.c.shadow,
    shadowOpacity: th.scheme === "dark" ? 0.3 : 0.07,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 8 },
  },
  panelHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm + 2,
    minHeight: 46,
    paddingHorizontal: th.space.lg,
    borderBottomWidth: 1,
    borderBottomColor: th.c.line,
  },
  panelHeadOfficial: { minHeight: 50, borderBottomWidth: 0, backgroundColor: th.c.forestDeep },
  mark: { width: 7, height: 7, borderRadius: 1, backgroundColor: th.c.gold, transform: [{ rotate: "45deg" }] },
  panelBody: { padding: th.space.lg, gap: th.space.sm },
  title: { flex: 1, minWidth: 0 },
}));
