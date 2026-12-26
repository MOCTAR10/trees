import { ArrowDown, ChevronDown, ChevronUp, Compass, Search } from "lucide-react-native";
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, TextInput, View } from "react-native";

import { CompassDocument, CompassLink, CompassNeed, DocumentCompass, getDocumentCompass } from "../api/client";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Bullet, Card, EmptyState, Pill, PillTone, Segmented, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import AuthoritiesScreen from "./ministry/AuthoritiesScreen";

const t = fr.compass;
const KIND_TONE: Record<CompassNeed["kind"], PillTone> = { requis: "ok", cas: "neutral", fournisseur: "info" };
const SCOPES = ["company", "title", "ufa", "aac", "product", "social"];

const Cards = createContext<Record<string, CompassDocument>>({});

type View_ = "acteurs" | "documents" | "administrations";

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
  return (
    <View>
      <View style={s.step}>
        <Txt variant="label" tone="gold">
          {label}
        </Txt>
        {children}
      </View>
      {last ? null : <ArrowDown size={14} color={theme.c.gold} style={s.arrow} />}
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
  const next = doc.required_by.filter((l) => applies(l, titleType));
  return (
    <View style={s.circuit} testID={`compass-circuit-${doc.code}`}>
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
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <View style={s.doc}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        testID={`compass-doc-${doc.code}`}
        style={s.docHead}
      >
        <View style={s.flex}>
          <Txt variant="small" bold>
            {doc.label}
          </Txt>
          <Txt variant="caption" tone="muted">
            {[doc.legal_ref, doc.validity_months ? fr.authorities.validity(doc.validity_months) : null, need?.in_checklist ? t.inChecklist : null]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
          {need?.note ? <Txt variant="caption">{need.note}</Txt> : null}
          {users ? (
            <Txt variant="caption" tone="muted">
              {t.neededBy(users)}
            </Txt>
          ) : null}
        </View>
        {need ? <Pill tone={KIND_TONE[need.kind]} label={t.kinds[need.kind]} /> : null}
        <Chevron size={18} color={theme.c.muted} />
      </Pressable>
      {open ? <Circuit doc={doc} titleType={titleType} supplier={need?.kind === "fournisseur"} /> : null}
    </View>
  );
}

function ByActor({ data, cards }: { data: DocumentCompass; cards: Record<string, CompassDocument> }) {
  const s = useStyles();
  const [code, setCode] = useState(data.own_profile ?? data.actors[0]?.code);
  const [title, setTitle] = useState<string | null>(data.own_title_types[0] ?? null);
  const actor = data.actors.find((a) => a.code === code) ?? data.actors[0];
  if (!actor) return <EmptyState message={t.empty} />;
  const circuit = actor.circuits.find((c) => c.title_type === title) ?? actor.circuits[0];
  return (
    <View style={s.block}>
      <View style={s.chips} accessibilityRole="tablist">
        {data.actors.map((a) => {
          const on = a.code === actor.code;
          return (
            <Pressable
              key={a.code}
              testID={`compass-actor-${a.code}`}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => setCode(a.code)}
              style={[s.chip, on && s.chipOn]}
            >
              <Txt variant="small" bold tone={on ? "onOlive" : "ink"}>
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
        <Segmented
          testID="compass-titles"
          options={actor.circuits.map((c) => ({ key: c.title_type ?? "", label: c.title_type ?? "" }))}
          value={circuit.title_type ?? ""}
          onChange={setTitle}
        />
      ) : null}
      {circuit.title_type ? (
        <Txt variant="caption" tone="muted">
          {fr.felling.titleTypeLabel[circuit.title_type] ?? circuit.title_type}
        </Txt>
      ) : null}
      <CardGrid key={`${actor.code}-${circuit.title_type}`} minColumnWidth={440} maxColumns={2}>
        {circuit.stages.map((stage, i) => (
          <Card key={stage.key} testID={`compass-stage-${stage.key}`}>
            <View style={s.stageHead}>
              <View style={s.number}>
                <Txt variant="small" bold tone="onForest">
                  {String(i + 1)}
                </Txt>
              </View>
              <Txt variant="heading" style={s.flex}>
                {stage.title}
              </Txt>
            </View>
            {stage.documents.map((need) =>
              cards[need.code] ? (
                <DocumentRow key={need.code} doc={cards[need.code]} need={need} titleType={circuit.title_type} />
              ) : null,
            )}
            {stage.acts.length ? (
              <View style={s.acts}>
                <Txt variant="label" tone="muted">
                  {t.acts}
                </Txt>
                {stage.acts.map((a) => (
                  <Bullet key={a.text}>{[a.text, a.legal_ref].filter(Boolean).join(" · ")}</Bullet>
                ))}
              </View>
            ) : null}
          </Card>
        ))}
      </CardGrid>
    </View>
  );
}

function ByDocument({ data }: { data: DocumentCompass }) {
  const s = useStyles();
  const theme = useTheme();
  const [query, setQuery] = useState("");
  const labels = useMemo(() => Object.fromEntries(data.actors.map((a) => [a.code, a.label])), [data]);
  const wanted = fold(query.trim());
  const found = data.documents.filter((d) => fold([d.label, d.authority, d.legal_ref].filter(Boolean).join(" ")).includes(wanted));
  return (
    <View style={s.block}>
      <View style={s.search}>
        <Search size={16} color={theme.c.muted} />
        <TextInput
          testID="compass-search"
          value={query}
          onChangeText={setQuery}
          placeholder={t.search}
          placeholderTextColor={theme.c.muted}
          accessibilityLabel={t.search}
          style={s.input}
        />
      </View>
      {found.length ? null : <EmptyState message={t.empty} />}
      <CardGrid minColumnWidth={440} maxColumns={2}>
        {SCOPES.map((scope) => {
          const documents = found.filter((d) => d.scope_type === scope);
          return documents.length ? (
            <Card key={scope} testID={`compass-scope-${scope}`}>
              <Txt variant="heading">{t.scopes[scope]}</Txt>
              {documents.map((d) => (
                <DocumentRow key={d.code} doc={d} users={d.actors.map((a) => labels[a] ?? a).join(", ")} />
              ))}
            </Card>
          ) : null;
        })}
      </CardGrid>
    </View>
  );
}

/** Document compass: the documents of each stakeholder in the order of the texts, and the circuit of each one. */
export default function DocumentCompassScreen({ administrations }: { administrations?: boolean }) {
  const theme = useTheme();
  const s = useStyles();
  const [view, setView] = useState<View_>("acteurs");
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
  const views: View_[] = administrations ? ["acteurs", "documents", "administrations"] : ["acteurs", "documents"];

  return (
    <View style={s.screen} testID="compass-screen">
      <View style={s.top}>
        <Segmented testID="compass-views" options={views.map((key) => ({ key, label: t.views[key] }))} value={view} onChange={setView} />
      </View>
      {view === "administrations" ? (
        <AuthoritiesScreen />
      ) : (
        <ScrollView
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          refreshControl={<RefreshControl refreshing={loading && data != null} onRefresh={() => void load()} />}
        >
          <View style={s.intro}>
            <Compass size={20} color={theme.c.goldInk} />
            <Txt variant="small" style={s.flex}>
              {t.intro[view]}
            </Txt>
          </View>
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
  screen: { flex: 1, backgroundColor: th.c.bg },
  top: { paddingHorizontal: th.space.lg, paddingTop: th.space.md },
  content: { padding: th.space.lg, gap: th.space.md, paddingBottom: th.space.xxl },
  block: { gap: th.space.md },
  flex: { flex: 1, minWidth: 0 },
  intro: {
    flexDirection: "row",
    gap: th.space.sm,
    alignItems: "flex-start",
    backgroundColor: th.c.goldSoft,
    borderColor: th.c.gold,
    borderWidth: 1,
    borderRadius: th.radius.md,
    padding: th.space.md,
  },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  chip: {
    minHeight: 40,
    justifyContent: "center",
    paddingHorizontal: th.space.md,
    borderRadius: th.radius.pill,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  chipOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  stageHead: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  number: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: th.c.forest,
  },
  doc: { borderTopWidth: 1, borderTopColor: th.c.line },
  docHead: { flexDirection: "row", alignItems: "center", gap: th.space.sm, minHeight: 44, paddingVertical: th.space.sm },
  acts: { gap: th.space.xs, borderTopWidth: 1, borderTopColor: th.c.line, paddingTop: th.space.sm },
  circuit: { paddingBottom: th.space.md },
  step: { backgroundColor: th.c.surface2, borderRadius: th.radius.sm, padding: th.space.sm, gap: 2 },
  arrow: { alignSelf: "center", marginVertical: 2 },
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
  input: { flex: 1, minHeight: 44, color: th.c.ink, fontFamily: th.fonts.body, fontSize: 15 },
}));
