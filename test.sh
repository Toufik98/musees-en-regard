#!/usr/bin/env bash
# Tests des images, puis essai de l'ensemble sur l'extrait complet livré dans l'image, sans contacter le producteur.
# Identique sur le poste et en CI. Remplace l'instance locale si elle tourne, avec ses données.
# E2E=1 ajoute le parcours dans un navigateur (npm ci dans web/ d'abord).
set -euo pipefail
cd "$(dirname "$0")"
export TAG=${TAG:-dev} PORT=${PORT:-19400}
images=ghcr.io/toufik98/musees-en-regard image=$images-api
# L'image embarque des copies de l'analyse : elles doivent rester identiques à l'original.
for name in regroupements noms; do cmp "analyse/$name.csv" "api/app/reviewed/$name.csv"; done
for name in attendus.json frequentation.csv historique.csv museofile_reduit.csv; do cmp "analyse/reference/$name" "api/tests/reference/$name"; done
docker build --target test -t "$image:test" api
docker build -t "$image:$TAG" api
docker build --target test web
docker build -t "$images-web:$TAG" web
trap 'docker compose --profile jobs down --volumes' EXIT
docker compose --profile jobs down --volumes
docker compose up -d --wait
get() { curl -fsS --retry 5 --retry-connrefused --retry-delay 1 "http://127.0.0.1:${PORT}/projects/musees-en-regard$1"; }
job() { docker compose run --rm -T -e SOURCE_URL=sample musees-en-regard-job-import "$@"; }

# Réponse lue en entier d'abord : un grep qui s'arrête tôt ferait échouer curl.
[[ $(get /) == *'43,2'* && $(get /en/) == *'43.2%'* && $(get /methode/) == *'Méthode et limites'* ]]
if get /absent.js 2>/dev/null; then echo "Un fichier absent doit répondre 404" >&2; exit 1; fi
[[ $(get /health) == *"\"version\":\"$TAG\",\"data\":null"* ]]
[[ $(get /api/openapi.json) == *'"openapi"'* ]]
# Deux imports de suite donnent les mêmes réponses.
pair='/api/v1/compare.csv?a=2903901&b=5603401'
job; first=$(get "$pair" | sha256sum); one=$(get /health)
job; second=$(get "$pair" | sha256sum); two=$(get /health)
[ "$first" = "$second" ] && [ "$one" != "$two" ]
[[ $two == *'"stale":false'* ]]
[[ $(get /api/v1/meta) == *'"museums":1246,"complete_museums":539,"rows":12292'* ]]
[[ $(get /api/v1/museums/2903901) == *'"year":2024,"state":"usable","total":42814,"free":18487,"paid":24327,"free_share_pct":43.2'* ]]
# La première réponse, écrite dans la page, est celle de l'API, à l'heure de vérification près.
undated() { sed -E 's/"checked_at":"[^"]*"//'; }
cmp <(get '/api/v1/compare?a=2903901&b=5603401' | undated) <(undated <web/reference/compare.json)
if [ -n "${E2E:-}" ]; then (cd web && npm run build && npx playwright test); fi
# Un import tué en cours de route laisse un dossier .partial et ne change rien à ce qui est servi.
job sh -c 'python -m app.importer &
  until ls -d /data/*.partial 2>/dev/null; do kill -0 $! || exit 1; sleep 0.02; done
  kill -9 $! && ls -d /data/*.partial'
[ "$(get /health)" = "$two" ]
# Retour à l'instantané précédent, visible dans /health.
job python -m app.importer --restore
[ "$(get /health)" = "$one" ]
echo "Tests réussis"
