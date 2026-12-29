# EarthRanger (test)

Our own EarthRanger with demo data, beside Trees: separate containers, network, database and address
(`earthranger.greenleaves.ga`). The code is EarthRanger's (Apache 2.0), at fixed versions, plus our corrections in
`patches/`: free maps (MapLibre, OpenFreeMap, Photon place search) instead of Mapbox, one site instead of EarthRanger's
hosted service, and repairs to the published server code.

| Step | Effect |
|---|---|
| `bash setup.sh` (root or Docker access) | Builds, installs or updates. Local only, port 18090. Data and passwords are kept. |
| `bash publish.sh` (root) | Opens the site with HTTPS, starts the nightly backup (`/var/backups/earthranger`, 14 days). |

- Account `admin`; first password in `.env` (`ADMIN_PASSWORD`, readable only by the account that ran `setup.sh`). Changing it on the site is final:
  `setup.sh` does not put the old one back.
- Before publishing, from your computer: `ssh -L 18090:127.0.0.1:18090 <account>@<server>`, then http://localhost:18090.
- Status and logs: `docker compose ps`, `docker compose logs -f api` (also `realtime`, `listener`, `worker`, `web`).
- Stop: `docker compose stop`. `docker compose down -v` also **deletes the data**.
- Restore (tested on 29 Dec 2026 in a separate database): `docker compose stop api realtime listener worker scheduler`, then
  `docker compose exec -T db pg_restore -U das -d das --clean --if-exists < das-….dump`, then `docker compose start`.
- NASA fires (`nasa/`, service `nasa`): every hour, NOAA-20 and NOAA-21, one event per place (750 m), only inside
  Gabon. Its date is the last detection; after 30 quiet days, or once closed by someone, new heat makes a new event.
  At the start it reads 8 days again, and after a failure every day missed. Each run checks the data: `Check:` in its log.
  Red: in a protected area; amber: elsewhere; green: place hot on 3 days or more in 30 (flare, factory or long fire).
  Started by `COMPOSE_PROFILES=nasa`, `NASA_TOKEN_FILE` and `NASA_UID` (owner of that file) in `.env`.
  First installation: `docker compose run --rm nasa python /nasa/setup_areas.py`, then `... /nasa/fires.py --days 8`.
  Seen by administrators, and by accounts given the permissions of the category « Alertes satellite ».
- The map loads every event of the chosen filter at once (`fetchMapEvents`), not only those in view, so the numbers on the
  groups stay true while zooming. With many thousands of events, go back to a request by area.
- Gundi (gundiservice.org, the hub of the EarthRanger team: collars, radios, drones, vehicles, SMART): our site is ready to be
  a destination. In Gundi: Connection « EarthRanger », address `https://earthranger.greenleaves.ga`, authentication by token.
  The account `gundi_service_account` sends positions, messages and events (monitoring, logistics, security); it cannot read or
  delete events, nor log in with a password. SMART or a sharing between two sites needs more: use a separate account.
  Token, valid 365 days, kept outside the project; `-e NEW_TOKEN=1` after `exec` replaces it and stops the old one:
  `(umask 077; docker compose exec -T api python manage.py shell < server/gundi_account.py | sed -n 's/^.*TOKEN=//p' > ~/.config/earthranger/gundi-token)`
  Tested on 29 Dec 2026 with Gundi's own client (`earthranger-client` 1.16.0), not yet with a real Gundi account or device.
  Gundi cannot be installed here: its gateway (`gundi-kp-dynamic-routing`) and its portal (`gundi-portal`) are not published.
- Demo animals (`demo/wildlife.py`, service `demo`, started by `COMPOSE_PROFILES=...,demo`): 3 forest elephants, 2 leopards,
  2 gorilla groups with invented positions inside real parks, one more every half hour. Before real collars arrive: take `demo`
  out of `.env`, `docker compose run --rm demo python /demo/wildlife.py --remove`, `docker compose rm -sf demo`.
- Likely cause of each fire (`nasa/insight.py`): days hot, movement, known sites within 500 m (`sites.json`, a copy from
  OpenStreetMap, ODbL; `nasa/sites.py` renews it), forest loss within 1 km. An estimate, with its reasons; never a proof.
  Heat on 3 days or more is « Chaleur répétée »: to watch, but urgent in a protected area.
- NASA forest loss (`nasa/loss.py`, service `nasa-loss`): every day, OPERA DIST-ALERT (30 m), one event with its outline per
  place of 1 ha or more, confirmed in the last 90 days, only where ESA WorldCover saw trees in 2021 (grass fires left out).
  Red: in a protected area; amber: elsewhere. A place closed by a person stays closed; 1 ha more beside it is a new event.
  First installation: `docker compose run --rm nasa-loss python /nasa/loss.py --days 90`.
