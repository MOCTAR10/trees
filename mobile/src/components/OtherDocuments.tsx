import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, View } from "react-native";

import {
  ChecklistItem,
  DocScopeType,
  DocumentType,
  FiledDocument,
  FilingTarget,
  listDocumentTypes,
  listMyDocuments,
} from "../api/client";
import { frDate } from "../design/format";
import { CardGrid, useDialog } from "../design/layout";
import { makeStyles } from "../design/ThemeProvider";
import { Button, Card, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import Badge, { docTone } from "./Badge";
import { DocumentModal } from "./OrgDocuments";
import LinkedDocuments from "./LinkedDocuments";
import ProofFiles from "./ProofFiles";

const t = fr.proofs;
const SCOPES: DocScopeType[] = ["title", "ufa", "aac", "product", "social", "company"];

interface Props {
  orgId: number;
  /** Pieces already in the checklist of the profile. */
  required: string[];
}

/** Every other legal document: filed on the organisation, a title, a UFA or an AAC. */
export default function OtherDocuments({ orgId, required }: Props) {
  const s = useStyles();
  const dialog = useDialog();
  const [docs, setDocs] = useState<FiledDocument[]>([]);
  const [targets, setTargets] = useState<FilingTarget[]>([]);
  const [types, setTypes] = useState<DocumentType[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [picked, setPicked] = useState<DocumentType | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const [mine, all] = await Promise.all([listMyDocuments(), listDocumentTypes()]);
      setDocs(mine?.documents ?? []);
      setTargets(mine?.targets ?? []);
      setTypes(all ?? []);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const others = docs.filter((d) => !(d.scope_type === "company" && required.includes(d.doc_type)));
  const available = types.filter((x) => !(x.scope_type === "company" && required.includes(x.code)));
  const ownScope = (scope: DocScopeType) => scope === "company" || scope === "product" || scope === "social";
  const places = targets.filter((x) => x.scope_type === picked?.scope_type);
  const item = useMemo<ChecklistItem | null>(
    () => (picked && target != null ? { doc_type: picked.code, label: picked.label, status: "manquant" } : null),
    [picked, target],
  );
  const placeOf = (d: FiledDocument) =>
    ownScope(d.scope_type) ? null : targets.find((x) => x.scope_type === d.scope_type && x.id === d.scope_id)?.label;

  const close = () => {
    setChoosing(false);
    setPicked(null);
    setTarget(null);
  };

  return (
    <View style={s.wrap} testID="other-documents">
      <View style={s.head}>
        <Txt variant="heading" style={s.flex}>
          {t.otherTitle}
        </Txt>
        <Button compact label={t.add} onPress={() => setChoosing(true)} testID="other-add" />
      </View>
      <Txt variant="small" tone="muted">
        {t.otherHint}
      </Txt>
      {error ? <Txt tone="risk">{t.loadError}</Txt> : null}
      <CardGrid>
        {others.map((d) => (
          <Card key={d.id} testID={`other-doc-${d.id}`}>
            <View style={s.head}>
              <Txt variant="small" bold style={s.flex}>
                {d.label ?? d.doc_type}
              </Txt>
              <Badge label={fr.docs.status[d.proof_state ?? d.status] ?? d.status} tone={docTone(d.status)} />
            </View>
            <Txt variant="caption" tone="muted">
              {[placeOf(d), d.reference, d.expires_at ? `→ ${frDate(d.expires_at)}` : null].filter(Boolean).join(" · ")}
            </Txt>
            {d.notes ? (
              <Txt variant="caption" tone="warn">
                {d.notes}
              </Txt>
            ) : null}
            <ProofFiles
              type="document"
              id={d.id}
              canAttach={d.status === "soumis" || d.status === "complement"}
              onAttached={() => void load()}
            />
            <LinkedDocuments links={d.links} />
          </Card>
        ))}
      </CardGrid>

      <Modal visible={choosing && !item} transparent animationType={dialog.animation} onRequestClose={close}>
        <View style={[s.backdrop, dialog.backdrop]}>
          <View style={[s.sheet, dialog.sheet]}>
            <Txt variant="title">{picked ? picked.label : t.chooseType}</Txt>
            <ScrollView>
              {picked ? (
                <>
                  <Txt variant="label" tone="muted">
                    {t.chooseTarget}
                  </Txt>
                  {places.length === 0 ? <Txt tone="muted">{t.noTarget}</Txt> : null}
                  {places.map((x) => (
                    <Pressable key={x.id} style={s.option} onPress={() => setTarget(x.id)} testID={`other-target-${x.id}`}>
                      <Txt variant="small" bold>
                        {x.label}
                      </Txt>
                    </Pressable>
                  ))}
                </>
              ) : (
                SCOPES.map((scope) => {
                  const list = available.filter((x) => x.scope_type === scope);
                  return list.length ? (
                    <View key={scope}>
                      <Txt variant="label" tone="gold" style={s.group}>
                        {fr.docs.scope[scope] ?? scope}
                      </Txt>
                      {list.map((x) => (
                        <Pressable
                          key={x.code}
                          style={s.option}
                          onPress={() => {
                            setPicked(x);
                            if (ownScope(x.scope_type)) setTarget(orgId);
                          }}
                          testID={`other-type-${x.code}`}
                        >
                          <Txt variant="small" bold>
                            {x.label}
                          </Txt>
                          <Txt variant="caption" tone="muted">
                            {[x.authority ? t.issuedBy(x.authority) : null, x.legal_ref].filter(Boolean).join(" · ")}
                          </Txt>
                          {x.requires?.length ? (
                            <Txt variant="caption" tone="warn" testID={`other-before-${x.code}`}>
                              {t.linksBefore(x.requires.join(", "))}
                            </Txt>
                          ) : null}
                        </Pressable>
                      ))}
                    </View>
                  ) : null;
                })
              )}
            </ScrollView>
            <Button variant="secondary" label={fr.admin.cancel} onPress={close} />
          </View>
        </View>
      </Modal>

      <DocumentModal
        item={item}
        orgId={target ?? orgId}
        scopeType={picked?.scope_type}
        onClose={close}
        onSaved={() => {
          close();
          void load();
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  wrap: { gap: th.space.sm, marginTop: th.space.lg },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  flex: { flex: 1 },
  group: { marginTop: th.space.md },
  option: { paddingVertical: th.space.sm, borderBottomWidth: 1, borderBottomColor: th.c.line, gap: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(14,21,18,0.8)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: th.c.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: th.space.xl,
    gap: th.space.md,
    maxHeight: "85%",
  },
}));
