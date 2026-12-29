import { Plus } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import {
  ChecklistItem,
  DocScopeType,
  DocumentType,
  FiledDocument,
  FilingTarget,
  listDocumentTypes,
  listMyDocuments,
  myOrganization,
  OrganizationDetail,
} from "../api/client";
import { frDate } from "../design/format";
import { CardGrid } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, EmptyState, SectionTitle, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import Badge, { Tone } from "./Badge";
import DocumentChooser, { ownScope } from "./DocumentChooser";
import DocumentForm from "./DocumentForm";
import LinkedDocuments from "./LinkedDocuments";
import ProofFiles from "./ProofFiles";

const t = fr.docs;

interface Piece {
  key: string;
  code: string;
  label: string;
  /** Words of the company: see `fr.docs.company`. */
  state: string;
  required: boolean;
  doc?: FiledDocument;
  item?: ChecklistItem;
}

interface Filing {
  code: string;
  label: string;
  scope: DocScopeType;
  id: number;
}

const FIX = ["manquant", "expire", "rejete", "complement"];
const TONES: Record<string, Tone> = { valide: "success", soumis: "warning", complement: "warning", rejete: "danger", expire: "danger", manquant: "danger" };

function stateOf(d: FiledDocument): string {
  if (d.finished) return "termine";
  return d.status === "valide" && d.expired ? "expire" : d.status;
}

function piecesOf(checklist: ChecklistItem[], docs: FiledDocument[]): Piece[] {
  const byId = new Map(docs.map((d) => [d.id, d]));
  const used = new Set<number>();
  const required = checklist.map((item): Piece => {
    const doc = item.document_id != null ? byId.get(item.document_id) : undefined;
    if (doc) used.add(doc.id);
    return { key: `required-${item.doc_type}`, code: item.doc_type, label: item.label, state: item.status, required: true, doc, item };
  });
  const others = docs
    .filter((d) => !used.has(d.id))
    .map((d): Piece => ({ key: `doc-${d.id}`, code: d.doc_type, label: d.label ?? d.doc_type, state: stateOf(d), required: false, doc: d }));
  return [...required, ...others];
}

