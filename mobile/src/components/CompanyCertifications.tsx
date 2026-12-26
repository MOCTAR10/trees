import { Award, BadgeCheck, CircleAlert, FileText, Plus, TreePine } from "lucide-react-native";
import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, View } from "react-native";

import { Certification, CertStatus, ForestTitle, listCertifications, myTitles } from "../api/client";
import { frDate } from "../design/format";
import { CardGrid, useDesktop } from "../design/layout";
import { makeStyles, useTheme } from "../design/ThemeProvider";
import { Button, Card, EmptyState, Pill, PillTone, Txt } from "../design/ui";
import { fr } from "../i18n/fr";
import { exportCertificationPdf, sharePdf } from "../pdf";
import { daysUntil } from "../screens/ministry/TitlesScreen";
import CertificateForm from "./CertificateForm";
import ProofFiles from "./ProofFiles";

const t = fr.cert;
const TONE: Record<CertStatus, PillTone> = { soumis: "gold", actif: "ok", suspendu: "warn", expire: "risk", rejete: "risk" };
/** The renewal is announced from this many days before the end. */
const SOON = 90;
const HELD: ForestTitle["status"][] = ["exploration", "provisoire", "actif"];

type Step = "file" | "renew" | null;

/** What the company has to do about a certificate; nothing once a newer one was filed for the same title. */
function stepOf(c: Certification, all: Certification[]): { step: Step; replaced: boolean } {
  if (c.status === "soumis") return { step: c.has_file === false ? "file" : null, replaced: false };
  const replaced = all.some((o) => o.id > c.id && o.scheme === c.scheme && o.title_id === c.title_id && o.status !== "rejete");
  const ending = c.status === "actif" && !!c.valid_to && daysUntil(c.valid_to) <= SOON;
  const due = c.status === "expire" || c.status === "rejete" || ending;
  return { step: due && !replaced ? "renew" : null, replaced };
}

