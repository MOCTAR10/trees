import { Axe, Building2, Layers, LocateOff, ScanLine, Unlink } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { AppState } from "react-native";

import { getLiveFellings, LiveFelling, LiveFellings as Feed } from "../../api/client";
import { useTheme } from "../../design/ThemeProvider";
import { Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { haptic } from "../../utils/haptics";
import { treeLabel } from "../../utils/trees";
import RegisterPage, { NameCell, StateDot, TextCell } from "./RegisterPage";
import TreeSheet from "./TreeSheet";

const t = fr.live;
const EVERY_MS = 15000;
/** Received this long after the record: it waited on the phone. */
const LATE_MS = 2 * 60 * 1000;

type Move = LiveFelling["event"];
type Flag = "unannounced" | "noRef" | "noPosition";
const MOVES: Move[] = ["avant_coupe", "abattu"];
const FLAGS: { key: Flag; Icon: typeof Axe; test: (i: LiveFelling) => boolean }[] = [
  { key: "unannounced", Icon: ScanLine, test: (i) => i.event === "abattu" && !i.announced },
  { key: "noRef", Icon: Unlink, test: (i) => i.event === "abattu" && !i.sntbg_ref },
  { key: "noPosition", Icon: LocateOff, test: (i) => i.latitude == null },
];
interface Filters {
  move: Move | null;
  flag: Flag | null;
  org: string | null;
}
const NONE: Filters = { move: null, flag: null, org: null };

const time = (iso: string) => new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
const day = (iso: string) => new Date(iso).toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
const late = (i: LiveFelling) => new Date(i.received_at).getTime() - new Date(i.happened_at).getTime() > LATE_MS;
const species = (i: LiveFelling) => i.species_common ?? i.species_scientific_name;
const match = (i: LiveFelling, f: Filters) =>
  (!f.move || i.event === f.move) && (!f.org || i.org_name === f.org) && (!f.flag || FLAGS.some((x) => x.key === f.flag && x.test(i)));

/** Fellings as they happen: announced by the scan before the cut, then confirmed. */
export default function LiveFellings() {
  const theme = useTheme();
  const [feed, setFeed] = useState<Feed | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [filters, setFilters] = useState<Filters>(NONE);
  const [query, setQuery] = useState("");
  const [opened, setOpened] = useState<LiveFelling | null>(null);

  const load = useCallback(() => {
    if (AppState.currentState === "background") return;
    getLiveFellings().then(
      (f) => {
        setFeed(f);
        setAt(new Date().toISOString());
        setError(false);
      },
      () => setError(true),
    );
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, EVERY_MS);
    return () => clearInterval(timer);
  }, [load]);

  const items = feed?.items ?? [];
  const q = query.trim().toLowerCase().replace(/^n°\s*/, "");
  const found = !q
    ? items
    : /^\d+$/.test(q)
      ? items.filter((i) => i.painted_number === q)
      : items.filter((i) => [i.painted_number, species(i), i.species_scientific_name, i.org_name, i.aac_label, i.actor, i.sntbg_ref].some((v) => v?.toLowerCase().includes(q)));
  const count = (next: Partial<Filters>) => found.filter((i) => match(i, { ...filters, ...next })).length;
  const pick = (next: Partial<Filters>) => () => {
    haptic("select");
    setFilters(count(next) ? { ...filters, ...next } : { ...NONE, ...next });
  };
  const orgs = [...new Set(items.map((i) => i.org_name).filter((o): o is string => o != null))].sort((a, b) => a.localeCompare(b, "fr"));
  const today = feed?.today;
  const onBand: Record<Move, string> = { avant_coupe: theme.c.goldBright, abattu: theme.c.okOnForest };

  const name = (i: LiveFelling) => <NameCell Icon={Axe} title={treeLabel(i)} detail={species(i)} />;
  const missing = (i: LiveFelling) =>
    FLAGS.filter((f) => f.key !== "noPosition" && f.test(i))
      .map((f) => t.flagsShort[f.key])
      .join(" · ");
  const state = (i: LiveFelling) => (
    <>
      <StateDot color={i.event === "abattu" ? theme.c.ok : theme.c.gold} label={i.event === "abattu" ? t.felled : t.announced} />
      {FLAGS.filter((f) => f.key !== "noPosition" && f.test(i)).map((f) => (
        <Txt key={f.key} variant="caption" tone="warn">
          {t.flags[f.key]}
        </Txt>
      ))}
    </>
  );
  const position = (i: LiveFelling) => (i.distance_m != null ? t.distance(i.distance_m) : i.latitude != null ? t.located : t.noPosition);

  const shown = found.filter((i) => match(i, filters));
  const active = [
    ...(filters.move ? [{ key: "move", label: t.moves[filters.move], onRemove: pick({ move: null }) }] : []),
    ...(filters.flag ? [{ key: "flag", label: t.flags[filters.flag], onRemove: pick({ flag: null }) }] : []),
    ...(filters.org ? [{ key: "org", label: filters.org, onRemove: pick({ org: null }) }] : []),
  ];

  return (
    <RegisterPage<LiveFelling, Move>
      testID="live"
      total={String(today?.felled ?? 0)}
      heading={t.heading(today?.felled ?? 0)}
      note={today ? t.note(today.announced) : undefined}
      cells={{
        title: t.movements,
        selected: filters.move,
        onSelect: (key) => pick({ move: filters.move === key ? null : key })(),
        items: MOVES.map((key) => ({ key, testID: `live-move-${key}`, label: t.moves[key], count: count({ move: key }), color: onBand[key] })),
      }}
      sides={[
        {
          title: t.watch,
          watch: true,
          options: FLAGS.map(({ key, Icon }) => ({
            key,
            testID: `live-flag-${key}`,
            label: t.flags[key],
            count: count({ flag: key }),
            on: filters.flag === key,
            onPress: pick({ flag: filters.flag === key ? null : key }),
            Icon,
            alert: true,
          })),
        },
        ...(orgs.length > 1
          ? [
              {
                title: fr.timber.company,
                options: [
                  { key: "all", testID: "live-org-all", label: fr.timber.allCompanies, count: count({ org: null }), on: !filters.org, onPress: pick({ org: null }), Icon: Layers },
                  ...orgs.map((o) => ({
                    key: o,
                    testID: `live-org-${o}`,
                    label: o,
                    count: count({ org: o }),
                    on: filters.org === o,
                    onPress: pick({ org: filters.org === o ? null : o }),
                    Icon: Building2,
                  })),
                ],
              },
            ]
          : []),
      ]}
      title={active.length || q ? t.found(shown.length) : t.movements}
      active={active}
      onClear={
        q || filters.move || filters.flag || filters.org
          ? () => {
              setFilters(NONE);
              setQuery("");
            }
          : undefined
      }
      search={{ value: query, onChange: setQuery, placeholder: t.search }}
      notice={
        <Txt variant="caption" tone={error ? "risk" : "muted"} testID="live-status">
          {error ? t.error : [at ? t.updated(new Date(at).toLocaleTimeString("fr-FR")) : null, t.hint].filter(Boolean).join(" · ")}
        </Txt>
      }
      rows={shown}
      rowKey={(i) => String(i.id)}
      rowTestID={(i) => `live-${i.tree_code}`}
      onOpen={setOpened}
      columns={[
        {
          key: "when",
          title: t.cols.when,
          width: 158,
          sortValue: (i) => i.happened_at,
          render: (i) => (
            <TextCell
              numeric
              text={`${day(i.happened_at)} · ${time(i.happened_at)}`}
              note={[i.actor, late(i) ? t.late(`${day(i.received_at)} à ${time(i.received_at)}`) : null].filter(Boolean).join("\n")}
            />
          ),
        },
        { key: "tree", title: t.cols.tree, flex: 1.3, render: name },
        { key: "place", title: t.cols.place, flex: 1.7, sortValue: (i) => i.org_name, render: (i) => <TextCell text={i.aac_label} note={[i.org_name, i.province_name].filter(Boolean).join(" · ")} /> },
        {
          key: "position",
          title: t.cols.position,
          width: 112,
          sortValue: (i) => i.distance_m,
          render: (i) => <TextCell text={position(i)} tone={i.latitude == null ? "warn" : "ink"} note={i.distance_m != null ? t.fromInventoryShort : null} />,
        },
        { key: "state", title: t.cols.state, flex: 1.3, sortValue: (i) => i.event, render: (i) => (
            <>
              <StateDot color={i.event === "abattu" ? theme.c.ok : theme.c.gold} label={i.event === "abattu" ? t.felled : t.announced} />
              {missing(i) ? (
                <Txt variant="caption" tone="warn" numberOfLines={2}>
                  {missing(i)}
                </Txt>
              ) : null}
            </>
          ),
        },
      ]}
      phoneRow={(i) => (
        <>
          {name(i)}
          <Txt variant="caption" tone="muted">
            {[`${day(i.happened_at)} · ${time(i.happened_at)}`, i.org_name, i.aac_label, i.actor].filter(Boolean).join(" · ")}
          </Txt>
          <Txt variant="caption" tone="muted">
            {[position(i), i.distance_m != null ? t.fromInventory : null].filter(Boolean).join(" ")}
          </Txt>
          {late(i) ? (
            <Txt variant="caption" tone="muted">
              {t.late(`${day(i.received_at)} à ${time(i.received_at)}`)}
            </Txt>
          ) : null}
          {state(i)}
        </>
      )}
      ready={feed != null}
      loading={!feed && !error}
      error={error && !feed}
      onReload={load}
      empty={items.length ? t.noMatch : t.empty}
    >
      {opened ? <TreeSheet tree={opened} onClose={() => setOpened(null)} /> : null}
    </RegisterPage>
  );
}
