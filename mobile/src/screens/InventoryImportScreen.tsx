import { FileSpreadsheet, Upload } from "lucide-react-native";
import React from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, View } from "react-native";

import {
  confirmInventory,
  downloadInventoryErrorReport,
  FellingAacOption,
  getInventoryModel,
  InventoryFile,
  InventoryImportRecord,
  InventoryModel,
  InventoryPreview,
  InventoryPreviewRow,
  InventoryRefusal,
  listFellingAacOptions,
  listInventoryImports,
  previewInventory,
} from "../api/client";
import { dec, frDate } from "../design/format";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { CardGrid, DataTable, useDesktop } from "../design/layout";
import { Button, Card, EmptyState, Pill, PillTone, ScreenHeader, Stat, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import {
  exportInventoryTemplate,
  INVENTORY_TEMPLATE_TYPES,
  shareFile,
} from "../pdf";

const t = fr.inventory;
const PAGE = 50;
/** The inventory comes before the authorization: only these stop an import (art. 62). */
const IMPORT_BLOCKERS = new Set(["aac_not_held", "aac_closed", "aac_expired", "title_not_exploitable"]);
/** These labels say nothing of the cell at fault: its column is named. */
const NAMES_COLUMN = new Set(["required", "invalid_number", "too_long"]);
const issueLabel = (i: InventoryPreviewRow["issues"][number]) =>
  NAMES_COLUMN.has(i.code) && i.column ? `${i.label} : ${t.column[i.column] ?? i.column}` : i.label;
const LEVEL_TONE: Record<InventoryPreviewRow["level"], PillTone> = { ok: "ok", warning: "warn", error: "risk" };

interface Props {
  onBack: () => void;
  /** Shows the trees just entered. */
  onSeeTrees?: () => void;
  initialAacId?: number | null;
  /** Test hook: replaces the browser file picker. */
  pickFile?: () => Promise<InventoryFile | null>;
}

function browserPick(): Promise<InventoryFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".xlsx,.csv,.geojson,application/json,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    input.onchange = () => {
      const file = input.files?.[0];
      resolve(file ? { name: file.name, blob: file } : null);
    };
    input.click();
  });
}

/** Browser: a file dropped on the zone is read like a chosen one. */
function DropZone({ enabled, onFile, children }: { enabled: boolean; onFile: (file: InventoryFile) => void; children: React.ReactNode }) {
  const s = useStyles();
  const ref = React.useRef<View>(null);
  const [over, setOver] = React.useState(false);
  const latest = React.useRef({ enabled, onFile });
  latest.current = { enabled, onFile };
  React.useEffect(() => {
    const zone = ref.current as unknown as HTMLElement | null;
    if (Platform.OS !== "web" || !zone?.addEventListener) return;
    const hover = (e: DragEvent) => {
      e.preventDefault();
      setOver(latest.current.enabled);
    };
    const leave = () => setOver(false);
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const file = e.dataTransfer?.files?.[0];
      if (file && latest.current.enabled) latest.current.onFile({ name: file.name, blob: file });
    };
    zone.addEventListener("dragover", hover);
    zone.addEventListener("dragleave", leave);
    zone.addEventListener("drop", drop);
    return () => {
      zone.removeEventListener("dragover", hover);
      zone.removeEventListener("dragleave", leave);
      zone.removeEventListener("drop", drop);
    };
  }, []);
  return (
    <View ref={ref} testID="inventory-drop" style={[s.drop, over && s.dropOver]}>
      {children}
    </View>
  );
}

