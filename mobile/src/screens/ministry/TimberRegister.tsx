import { FileDown } from "lucide-react-native";
import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { getProvinces, getTimberRegister, ProvinceSummary, TimberFilters, TimberFlag, TimberGroup, TimberRegister as Register, TimberTree, RegistryStatus } from "../../api/client";
import { dec } from "../../design/format";
import { useDesktop } from "../../design/layout";
import { useTheme } from "../../design/ThemeProvider";
import { Button, Txt } from "../../design/ui";
import { fr } from "../../i18n/fr";
import { exportTimberPdf, sharePdf } from "../../pdf";
import { haptic } from "../../utils/haptics";
import { treeLabel } from "../../utils/trees";
import { activeFilters, ActiveChoice } from "./FilterPanel";
import { Option, toggle } from "./filters";
import RegisterPage, { NameCell, TextCell } from "./RegisterPage";
import TreeSheet from "./TreeSheet";
import WoodPath, { STAGE_ICONS, StageProgress, STAGES } from "./WoodPath";

const t = fr.ministry;
const u = fr.timber;

const FLAGS: TimberFlag[] = ["sans_scan", "sans_reference", "a_preserver"];
/** Longest list of choices on the phone; beyond, the search finds the company or the AAC. */
const CHOICES = 8;
const TYPING_MS = 300;
const EVERY_MS = 30_000;
/** Beyond, the record waited for the network. */
const LATE_MS = 5 * 60_000;

const moment = (iso: string) => new Date(iso).toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", " ·");

type Filters = Required<Omit<TimberFilters, "q">>;
const NONE: Filters = { stage: null, provinces: [], org_id: null, aac_id: null, flag: null, today: false };

interface Choice {
  id: number;
  label: string;
  count: number;
}

