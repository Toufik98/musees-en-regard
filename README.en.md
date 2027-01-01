# Museums face to face

[Français](README.md)

For two similar museums, how do admissions and the share of free admissions change over time?
The site opens on a real case, lets you choose two museums from a wall of frames, and turns them into a poster to print.

The figures are reported admissions, not individual visitors. They cannot be used to measure an effect of free entry on attendance.

## Start

Requires Docker with Compose.

```sh
cp .env.example .env
docker compose up -d --build --wait
docker compose run --rm -e SOURCE_URL=sample musees-en-regard-job-import   # files of 28 December 2026, no network
```

Open http://localhost:19400/projects/musees-en-regard/en/. Stop with `docker compose --profile jobs down`; add `--volumes` to delete the data too.
Without `-e SOURCE_URL=sample`, the import downloads the three official files (5.5 MB).

## Test

`./test.sh` builds both images, runs their tests, then tries two imports, an interrupted import and a rollback, without contacting the publisher.
With Node 24 or later, `cd web && npm ci && npx playwright install chromium`, then `E2E=1 ./test.sh` adds the browser journey.
`./scan.sh` then looks for secrets and known vulnerabilities.

## Data

French Ministry of Culture, Open Licence: [attendance of Musées de France](https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1) and [Muséofile](https://www.data.gouv.fr/datasets/musees-de-france-base-museofile).
It covers “Musées de France” only, from 2014 to 2024. A total of 0 is treated as missing data. Nothing is corrected, estimated or added up.
Typefaces: Bodoni Moda 6.0.1 and Work Sans 6.0.2, SIL Open Font License 1.1.

## Accept a refused source

A source that lost too much is refused at every import, and the previous copy stays. If the publisher really changed it, `docker compose run --rm musees-en-regard-job-import python -m app.importer --accept SOURCE` takes it for one import. `SOURCE` is `attendance`, `catalogue` or `workbook`.

Limit: the import sees what is missing, not what is wrong. Filled but wrong values get through, and so does a slow loss, under 5% of the records at each import.

## Restore

`docker compose run --rm musees-en-regard-job-import python -m app.importer --restore` puts the previous snapshot back in service. `data.snapshot` in `/health` shows the change.

Versions 1.0.0 and 1.0.1 read each other's data: neither an upgrade nor a rollback needs an import or `--restore`. After a rollback to 1.0.0, a shared link to a museum with an empty year may wrongly say the data was revised, until the next import or `--restore`.

Architecture, endpoints and data rules are described in [README.md](README.md).
