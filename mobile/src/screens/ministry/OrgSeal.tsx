import React from "react";
import { View } from "react-native";

import { makeStyles } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";

function initials(name: string): string {
  const words = name.replace(/\(.*?\)/g, "").trim().split(/\s+/).filter((w) => w.length > 2);
  return (words.slice(0, 3).map((w) => w[0]).join("") || name.slice(0, 2)).toUpperCase();
}

/** Initials of an organisation in the gold ring of the Ministry; `large` on the forest band. */
export default function OrgSeal({ name, large }: { name: string; large?: boolean }) {
  const s = useStyles();
  return (
    <View style={[s.seal, large && s.large]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Txt variant={large ? "heading" : "caption"} bold style={s.text}>
        {initials(name)}
      </Txt>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  seal: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: th.c.forest,
    borderWidth: 1.5,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  large: { width: 56, height: 56, borderRadius: 28 },
  text: { color: th.c.goldBright },
}));
