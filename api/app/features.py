"""API de lecture. Chaque requête lit /data/current : une bascule est visible tout de suite."""
import csv
import hashlib
import io
import json
import os
from datetime import UTC, date, datetime, timedelta
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Literal, NamedTuple

from fastapi import APIRouter, HTTPException, Query, Request, Response
from fastapi import Path as PathParameter
from pydantic import BaseModel, ConfigDict, Field

from . import museums
from .importer import FORMAT, PARIS, dump

VERSION = os.environ.get("APP_VERSION", "dev")
STALE_AFTER = timedelta(days=14)
# Les fichiers changent rarement ; après cinq minutes, l'ETag évite de les renvoyer.
CACHE = "public, max-age=300"
ATTRIBUTION = "Ministère de la Culture, Licence Ouverte"
PAGES = {"attendance": "https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1",
         "catalogue": "https://www.data.gouv.fr/datasets/musees-de-france-base-museofile",
         "workbook": "https://www.data.gouv.fr/datasets/frequentation-des-musees-de-france-1"}
router = APIRouter()

State = Literal["usable", "no_data", "inconsistent", "duplicate"]
Count = Annotated[int | None, Field(description="Entrées déclarées. null hors de l'état usable, jamais 0 à la place")]


class Model(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Place(Model):
    ref: str
    name: str | None
    city: str | None


class Missing(Model):
    """Pourquoi l'année est vide dans le fichier, et ce qu'en dit le classeur 2001-2016."""
    reason: Annotated[Literal["published_zero", "empty", "no_row"], Field(
        description="Total publié à 0, ligne sans total, ou aucune ligne. Un 0 ne veut pas forcément dire « aucune entrée »")]
    workbook: Annotated[Literal["closed", "not_communicated", "label_withdrawn", "not_applicable", "zero", "number", "other"] | None, Field(
        description="Code du classeur, de 2014 à 2016 seulement. number : le classeur donne un nombre que le fichier n'a pas")]
    workbook_total: Annotated[int | None, Field(
        description="Nombre du classeur si workbook vaut number et si perimeter est vide. À citer seul : il n'entre dans aucun calcul")]


class Perimeter(Model):
    """D'autres lignes comptées avec ce musée, ou séparées de lui, cette année-là."""
    level: Annotated[Literal["proven", "probable"], Field(description="probable : écrire « probablement »")]
    change: Annotated[Literal["grouping", "split", "transfer"], Field(
        description="grouping : lignes ajoutées ; split : lignes de nouveau séparées ; transfer : tout le total vient d'une autre ligne")]
    role: Annotated[Literal["main", "linked"], Field(description="main : ce musée porte le total ; linked : ses entrées sont celles qui changent de ligne")]
    with_: Annotated[list[Place], Field(alias="with")]


class Year(Model):
    year: int
    state: State
    total: Count
    free: Count
    paid: Count
    free_share_pct: Annotated[float | None, Field(description="Une décimale. null sans total utilisable")]
    share_change_pts: Annotated[float | None, Field(description="Écart en points avec l'année utilisable précédente")]
    missing: Annotated[Missing | None, Field(description="Seulement si state vaut no_data")]
    notes: list[Literal["free_zero", "share_break", "perimeter", "identical_total"]]
    perimeter: list[Perimeter]
    identical_total_with: Annotated[list[str], Field(description="Références de la même ville qui déclarent le même total cette année-là")]


class Name(Model):
    from_: Annotated[int, Field(alias="from")]
    to: int
    name: str
    in_file: Annotated[bool, Field(description="Faux : nom repris du classeur 2001-2016, le fichier en donne un autre ou aucun")]


class Museum(Model):
    ref: Annotated[str, Field(description="IDPatrimostat, 7 caractères, en texte")]
    name: Annotated[str, Field(description="Nom à afficher pour la dernière année")]
    file_name: Annotated[str | None, Field(description="Nom du fichier, s'il diffère du nom affiché")]
    names: Annotated[list[Name], Field(description="Nom à afficher selon les années")]
    show_ref: Annotated[bool, Field(description="Vrai si un autre musée a le même nom dans la même ville : afficher aussi la référence")]
    city: str
    region: str
    department: str
    domains: list[str]
    linked_to: Annotated[Place | None, Field(description="Musée de rattachement. Ses entrées y sont peut-être déjà comptées")]
    attached: Annotated[list[str], Field(description="Références rattachées à ce musée")]
    usable_years: int
    years: Annotated[list[Year], Field(description="Toutes les années du fichier, dans l'ordre, même vides")]


class Frame(Model):
    """Un cadre du mur. states, totals et free suivent l'ordre de years."""
    ref: str
    name: str
    file_name: str | None
    show_ref: bool
    city: str
    region: str
    domains: list[str]
    linked: bool
    usable_years: int
    states: list[State]
    totals: list[Count]
    free: list[Count]


class Wall(Model):
    total: int
    offset: int
    limit: int
    years: list[int]
    museums: list[Frame]


class Criteria(Model):
    shared_domains_min: int
    size_ratio_max: int
    size_year: Literal["last_shared_year"]
    linked_excluded: bool
    sort: list[Literal["shared_years", "size_ratio"]]


class Candidate(Model):
    ref: str
    name: str
    city: str
    show_ref: bool
    shared_domains: list[str]
    shared_years: int
    last_shared_year: int
    total: Annotated[int, Field(description="Entrées de ce musée la dernière année commune")]
    own_total: Annotated[int, Field(description="Entrées du musée de départ la même année")]
    size_ratio: Annotated[float, Field(description="Le plus grand total divisé par le plus petit")]


class Similar(Model):
    ref: str
    criteria: Criteria
    total: int
    empty_because: Literal["no_domain", "no_usable_year", "no_match"] | None
    museums: list[Candidate]


class Period(Model):
    from_: Annotated[int, Field(alias="from")]
    to: int


class Coverage(Model):
    shared: int
    total: int


class Comparability(Model):
    year: Annotated[int, Field(description="Dernière année commune")]
    size_ratio: float
    similar_size: Annotated[bool, Field(description="Le plus grand fait au plus le double du plus petit, avant arrondi")]
    shared_domains: list[str]


class Change(Model):
    total_from: int
    total_to: int
    total_change_pct: float
    free_share_from_pct: float
    free_share_to_pct: float
    free_share_change_pts: float
    perimeter_changed: Annotated[bool, Field(description="Le périmètre compté a changé, ou probablement changé, entre ces deux années")]


class Evolution(Period):
    a: Change
    b: Change


class Poster(Model):
    """Ce que l'affiche doit porter, en plus des noms, des villes et des années."""
    period: Period | None
    coverage: Coverage
    file_date: Annotated[date | None, Field(description="Date de publication du fichier de fréquentation, heure de Paris")]
    checked_at: datetime
    attribution: str
    link: Annotated[str, Field(description="Paramètres de la page, à ajouter à son adresse")]


class Comparison(Model):
    a: Museum
    b: Museum
    shared_years: Annotated[list[int], Field(description="Années utilisables des deux côtés")]
    coverage: Coverage
    evolution: Annotated[Evolution | None, Field(description="De 2019, ou de la première année commune, à la dernière. null sans deux années communes")]
    comparability: Comparability | None
    identical_total_years: list[int]
    warnings: list[Literal["no_shared_year", "linked", "identical_totals", "different_size", "no_shared_domain", "perimeter"]]
    revision: Annotated[str, Field(description="Empreinte des deux musées : ne change que si leurs données changent")]
    poster: Poster


class CoverageYear(Model):
    year: int
    rows: int
    museums: int
    usable: int
    no_data: int
    inconsistent: int
    duplicate: int
    in_catalogue: Annotated[int, Field(description="Musées retrouvés dans Muséofile")]


class Since(Period):
    museums: Annotated[int, Field(description="Dénominateur : musées utilisables les deux années")]
    lower: int
    lower_pct: float
    median_change_pct: float


class FreeShare(Model):
    year: int
    museums: int
    entries_pct: Annotated[float, Field(description="Part des entrées de tous les musées")]
    median_museum_pct: float
    all_free: int
    none_free: int


class Size(Model):
    year: int
    museums: int
    entries: int
    median_entries: float
    under_10000: int
    top_10_pct: float
    under_10000_pct: float


class Findings(Model):
    since_2019: Since | None
    free_share: list[FreeShare]
    size: Size | None


class File(Model):
    published_at: datetime | None
    fetched_at: datetime
    checked_at: Annotated[datetime, Field(description="Dernière vérification réussie de cette source, même sans changement chez le producteur")]
    sha256: Annotated[str, Field(description="Empreinte de la version gardée ; celle d'origine pour attendance")]
    page: str


class Group(Model):
    name: str
    museums: int


class Correction(Model):
    from_: Annotated[str, Field(alias="from")]
    to: str


class Groupings(Model):
    proven: int
    probable: int
    checked_through: Annotated[int, Field(description="Dernière année relue. Après elle, aucun changement de périmètre n'est cherché")]
    to_review: Annotated[int, Field(description="Cas dont le total a changé depuis la relecture")]


class Rules(Model):
    share_break_pts: int
    size_ratio_max: int
    stale_after_days: int
    disrupted_years: Annotated[list[int], Field(description="Années marquées par les fermetures sanitaires")]


class Meta(Model):
    snapshot: str
    checked_at: Annotated[datetime, Field(description="Dernière vérification réussie de la fréquentation auprès du producteur")]
    stale: Annotated[bool, Field(description="Vrai après 14 jours sans vérification réussie")]
    sample: Annotated[bool, Field(description="Vrai si l'application sert l'extrait figé")]
    files: dict[Literal["attendance", "catalogue", "workbook"], File]
    years: list[int]
    museums: int
    complete_museums: Annotated[int, Field(description="Musées utilisables toutes les années")]
    rows: int
    coverage: list[CoverageYear]
    findings: Findings
    regions: list[Group]
    domains: list[Group]
    domain_corrections: list[Correction]
    groupings: Groupings
    rules: Rules
    attribution: str


class Problem(Model):
    code: str
    message: str


# ------------------------------------------------------------------ instantané
class Snapshot(NamedTuple):
    name: str
    meta: dict
    museums: dict[str, dict]
    wall: list[tuple[dict, set[str]]]
    seed: str


def now() -> datetime:
    return datetime.now(UTC)


def problem(status: int, code: str, message: str, **more) -> HTTPException:
    return HTTPException(status, {"code": code, "message": message} | more, {"Cache-Control": "no-store"} if status == 503 else None)


def read_meta() -> tuple[Path, bytes, dict] | None:
    """null si rien n'est importé, ou si l'instantané vient d'une version qui écrivait une autre forme."""
    folder = (Path(os.environ.get("DATA_DIR", "/data")) / "current").resolve()
    try:
        raw = (folder / "meta.json").read_bytes()
    except FileNotFoundError:
        return None
    meta = json.loads(raw)
    return (folder, raw, meta) if meta.get("format") == FORMAT else None


@lru_cache(maxsize=1)
def load(folder: Path, seed: str) -> tuple[dict, list]:
    """Tous les musées en mémoire. Un instantané ne change jamais : son chemin et son empreinte suffisent comme clé."""
    found = {museum["ref"]: museum for museum in json.loads((folder / "museums.json").read_bytes())}
    wall = []
    for museum in found.values():
        for year in museum["years"]:
            if year["missing"]:
                year["missing"].setdefault("workbook_total", None)  # absent d'un instantané de la 1.0.0, jusqu'à l'import suivant
        names = {museum["name"], museum["file_name"] or "", *(row["name"] for row in museum["names"])}
        exact = set(museums.plain(" ".join([*names, museum["city"], museum["ref"]])).split())
        wall.append((museum, exact))
    total = max((len(museum["years"]) for museum in found.values()), default=0)
    wall.sort(key=lambda row: (row[0]["usable_years"] < total, museums.plain(row[0]["city"]), museums.plain(row[0]["name"]), row[0]["ref"]))
    return found, wall


def current() -> Snapshot:
    found = read_meta()
    if not found:
        raise problem(503, "no_snapshot", "Aucune donnée importée")
    folder, raw, meta = found
    seed = hashlib.sha256(raw).hexdigest()
    return Snapshot(folder.name, meta, *load(folder, seed), seed)


def is_stale(meta: dict) -> bool:
    return now() - datetime.fromisoformat(meta["checked_at"]) > STALE_AFTER


def snapshot() -> dict | None:
    """Pour /health. extracted_at est la dernière vérification réussie."""
    found = read_meta()
    return found and {"snapshot": found[0].name, "extracted_at": found[2]["checked_at"], "stale": is_stale(found[2])}


def answer(request: Request, seed: str, build, media_type: str = "application/json", **headers: str) -> Response:
    """Réponse, ou 304 sans rien calculer. L'ETag vient des données, de la version et de la question."""
    etag = f'"{hashlib.sha256(f"{VERSION}|{seed}|{request.url.path}?{request.url.query}".encode()).hexdigest()[:32]}"'
    headers |= {"ETag": etag, "Cache-Control": CACHE}
    asked = [tag.strip().removeprefix("W/") for tag in request.headers.get("if-none-match", "").split(",")]
    if etag in asked or "*" in asked:
        return Response(status_code=304, headers=headers)
    return Response(build(), media_type=media_type, headers=headers)


def pick(data: Snapshot, *refs: str) -> list[dict]:
    refs = [ref.zfill(7) for ref in refs]
    unknown = [ref for ref in refs if ref not in data.museums]
    if unknown:
        raise problem(404, "unknown_museum", f"Musée inconnu : {', '.join(unknown)}", unknown=unknown)
    return [data.museums[ref] for ref in refs]


# ------------------------------------------------------------------ mur
def search(wall: list, query: str) -> list:
    """Tous les mots doivent commencer un mot du nom, de la ville ou de la référence ; les mots entiers passent devant."""
    asked = museums.plain(query).split()
    found = [(museum, words) for museum, words in wall if asked and all(any(word.startswith(part) for word in words) for part in asked)]
    return sorted(found, key=lambda row: not words_match(asked, row[1]))


def words_match(asked: list[str], words: set[str]) -> bool:
    return all(part in words for part in asked)


def frame(museum: dict) -> dict:
    return {key: museum[key] for key in ("ref", "name", "file_name", "show_ref", "city", "region", "domains")} | {
        "linked": museum["linked_to"] is not None, "usable_years": museum["usable_years"],
        "states": [year["state"] for year in museum["years"]], "totals": [year["total"] for year in museum["years"]],
        "free": [year["free"] for year in museum["years"]]}


def filter_name(groups: list[dict], asked: str, parameter: str) -> str:
    """Nom exact du filtre, retrouvé sans tenir compte des accents ni des majuscules."""
    found = next((group["name"] for group in groups if museums.plain(group["name"]) == museums.plain(asked)), None)
    if found is None:
        raise problem(422, "unknown_filter", f"Valeur inconnue : {asked}", parameter=parameter)
    return found


# ------------------------------------------------------------------ comparaison
def shared_years(a: dict, b: dict) -> list[int]:
    return sorted(museums.usable_years(a).keys() & museums.usable_years(b).keys())


def period(shared: list[int], first: int | None, last: int | None) -> tuple[int, int] | None:
    """Années demandées, sinon de 2019 (ou de la première année commune) à la dernière."""
    for name, asked in (("from", first), ("to", last)):
        if asked is not None and asked not in shared:
            raise problem(422, "year_not_shared", f"{asked} n'est pas une année commune", parameter=name, shared_years=shared)
    if not shared:
        return None
    last = last or shared[-1]
    if first is None:
        first = museums.BASE_YEAR if museums.BASE_YEAR in shared and museums.BASE_YEAR < last else shared[0]
    if first > last or first == last and len(shared) > 1:
        raise problem(422, "invalid_period", "La première année doit précéder la dernière")
    return (first, last) if first < last else None


def as_shared(museum: dict) -> dict:
    """La fiche telle qu'en 1.0.0 : un champ ajouté depuis ne fait pas dire aux liens déjà partagés que les données ont été révisées."""
    return museum | {"years": [year | {"missing": year["missing"] and {key: year["missing"][key] for key in ("reason", "workbook")}}
                               for year in museum["years"]]}


def comparison(data: Snapshot, a: dict, b: dict, first: int | None, last: int | None) -> dict:
    shared = shared_years(a, b)
    chosen = period(shared, first, last)
    evolution = chosen and museums.compare(a, b, *chosen)
    pair = museums.comparability(a, b, shared[-1]) if shared else None
    same = [year["year"] for year in a["years"] if b["ref"] in year["identical_total_with"]]
    warnings = {"no_shared_year": not shared, "linked": bool(a["linked_to"] or b["linked_to"]), "identical_totals": bool(same),
                "different_size": pair and not pair["similar_size"], "no_shared_domain": pair and not pair["shared_domains"],
                "perimeter": evolution and (evolution["a"]["perimeter_changed"] or evolution["b"]["perimeter_changed"])}
    revision = hashlib.sha256(dump([as_shared(a), as_shared(b)])).hexdigest()[:12]
    coverage = {"shared": len(shared), "total": len(data.meta["years"])}
    year = f"&y={shared[-1]}" if shared else ""
    return {"a": a, "b": b, "shared_years": shared, "coverage": coverage, "evolution": evolution, "comparability": pair,
            "identical_total_years": same, "warnings": [name for name, present in warnings.items() if present], "revision": revision,
            "poster": {"period": {"from": shared[0], "to": shared[-1]} if shared else None, "coverage": coverage, "file_date": file_date(data.meta),
                       "checked_at": data.meta["checked_at"].replace("+00:00", "Z"), "attribution": ATTRIBUTION,
                       "link": f"?a={a['ref']}&b={b['ref']}{year}&snap={revision}"}}


def file_date(meta: dict) -> str | None:
    published = meta["sources"]["attendance"]["published_at"]
    return published and datetime.fromisoformat(published).astimezone(PARIS).date().isoformat()


def safe(text: str) -> str:
    """L'apostrophe empêche un tableur d'exécuter un texte de la source."""
    return "'" + text if text.startswith(("=", "+", "-", "@")) else text


def table(data: Snapshot, a: dict, b: dict) -> str:
    """Une ligne par année et par musée, avec l'état de chaque valeur absente."""
    shared, buffer, source = shared_years(a, b), io.StringIO(), f"{ATTRIBUTION}, fichier du {file_date(data.meta)}"
    writer = csv.writer(buffer, lineterminator="\r\n")
    writer.writerow(["ref", "name", "city", "year", "shared", "state", "missing", "workbook_code", "total", "free", "paid", "free_share_pct",
                     "share_change_pts", "notes", "perimeter", "identical_total_with", "source"])
    for index, number in enumerate(data.meta["years"]):
        for museum in (a, b):
            year, missing = museum["years"][index], museum["years"][index]["missing"] or {}
            name = next(row["name"] for row in museum["names"] if row["from"] <= number <= row["to"])
            changes = [f"{row['level']}:{row['change']}:{row['role']}:{'+'.join(other['ref'] for other in row['with'])}" for row in year["perimeter"]]
            writer.writerow([museum["ref"], safe(name), safe(museum["city"]), number, str(number in shared).lower(), year["state"],
                             missing.get("reason"), missing.get("workbook"), year["total"], year["free"], year["paid"], year["free_share_pct"],
                             year["share_change_pts"], "|".join(year["notes"]), "|".join(changes), "+".join(year["identical_total_with"]), source])
    return "\ufeff" + buffer.getvalue()


# ------------------------------------------------------------------ accès
NO_DATA = {503: {"model": Problem, "description": "Aucune donnée importée"}}
REFUSED = NO_DATA | {404: {"model": Problem, "description": "Musée inconnu ; unknown donne les références"},
                     422: {"model": Problem, "description": "Paramètre invalide"}}
PATTERN = "^([0-9][0-9AB][0-9]{5}|[0-9]{6})$"
Ref = Annotated[str, PathParameter(pattern=PATTERN, description="IDPatrimostat ; un zéro initial perdu est rétabli")]
Side = Annotated[str, Query(pattern=PATTERN, description="IDPatrimostat d'un des deux musées")]
Limit = Annotated[int, Query(ge=1, le=200)]
From = Annotated[int | None, Query(alias="from", description="Première année de l'évolution, commune aux deux")]
To = Annotated[int | None, Query(description="Dernière année de l'évolution, commune aux deux")]


@router.get("/meta", response_model=Meta, responses=NO_DATA)
def meta(response: Response) -> dict:
    data = current()
    response.headers["Cache-Control"] = "no-cache"
    keys = ("checked_at", "sample", "years", "museums", "complete_museums", "rows", "coverage", "findings", "regions", "domains",
            "domain_corrections", "groupings")
    return {"snapshot": data.name, "stale": is_stale(data.meta), **{key: data.meta[key] for key in keys},
            # Un instantané de la 1.0.3 n'a pas de date par source : son import les avait toutes vérifiées.
            "files": {name: {key: entry[key] for key in ("published_at", "fetched_at", "sha256")}
                      | {"checked_at": entry.get("checked_at", data.meta["checked_at"]), "page": PAGES[name]}
                      for name, entry in data.meta["sources"].items()},
            "rules": {"share_break_pts": museums.SHARE_BREAK_PTS, "size_ratio_max": museums.SIZE_RATIO_MAX,
                      "stale_after_days": STALE_AFTER.days, "disrupted_years": [2020, 2021]},
            "attribution": ATTRIBUTION}


@router.get("/museums", response_model=Wall, responses=NO_DATA | {422: REFUSED[422]})
def wall(request: Request,
         q: Annotated[str, Query(max_length=80, description="Mots du nom ou de la ville, sans tenir compte des accents")] = "",
         region: Annotated[str | None, Query(max_length=80)] = None, domain: Annotated[str | None, Query(max_length=120)] = None,
         complete: Annotated[bool | None, Query(description="true : utilisables toutes les années ; false : les autres")] = None,
         offset: Annotated[int, Query(ge=0)] = 0, limit: Limit = 60) -> Response:
    """Musées complets d'abord, puis les autres, par ville puis par nom. Aucun classement par fréquentation."""
    data = current()
    region = region and filter_name(data.meta["regions"], region, "region")
    domain = domain and filter_name(data.meta["domains"], domain, "domain")

    def build() -> bytes:
        found, total = search(data.wall, q) if q.strip() else data.wall, len(data.meta["years"])
        kept = [museum for museum, _ in found if (not region or museum["region"] == region) and (not domain or domain in museum["domains"])
                and (complete is None or (museum["usable_years"] == total) is complete)]
        return dump({"total": len(kept), "offset": offset, "limit": limit, "years": data.meta["years"],
                     "museums": [frame(museum) for museum in kept[offset:offset + limit]]})
    return answer(request, data.seed, build)


@router.get("/museums/{ref}", response_model=Museum, responses=REFUSED)
def museum(request: Request, ref: Ref) -> Response:
    data = current()
    found = pick(data, ref)[0]
    return answer(request, data.seed, lambda: dump(found))


@router.get("/museums/{ref}/similar", response_model=Similar, responses=REFUSED)
def similar(request: Request, ref: Ref, limit: Annotated[int, Query(ge=1, le=50)] = 12) -> Response:
    """Musées comparables : domaine commun, taille voisine la dernière année commune, sans lien avec un autre."""
    data = current()
    mine = pick(data, ref)[0]

    def build() -> bytes:
        found, reason = museums.similar(mine, list(data.museums.values()))
        return dump({"ref": mine["ref"], "criteria": {"shared_domains_min": 1, "size_ratio_max": museums.SIZE_RATIO_MAX, "size_year": "last_shared_year",
                                                      "linked_excluded": True, "sort": ["shared_years", "size_ratio"]},
                     "total": len(found), "empty_because": reason, "museums": found[:limit]})
    return answer(request, data.seed, build)


def both(a: str, b: str) -> tuple[Snapshot, dict, dict]:
    data = current()
    if a.zfill(7) == b.zfill(7):
        raise problem(422, "same_museum", "Choisissez deux musées différents")
    return data, *pick(data, a, b)


@router.get("/compare", response_model=Comparison, responses=REFUSED)
def compare(request: Request, a: Side, b: Side, from_: From = None, to: To = None) -> Response:
    """Deux musées et leurs années communes. Aucun effet de la gratuité n'est mesuré ici."""
    data, left, right = both(a, b)
    period(shared_years(left, right), from_, to)
    return answer(request, data.seed, lambda: dump(comparison(data, left, right, from_, to)))


@router.get("/compare.csv", response_class=Response,
            responses=REFUSED | {200: {"content": {"text/csv": {}}, "description": "Une ligne par année et par musée"}})
def compare_csv(request: Request, a: Side, b: Side) -> Response:
    data, left, right = both(a, b)
    return answer(request, data.seed, lambda: table(data, left, right), "text/csv; charset=utf-8",
                  **{"Content-Disposition": f'attachment; filename="musees-en-regard-{left["ref"]}-{right["ref"]}.csv"'})
