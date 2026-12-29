import React, { useState } from "react";
import { Modal, Pressable, ScrollView, TextInput, View } from "react-native";

import { DocScopeType, DocumentType, FilingTarget } from "../api/client";
import { useDialog } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { normalize as plain } from "../utils/text";

const t = fr.proofs;
const SCOPES: DocScopeType[] = ["title", "ufa", "aac", "product", "social", "company"];

export const ownScope = (scope?: DocScopeType | null) => scope === "company" || scope === "product" || scope === "social";

interface Props {
  types: DocumentType[];
  targets: FilingTarget[];
  orgId: number;
  /** Type already known: only what it concerns is asked. */
  initial?: DocumentType | null;
  onPick: (type: DocumentType, target: number) => void;
  onClose: () => void;
}

/** Which document, and which title, UFA or AAC it concerns. */
export default function DocumentChooser({ types, targets, orgId, initial, onPick, onClose }: Props) {
  const s = useStyles();
  const dialog = useDialog();
  const [picked, setPicked] = useState<DocumentType | null>(initial ?? null);
  const theme = useTheme();
  const [query, setQuery] = useState("");
  const words = plain(query).split(/\s+/).filter(Boolean);
  const found = types.filter((x) => words.every((w) => plain([x.label, x.authority, fr.docs.scope[x.scope_type]].join(" ")).includes(w)));
  const places = targets.filter((x) => x.scope_type === picked?.scope_type);

  return (
    <Modal visible transparent animationType={dialog.animation} onRequestClose={onClose}>
      <View style={[s.backdrop, dialog.backdrop]}>
        <View style={[s.sheet, dialog.sheet]} testID="document-chooser">
          <Txt variant="title">{picked ? picked.label : t.chooseType}</Txt>
          {picked ? null : (
            <TextInput
              testID="document-search"
              style={s.search}
              value={query}
              onChangeText={setQuery}
              placeholder={t.searchType}
              accessibilityLabel={t.searchType}
              placeholderTextColor={theme.c.muted}
            />
          )}
          <ScrollView keyboardShouldPersistTaps="handled">
            {!picked && !found.length ? <Txt tone="muted">{t.noType}</Txt> : null}
            {picked ? (
              <>
                <Txt variant="label" tone="muted">
                  {t.chooseTarget}
                </Txt>
                {places.length === 0 ? <Txt tone="muted">{t.noTarget}</Txt> : null}
                {places.map((x) => (
                  <Pressable key={x.id} accessibilityRole="button" style={s.option} onPress={() => onPick(picked, x.id)} testID={`other-target-${x.id}`}>
                    <Txt variant="small" bold>
                      {x.label}
                    </Txt>
                  </Pressable>
                ))}
              </>
            ) : (
              SCOPES.map((scope) => {
                const list = found.filter((x) => x.scope_type === scope);
                return list.length ? (
                  <View key={scope}>
                    <Txt variant="label" tone="gold" style={s.group}>
                      {fr.docs.scope[scope] ?? scope}
                    </Txt>
                    {list.map((x) => (
                      <Pressable
                        key={x.code}
                        accessibilityRole="button"
                        style={s.option}
                        onPress={() => (ownScope(x.scope_type) ? onPick(x, orgId) : setPicked(x))}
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
          <Button variant="secondary" label={fr.admin.cancel} onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((th) => ({
  search: {
    minHeight: 44,
    borderRadius: th.radius.md,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.bg,
    color: th.c.ink,
    fontFamily: th.fonts.body,
    fontSize: 15,
    paddingHorizontal: th.space.md,
  },
  group: { marginTop: th.space.md },
  option: { paddingVertical: th.space.sm, borderBottomWidth: 1, borderBottomColor: th.c.line, gap: 2 },
  backdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" },
  sheet: {
    backgroundColor: th.c.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    padding: th.space.xl,
    gap: th.space.md,
    maxHeight: "85%",
  },
}));