/** Company view: the third-party certificates it holds, their verification, and what is left to do. */
export default function CompanyCertifications() {
  const theme = useTheme();
  const s = useStyles();
  const desktop = useDesktop();
  const [certificates, setCertificates] = useState<Certification[]>([]);
  const [titles, setTitles] = useState<ForestTitle[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [filing, setFiling] = useState(false);
  const [previous, setPrevious] = useState<Certification | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);
  const [message, setMessage] = useState<{ text: string; tone: "ok" | "warn" | "risk" } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const [rows, held] = await Promise.all([listCertifications(), myTitles().catch(() => [])]);
      setCertificates(rows);
      setTitles(held.filter((title) => HELD.includes(title.status)));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const file = (from: Certification | null) => {
    setMessage(null);
    setPrevious(from);
    setFiling(true);
  };
  const exportPdf = async (id: number) => {
    setExporting(id);
    setMessage(null);
    try {
      await sharePdf(await exportCertificationPdf(id));
    } catch {
      setMessage({ text: t.error, tone: "risk" });
    } finally {
      setExporting(null);
    }
  };

  const rows = certificates
    .map((c) => ({ c, ...stepOf(c, certificates) }))
    .sort((a, b) => Number(!!b.step) - Number(!!a.step) || Number(a.replaced) - Number(b.replaced) || b.c.id - a.c.id);

  const card = ({ c, step, replaced }: (typeof rows)[number]) => {
    const Icon = c.cert_type === "gestion_durable" ? TreePine : BadgeCheck;
    const validity =
      c.valid_from && c.valid_to
        ? t.between(frDate(c.valid_from), frDate(c.valid_to))
        : c.valid_from
          ? t.from(frDate(c.valid_from))
          : c.valid_to && t.until(frDate(c.valid_to));
    const facts = [
      { label: t.reference, value: c.certificate_ref },
      { label: t.title, value: c.title_label },
      { label: t.surfaceShort, value: c.surface_ha ? fr.ministry.surface(c.surface_ha) : null },
      { label: t.validity, value: validity },
    ].filter((f) => f.value);
    const next =
      step === "file"
        ? t.missingFile
        : replaced
          ? t.replaced
          : c.status === "actif"
            ? step && c.valid_to
              ? t.endsSoon(fr.ministry.titles.daysLeft(daysUntil(c.valid_to)))
              : null
            : t.next[c.status];
    return (
      <Card key={c.id} style={[s.card, desktop && s.stretch]} testID={`cert-${c.id}`}>
        <View style={s.head}>
          <View style={s.seal}>
            <Icon size={20} color={theme.c.goldBright} strokeWidth={1.6} />
          </View>
          <View style={s.flex}>
            <Txt variant="heading">{`${c.scheme} · ${t.type[c.cert_type]}`}</Txt>
            <Txt variant="caption" tone="muted">
              {t.schemes[c.scheme]}
            </Txt>
          </View>
        </View>
        <View style={s.state}>
          <Pill label={t.mine[c.status]} tone={replaced ? "neutral" : TONE[c.status]} testID={`cert-status-${c.id}`} />
        </View>
        {next ? (
          <View style={[s.next, step && s.nextDue]} testID={step ? `cert-due-${c.id}` : undefined}>
            {step ? <CircleAlert size={16} color={theme.c.warn} /> : null}
            <Txt variant="small" bold={!!step} style={s.flex}>
              {next}
            </Txt>
          </View>
        ) : null}
        {c.decision_motif && (c.status === "rejete" || c.status === "suspendu") ? (
          <View style={s.motif}>
            <Txt variant="caption" tone="muted">
              {t.motif}
            </Txt>
            <Txt variant="small">{c.decision_motif}</Txt>
          </View>
        ) : null}
        <View>
          {facts.map((f, i) => (
            <View key={f.label} style={[s.fact, i > 0 && s.rule]}>
              <Txt variant="small" tone="muted">
                {f.label}
              </Txt>
              <Txt variant="small" bold style={s.value}>
                {f.value}
              </Txt>
            </View>
          ))}
        </View>
        <ProofFiles type="certification" id={c.id} canAttach={c.status === "soumis"} optional={step === "file"} onAttached={() => void load()} />
        <View style={s.actions}>
          {step === "renew" ? <Button compact testID={`cert-renew-${c.id}`} label={t.renew} onPress={() => file(c)} /> : null}
          <Button
            compact
            variant="secondary"
            testID={`cert-pdf-${c.id}`}
            label={t.pdf}
            icon={<FileText size={16} color={theme.c.olive} />}
            loading={exporting === c.id}
            disabled={exporting != null}
            onPress={() => void exportPdf(c.id)}
          />
        </View>
      </Card>
    );
  };

  return (
    <View style={s.screen}>
      <ScrollView contentContainerStyle={s.content}>
        <View style={[s.intro, desktop && s.introDesktop]}>
          <Txt variant="small" tone="muted" style={desktop ? s.flex : null}>
            {t.about}
          </Txt>
          <Button testID="cert-new" label={t.newCert} icon={<Plus size={17} color={theme.c.onOlive} />} onPress={() => file(null)} />
        </View>
        {message ? (
          <Txt variant="small" bold tone={message.tone} testID="cert-message">
            {message.text}
          </Txt>
        ) : null}
        {failed ? (
          <EmptyState message={t.error} tone="risk" action={{ label: fr.common.retry, onPress: () => void load() }} />
        ) : loading && !certificates.length ? (
          <ActivityIndicator color={theme.c.olive} />
        ) : !certificates.length ? (
          <Card style={s.empty}>
            <Award size={28} color={theme.c.muted} strokeWidth={1.5} />
            <Txt tone="muted">{t.none}</Txt>
          </Card>
        ) : (
          <CardGrid>{rows.map(card)}</CardGrid>
        )}
      </ScrollView>
      <CertificateForm
        visible={filing}
        titles={titles}
        previous={previous}
        onClose={() => setFiling(false)}
        onDone={(attached) => {
          setFiling(false);
          setMessage(attached ? { text: t.declared, tone: "ok" } : { text: t.declaredWithoutFile, tone: "warn" });
          void load();
        }}
      />
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  screen: { flex: 1, backgroundColor: th.c.bg },
  content: { padding: th.space.lg, gap: th.space.lg, paddingBottom: th.space.xxl },
  flex: { flex: 1, minWidth: 0 },
  intro: { gap: th.space.md },
  introDesktop: { flexDirection: "row", alignItems: "center", gap: th.space.xl },
  card: { gap: th.space.md },
  stretch: { flex: 1 },
  head: { flexDirection: "row", alignItems: "center", gap: th.space.md },
  seal: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: th.c.forest,
    borderWidth: 1.5,
    borderColor: th.c.goldBright,
    alignItems: "center",
    justifyContent: "center",
  },
  state: { flexDirection: "row" },
  next: { flexDirection: "row", alignItems: "center", gap: th.space.sm },
  nextDue: { padding: th.space.md, borderRadius: th.radius.sm, backgroundColor: th.c.warnSoft },
  motif: { gap: 2, paddingLeft: th.space.md, borderLeftWidth: 3, borderLeftColor: th.c.gold },
  fact: { flexDirection: "row", justifyContent: "space-between", gap: th.space.lg, paddingVertical: th.space.sm },
  value: { flexShrink: 1, textAlign: "right" },
  rule: { borderTopWidth: 1, borderTopColor: th.c.line },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  empty: { alignItems: "center", gap: th.space.sm, padding: th.space.xl },
}));