export default function InventoryImportScreen({ onBack, onSeeTrees, initialAacId, pickFile }: Props) {
  const s = useStyles();
  const desktop = useDesktop();
  const theme = useTheme();
  const canUpload = Platform.OS === "web" || pickFile != null;
  const [aacOptions, setAacOptions] = React.useState<FellingAacOption[] | null>(null);
  const [aacId, setAacId] = React.useState<number | null>(initialAacId ?? null);
  const [multi, setMulti] = React.useState(false);
  const [model, setModel] = React.useState<InventoryModel | null>(null);
  const [guideOpen, setGuideOpen] = React.useState(false);
  const [file, setFile] = React.useState<InventoryFile | null>(null);
  const [preview, setPreview] = React.useState<InventoryPreview | null>(null);
  const [done, setDone] = React.useState<InventoryPreview | null>(null);
  const [busy, setBusy] = React.useState<"preview" | "import" | "xlsx" | "csv" | "geojson" | "report" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [shown, setShown] = React.useState(PAGE);
  const [history, setHistory] = React.useState<InventoryImportRecord[]>([]);

  const loadHistory = React.useCallback(() => {
    listInventoryImports()
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  React.useEffect(() => {
    listFellingAacOptions()
      .then(setAacOptions)
      .catch(() => setAacOptions([]));
    getInventoryModel()
      .then(setModel)
      .catch(() => setModel(null));
    loadHistory();
  }, [loadHistory]);

  const selected = aacOptions?.find((a) => a.id === aacId) ?? null;
  const blocker = selected?.blocker && IMPORT_BLOCKERS.has(selected.blocker) ? selected.blocker : null;

  const reset = () => {
    setFile(null);
    setPreview(null);
    setDone(null);
    setError(null);
    setShown(PAGE);
  };

  const check = async (picked: InventoryFile) => {
    if (!multi && !selected) return;
    setBusy("preview");
    setError(null);
    setPreview(null);
    setDone(null);
    setShown(PAGE);
    try {
      setPreview(await previewInventory(multi ? null : selected!.id, picked));
    } catch (err) {
      console.error("inventory preview failed", err);
      setError(err instanceof InventoryRefusal ? err.message : t.error);
    } finally {
      setBusy(null);
    }
  };

  const choose = async () => {
    const picked = await (pickFile ?? browserPick)();
    if (picked) await take(picked);
  };

  const take = async (picked: InventoryFile) => {
    setFile(picked);
    await check(picked);
  };

  const confirm = async () => {
    if ((!multi && !selected) || !file) return;
    setBusy("import");
    setError(null);
    try {
      setDone(await confirmInventory(multi ? null : selected!.id, file));
      setPreview(null);
      loadHistory();
    } catch (err) {
      console.error("inventory import failed", err);
      setError(err instanceof InventoryRefusal ? err.message : t.error);
    } finally {
      setBusy(null);
    }
  };

  const template = async (format: "xlsx" | "csv" | "geojson") => {
    setBusy(format);
    try {
      await shareFile(await exportInventoryTemplate(format), INVENTORY_TEMPLATE_TYPES[format]);
    } catch (err) {
      console.error("inventory template failed", err);
      setError(t.error);
    } finally {
      setBusy(null);
    }
  };

  const errorReport = async () => {
    if (!file) return;
    setBusy("report");
    try {
      await downloadInventoryErrorReport(file, multi ? null : selected?.id);
    } catch (err) {
      console.error("inventory error report failed", err);
      setError(t.error);
    } finally {
      setBusy(null);
    }
  };

  const toReview = preview ? [...preview.rows.filter((r) => r.level === "error"), ...preview.rows.filter((r) => r.level === "warning")] : [];

  return (
    <View style={s.container}>
      <ScreenHeader eyebrow={t.eyebrow} title={t.title} onBack={onBack} backLabel={fr.capture.back} />
      <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
        <Txt variant="small" tone="muted">
          {t.intro}
        </Txt>

        <Txt variant="label" tone="olive" style={s.step}>
          {t.stepAac}
        </Txt>
        <Txt variant="small" tone="muted">
          {t.aacHint}
        </Txt>
        {aacOptions == null ? (
          <ActivityIndicator color={theme.c.olive} />
        ) : aacOptions.length === 0 ? (
          <EmptyState message={t.aacNone} />
        ) : (
          <CardGrid minColumnWidth={300}>
            <Pressable
              testID="inventory-aac-multi"
              onPress={() => {
                setMulti(true);
                setAacId(null);
                reset();
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: multi }}
              style={[s.option, multi && s.optionOn]}
            >
              <Txt variant="body" bold>{t.multiAac}</Txt>
              <Txt variant="small" tone="muted">{t.multiHint}</Txt>
            </Pressable>
            {aacOptions.map((a) => {
              const on = a.id === aacId;
              const blocked = a.blocker && IMPORT_BLOCKERS.has(a.blocker);
              return (
                <Pressable
                  key={a.id}
                  testID={`inventory-aac-${a.id}`}
                  onPress={() => {
                    setMulti(false);
                    setAacId(a.id);
                    reset();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  style={[s.option, on && s.optionOn]}
                >
                  <View style={s.rowBetween}>
                    <Txt variant="body" bold style={s.flex1}>
                      {a.label}
                    </Txt>
                    {blocked ? <Pill label={t.aacBlocked} tone="risk" /> : null}
                  </View>
                  <Txt variant="small" tone="muted">
                    {[a.ufa_label, a.title_reference, a.campaign_year].filter(Boolean).join(" · ")}
                  </Txt>
                  {blocked ? (
                    <Txt variant="small" tone="risk">
                      {fr.felling.blockers[a.blocker as string] ?? a.blocker}
                    </Txt>
                  ) : null}
                </Pressable>
              );
            })}
          </CardGrid>
        )}

        <Txt variant="label" tone="olive" style={s.step}>
          {t.stepGuide}
        </Txt>
        <Card testID="inventory-guide">
          {model ? (
            <>
              <Txt variant="small">{model.help}</Txt>
              <Txt variant="caption" tone="muted">
                {`${t.limits(model.max_rows, model.max_file_mb)} ${t.version}`}
              </Txt>
            </>
          ) : null}
          <View style={s.actions}>
            <Button
              compact
              variant="secondary"
              label={busy === "xlsx" ? t.templateBusy : t.templateXlsx}
              loading={busy === "xlsx"}
              icon={<FileSpreadsheet size={18} color={theme.c.olive} />}
              onPress={() => void template("xlsx")}
              testID="inventory-template-xlsx"
            />
            <Button
              compact
              variant="secondary"
              label={busy === "csv" ? t.templateBusy : t.templateCsv}
              loading={busy === "csv"}
              onPress={() => void template("csv")}
              testID="inventory-template-csv"
            />
            <Button
              compact
              variant="secondary"
              label={busy === "geojson" ? t.templateBusy : t.templateGeojson}
              loading={busy === "geojson"}
              onPress={() => void template("geojson")}
              testID="inventory-template-geojson"
            />
            {model ? (
              <Button
                compact
                variant="ghost"
                label={guideOpen ? t.guideHide : t.guideShow}
                onPress={() => setGuideOpen((v) => !v)}
                testID="inventory-guide-toggle"
              />
            ) : null}
          </View>
          {guideOpen && model
            ? model.columns.map((c) => (
                <View key={c.key} style={s.column} testID={`inventory-column-${c.key}`}>
                  <View style={s.rowBetween}>
                    <Txt variant="body" bold style={s.flex1}>
                      {c.key}
                    </Txt>
                    <Pill label={c.required ? t.required : t.optional} tone={c.required ? "info" : "neutral"} />
                  </View>
                  <Txt variant="small">{c.help}</Txt>
                  <Txt variant="caption" tone="muted">
                    {[`${t.format} : ${c.kind}`, `${t.example} : ${c.example}`, c.values.length ? `${t.values} : ${c.values.join(", ")}` : null]
                      .filter(Boolean)
                      .join(" · ")}
                  </Txt>
                  <Txt variant="caption" tone="olive">
                    {`${t.legal} : ${c.legal}`}
                  </Txt>
                </View>
              ))
            : null}
        </Card>

        <Txt variant="label" tone="olive" style={s.step}>
          {t.stepFile}
        </Txt>
        {!canUpload ? (
          <Card testID="inventory-web-only">
            <Txt variant="small">{t.webOnly}</Txt>
          </Card>
        ) : (
          <DropZone enabled={(!!selected || multi) && !blocker && busy == null} onFile={(dropped) => void take(dropped)}>
            {file ? (
              <Txt variant="body" bold testID="inventory-file">
                {file.name}
              </Txt>
            ) : (
              <Txt variant="small" tone="muted">
                {selected || multi ? t.drop : t.chooseAacFirst}
              </Txt>
            )}
            <Button
              label={file ? t.changeFile : t.pickFile}
              compact={desktop}
              variant={file ? "secondary" : "primary"}
              icon={<Upload size={18} color={file ? theme.c.olive : theme.c.onOlive} />}
              disabled={(!selected && !multi) || !!blocker || busy != null}
              loading={busy === "preview"}
              onPress={() => void choose()}
              testID="inventory-pick"
            />
            <Txt variant="caption" tone="muted">
              {t.dropFormats}
            </Txt>
          </DropZone>
        )}
        {busy === "preview" ? (
          <Txt variant="small" tone="muted">
            {t.checking}
          </Txt>
        ) : null}
        {error ? (
          <Txt variant="body" tone="risk" testID="inventory-error">
            {error}
          </Txt>
        ) : null}

        {preview ? (
          <View style={s.section} testID="inventory-preview">
            <Txt variant="small" tone="muted">
              {`${preview.file_name} · ${preview.aac?.label ?? `${preview.summary.aacs ?? preview.groups?.length ?? 0} AAC`}`}
            </Txt>
            <View style={s.stats}>
              <Stat compact value={String(preview.summary.rows)} label={t.summaryRows} />
              <Stat compact value={String(preview.summary.ok)} label={t.summaryOk} tone="ok" />
              <Stat compact value={String(preview.summary.warnings)} label={t.summaryWarnings} tone={preview.summary.warnings ? "warn" : undefined} />
              <Stat compact value={String(preview.summary.errors)} label={t.summaryErrors} tone={preview.summary.errors ? "risk" : undefined} testID="inventory-errors" />
              <Stat compact value={String(preview.summary.to_fell)} label={t.summaryToFell} />
              <Stat compact value={String(preview.summary.kept)} label={t.summaryKept} />
            </View>
            {preview.groups?.length ? (
              <View>
                {preview.groups.map((g) => (
                  <Txt key={g.aac?.id} variant="small" tone="muted" testID={`inventory-group-${g.aac?.id}`}>
                    {`${g.aac?.label} · ${t.groupLine(g.summary.rows, g.summary.errors)}`}
                  </Txt>
                ))}
              </View>
            ) : null}
            {preview.file_issues.length ? (
              <Card>
                <Txt variant="label" tone="olive">
                  {t.fileIssues}
                </Txt>
                {preview.file_issues.map((i) => (
                  <Txt key={`${i.code}-${i.detail}`} variant="small" tone="warn">
                    {i.detail ? `${i.label} : ${i.detail}` : i.label}
                  </Txt>
                ))}
              </Card>
            ) : null}
            {preview.blockers?.length ? (
              <Card testID="inventory-blockers">
                <Txt variant="label" tone="risk">
                  {t.blocked}
                </Txt>
                {preview.blockers.map((b) => (
                  <Txt key={b} variant="small" tone="risk">
                    {b}
                  </Txt>
                ))}
              </Card>
            ) : null}
            {toReview.length === 0 ? (
              preview.blockers?.length ? null : <Card>
                <Txt variant="body" tone="ok" bold testID="inventory-all-clear">
                  {t.allClear}
                </Txt>
              </Card>
            ) : (
              <>
                <Txt variant="label" tone="olive">
                  {`${t.rowsTitle} (${toReview.length})`}
                </Txt>
                {desktop ? (
                  <DataTable
                    testID="inventory-rows"
                    rows={toReview.slice(0, shown)}
                    rowKey={(r) => String(r.line)}
                    rowTestID={(r) => `inventory-row-${r.line}`}
                    columns={[
                      { key: "line", title: t.cols.line, width: 80, sortValue: (r) => r.line, render: (r) => <Txt variant="small" numeric>{String(r.line)}</Txt> },
                      { key: "tree", title: t.cols.tree, width: 130, render: (r) => <Txt variant="small" bold>{r.numero_arbre ? `n° ${r.numero_arbre}` : t.generated}</Txt> },
                      {
                        key: "species",
                        title: t.cols.species,
                        render: (r) => (
                          <>
                            <Txt variant="small">{r.essence ?? "—"}</Txt>
                            {r.scientific_name && r.scientific_name !== r.essence ? (
                              <Txt variant="caption" tone="muted">
                                {r.scientific_name}
                              </Txt>
                            ) : null}
                          </>
                        ),
                      },
                      { key: "diameter", title: t.cols.diameter, width: 110, sortValue: (r) => r.diametre_cm, render: (r) => <Txt variant="small" numeric>{r.diametre_cm != null ? `${dec(r.diametre_cm)} cm` : "—"}</Txt> },
                      {
                        key: "problem",
                        title: t.cols.problem,
                        flex: 2.4,
                        render: (r) => (
                          <>
                            {r.issues.map((i) => (
                              <Txt key={`${i.code}-${i.column}`} variant="small" tone={i.level === "error" ? "risk" : "warn"}>
                                {i.code === "below_dme" && r.dme_cm != null ? `${issueLabel(i)} : ${dec(r.dme_cm, 0)} cm` : issueLabel(i)}
                              </Txt>
                            ))}
                          </>
                        ),
                      },
                    ]}
                  />
                ) : (
                  toReview.slice(0, shown).map((r) => (
                  <Card key={r.line} testID={`inventory-row-${r.line}`}>
                    <View style={s.rowBetween}>
                      <Txt variant="body" bold style={s.flex1}>
                        {`${t.line(r.line)} · ${r.numero_arbre ? t.number(r.numero_arbre) : t.generated}`}
                      </Txt>
                      <Pill label={r.level === "error" ? t.levelError : t.levelWarning} tone={LEVEL_TONE[r.level]} />
                    </View>
                    <Txt variant="small" tone="muted">
                      {[
                        r.scientific_name ?? r.essence,
                        r.diametre_cm != null ? `${t.diameter} ${dec(r.diametre_cm)} cm` : null,
                        r.dme_cm != null ? `DME ${dec(r.dme_cm, 0)} cm` : null,
                        r.destination ? t.destination[r.destination] : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </Txt>
                    <View style={s.pills}>
                      {r.issues.map((i) => (
                        <Pill key={`${i.code}-${i.column}`} label={issueLabel(i)} tone={i.level === "error" ? "risk" : "warn"} />
                      ))}
                    </View>
                  </Card>
                ))
                )}
                {toReview.length > shown ? (
                  <Button
                    variant="ghost"
                    label={t.showMore(Math.min(PAGE, toReview.length - shown))}
                    onPress={() => setShown((n) => n + PAGE)}
                  />
                ) : null}
              </>
            )}

            {preview.can_confirm || preview.summary.errors ? (
              <Txt variant="label" tone="olive" style={s.step}>
                {t.stepConfirm}
              </Txt>
            ) : null}
            {preview.can_confirm ? (
              <>
                {preview.summary.warnings ? (
                  <Txt variant="small" tone="muted">
                    {t.warningsNote}
                  </Txt>
                ) : null}
                <Button
                  style={desktop ? s.start : undefined}
                  label={t.confirm(preview.summary.rows)}
                  loading={busy === "import"}
                  disabled={busy != null}
                  onPress={() => void confirm()}
                  testID="inventory-confirm"
                />
              </>
            ) : (
              <>
                {preview.summary.errors ? (
                <Txt variant="body" tone="risk" testID="inventory-blocked">
                  {t.errorsBlock(preview.summary.errors)}
                </Txt>
                ) : null}
                {preview.summary.errors ? (
                <Button
                  compact
                  style={s.start}
                  variant="secondary"
                  label={busy === "report" ? t.templateBusy : t.downloadErrors}
                  loading={busy === "report"}
                  disabled={busy != null}
                  onPress={() => void errorReport()}
                  testID="inventory-error-report"
                />
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {done?.import || done?.imports?.length ? (
          <Card testID="inventory-done">
            <Txt variant="heading" tone="ok">
              {t.confirmed(done.imports ? done.imports.reduce((n, i) => n + i.stems_created, 0) : done.import!.stems_created)}
            </Txt>
            <Txt variant="small" tone="muted">
              {t.confirmedHint}
            </Txt>
            <View style={s.actions}>
              {onSeeTrees ? <Button compact label={t.seeTrees} onPress={onSeeTrees} testID="inventory-see-trees" /> : null}
              <Button compact variant="secondary" label={t.another} onPress={reset} testID="inventory-another" />
            </View>
          </Card>
        ) : null}

        <Txt variant="label" tone="olive" style={s.step}>
          {t.history}
        </Txt>
        {history.length === 0 ? (
          <EmptyState message={t.historyEmpty} />
        ) : (
          <CardGrid minColumnWidth={300}>
          {history.map((h) => (
            <Card key={h.id} testID={`inventory-import-${h.id}`}>
              <View style={s.rowBetween}>
                <Txt variant="body" bold style={s.flex1}>
                  {h.file_name}
                </Txt>
              </View>
              <Txt variant="small">{`${h.aac_label ?? "—"} · ${t.importLine(h.stems_created, h.kept_count)}`}</Txt>
              <Txt variant="caption" tone="muted">
                {t.by(h.imported_by_name ?? h.imported_by_email ?? "—", frDate(h.created_at))}
              </Txt>
            </Card>
          ))}
          </CardGrid>
        )}
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  container: { flex: 1, backgroundColor: th.c.bg },
  body: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl, width: "100%", maxWidth: 1180, alignSelf: "center" },
  step: { marginTop: th.space.md },
  section: { gap: th.space.md },
  flex1: { flex: 1 },
  start: { alignSelf: "flex-start" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: th.space.sm },
  drop: {
    alignItems: "center",
    gap: th.space.sm,
    padding: th.space.xl,
    borderRadius: th.radius.lg,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  dropOver: { borderColor: th.c.olive, backgroundColor: th.c.surface2 },
  option: {
    backgroundColor: th.c.surface,
    borderRadius: th.radius.lg,
    borderWidth: 1,
    borderColor: th.c.line,
    padding: th.space.lg,
    gap: th.space.xs,
  },
  optionOn: { borderColor: th.c.olive, borderWidth: 2, backgroundColor: th.c.surface2 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  column: { borderTopWidth: 1, borderTopColor: th.c.line, paddingTop: th.space.sm, gap: 2 },
  stats: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  pills: { flexDirection: "row", flexWrap: "wrap", gap: th.space.xs },
}));