/** Company view: every legal document it holds or owes, what to correct first. */
export default function OrgDocuments() {
  const s = useStyles();
  const theme = useTheme();
  const [detail, setDetail] = useState<OrganizationDetail | null>(null);
  const [docs, setDocs] = useState<FiledDocument[]>([]);
  const [targets, setTargets] = useState<FilingTarget[]>([]);
  const [types, setTypes] = useState<DocumentType[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [choosing, setChoosing] = useState<DocumentType | "any" | null>(null);
  const [filing, setFiling] = useState<Filing | null>(null);
  const [unfolded, setUnfolded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [org, mine, all] = await Promise.all([myOrganization(), listMyDocuments(), listDocumentTypes()]);
      setDocs(mine?.documents ?? []);
      setTargets(mine?.targets ?? []);
      setTypes(all ?? []);
      setDetail(org);
    } catch (err) {
      console.error("documents load failed", err);
      setError(String(err).includes("409") ? fr.org.noOrg : fr.org.error);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <EmptyState tone="risk" message={error} action={{ label: fr.common.retry, onPress: () => void load() }} />;
  if (!detail) return <ActivityIndicator style={s.flex} color={theme.c.olive} />;

  const { organization, checklist } = detail;
  const pieces = piecesOf(checklist, docs);
  const placeOf = (scope: DocScopeType, id: number) => (ownScope(scope) ? null : targets.find((x) => x.scope_type === scope && x.id === id)?.label);

  /** Same place as the document it replaces; otherwise the level its type is filed at. */
  const file = (p: Piece) => {
    setMessage(null);
    const base = { code: p.code, label: p.label };
    if (p.doc) return setFiling({ ...base, scope: p.doc.scope_type, id: p.doc.scope_id });
    const scope = p.item?.scope_type ?? "company";
    if (ownScope(scope)) return setFiling({ ...base, scope, id: organization.id });
    const places = targets.filter((x) => x.scope_type === scope);
    if (places.length === 0) return setFiling({ ...base, scope: "company", id: organization.id });
    if (places.length === 1) return setFiling({ ...base, scope, id: places[0].id });
    const type = types.find((x) => x.code === p.code);
    if (type) setChoosing(type);
  };

  const card = (p: Piece) => {
    const { doc, item } = p;
    const links = (doc?.links?.requires.length ?? 0) + (doc?.links?.required_by.length ?? 0);
    const place = doc ? placeOf(doc.scope_type, doc.scope_id) : null;
    const expiry = doc?.expires_at ? (doc.expired || p.state === "expire" ? t.expiredOn : t.expiresOn)(frDate(doc.expires_at)) : null;
    const facts = [place, doc?.reference, expiry, p.required ? t.required : null].filter(Boolean).join(" · ");
    const toFix = FIX.includes(p.state);
    const aac = !doc && item?.scope_type === "aac";
    return (
      <Card key={p.key} testID={`piece-${p.code}`}>
        <View style={s.row}>
          <Txt variant="small" bold style={s.flex}>
            {p.label}
          </Txt>
          <Badge label={t.company[p.state] ?? p.state} tone={TONES[p.state] ?? "neutral"} />
        </View>
        {facts ? (
          <Txt variant="caption" tone="muted">
            {facts}
          </Txt>
        ) : null}
        {doc?.notes && toFix ? (
          <Txt variant="caption" tone="risk">
            {`${fr.fiscal.motif} : ${doc.notes}`}
          </Txt>
        ) : null}
        {item?.record_type === "tax_receipt" ? (
          <Txt variant="caption" tone="muted">
            {t.viaTaxes}
          </Txt>
        ) : null}
        {aac && p.state === "manquant" ? (
          <Txt variant="caption" tone="muted">
            {t.viaAac}
          </Txt>
        ) : null}
        {doc ? (
          <ProofFiles type="document" id={doc.id} canAttach={p.state === "soumis" || p.state === "complement"} onAttached={() => void load()} />
        ) : item?.record_id && item.record_type && item.record_type !== "document" ? (
          <ProofFiles type={item.record_type as "authorization" | "tax_receipt"} id={item.record_id} />
        ) : null}
        {toFix && p.state !== "complement" && !aac ? (
          <Button
            testID={`doc-update-${p.code}`}
            compact
            style={s.left}
            label={p.state === "manquant" ? t.provide : p.state === "expire" ? t.renew : t.refile}
            onPress={() => file(p)}
          />
        ) : null}
        {links ? (
          <Button
            testID={`links-toggle-${p.code}`}
            compact
            variant="ghost"
            style={s.left}
            label={unfolded === p.key ? t.hideLinks : t.showLinks(links)}
            onPress={() => setUnfolded(unfolded === p.key ? null : p.key)}
          />
        ) : null}
        {unfolded === p.key ? <LinkedDocuments links={doc?.links} /> : null}
      </Card>
    );
  };

  const groups = [
    { key: "fix", title: t.groups.fix, list: pieces.filter((p) => FIX.includes(p.state)) },
    { key: "wait", title: t.groups.wait, list: pieces.filter((p) => p.state === "soumis") },
    { key: "ok", title: t.groups.ok, list: pieces.filter((p) => p.state === "valide" || p.state === "termine") },
  ];

  return (
    <ScrollView contentContainerStyle={s.content}>
      <View style={s.head}>
        <View style={s.identity}>
          <Txt variant="heading">{organization.name}</Txt>
          <Txt variant="caption" tone="muted">
            {[
              organization.profile_label ?? fr.org.type[organization.org_type],
              organization.registration_no ? `${fr.org.registration} : ${organization.registration_no}` : null,
              organization.tax_id ? `${fr.org.taxId} : ${organization.tax_id}` : null,
              organization.address,
            ]
              .filter(Boolean)
              .join(" · ")}
          </Txt>
          <Txt variant="small" testID="pieces-count">
            {`${fr.org.checklistTitle} : ${fr.org.complete(checklist.filter((c) => c.status === "valide").length, checklist.length)}`}
          </Txt>
        </View>
        <Button testID="other-add" compact label={fr.proofs.add} icon={<Plus size={16} color={theme.c.onOlive} />} onPress={() => setChoosing("any")} />
      </View>
      {message ? (
        <Txt variant="small" tone="ok">
          {message}
        </Txt>
      ) : null}
      {groups.map((g) =>
        g.list.length || g.key === "fix" ? (
          <View key={g.key} style={s.group} testID={`pieces-${g.key}`}>
            <SectionTitle title={g.list.length ? `${g.title} (${g.list.length})` : g.title} />
            {g.list.length ? <CardGrid>{g.list.map(card)}</CardGrid> : <Txt variant="small" tone="muted">{t.noneToFix}</Txt>}
          </View>
        ) : null,
      )}

      {choosing ? (
        <DocumentChooser
          types={types}
          targets={targets}
          orgId={organization.id}
          initial={choosing === "any" ? null : choosing}
          onClose={() => setChoosing(null)}
          onPick={(type, id) => {
            setChoosing(null);
            setMessage(null);
            setFiling({ code: type.code, label: type.label, scope: type.scope_type, id });
          }}
        />
      ) : null}
      <DocumentForm
        item={filing ? { doc_type: filing.code, label: filing.label, status: "manquant" } : null}
        orgId={filing?.id ?? organization.id}
        scopeType={filing?.scope}
        place={filing ? placeOf(filing.scope, filing.id) : null}
        onClose={() => setFiling(null)}
        onSaved={() => {
          setFiling(null);
          setMessage(t.saved);
          void load();
        }}
      />
    </ScrollView>
  );
}

const useStyles = makeStyles((th) => ({
  flex: { flex: 1, minWidth: 0 },
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  head: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: th.space.md },
  identity: { flexGrow: 1, flexBasis: 280, gap: 2 },
  group: { gap: th.space.sm },
  row: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  left: { alignSelf: "flex-start" },
}));
