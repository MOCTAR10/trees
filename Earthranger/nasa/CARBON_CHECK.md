# Carbon check: figures in Trees against NASA (28 Dec 2026)

Read-only check. Nothing was changed in Trees.

## National stock of aboveground biomass

| Source | Year | Billion tonnes |
|---|---|---|
| Trees (`agb_stock_2000`, Woodwell/WHRC through Global Forest Watch) | 2000 | 6.65 |
| NASA GEDI L4B v2.1, country table | 2019-2023 | 6.05 ± 0.10 |
| FAO, as quoted in the same NASA table | - | 5.25 |

Trees is 10 % above NASA. The net loss of cover in Trees (about 99,000 ha, 0.4 % of the forest) is far too small to
explain it: the two methods differ. The conversion to CO2 in Trees (0.47 x 44/12) is right.

## By province (t/ha, all land)

| Province | Source of Trees | GEDI | Difference | GEDI 1 km cells with a value |
|---|---|---|---|---|
| Estuaire | 249 | 230 | +8 % | 29 % |
| Haut-Ogooué | 205 | 151 | +36 % | 48 % |
| Moyen-Ogooué | 232 | 263 | -12 % | 31 % |
| Ngounié | 269 | 245 | +10 % | 22 % |
| Nyanga | 206 | 215 | -4 % | 30 % |
| Ogooué-Ivindo | 280 | 249 | +12 % | 50 % |
| Ogooué-Lolo | 282 | 291 | -3 % | 50 % |
| Ogooué-Maritime | 228 | 173 | +32 % | 26 % |
| Woleu-Ntem | 288 | 242 | +19 % | 42 % |

The same method gives 6.59 (Trees' source) and 5.95 (GEDI) for the country: within 2 % of the published totals.
GEDI measured only part of each province; the mean of the measured cells stands for the rest.

## At the four AfriSAR sites (2016, t/ha)

| Site | AfriSAR | GEDI | Source of Trees |
|---|---|---|---|
| Lopé | 277 | 254 | 195 |
| Mabounié | 305 | 259 | 240 |
| Mondah | 134 | 88 | 235 |
| Rabi | 275 | 195 | 278 |

The map behind Trees misses the contrast between degraded forest (Mondah) and dense forest (Lopé, Mabounié). GEDI is
low at all four sites. So neither is exact for a single place. Small areas (9 to 179 km2), and different years.

## One tree: the formula of Trees on the trees measured at Mondah (4,047 stems of 10 cm or more)

- With the height measured in the field: 3 % below the field file (122 stems). The formula in use (Chave 2014) is right.
- With the height estimated by Trees: 16 % too high in total; +30 % for 10-30 cm, -2 % above 70 cm.
  The estimated heights are too tall (22.8 m against 20.0 m on average), and wood density slightly high (0.57 against 0.53).
- One site only, mostly small trees near Libreville: not a correction factor for the country.

## Corrected in Trees (28 Dec 2026, not committed)

1. Province cover 2000 was the land area: Global Forest Watch gives the same file name to exports at 0 %, 10 % and 30 % canopy.
   The import now takes only 30 %. No export at 30 % by province exists for 2000: the figure is left out rather than shown at
   10 % (25.9 Mha against 24.7 Mha for the country). Provinces 2010 (30 %) are right.
2. Net flux was labelled 2001-2024: it covers 2001-2025 (gross emissions 366.9 Mt = the sum of the 25 years).
3. `chave_2005_moist` now 0.0509 x rho D2 H; `chave_2014_e` now Eq. 7 as published; `phase2_generic` removed. None was in use.
4. The text for the AI gives the published formulas, and the root share the engine really uses (0.18).

## Trees' own calculation beside Global Forest Watch

- Never added together: one is per tree (kg, year of the scan), the other per country or per hectare (year 2000).
- Same carbon fraction (0.47) and CO2 factor (44/12).
- Different scope: a tree counts its roots, « Stock de CO2 aérien » does not.
- Different root share: 0.18 of the aerial part in Trees (Phase 2 specification, 0.15 to 0.22), 0.23 in Global Forest Watch.
  A tree's carbon would be 4 % higher with 0.23.

## Not checked

Soil carbon, emissions by year and net flux: these NASA products do not measure them.

Sources: GEDI_L4B_Country_Biomass_2321, GEDI_L4B_Gridded_Biomass_V2_1_2299, AfriSAR_AGB_Maps_1681,
AfriSAR_Mondah_Field_Data_1580 (NASA ORNL DAAC); WHRC V4 2000 (Global Forest Watch), one row in 36 read.
