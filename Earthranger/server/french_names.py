"""French names for the event types and categories of EarthRanger's starting data, run by setup.sh; safe to run again.

Only the names still in English are replaced: a name changed in the administration pages stays.
Run with `manage.py shell < french_names.py`.
"""
from django.conf import settings

from activity.models import EventCategory, EventType
from utils.tenant.managers import set_tenant

CATEGORIES = {
    "security": ("Security", "Sécurité"),
    "logistics": ("Logistics", "Logistique"),
    "monitoring": ("Monitoring", "Suivi"),
    "analyzer_event": ("Analyzer Event", "Alertes automatiques"),
}
TYPES = {
    "acoustic_detection": ("Acoustic Detection", "Détection acoustique"),
    "gfw_activefire_alert": ("Active Fire Alert (GFW)", "Alerte feu actif (GFW)"),
    "gfw_glad_alert": ("GLAD Tree-Loss Alert (GFW)", "Alerte perte d'arbres GLAD (GFW)"),
    "silence_source_provider_rep": ("Silent Source Provider", "Fournisseur de données muet"),
    "silence_source_rep": ("Silent Source", "Appareil muet"),
    "subject_proximity": ("Subject Proximity", "Appareils proches"),
    "immobility": ("Immobility", "Immobilité"),
    "immobility_all_clear": ("Immobility All Clear", "Fin d'immobilité"),
    "low_speed_wilcoxon": ("Low Speed (Wilcoxon)", "Vitesse faible (Wilcoxon)"),
    "low_speed_wilcoxon_all_clear": ("Low Speed (Wilcoxon) All Clear", "Fin de vitesse faible (Wilcoxon)"),
    "low_speed_percentile": ("Low Speed (Percentile)", "Vitesse faible (percentile)"),
    "geofence_break": ("Geofence Break", "Barrière virtuelle franchie"),
    "proximity": ("Proximity", "Proximité"),
    "invasive_species_rep": ("Invasive Species", "Espèce envahissante"),
    "all_posts": ("All Posts", "Tous les postes"),
    "fence_rep": ("Fence", "Clôture"),
    "radio_rep": ("Radio Report", "Rapport radio"),
    "fire_rep": ("Fire", "Feu constaté"),
    "hwc_rep": ("Human Wildlife Contact", "Conflit homme-faune"),
    "injured_animal_rep": ("Injured Animal", "Animal blessé"),
    "rainfall_rep": ("Rainfall", "Pluie"),
    "rhino_sighting_rep": ("Rhino Sighting", "Rhinocéros observé"),
    "wildlife_sighting_rep": ("Wildlife Sighting", "Animal observé"),
    "cameratrap_rep": ("Camera Trap", "Piège photo"),
    "accident_rep": ("Accident", "Accident"),
    "animal_control_rep": ("Animal Control", "Contrôle d'animaux"),
    "arrest_rep": ("Arrest", "Arrestation"),
    "carcass_rep": ("Carcass", "Carcasse"),
    "confiscation_rep": ("Confiscation", "Saisie"),
    "incident_collection": ("Incident Collection", "Incident (groupe d'événements)"),
    "light_rep": ("Light", "Lumière"),
    "medevac_rep": ("MedEvac", "Évacuation médicale"),
    "contact_rep": ("Poacher Contact", "Contact avec des braconniers"),
    "poacher_camp_rep": ("Poachers Camp", "Camp de braconniers"),
    "ranger_shot_rep": ("Ranger Shot", "Tir d'un agent"),
    "shot_rep": ("Shot", "Coup de feu"),
    "sit_rep": ("SIT-REP", "Rapport de situation"),
    "snare_rep": ("Snare", "Piège"),
    "spoor_rep": ("Spoor", "Traces"),
    "activity_rep": ("Suspicious Activity", "Activité suspecte"),
    "traffic_rep": ("Traffic", "Circulation"),
    "entry_alert_rep": ("Entry Alert", "Alerte d'entrée"),
}

set_tenant(settings.SERVER_FQDN)
changed = 0
for model, names in ((EventCategory, CATEGORIES), (EventType, TYPES)):
    for value, (english, french) in names.items():
        changed += model.objects.filter(value=value, display=english).exclude(display=french).update(display=french)
print(f"{changed} names put in French")
