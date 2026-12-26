import {
  ArrowDown,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  Factory,
  FileText,
  Info,
  Layers,
  LucideIcon,
  Search,
  Ship,
  TreePine,
  Users,
} from "lucide-react-native";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Platform, Pressable, RefreshControl, ScrollView, TextInput, TextStyle, View } from "react-native";

import { CompassDocument, CompassLink, CompassNeed, DocumentCompass, getDocumentCompass } from "../api/client";
import CompassHero from "../components/CompassHero";
import CompassTabs, { CompassView } from "../components/CompassTabs";
import CompassTitles from "../components/CompassTitles";
import { useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Bullet, Card, EmptyState, Pill, PillTone, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import AuthoritiesScreen from "./ministry/AuthoritiesScreen";

const t = fr.compass;
const KIND_TONE: Record<CompassNeed["kind"], PillTone> = { requis: "ok", cas: "gold", fournisseur: "info", a_confirmer: "warn" };
const KINDS: CompassNeed["kind"][] = ["requis", "cas", "fournisseur", "a_confirmer"];
const ACTOR_ICON: Record<string, LucideIcon> = {
  exploitant_forestier: TreePine,
  integre: Layers,
  transformateur: Factory,
  negoce_export: Ship,
  foret_communautaire: Users,
};
/** The browser draws its own box inside the field; the border of the field shows the focus instead. */
const NO_RING = (Platform.OS === "web" ? { outlineStyle: "none" } : null) as TextStyle | null;
const SCOPES = ["company", "title", "ufa", "aac", "product", "social"];

const Cards = createContext<Record<string, CompassDocument>>({});

const fold = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

const applies = (link: CompassLink, titleType: string | null) =>
  !link.title_types || titleType == null || link.title_types.includes(titleType);

function Step({ label, children, last }: { label: string; children: React.ReactNode; last?: boolean }) {
  const s = useStyles();
  const theme = useTheme();
  const desktop = useDesktop();
  const Arrow = desktop ? ArrowRight : ArrowDown;
  return (
    <View style={desktop && s.stepDesktop}>
      <View style={[s.step, desktop && s.flex]}>
        <Txt variant="label" tone="gold">
          {label}
        </Txt>
        {children}
      </View>
      {last ? null : <Arrow size={16} color={theme.c.gold} style={s.arrow} />}
    </View>
  );
}

function Links({ links, empty }: { links: CompassLink[]; empty: string }) {
  if (!links.length) return <Txt variant="small">{empty}</Txt>;
  return (
    <>
      {links.map((l) => (
        <View key={l.code}>
          <Txt variant="small">{l.label}</Txt>
          <Txt variant="caption" tone="muted">
            {[l.legal_ref, l.title_types?.join(", "), l.optional ? t.optional : null].filter(Boolean).join(" · ")}
          </Txt>
        </View>
      ))}
    </>
  );
}

/** Life of one document: what it rests on, who issues it, who files and verifies it, which documents require it next. */
function Circuit({ doc, titleType, supplier }: { doc: CompassDocument; titleType: string | null; supplier?: boolean }) {
  const s = useStyles();
  const cards = useContext(Cards);
  const desktop = useDesktop();
  const next = doc.required_by.filter((l) => applies(l, titleType));
  return (
    <View style={[s.circuit, desktop && s.circuitDesktop]} testID={`compass-circuit-${doc.code}`}>
      <Step label={t.restsOn}>
        <Links links={doc.requires.filter((l) => applies(l, titleType))} empty={t.restsOnNothing} />
      </Step>
      <Step label={t.issuedBy}>
        <Txt variant="small">{doc.authority ?? t.issuedByHolder}</Txt>
      </Step>
      <Step label={t.filedBy}>
        <Txt variant="small">{supplier ? t.filedBySupplier : t.filedByHolder}</Txt>
      </Step>
      <Step label={t.verifiedBy}>
        <Txt variant="small">{t.verifiedByMinistry}</Txt>
      </Step>
      <Step label={t.next} last>
        <Txt variant="small">{next.length ? t.nextLead : t.nextNothing}</Txt>
        {next.map((l) => (
          <View key={l.code}>
            <Bullet>{l.label}</Bullet>
            <Txt variant="caption" tone="muted">
              {[cards[l.code]?.authority ? t.nextFrom(cards[l.code].authority as string) : null, l.legal_ref, l.title_types?.join(", "), l.optional ? t.optional : null]
                .filter(Boolean)
                .join(" · ")}
            </Txt>
          </View>
        ))}
      </Step>
    </View>
  );
}

/** Mandatory is the rule, so it stays quiet; only the exceptions are coloured. */
function Kind({ kind }: { kind: CompassNeed["kind"] }) {
  return kind === "requis" ? (
    <Txt variant="small" tone="muted">
      {t.kinds[kind]}
    </Txt>
  ) : (
    <Pill tone={KIND_TONE[kind]} label={t.kinds[kind]} />
  );
}

function DocumentRow({
  doc,
  need,
  titleType = null,
  users,
}: {
  doc: CompassDocument;
  need?: CompassNeed;
  titleType?: string | null;
  users?: string;
}) {
  const s = useStyles();
  const theme = useTheme();
  const desktop = useDesktop();
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={s.doc}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        testID={`compass-doc-${doc.code}`}
        style={(state) => [s.docHead, (open || (state as { hovered?: boolean }).hovered) && s.docHeadOn]}
      >
        <FileText size={18} color={need?.kind === "requis" || !need ? theme.c.olive : theme.c.muted} style={s.docIcon} />
        <View style={s.flex}>
          <Txt variant="body" bold>
            {doc.label}
          </Txt>
          <Txt variant="caption" tone="muted">
            {[doc.legal_ref, open && doc.validity_months ? fr.authorities.validity(doc.validity_months) : null, open && need?.in_checklist ? t.inChecklist : null]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
          {need?.note ? (
            <View style={s.note}>
              <Info size={14} color={need.kind === "a_confirmer" ? theme.c.warn : theme.c.goldInk} style={s.noteIcon} />
              <Txt variant="small" style={s.flex}>
                {need.note}
              </Txt>
            </View>
          ) : null}
          {need && !desktop ? <Kind kind={need.kind} /> : null}
          {users ? (
            <Txt variant="caption" tone="muted">
              {t.neededBy(users)}
            </Txt>
          ) : null}
        </View>
        {need && desktop ? <Kind kind={need.kind} /> : null}
        <Chevron size={18} color={theme.c.muted} />
      </Pressable>
      {open ? <Circuit doc={doc} titleType={titleType} supplier={need?.kind === "fournisseur"} /> : null}
    </View>
  );
}

/** One numbered part of the page: the eye goes from 1 to 3. */
function SectionHead({ number, title, children }: { number: number; title: string; children?: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.sectionHead}>
      <View style={s.sectionNumber}>
        <Txt variant="body" numeric style={s.numberText}>
          {String(number)}
        </Txt>
      </View>
      <Txt variant="title" style={s.flex} accessibilityRole="header">
        {title}
      </Txt>
      {children}
    </View>
  );
}

