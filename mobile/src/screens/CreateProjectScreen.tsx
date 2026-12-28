import React from "react";
import {
  ActivityIndicator,
  ScrollView,
    Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  createProject,
  ProjectObjective,
  ProjectParticipation,
  ProjectTargetType,
} from "../api/client";
import { makeStyles, useTheme } from "../design/ThemeProvider";

interface Props {
  onDone: () => void;
  onBack: () => void;
}

const OBJECTIVES: { value: ProjectObjective; label: string }[] = [
  { value: "cartographie", label: "Cartographie" },
  { value: "inventaire", label: "Inventaire" },
  { value: "sante", label: "Santé" },
  { value: "restauration", label: "Restauration" },
  { value: "autre", label: "Autre" },
];

const PARTICIPATIONS: { value: ProjectParticipation; label: string }[] = [
  { value: "open", label: "Ouvert à tous" },
  { value: "invitation", label: "Sur invitation" },
];

const TARGETS: { value: ProjectTargetType; label: string }[] = [
  { value: "all", label: "Tout" },
  { value: "species", label: "Espèce" },
  { value: "family", label: "Famille" },
  { value: "genus", label: "Genre" },
];

export default function CreateProjectScreen({ onDone, onBack }: Props) {
  const styles = useStyles();
  const theme = useTheme();
  const [participation, setParticipation] = React.useState<ProjectParticipation>("open");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [objective, setObjective] = React.useState<ProjectObjective>("cartographie");
  const [targetType, setTargetType] = React.useState<ProjectTargetType>("all");
  const [targetValue, setTargetValue] = React.useState("");
  const [radius, setRadius] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const submit = async () => {
    if (!title.trim()) {
      setError("Saisissez un titre.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createProject({
        title: title.trim(),
        description: description.trim(),
        objective,
        target_type: targetType,
        target_value: targetType === "all" ? "" : targetValue.trim(),
        radius_km: radius ? Number(radius.replace(",", ".")) : null,
        participation,
      });
      onDone();
    } catch (err) {
      console.error("create project failed", err);
      setError("Création impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} accessibilityRole="button">
          <Text style={styles.back}>← Retour</Text>
        </TouchableOpacity>
        <Text style={styles.title}>Nouveau projet</Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Participation</Text>
        <View style={styles.chips}>
          {PARTICIPATIONS.map((p) => (
            <TouchableOpacity
              key={p.value}
              testID={`participation-${p.value}`}
              style={[styles.chip, participation === p.value && styles.chipOn]}
              onPress={() => setParticipation(p.value)}
            >
              <Text style={[styles.chipText, participation === p.value && styles.chipTextOn]}>{p.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Titre</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="Ex. Cartographier l'Okoumé"
          placeholderTextColor={theme.c.muted}
          style={styles.input}
        />

        <Text style={styles.label}>Description</Text>
        <TextInput
          value={description}
          onChangeText={setDescription}
          placeholder="Objectif, consignes…"
          placeholderTextColor={theme.c.muted}
          style={[styles.input, styles.multiline]}
          multiline
        />

        <Text style={styles.label}>Objectif</Text>
        <View style={styles.chips}>
          {OBJECTIVES.map((o) => (
            <TouchableOpacity
              key={o.value}
              style={[styles.chip, objective === o.value && styles.chipOn]}
              onPress={() => setObjective(o.value)}
            >
              <Text style={[styles.chipText, objective === o.value && styles.chipTextOn]}>
                {o.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>Cible</Text>
        <View style={styles.chips}>
          {TARGETS.map((t) => (
            <TouchableOpacity
              key={t.value}
              style={[styles.chip, targetType === t.value && styles.chipOn]}
              onPress={() => setTargetType(t.value)}
            >
              <Text style={[styles.chipText, targetType === t.value && styles.chipTextOn]}>
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {targetType !== "all" && (
          <>
            <Text style={styles.label}>Nom de la cible</Text>
            <TextInput
              value={targetValue}
              onChangeText={setTargetValue}
              placeholder="Ex. Aucoumea klaineana"
              placeholderTextColor={theme.c.muted}
              style={styles.input}
            />
          </>
        )}

        <Text style={styles.label}>Rayon (km, optionnel)</Text>
        <TextInput
          value={radius}
          onChangeText={setRadius}
          placeholder="Ex. 50"
          placeholderTextColor={theme.c.muted}
          keyboardType="numeric"
          style={styles.input}
        />

        {error ? <Text style={styles.error}>{error}</Text> : null}

        <TouchableOpacity style={styles.submit} onPress={submit} disabled={busy}>
          {busy ? (
            <ActivityIndicator color={theme.c.forest} />
          ) : (
            <Text style={styles.submitText}>Publier le projet</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((th) => ({
  container: { flex: 1, backgroundColor: th.c.bg },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    padding: th.space.lg,
    borderBottomWidth: 1,
    borderBottomColor: th.c.line,
  },
  back: { color: th.c.olive, fontSize: 15, fontFamily: th.fonts.bodyBold },
  title: { color: th.c.ink, fontSize: 20, flexShrink: 1, fontFamily: th.fonts.display },
  spacer: { width: 70 },
  content: { padding: th.space.lg, gap: th.space.sm, paddingBottom: th.space.xxl },
  label: { color: th.c.muted, fontSize: 12, textTransform: "uppercase", marginTop: th.space.sm, fontFamily: th.fonts.bodyBold },
  input: {
    backgroundColor: th.c.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: th.c.line,
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.sm,
    color: th.c.ink,
    fontSize: 15,
    fontFamily: th.fonts.body,

  },
  multiline: { minHeight: 80, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: th.space.sm },
  chip: {
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.sm,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  chipOn: { backgroundColor: th.c.olive, borderColor: th.c.olive },
  chipText: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.bodyBold },
  chipTextOn: { color: th.c.onOlive, fontWeight: "800" },
  error: { color: th.c.risk, fontSize: 15, fontFamily: th.fonts.body },
  hint: { color: th.c.muted, fontSize: 12, fontFamily: th.fonts.body },
  aac: {
    paddingHorizontal: th.space.lg,
    paddingVertical: th.space.sm,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: th.c.line,
    backgroundColor: th.c.surface,
  },
  submit: {
    backgroundColor: th.c.olive,
    borderRadius: 12,
    paddingVertical: th.space.lg,
    alignItems: "center",
    marginTop: th.space.lg,
  },
  submitText: { color: th.c.onOlive, fontSize: 15, fontFamily: th.fonts.bodyBold },
}));
