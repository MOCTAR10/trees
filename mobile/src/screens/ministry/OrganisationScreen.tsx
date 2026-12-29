import { Check, ChevronLeft, ChevronRight, CircleAlert, Clock, Factory, FileBadge, LucideIcon, MapPin, Pencil, UserPlus } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, ScrollView, useWindowDimensions, View } from "react-native";

import {
  getOrganisationSheet,
  InboxItem,
  InboxQueueKey,
  getProvinces,
  OrganisationSheetFull,
  ProvinceSummary,
} from "../../api/client";
import MillRegister from "../../components/MillRegister";
import { useDesktop, useDesktopBleed, useDialog } from "../../design/layout";
import { makeStyles, useTheme } from "../../design/ThemeProvider";
import { EmptyState, KeyValue, Pill, ScreenHeader, Txt } from "../../design/ui";
import { frDate } from "../../design/format";
import { fr } from "../../i18n/fr";
import { CONTENT_MAX_WIDTH } from "../../web/DesktopFrame";
import AccountSheet from "./AccountSheet";
import CreateAccount from "./CreateAccount";
import OrganisationForm from "./OrganisationForm";
import OrgSeal from "./OrgSeal";
import Panel from "./Panel";
import { ProvincePicker, RegisterTitle, titleTone } from "./TitleForms";
import StickyBand, { THIN_SCROLL, useBandFold, usePinnedColumn } from "./StickyBand";

const t = fr.ministry;

interface Props {
  id: number;
  onBack: () => void;
  onOpenTitle?: (id: number) => void;
  onOpenItem?: (type: InboxQueueKey, id: number, queue: InboxItem[]) => void;
}

/** What one can do from the title bar of a panel. */
export function PanelAction({ label, Icon, onPress, testID, onForest }: { label: string; Icon: LucideIcon; onPress: () => void; testID: string; onForest?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={6}
      style={(state) => [
        s.panelAction,
        onForest && s.panelActionForest,
        (state as { hovered?: boolean }).hovered && (onForest ? s.onBandHover : s.hover),
      ]}
    >
      <Icon size={16} color={onForest ? theme.c.goldBright : theme.c.olive} strokeWidth={1.8} />
      <Txt variant="small" bold tone={onForest ? "onForest" : "olive"}>
        {label}
      </Txt>
    </Pressable>
  );
}

type Warning = OrganisationSheetFull["warnings"][number];

