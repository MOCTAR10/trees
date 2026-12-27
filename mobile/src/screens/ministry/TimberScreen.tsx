import React, { useState } from "react";
import { View } from "react-native";

import LiveFellings from "./LiveFellings";
import { makeStyles } from "../../design/ThemeProvider";
import { SlimTabs } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { useDesktopTopTabs } from "../../web/DesktopFrame";
import TimberRegister from "./TimberRegister";
import TimberStatements from "./TimberStatements";

type Tab = "register" | "live" | "statements";
const TABS: { key: Tab; label: string; live?: boolean }[] = [
  { key: "register", label: fr.timber.register },
  { key: "live", label: fr.live.tab, live: true },
  { key: "statements", label: fr.traceability.statements },
];

/** The wood followed by the Ministry: the register of the trees, the fellings as they happen, the periodic statements. */
export default function TimberScreen() {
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
      {tab === "register" ? <TimberRegister /> : tab === "live" ? <LiveFellings /> : <TimberStatements />}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  tabs: { paddingHorizontal: th.space.lg, backgroundColor: th.c.surface },
}));