- Slopes and probable streams (`nasa/terrain.py`), from NASADEM (30 m, radar of 2000), calculated once and kept in
  `nasa/terrain/` (not in git). To calculate again, without Docker: `uv run nasa/terrain.py --token-file <token>` (5 GB of memory).
  A stream is drawn where 0.5 km² or more drain. Under dense forest the radar partly sees the treetops: approximate.
  30 % and the colour classes are working values, not legal limits: `relief.py` (alerts) and `terrain.py` (colours).
  The images are served without login (`/terrain/`): they come from public data only.
  Each forest loss says its slope and nearest stream (`nasa/relief.py`); older events are completed at the next run.
  First installation: `docker compose run --rm nasa python /nasa/setup_areas.py`, then `docker compose restart nasa-loss`.
- Rain and roads (`nasa/rain.py`, service `nasa-rain`, every three hours): NASA IMERG rain of the last 7 days by square of
  11 km, written in `nasa/live/rain.json`; the map colours the unpaved roads with it. Yesterday's rain comes at about 5:30.
  The account of the token must have accepted « NASA GESDISC DATA ARCHIVE » on urs.earthdata.nasa.gov.
  Limits (`LIMITS` in `nasa/imerg.py`) are working values, checked on the 30 days before 27 Dec 2026, not an official rule.
  Roads: `nasa/roads.py`, a copy of OpenStreetMap (ODbL) of 28 Dec 2026 in `nasa/terrain/tiles/roads.json`, to renew by hand.
- The layers made from NASA data (slopes, streams, roads) have one state, `ducks/nasa-layers.js`: a new one is added to
  `NASA_LAYERS`, `LayerIcon` and the texts, and appears both in the « NASA » button and in the map filters.
- « NASA » button of the map (`src/MapNasaControl`): the alerts, and images from NASA GIBS (free, no account): daily photo,
  30 m photo with the days available for the place, rain, soil moisture, vegetation, night lights, tree height, biomass.
  The browser asks NASA directly, so NASA sees which part of the map is looked at.
- Map: a click on an empty place lists the areas there (park, concession, province). « Filtres de la carte » sets the same
  filters as EarthRanger's own menus: period, kind (each NASA event type gets a button by itself), level, areas.
- Small screens (`App.scss`, `Map/Map.scss`, `_map-panel.scss`; checked at 360, 390 and 768 px wide, and 740 × 360 sideways):
  one panel at a time, and the buttons it would cover leave. A new panel uses `useMapPanel` and `data-map-panel`; a new card on
  the map is an `article`, or has `data-map-sheet`, to become a sheet at the bottom of a phone. A tool that takes the clicks of
  the map shows `MapModeBar`: there is no Escape key on a phone.
  The filter and date boxes of the lists are sheets too (`EventFilter/styles.module.scss`). The login page fits one screen.
- New version: the browser opens its own copy first (`sw.js`), then changes to the new one by itself if the page was just
  opened and nobody is writing (`registerServiceWorker.js`); otherwise it says so under the bell.
- Class names with a dash (`styles['priority-300']`) need `import styles from`, not `import * as styles`: the build loses them.
- Colours: `$ministry-…` and `$gabon-flag` at the top of `src/das-web-react/src/common/styles/vars/_colors.scss`, taken from
  the Ministry documents in Trees, not from an official charter. `index.scss` repeats the green for Bootstrap as `14, 107, 67`.
  The login page says « Site d'essai » (`login.json`). No Ministry name or seal without its agreement.
- After changing a text in `public/locales`, raise `I18N_FILES_VERSION` (`src/i18n.js`): browsers keep the texts 7 days.
- French names of EarthRanger's own event types: `server/french_names.py`, run by `setup.sh`. The questions and
  answers inside their forms are translated in the browser, from `src/serverTexts/*.json` of the web client: what is
  saved in the database does not change. The sentences our NASA scripts write in French are shown in
  English by `src/serverTexts/nasaValues.js`: a new sentence in `nasa/*.py` must be added there. A text added in the admin site stays as written until it is added there.
- Search of events in both languages, with or without accents: word list in `das/activity/search_words.py` of the server.
  A new word in the sentences of `nasa/*.py` goes there too.
- FR/EN button: top bar and login page (`src/LanguageToggle`), for every account; the browser remembers the choice.
- Security (`web/nginx.conf.template`): protection headers, and 20 password tries at once then 10 a minute per address.
  The address `sensors/gsat` is closed: EarthRanger accepts positions there without login.
- Switched off, since they need services of EarthRanger that are not published: alert rules page (`ALERTS_ENABLED`), news,
  support by e-mail, Mapbox satellite map.
- Changing EarthRanger's code: edit in `src/`, then `git add -N . && git diff HEAD > ../../patches/<server|web>.patch`.
- Test limits: e-mails are only written to the logs; maps and search use free public servers.