function WarningRow({ warning: w, first }: { warning: Warning; first: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  const waiting = w.status === "soumis";
  const Icon = waiting ? Clock : CircleAlert;
  const tax = w.kind === "tax";
  return (
    <View style={[s.row, !first && s.rule]}>
      <View style={[s.warnIcon, { backgroundColor: waiting ? theme.c.goldSoft : theme.c.riskSoft }]}>
        <Icon size={16} color={waiting ? theme.c.goldInk : theme.c.risk} strokeWidth={2} />
      </View>
      <View style={s.flex}>
        <Txt variant="small" bold>
          {tax ? [w.label ?? w.tax_type, w.period_year].filter(Boolean).join(" ") : (w.label ?? w.doc_type)}
        </Txt>
        <Txt variant="caption" style={{ color: waiting ? theme.c.goldInk : theme.c.risk }}>
          {tax ? (w.status === "en_retard" ? t.orgs.taxLate : t.orgs.taxDue) : (t.orgs.piece[w.status ?? "manquant"] ?? w.status)}
        </Txt>
      </View>
    </View>
  );
}

/** One organisation for the Ministry: titles (with province), compliance, accounts. */
export default function OrganisationScreen({ id, onBack, onOpenTitle, onOpenItem }: Props) {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const { width, height } = useWindowDimensions();
  const { folded, onScroll } = useBandFold();
  const pinned = usePinnedColumn();
  const millDialog = useDialog(1000, "lg");
  useDesktopBleed();
  const [data, setData] = useState<OrganisationSheetFull | null>(null);
  const [provinces, setProvinces] = useState<ProvinceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [sheet, setSheet] = useState<"title" | "account" | "mill" | "identity" | null>(null);
  const [accountId, setAccountId] = useState<number | null>(null);
  const [provinceFor, setProvinceFor] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      const [d, p] = await Promise.all([getOrganisationSheet(id), getProvinces().catch(() => [])]);
      setData(d);
      setProvinces(p);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  const entry = data?.entry;
  const eyebrow = entry ? [t.orgTypeOne[entry.org_type], entry.profile_label].filter(Boolean).join(" · ") : t.orgsTitle;
  const name = entry?.name ?? t.orgsTitle;
  const placed = [...new Set((data?.titles ?? []).map((ti) => ti.province_name).filter(Boolean))];
  const contact = entry
    ? [placed.join(", "), entry.tax_id ? t.orgs.taxId(entry.tax_id) : null].filter(Boolean).join(" · ")
    : "";
  const figures = data
    ? [
        { label: t.sheetTitles, value: String(data.titles.length) },
        { label: t.orgs.grantedArea, value: data.entry.surface_ha ? t.surface(data.entry.surface_ha) : "—" },
        { label: t.sheetAccounts, value: String(data.accounts.length) },
      ]
    : [];

  const header = desktop ? (
    <StickyBand folded={folded}>
      <Pressable
        testID="organisation-back"
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel={fr.history.back}
        style={(state) => [s.back, (state as { hovered?: boolean }).hovered && s.onBandHover]}
      >
        <ChevronLeft size={20} color={theme.c.onForest} />
      </Pressable>
      {entry && !folded ? <OrgSeal name={entry.name} large /> : null}
      <View style={s.flex}>
        <Txt variant="label" style={[s.gold, folded && s.hidden]}>
          {eyebrow}
        </Txt>
        <Txt variant={folded ? "heading" : "title"} tone="onForest" accessibilityRole="header" numberOfLines={1}>
          {name}
        </Txt>
        {contact ? (
          <Txt variant={folded ? "caption" : "small"} style={s.soft} numberOfLines={1}>
            {contact}
          </Txt>
        ) : null}
      </View>
      {figures.length ? (
        <View style={s.cells}>
          {figures.map((f, i) => (
            <View key={f.label} style={[s.cell, i > 0 && s.cellRule, folded && s.cellFolded]}>
              <Txt variant="caption" style={s.soft}>
                {f.label}
              </Txt>
              <Txt variant={folded ? "body" : "heading"} numeric tone="onForest" numberOfLines={1}>
                {f.value}
              </Txt>
            </View>
          ))}
        </View>
      ) : null}
    </StickyBand>
  ) : (
    <ScreenHeader eyebrow={eyebrow} title={name} onBack={onBack} backLabel={fr.history.back} />
  );

  if (!data) {
    return (
      <View style={s.screen}>
        {header}
        {loading ? (
          <ActivityIndicator style={s.loader} color={theme.c.olive} />
        ) : error ? (
          <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
        ) : null}
      </View>
    );
  }

  const company = data.entry.org_type === "entreprise";
  const transforms = !data.entry.activities || data.entry.activities.includes("transformation");
  const managed = data.accounts.some((a) => a.role === "company" && a.is_active);
  const opened = data.accounts.find((a) => a.id === accountId);
  const empty = (text: string) => (
    <View style={s.empty}>
      <Txt variant="small" tone="muted">
        {text}
      </Txt>
    </View>
  );

  const titles = (
    <Panel
      official
      padded={false}
      title={t.sheetTitles}
      action={<PanelAction onForest testID="org-register-title" label={t.registerTitle} Icon={FileBadge} onPress={() => setSheet("title")} />}
    >
      {data.titles.length === 0 ? empty(t.noTitles) : null}
      {data.titles.map((ti, i) => (
        <View key={ti.id} style={[s.title, i > 0 && s.rule]} testID={`org-title-${ti.id}`}>
          <Pressable
            testID={`org-title-open-${ti.id}`}
            disabled={!onOpenTitle}
            onPress={() => onOpenTitle?.(ti.id)}
            accessibilityRole="button"
            accessibilityLabel={`${t.titles.open} : ${ti.title_type} ${ti.reference ?? ti.id}`}
            style={s.titleHead}
          >
            <Txt variant="small" bold tone={onOpenTitle ? "olive" : "ink"} style={s.flex}>
              {`${ti.title_type} · ${ti.reference ?? `n° ${ti.id}`}`}
            </Txt>
            <Pill tone={titleTone(ti.status)} label={fr.titles.status[ti.status] ?? ti.status} />
            {onOpenTitle ? <ChevronRight size={16} color={theme.c.muted} /> : null}
          </Pressable>
          {ti.surface_ha ? (
            <Txt variant="caption" tone="muted">
              {[t.surface(ti.surface_ha), t.zones[ti.zone] ? `${t.titleZone.toLowerCase()} ${t.zones[ti.zone].toLowerCase()}` : null].filter(Boolean).join(" · ")}
            </Txt>
          ) : null}
          {(ti.findings ?? []).map((finding) => (
            <Txt key={finding} variant="caption" tone="warn" testID={`org-title-finding-${ti.id}`}>
              {finding}
            </Txt>
          ))}
          <Pressable
            testID={`org-title-province-${ti.id}`}
            onPress={() => setProvinceFor(ti.id)}
            accessibilityRole="button"
            accessibilityLabel={t.chooseProvince}
            hitSlop={8}
            style={s.province}
          >
            <MapPin size={14} color={theme.c.olive} />
            {ti.province_name ? (
              <Txt variant="caption" tone="muted" style={s.shrink}>
                {`${ti.province_name} (${ti.province_source === "manuel" ? t.provinceManual : t.provinceGeom})`}
              </Txt>
            ) : null}
            <Txt variant="caption" bold tone="olive">
              {ti.province_name ? t.orgs.changeProvince : t.chooseProvince}
            </Txt>
          </Pressable>
        </View>
      ))}
    </Panel>
  );

  const pending = (
    <Panel official padded={false} title={t.orgs.pending} testID="org-pending">
      {data.pending.length === 0 ? empty(t.orgs.noPending) : null}
      {data.pending.map((item, i) => (
        <Pressable
          key={`${item.type}-${item.id}`}
          testID={`org-pending-${item.type}-${item.id}`}
          disabled={!onOpenItem}
          onPress={() => onOpenItem?.(item.type, item.id, data.pending)}
          accessibilityRole="button"
          style={(state) => [s.row, i > 0 && s.rule, (state as { hovered?: boolean }).hovered && s.hover]}
        >
          <View style={s.flex}>
            <Txt variant="small" bold>
              {item.label}
            </Txt>
            <Txt variant="caption" tone="muted">
              {[item.reference, item.created_at ? t.orgs.received(frDate(item.created_at)) : null].filter(Boolean).join(" · ")}
            </Txt>
          </View>
          <ChevronRight size={16} color={theme.c.muted} />
        </Pressable>
      ))}
    </Panel>
  );

  const e = data.entry;
  const identity = (
    <Panel
      padded={false}
      title={t.orgs.identity}
      testID="org-identity"
      action={<PanelAction testID="org-edit" label={t.orgs.editIdentity} Icon={Pencil} onPress={() => setSheet("identity")} />}
    >
      <View style={s.identity}>
        {(
          [
            [t.orgForm.legalForm, e.legal_form],
            ...(e.org_type === "entreprise" ? [[t.orgForm.national, e.is_national == null ? null : e.is_national ? t.orgForm.yes : t.orgForm.no]] : []),
            [t.orgForm.taxId, e.tax_id],
            [t.orgForm.registration, e.registration_no],
            [t.orgForm.email, e.email],
            [t.orgForm.phone, e.phone],
            [t.orgForm.address, e.address],
          ] as [string, string | null | undefined][]
        ).map(([label, value]) => (
          <KeyValue key={label} label={label} value={value || t.orgs.notGiven} />
        ))}
      </View>
    </Panel>
  );

  const toSettle = data.warnings.filter((w) => w.status !== "soumis").length;
  const compliance = (
    <Panel
      official={desktop}
      padded={false}
      title={t.sheetCompliance}
      testID="org-compliance"
      action={toSettle ? <View><Pill tone="risk" label={t.orgs.toSettle(toSettle)} /></View> : undefined}
    >
      {data.warnings.length === 0 ? (
        <View style={s.row}>
          <View style={[s.warnIcon, { backgroundColor: theme.c.okSoft }]}>
            <Check size={16} color={theme.c.ok} strokeWidth={2.5} />
          </View>
          <Txt variant="small" bold style={s.flex}>
            {t.orgs.upToDate}
          </Txt>
        </View>
      ) : null}
      {data.warnings.map((w, i) => (
        <WarningRow key={i} warning={w} first={i === 0} />
      ))}
    </Panel>
  );

  const accounts = (
    <Panel
      padded={false}
      title={t.sheetAccounts}
      action={<PanelAction testID="org-create-account" label={t.createAccount} Icon={UserPlus} onPress={() => setSheet("account")} />}
    >
      {data.accounts.length === 0 ? empty(t.noAccounts) : null}
      {managed ? null : (
        <View style={s.row} testID="org-no-manager">
          <View style={[s.warnIcon, { backgroundColor: theme.c.riskSoft }]}>
            <CircleAlert size={16} color={theme.c.risk} strokeWidth={2} />
          </View>
          <Txt variant="small" style={s.flex}>
            {t.orgs.noManager}
          </Txt>
        </View>
      )}
      {data.accounts.map((a, i) => (
        <Pressable
          key={a.id}
          testID={`org-account-${a.id}`}
          onPress={() => setAccountId(a.id)}
          accessibilityRole="button"
          style={(state) => [s.row, (i > 0 || !managed) && s.rule, (state as { hovered?: boolean }).hovered && s.hover]}
        >
          <View style={s.flex}>
            <Txt variant="small" bold>
              {[a.first_name, a.last_name].filter(Boolean).join(" ") || a.display_name}
            </Txt>
            <Txt variant="caption" tone="muted">
              {[a.email, a.matricule].filter(Boolean).join(" · ")}
            </Txt>
          </View>
          <Pill tone={a.is_active ? "neutral" : "risk"} label={a.is_active ? (t.accountRoles[a.role] ?? fr.roles[a.role] ?? a.role) : t.orgs.disabled} />
          <ChevronRight size={16} color={theme.c.muted} />
        </Pressable>
      ))}
    </Panel>
  );

  const certifications = data.certifications.length ? (
    <Panel padded={false} title={t.sheetCerts}>
      {data.certifications.map((c, i) => (
        <View key={c.id} style={[s.row, i > 0 && s.rule]}>
          <View style={s.flex}>
            <Txt variant="small" bold>
              {c.scheme}
            </Txt>
            <Txt variant="caption" tone="muted">
              {[fr.cert.type[c.cert_type] ?? c.cert_type, c.valid_to ? t.orgs.validTo(frDate(c.valid_to)) : null].filter(Boolean).join(" · ")}
            </Txt>
          </View>
          <Pill tone={c.status === "actif" ? "ok" : ["rejete", "expire", "suspendu", "retire"].includes(c.status) ? "risk" : "warn"} label={fr.cert.status[c.status] ?? c.status} />
        </View>
      ))}
    </Panel>
  ) : null;

  const imports = company ? (
    <Panel padded={false} title={fr.inventory.ministryTitle} testID="org-inventory-imports">
      {data.inventoryImports.length === 0 ? empty(fr.inventory.ministryEmpty) : null}
      {data.inventoryImports.map((i, n) => (
        <View key={i.id} style={[s.row, n > 0 && s.rule]} testID={`org-inventory-import-${i.id}`}>
          <View style={[s.flex, s.text]}>
            <Txt variant="small" bold>
              {`${i.file_name} · ${frDate(i.created_at)}`}
            </Txt>
            <Txt variant="caption">{fr.inventory.ministryLine(i.aac_label ?? "—", i.stems_created, i.kept_count)}</Txt>
            <Txt variant="caption" tone="muted">
              {[i.imported_by_name ?? i.imported_by_email, i.model_version].filter(Boolean).join(" · ")}
            </Txt>
          </View>
        </View>
      ))}
    </Panel>
  ) : null;

  const mill = company && transforms ? (
    <Pressable
      testID="org-mill-register"
      onPress={() => setSheet("mill")}
      accessibilityRole="button"
      style={(state) => [s.link, (state as { hovered?: boolean }).hovered && s.linkHover, state.pressed && s.pressed]}
    >
      <View style={s.disc}>
        <Factory size={20} color={theme.c.olive} strokeWidth={1.7} />
      </View>
      <View style={s.flex}>
        <Txt bold>{t.millRegister}</Txt>
        <Txt variant="caption" tone="muted">
          {t.orgs.millHint}
        </Txt>
      </View>
      <ChevronRight size={18} color={theme.c.muted} />
    </Pressable>
  ) : null;

  const dialogs = (
    <>
      <Modal visible={sheet === "mill"} transparent={desktop} animationType={millDialog.animation} onRequestClose={() => setSheet(null)}>
        <View style={desktop ? [s.backdrop, millDialog.backdrop] : s.full}>
          <View style={desktop ? [s.millDialog, millDialog.sheet, { height: Math.round(height * 0.88) }] : s.full} testID="org-mill-sheet">
            <ScreenHeader eyebrow={name} title={t.millRegister} onBack={() => setSheet(null)} />
            <MillRegister mode="admin" orgId={id} />
          </View>
        </View>
      </Modal>
      <RegisterTitle
        visible={sheet === "title"}
        holder={data.entry}
        provinces={provinces}
        onClose={() => setSheet(null)}
        onDone={() => void load()}
      />
      <OrganisationForm visible={sheet === "identity"} org={data.entry} onClose={() => setSheet(null)} onDone={() => void load()} />
      {opened ? (
        <AccountSheet
          user={{ ...opened, company_id: null, organization_id: id, organization_name: data.entry.name }}
          self={false}
          orgs={[]}
          onClose={() => setAccountId(null)}
          onChanged={() => void load()}
        />
      ) : null}
      <CreateAccount visible={sheet === "account"} orgId={id} onClose={() => setSheet(null)} onDone={() => void load()} />
      <ProvincePicker
        titleId={provinceFor}
        provinces={provinces}
        onClose={() => setProvinceFor(null)}
        onDone={() => void load()}
      />
    </>
  );

  if (desktop) {
    return (
      <View style={s.screen} testID="organisation-screen">
        <ScrollView style={[s.flex, THIN_SCROLL]} onScroll={onScroll} scrollEventThrottle={16}>
          {header}
          <View style={s.desk}>
            <View style={[s.flex, s.column]}>
              {pending}
              {titles}
              {imports}
              {mill}
            </View>
            <View style={[s.side, width >= 1240 && s.sideWide, s.column, pinned.style]} onLayout={pinned.onLayout} testID="organisation-side">
              {compliance}
              {accounts}
              {identity}
              {certifications}
            </View>
          </View>
        </ScrollView>
        {dialogs}
      </View>
    );
  }

  return (
    <View style={s.screen} testID="organisation-screen">
      {header}
      <ScrollView contentContainerStyle={s.content}>
        <View style={s.kpis}>
          {figures.map((f) => (
            <Kpi key={f.label} value={f.value} label={f.label} />
          ))}
        </View>
        {pending}
        {compliance}
        {titles}
        {accounts}
        {identity}
        {certifications}
        {imports}
        {mill}
      </ScrollView>
      {dialogs}
    </View>
  );
}

function Kpi({ value, label }: { value: string; label: string }) {
  const s = useStyles();
  return (
    <View style={s.kpi}>
      <Txt variant="heading" numeric>
        {value}
      </Txt>
      <Txt variant="caption" tone="muted" style={s.centered}>
        {label}
      </Txt>
    </View>
  );
}

const ON_BAND_LINE = "rgba(255,255,255,0.18)";

const useStyles = makeStyles((th) => ({
  full: { flex: 1, backgroundColor: th.c.bg },
  screen: { flex: 1, backgroundColor: th.c.page },
  loader: { flex: 1 },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  flex: { flex: 1, minWidth: 0 },
  kpis: { flexDirection: "row", gap: th.space.sm },
  kpi: {
    flex: 1,
    alignItems: "center",
    backgroundColor: th.c.surface,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    paddingVertical: th.space.sm,
  },
  centered: { textAlign: "center" },
  text: { gap: 3 },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.md, minHeight: 56, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  identity: { paddingHorizontal: th.space.lg, paddingVertical: th.space.sm },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  empty: { padding: th.space.lg },
  gold: { color: th.c.goldBright },
  soft: { color: th.c.onForestMuted },
  hidden: { display: "none" },
  hover: { backgroundColor: th.c.oliveSoft },
  onBandHover: { backgroundColor: "rgba(255,255,255,0.12)" },
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: ON_BAND_LINE,
    alignItems: "center",
    justifyContent: "center",
  },
  cells: { flexDirection: "row", borderWidth: 1, borderColor: ON_BAND_LINE, borderRadius: th.radius.md },
  cell: { gap: 2, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  cellFolded: { flexDirection: "row", alignItems: "baseline", gap: th.space.sm, paddingVertical: 6 },
  cellRule: { borderLeftWidth: 1, borderLeftColor: ON_BAND_LINE },
  desk: {
    width: "100%",
    maxWidth: CONTENT_MAX_WIDTH + 2 * th.space.xl,
    alignSelf: "center",
    flexDirection: "row",
    alignItems: "flex-start",
    gap: th.space.xl,
    padding: th.space.xl,
    paddingBottom: 56,
  },
  column: { gap: th.space.lg },
  side: { width: 340 },
  sideWide: { width: 400 },
  panelAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 36,
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.pill,
    borderWidth: 1,
    borderColor: th.c.line,
  },
  panelActionForest: { borderColor: ON_BAND_LINE },
  title: { gap: 3, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  titleHead: { flexDirection: "row", alignItems: "center", gap: th.space.md },
  shrink: { flexShrink: 1 },
  province: { flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 6 },
  warnIcon: { width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  link: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    padding: th.space.lg,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  linkHover: { borderColor: th.c.gold, backgroundColor: th.c.surface2 },
  pressed: { opacity: 0.7 },
  disc: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: th.c.oliveSoft },
  millDialog: { backgroundColor: th.c.bg, overflow: "hidden" },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.5)" },
}));