/** How many documents carry each label; what the labels mean opens on demand. */
function Legend({ needs }: { needs: CompassNeed[] }) {
  const s = useStyles();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const kinds = KINDS.filter((k) => needs.some((n) => n.kind === k));
  if (!kinds.length) return null;
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={s.legend} testID="compass-legend">
      <Pressable
        testID="compass-legend-toggle"
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={s.legendHead}
      >
        {kinds.map((kind) => (
          <Pill key={kind} tone={KIND_TONE[kind]} label={`${needs.filter((n) => n.kind === kind).length} ${t.kinds[kind]}`} />
        ))}
        <View style={s.legendAsk}>
          <Txt variant="small" bold tone="olive">
            {t.legendTitle}
          </Txt>
          <Chevron size={16} color={theme.c.olive} />
        </View>
      </Pressable>
      {open
        ? kinds.map((kind) => (
            <Txt key={kind} variant="small">
              <Txt variant="small" bold>
                {`${t.kinds[kind]} : `}
              </Txt>
              {t.legend[kind]}
            </Txt>
          ))
        : null}
    </View>
  );
}

/** One step of the path, folded to its title until it is needed. */
function Stage({
  stage,
  number,
  last,
  open,
  onToggle,
  titleType,
}: {
  stage: DocumentCompass["actors"][number]["circuits"][number]["stages"][number];
  number: number;
  last: boolean;
  open: boolean;
  onToggle: () => void;
  titleType: string | null;
}) {
  const s = useStyles();
  const theme = useTheme();
  const desktop = useDesktop();
  const cards = useContext(Cards);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={s.stage} testID={`compass-stage-${stage.key}`}>
      <View style={s.rail}>
        <View style={[s.number, open && s.numberOn]}>
          <Txt variant="small" numeric style={open ? s.numberText : s.numberIdle}>
            {String(number)}
          </Txt>
        </View>
        {last ? null : <View style={s.railLine} />}
      </View>
      <View style={[s.stageCard, open && s.stageCardOpen]}>
        <Pressable
          testID={`compass-stage-toggle-${stage.key}`}
          onPress={onToggle}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          style={(state) => [s.stageHead, (state as { hovered?: boolean }).hovered && s.docHeadOn]}
        >
          <Txt variant="heading" style={s.flex}>
            {stage.title}
          </Txt>
          {stage.documents.length ? (
            <Txt variant="small" tone="muted">
              {t.count(stage.documents.length)}
            </Txt>
          ) : null}
          <Chevron size={20} color={theme.c.olive} />
        </Pressable>
        {open
          ? stage.documents.map((need) =>
              cards[need.code] ? <DocumentRow key={need.code} doc={cards[need.code]} need={need} titleType={titleType} /> : null,
            )
          : null}
        {open && stage.acts.length ? (
          <View style={s.acts}>
            <Txt variant="small" bold tone="olive">
              {t.acts}
            </Txt>
            <View style={desktop && s.actsDesktop}>
              {stage.acts.map((a) => (
                <View key={a.text} style={[s.act, desktop && s.actDesktop]}>
                  <Check size={16} color={theme.c.olive} style={s.noteIcon} />
                  <View style={s.flex}>
                    <Txt variant="small">{a.text}</Txt>
                    {a.legal_ref ? (
                      <Txt variant="caption" tone="muted">
                        {a.legal_ref}
                      </Txt>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

/** The path itself: first step open, the others folded. */
function Path({ stages, titleType }: { stages: DocumentCompass["actors"][number]["circuits"][number]["stages"]; titleType: string | null }) {
  const s = useStyles();
  const [open, setOpen] = useState<string[]>(stages.slice(0, 1).map((stage) => stage.key));
  const all = open.length === stages.length;
  return (
    <View>
      <Pressable
        testID="compass-toggle-all"
        accessibilityRole="button"
        onPress={() => setOpen(all ? [] : stages.map((stage) => stage.key))}
        style={s.toggleAll}
      >
        <Txt variant="small" bold tone="olive">
          {all ? t.closeAll : t.openAll}
        </Txt>
      </Pressable>
      {stages.map((stage, i) => (
        <Stage
          key={stage.key}
          stage={stage}
          number={i + 1}
          last={i === stages.length - 1}
          open={open.includes(stage.key)}
          onToggle={() => setOpen((v) => (v.includes(stage.key) ? v.filter((k) => k !== stage.key) : [...v, stage.key]))}
          titleType={titleType}
        />
      ))}
    </View>
  );
}

function ByActor({ data, cards }: { data: DocumentCompass; cards: Record<string, CompassDocument> }) {
  const s = useStyles();
  const theme = useTheme();
  const desktop = useDesktop();
  const [code, setCode] = useState(data.own_profile ?? data.actors[0]?.code);
  const [title, setTitle] = useState<string | null>(data.own_title_types[0] ?? null);
  const actor = data.actors.find((a) => a.code === code) ?? data.actors[0];
  if (!actor) return <EmptyState message={t.empty} />;
  const circuit = actor.circuits.find((c) => c.title_type === title) ?? actor.circuits[0];
  const needs = circuit.stages.flatMap((stage) => stage.documents.filter((d) => cards[d.code]));
  return (
    <View style={s.block}>
      <SectionHead number={1} title={t.chooseActor} />
      <View style={s.chips} accessibilityRole="tablist">
        {data.actors.map((a) => {
          const on = a.code === actor.code;
          const Icon = ACTOR_ICON[a.code] ?? FileText;
          return (
            <Pressable
              key={a.code}
              testID={`compass-actor-${a.code}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setCode(a.code)}
              style={[s.chip, desktop && s.chipDesktop, on && s.chipOn]}
            >
              <Icon size={20} color={on ? theme.c.onOlive : theme.c.olive} />
              <Txt variant="small" bold tone={on ? "onOlive" : "ink"} style={desktop && s.flex}>
                {a.code === data.own_profile ? t.own(a.label) : a.label}
              </Txt>
            </Pressable>
          );
        })}
      </View>
      {actor.description ? (
        <Txt variant="small" tone="muted">
          {actor.description}
        </Txt>
      ) : null}
      {actor.circuits.length > 1 ? (
        <SectionHead number={2} title={t.chooseTitle} />
      ) : null}
      {actor.circuits.length > 1 ? (
        <CompassTitles
          circuits={actor.circuits}
          value={circuit.title_type}
          own={actor.code === data.own_profile ? data.own_title_types : []}
          onChange={setTitle}
        />
      ) : circuit.title_type ? (
        <Txt variant="caption" tone="muted">
          {fr.felling.titleTypeLabel[circuit.title_type] ?? circuit.title_type}
        </Txt>
      ) : null}
      <SectionHead number={actor.circuits.length > 1 ? 3 : 2} title={t.steps(circuit.stages.length)} />
      <Legend needs={needs} />
      <Path key={`${actor.code}-${circuit.title_type}`} stages={circuit.stages} titleType={circuit.title_type} />
    </View>
  );
}

function ByDocument({ data }: { data: DocumentCompass }) {
  const s = useStyles();
  const theme = useTheme();
  const [query, setQuery] = useState("");
  const [typing, setTyping] = useState(false);
  const [unfolded, setUnfolded] = useState<string[]>([SCOPES[0]]);
  const labels = useMemo(() => Object.fromEntries(data.actors.map((a) => [a.code, a.label])), [data]);
  const wanted = fold(query.trim());
  const found = data.documents.filter((d) => fold([d.label, d.authority, d.legal_ref].filter(Boolean).join(" ")).includes(wanted));
  return (
    <View style={s.block}>
      <View style={[s.search, typing && s.searchOn]}>
        <Search size={16} color={theme.c.muted} />
        <TextInput
          testID="compass-search"
          value={query}
          onChangeText={setQuery}
          onFocus={() => setTyping(true)}
          onBlur={() => setTyping(false)}
          placeholder={t.search}
          placeholderTextColor={theme.c.muted}
          accessibilityLabel={t.search}
          style={[s.input, NO_RING]}
        />
      </View>
      {found.length ? null : <EmptyState message={t.empty} />}
      {SCOPES.map((scope) => {
        const documents = found.filter((d) => d.scope_type === scope);
        if (!documents.length) return null;
        // A search shows its results: nothing found may stay folded.
        const open = wanted !== "" || unfolded.includes(scope);
        const Chevron = open ? ChevronUp : ChevronDown;
        return (
          <Card key={scope} testID={`compass-scope-${scope}`} style={[s.scope, open && s.scopeOpen]}>
            <Pressable
              testID={`compass-scope-toggle-${scope}`}
              disabled={wanted !== ""}
              onPress={() => setUnfolded((v) => (v.includes(scope) ? v.filter((k) => k !== scope) : [...v, scope]))}
              accessibilityRole="button"
              accessibilityState={{ expanded: open }}
              style={(state) => [s.stageHead, (state as { hovered?: boolean }).hovered && s.docHeadOn]}
            >
              <Txt variant="heading" style={s.flex}>
                {t.scopes[scope]}
              </Txt>
              <Txt variant="small" tone="muted">
                {t.count(documents.length)}
              </Txt>
              {wanted ? null : <Chevron size={20} color={theme.c.olive} />}
            </Pressable>
            {open
              ? documents.map((d) => <DocumentRow key={d.code} doc={d} users={d.actors.map((a) => labels[a] ?? a).join(", ")} />)
              : null}
          </Card>
        );
      })}
    </View>
  );
}

/** Document compass: the documents of each stakeholder in the order of the texts, and the circuit of each one. */
export default function DocumentCompassScreen({ administrations }: { administrations?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  const [view, setView] = useState<CompassView>("acteurs");
  const [data, setData] = useState<DocumentCompass | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setData(await getDocumentCompass());
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const cards = useMemo(() => Object.fromEntries((data?.documents ?? []).map((d) => [d.code, d])), [data]);
  const views: CompassView[] = administrations ? ["acteurs", "documents", "administrations"] : ["acteurs", "documents"];

  return (
    <View style={s.screen} testID="compass-screen">
      <View style={s.top}>
        <CompassTabs views={views} value={view} onChange={setView} />
      </View>
      {view === "administrations" ? (
        <AuthoritiesScreen />
      ) : (
        <ScrollView
          key={view}
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={loading && data != null} onRefresh={() => void load()} />}
        >
          <CompassHero eyebrow={t.title} title={t.headline[view]} text={t.intro[view]} />
          {loading && !data ? <ActivityIndicator color={theme.c.olive} /> : null}
          {error ? (
            <EmptyState message={fr.admin.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
          ) : null}
          <Cards.Provider value={cards}>
            {data ? view === "acteurs" ? <ByActor data={data} cards={cards} /> : <ByDocument data={data} /> : null}
          </Cards.Provider>
          <Txt variant="caption" tone="muted">
            {t.footnote}
          </Txt>
        </ScrollView>
      )}
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.page },
  top: { paddingHorizontal: th.space.lg, paddingTop: th.space.md, paddingBottom: th.space.xs },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  block: { gap: th.space.md },
  flex: { flex: 1, minWidth: 0 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    minHeight: 48,
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  chipDesktop: { flexGrow: 1, flexBasis: 170, minHeight: 60, paddingHorizontal: th.space.lg },
  chipOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  sectionHead: { flexDirection: "row", alignItems: "center", gap: th.space.md, marginTop: th.space.md },
  sectionNumber: {
    width: 36,
    height: 36,
    borderRadius: th.radius.md,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: th.c.forestDeep,
    borderBottomWidth: 3,
    borderBottomColor: th.c.gold,
  },
  legend: { gap: th.space.sm },
  legendHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.sm, minHeight: 36 },
  legendAsk: { flexDirection: "row", alignItems: "center", gap: 4, marginLeft: th.space.xs },
  toggleAll: { alignSelf: "flex-end", minHeight: 32, justifyContent: "center", paddingHorizontal: th.space.sm },
  stage: { flexDirection: "row", gap: th.space.md },
  rail: { width: 34, alignItems: "center" },
  railLine: { flex: 1, width: 2, backgroundColor: th.c.gold, opacity: 0.5 },
  number: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: th.c.surface,
    borderWidth: 2,
    borderColor: th.c.gold,
    marginTop: 8,
  },
  numberOn: { backgroundColor: th.c.forestDeep },
  numberIdle: { color: th.c.goldInk },
  numberText: { color: th.c.goldBright },
  stageCard: {
    flex: 1,
    minWidth: 0,
    marginBottom: th.space.sm,
    backgroundColor: th.c.surface,
    borderWidth: 1,
    borderColor: th.c.line,
    borderRadius: th.radius.lg,
    overflow: "hidden",
  },
  stageCardOpen: { borderColor: th.c.olive, marginBottom: th.space.lg },
  stageHead: { flexDirection: "row", alignItems: "center", gap: th.space.sm, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  scope: { padding: 0, gap: 0, overflow: "hidden" },
  scopeOpen: { borderColor: th.c.olive },
  doc: { borderTopWidth: 1, borderTopColor: th.c.line },
  docHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.md,
    minHeight: 56,
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.md,
  },
  docHeadOn: { backgroundColor: th.c.surface2 },
  docIcon: { alignSelf: "flex-start", marginTop: 3 },
  note: { flexDirection: "row", gap: th.space.xs, marginVertical: th.space.xs },
  noteIcon: { marginTop: 3 },
  acts: { gap: th.space.sm, backgroundColor: th.c.oliveSoft, paddingHorizontal: th.space.lg, paddingVertical: th.space.md },
  actsDesktop: { flexDirection: "row", flexWrap: "wrap" },
  act: { flexDirection: "row", gap: th.space.sm, paddingVertical: th.space.xs },
  actDesktop: { width: "50%", paddingRight: th.space.lg },
  circuit: { padding: th.space.md, backgroundColor: th.c.surface2 },
  circuitDesktop: { flexDirection: "row", alignItems: "stretch", paddingHorizontal: th.space.lg },
  stepDesktop: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" },
  step: {
    alignSelf: "stretch",
    backgroundColor: th.c.surface,
    borderWidth: 1,
    borderColor: th.c.line,
    borderRadius: th.radius.md,
    padding: th.space.md,
    gap: th.space.xs,
  },
  arrow: { alignSelf: "center", margin: th.space.xs },
  search: {
    flexDirection: "row",
    alignItems: "center",
    gap: th.space.sm,
    borderWidth: 1,
    borderColor: th.c.line,
    borderRadius: th.radius.md,
    backgroundColor: th.c.surface,
    paddingHorizontal: th.space.md,
  },
  searchOn: { borderColor: th.c.olive, boxShadow: `0 0 0 1px ${th.c.olive}` },
  input: { flex: 1, minHeight: 44, color: th.c.ink, fontFamily: th.fonts.body, fontSize: 15 },
}));