/** National register of the trees: where each one stands between the inventory and the mill. */
export default function TimberRegister({ initialStage }: { initialStage?: RegistryStatus }) {
  const theme = useTheme();
  const desktop = useDesktop();
  const [data, setData] = useState<Register | null>(null);
  const [areas, setAreas] = useState<ProvinceSummary[]>([]);
  const [filters, setFilters] = useState<Filters>({ ...NONE, stage: initialStage ?? null });
  const [query, setQuery] = useState("");
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const [opened, setOpened] = useState<TimberTree | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const [at, setAt] = useState<Date | null>(null);
  const [stale, setStale] = useState(false);
  const asked = useRef(0);

  useEffect(() => {
    getProvinces().then(setAreas, () => undefined);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setQ(query.trim()), TYPING_MS);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const mine = ++asked.current;
    setLoading(true);
    setError(false);
    getTimberRegister({ ...filters, q }).then(
      (v) => {
        if (mine !== asked.current) return;
        setData(v);
        setAt(new Date());
        setStale(false);
        setLoading(false);
      },
      () => {
        if (mine !== asked.current) return;
        setError(true);
        setLoading(false);
      },
    );
  }, [filters, q, reload]);

  useEffect(() => {
    const timer = setInterval(() => {
      const mine = asked.current;
      getTimberRegister({ ...filters, q }).then(
        (v) => {
          if (mine !== asked.current) return;
          setData(v);
          setAt(new Date());
          setStale(false);
        },
        () => mine === asked.current && setStale(true),
      );
    }, EVERY_MS);
    return () => clearInterval(timer);
  }, [filters, q]);

  const groups = data?.groups ?? [];
  const items = data?.items ?? [];
  const matches = (g: TimberGroup, f: Filters) =>
    (!f.stage || g.status === f.stage) &&
    (!f.today || g.today) &&
    (!f.provinces.length || (g.province_code != null && f.provinces.includes(g.province_code))) &&
    (f.org_id == null || g.org_id === f.org_id) &&
    (f.aac_id == null || g.aac_id === f.aac_id);
  /** Trees behind a choice, the other filters staying as they are. */
  const count = (next: Partial<Filters>) => {
    const f = { ...filters, ...next };
    return groups.reduce((sum, g) => sum + (matches(g, f) ? (f.flag ? g[f.flag] : g.trees) : 0), 0);
  };
  const total = count({});
  const everything = groups.reduce((sum, g) => sum + g.trees, 0);
  const moved = count({ ...NONE, today: true });
  const ready = data != null;
  const filtered = q !== "" || Object.values(filters).some((v) => (Array.isArray(v) ? v.length : v));

  /** Applies one filter with those already in use: a choice never takes another one away. */
  const pick = (next: Partial<Filters>) => () => {
    haptic("select");
    setFilters({ ...filters, ...next });
  };
  const clear = () => {
    setFilters(NONE);
    setQuery("");
    setQ("");
  };

  const choices = (idOf: (g: TimberGroup) => number | null, labelOf: (g: TimberGroup) => string, selected: number | null, countOf: (id: number) => number): Choice[] => {
    const seen = new Map<number, string>();
    groups.forEach((g) => {
      const id = idOf(g);
      if (id != null) seen.set(id, labelOf(g));
    });
    const all = [...seen].map(([id, label]) => ({ id, label, count: countOf(id) }));
    all.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "fr", { numeric: true }));
    return desktop ? all : all.filter((c, i) => i < CHOICES || c.id === selected);
  };
  const companies = choices((g) => g.org_id, (g) => g.org_name ?? u.noCompany, filters.org_id, (id) => count({ org_id: id, aac_id: null }));
  const aacs =
    filters.org_id == null
      ? []
      : choices((g) => (g.org_id === filters.org_id ? g.aac_id : null), (g) => g.aac_label ?? u.noAac, filters.aac_id, (id) => count({ aac_id: id }));

  const aacOptions: Option[] = aacs.length
    ? [
        { key: "all", testID: "timber-aac-all", label: u.allAacs, count: count({ aac_id: null }), on: filters.aac_id == null, onPress: pick({ aac_id: null }) },
        ...aacs.map((c) => ({
          key: String(c.id),
          testID: `timber-aac-${c.id}`,
          label: c.label,
          count: c.count,
          on: filters.aac_id === c.id,
          onPress: pick({ aac_id: filters.aac_id === c.id ? null : c.id }),
        })),
      ]
    : [];
  const companyOptions: Option[] = [
    { key: "all", testID: "timber-org-all", label: u.allCompanies, count: count({ org_id: null, aac_id: null }), on: filters.org_id == null, onPress: pick({ org_id: null, aac_id: null }) },
    ...companies.map((c) => ({
      key: String(c.id),
      testID: `timber-org-${c.id}`,
      label: c.label,
      count: c.count,
      on: filters.org_id === c.id,
      onPress: pick({ org_id: filters.org_id === c.id ? null : c.id, aac_id: null }),
      children: desktop && filters.org_id === c.id ? aacOptions.filter((o) => o.key !== "all") : undefined,
    })),
  ];
  const todayOption: Option = {
    key: "today",
    testID: "timber-today",
    label: u.today,
    count: count({ today: true }),
    on: filters.today,
    onPress: pick({ today: !filters.today }),
    live: true,
  };
  const flagOptions: Option[] = FLAGS.map((key) => ({
    key,
    testID: `timber-flag-${key}`,
    label: u.flags[key],
    count: count({ flag: key }),
    on: filters.flag === key,
    onPress: pick({ flag: filters.flag === key ? null : key }),
    alert: key === "sans_reference" || key === "sans_scan",
  }));
  /** Every province of the country, those without a tree included, so the row never changes with the data. */
  const provinces = [
    ...new Map([
      ...groups.filter((g) => g.province_code).map((g): [string, string] => [g.province_code as string, g.province_name ?? ""]),
      ...areas.map((a): [string, string] => [a.code, a.name]),
    ]),
  ].sort((a, b) =>
    a[1].localeCompare(b[1], "fr"),
  );
  const provinceOptions: Option[] = [
    { key: "all", testID: "timber-province-all", label: desktop ? t.inbox.everywhere : t.allProvinces, count: count({ provinces: [] }), on: !filters.provinces.length, onPress: pick({ provinces: [] }) },
    ...provinces.map(([code, name]) => ({
      key: code,
      testID: `timber-province-${code}`,
      label: name,
      count: count({ provinces: [code] }),
      on: filters.provinces.includes(code),
      onPress: pick({ provinces: toggle(filters.provinces, code) }),
    })),
  ];

  const active = activeFilters(
    ["today", filters.today && u.today, pick({ today: false })],
    ["stage", filters.stage && u.stages[filters.stage as keyof typeof u.stages], pick({ stage: null })],
    ["flag", filters.flag && u.flags[filters.flag], pick({ flag: null })],
    ["org", companies.find((c) => c.id === filters.org_id)?.label, pick({ org_id: null, aac_id: null })],
    ["aac", aacs.find((c) => c.id === filters.aac_id)?.label, pick({ aac_id: null })],
    ...provinces
      .filter(([code]) => filters.provinces.includes(code))
      .map(([code, name]): ActiveChoice => [`province-${code}`, name, pick({ provinces: toggle(filters.provinces, code) })]),
  );

  const exportPdf = async () => {
    setExporting(true);
    setExportError(false);
    try {
      await sharePdf(await exportTimberPdf({ ...filters, q }));
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };

  const speciesOf = (e: TimberTree) => e.species_common ?? e.species_scientific_name ?? "—";
  const inventoryDbh = (e: TimberTree) => (e.measured_dbh_cm != null ? u.cm(dec(e.measured_dbh_cm)) : "—");
  const scanDbh = (e: TimberTree) => (e.scan_dbh_cm != null ? u.scan(dec(e.scan_dbh_cm)) : u.noScan);
  const isLate = (e: TimberTree) => e.last_at != null && e.last_received_at != null && Date.parse(e.last_received_at) - Date.parse(e.last_at) > LATE_MS;
  /** The latest movement: when, by whom, and when it arrived if the phone had no network. */
  const movement = (e: TimberTree) =>
    e.last_at ? [moment(e.last_at), e.last_actor, isLate(e) ? u.late(moment(e.last_received_at as string)) : null].filter(Boolean) : e.kept ? [u.keep] : [];
  const stage = (e: TimberTree) => (
    <>
      <Txt variant="small">{u.stageOne[e.status] ?? e.status}</Txt>
      <StageProgress status={e.status} />
    </>
  );

  return (
    <RegisterPage<TimberTree, string>
      testID="timber"
      total={(filters.today ? moved : everything).toLocaleString("fr-FR")}
      heading={filters.today ? u.inMotion(moved) : u.followed(ready ? everything : 2)}
      note={!filters.today && moved ? u.movedToday(moved) : u.intro}
      band={(folded) => (
        <WoodPath
          folded={folded}
          ready={ready}
          count={(key) => count({ stage: key })}
          selected={filters.stage}
          onSelect={(key) => pick({ stage: filters.stage === key ? null : key })()}
        />
      )}
      sides={[
        { title: u.watch, options: [todayOption, ...flagOptions], watch: true },
        ...(companies.length > 1 || desktop ? [{ title: u.company, options: companyOptions }] : []),
        ...(aacOptions.length && !desktop ? [{ title: u.aac, options: aacOptions }] : []),
      ]}
      strip={provinces.length > 1 ? { title: t.cols.province, options: provinceOptions } : undefined}
      title={filtered ? u.found(total) : u.all}
      active={active}
      onClear={filtered ? clear : undefined}
      search={{ value: query, onChange: setQuery, placeholder: u.search }}
      action={
        <Button
          testID="timber-export"
          label={exporting ? fr.common.exporting : u.exportPdf}
          variant="secondary"
          compact
          disabled={!items.length}
          loading={exporting}
          onPress={() => void exportPdf()}
          icon={<FileDown size={16} color={theme.c.olive} />}
          style={{ minHeight: 44 }}
        />
      }
      actionLast
      notice={
        exportError ? (
          <Txt variant="small" tone="risk">
            {u.exportError}
          </Txt>
        ) : null
      }
      footnote={
        <>
          {items.length && total > items.length ? (
            <Txt variant="caption" tone="muted" testID="timber-capped">
              {u.capped(items.length, total)}
            </Txt>
          ) : null}
          {stale || at ? (
            <Txt variant="caption" tone={stale ? "risk" : "muted"} testID="timber-updated">
              {stale ? u.refreshError : u.updatedAt((at as Date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }))}
            </Txt>
          ) : null}
        </>
      }
      rows={items}
      rowKey={(e) => e.tree_code}
      rowTestID={(e) => `timber-${e.tree_code}`}
      onOpen={setOpened}
      columns={[
        {
          key: "tree",
          title: u.cols.tree,
          flex: 1.9,
          sortValue: (e) => e.painted_number ?? e.tree_code,
          render: (e) => <NameCell Icon={STAGE_ICONS[e.status] ?? STAGE_ICONS.inventorie} title={treeLabel(e)} detail={speciesOf(e)} />,
        },
        {
          key: "stage",
          title: u.cols.stage,
          width: 228,
          sortValue: (e) => e.last_at,
          render: (e) => (
            <>
              {stage(e)}
              {movement(e).length ? (
                <Txt variant="caption" tone="muted" style={{ marginTop: 3 }}>
                  {movement(e).join(" · ")}
                </Txt>
              ) : null}
              {e.unscanned ? (
                <Txt variant="caption" tone="warn">
                  {u.unscanned}
                </Txt>
              ) : null}
            </>
          ),
        },
        {
          key: "aac",
          title: u.cols.aac,
          flex: 2.2,
          sortValue: (e) => `${e.aac_label ?? ""} ${e.org_name ?? ""}`,
          render: (e) => <TextCell text={e.aac_label ?? u.noAac} note={[e.org_name ?? u.noCompany, e.province_name].filter(Boolean).join(" · ")} />,
        },
        {
          key: "dbh",
          title: u.cols.dbh,
          width: 116,
          sortValue: (e) => e.measured_dbh_cm,
          render: (e) => <TextCell numeric text={inventoryDbh(e)} note={scanDbh(e)} />,
        },
        {
          key: "ref",
          title: u.cols.ref,
          width: 104,
          sortValue: (e) => (e.needs_ref ? "0" : e.sntbg_ref),
          render: (e) => <TextCell text={e.sntbg_ref ?? (e.needs_ref ? u.toComplete : null)} tone={e.needs_ref ? "warn" : "ink"} />,
        },
      ]}
      phoneRow={(e) => (
        <>
          <NameCell
            Icon={STAGE_ICONS[e.status] ?? STAGE_ICONS.inventorie}
            title={`${treeLabel(e)} · ${speciesOf(e)}`}
            detail={[e.org_name, e.aac_label].filter(Boolean).join(" · ")}
          />
          <Txt variant="caption" tone="muted">
            {`${inventoryDbh(e)} · ${scanDbh(e)}`}
          </Txt>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>{stage(e)}</View>
          {e.last_at ? (
            <Txt variant="caption" tone="muted">
              {movement(e).join(" · ")}
            </Txt>
          ) : null}
          {e.unscanned ? (
            <Txt variant="caption" tone="warn">
              {u.unscanned}
            </Txt>
          ) : null}
          {e.needs_ref || e.sntbg_ref || e.kept ? (
            <Txt variant="caption" tone={e.needs_ref ? "warn" : "muted"}>
              {e.kept ? u.keep : `${u.cols.ref} : ${e.sntbg_ref ?? u.toComplete}`}
            </Txt>
          ) : null}
        </>
      )}
      ready={ready}
      loading={loading}
      error={error}
      onReload={() => setReload((n) => n + 1)}
      empty={filtered ? u.noMatch : u.none}
    >
      {opened ? <TreeSheet tree={opened} onClose={() => setOpened(null)} /> : null}
    </RegisterPage>
  );
}
