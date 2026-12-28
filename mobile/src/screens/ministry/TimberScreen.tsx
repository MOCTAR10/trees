import React, { useState } from "react";
import { View } from "react-native";

import { RegistryStatus } from "../../api/client";
import { makeStyles } from "../../design/ThemeProvider";
import { SlimTabs } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { useDesktopTopTabs } from "../../web/DesktopFrame";
import TimberRegister from "./TimberRegister";
import TimberStatements from "./TimberStatements";

type Tab = "register" | "statements";
const TABS: { key: Tab; label: string }[] = [
  { key: "register", label: fr.timber.tabs.trees },
  { key: "statements", label: fr.timber.tabs.volumes },
];

/** The wood followed by the Ministry: the trees with their latest movement, then the volumes by period. */
export default function TimberScreen({ initialStage }: { initialStage?: RegistryStatus }) {
  const s = useStyles();
  const [tab, setTab] = useState<Tab>("register");
  const inTopBar = useDesktopTopTabs(TABS.map((x) => ({ ...x, active: x.key === tab, onPress: () => setTab(x.key) })));
  return (
    <View style={s.screen}>
      {inTopBar ? null : (
        <View style={s.tabs}>
          <SlimTabs testID="timber-tab" options={TABS} value={tab} onChange={setTab} />
        </View>
      )}
      {tab === "register" ? <TimberRegister initialStage={initialStage} /> : <TimberStatements />}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  tabs: { paddingHorizontal: th.space.lg, backgroundColor: th.c.surface },
}));
