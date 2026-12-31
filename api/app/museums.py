"""Règles : du fichier officiel aux musées servis par l'API.

Un total à 0 n'est jamais une fréquentation nulle, et rien n'est corrigé ni additionné. Les cas viennent de
docs/donnees.md ; app/reviewed/ contient les copies de analyse/regroupements.csv et analyse/noms.csv.
"""
import csv
import io
import re
import unicodedata
from collections import Counter, defaultdict
from fractions import Fraction
from functools import lru_cache
from itertools import pairwise
from pathlib import Path
from statistics import median

COLUMNS = ["IDPatrimostat", "IDMuseofile", "region", "departement", "nom_du_musee", "lien_avec", "ville", "annee", "payant", "gratuit", "total"]
SHARE_BREAK_PTS = 50
SIZE_RATIO_MAX = 2
BASE_YEAR = 2019
WORKBOOK_YEARS = ("2014", "2015", "2016")
WORKBOOK_CODES = {"F": "closed", "NC": "not_communicated", "SO": "not_applicable", "": None, "0": "zero"}
LEVELS = {"prouvé": "proven", "probable": "probable"}  # « possible » : trop fragile pour être montré
CHANGES = {"regroupement": "grouping", "séparation": "split", "report": "transfer"}
REGIONS = {"Grand-Est": "Grand Est", "Pays-de-la-Loire": "Pays de la Loire"}
# Fautes de frappe et pluriels ; les différences de majuscules se règlent seules.
DOMAINS = {"Ethnonolgie": "Ethnologie", "Scieinces et techniques": "Sciences et techniques", "Amériques": "Amérique",
           "Techniques et industrie": "Technique et industrie"}
# Le fichier écrit les villes en capitales sans accent ; Muséofile donne l'écriture des autres.
CITIES = {"etaples": "Étaples", "le kremlin bicetre": "Le Kremlin-Bicêtre", "montaigu vendee": "Montaigu-Vendée",
          "chateau chinon ville": "Château-Chinon (Ville)"}
SMALL_WORDS = {"de", "du", "des", "la", "le", "les", "lès", "en", "sur", "sous", "et", "aux", "devant"}


@lru_cache
def reviewed(name: str) -> list[dict]:
    with open(Path(__file__).parent / f"reviewed/{name}.csv", encoding="utf-8", newline="") as file:
        return list(csv.DictReader(file))


# ------------------------------------------------------------------ textes
def plain(text: str) -> str:
    """Minuscules sans accent ni ponctuation, « st » lu « saint » : sert à comparer et à chercher."""
    text = unicodedata.normalize("NFKD", text.lower().replace("œ", "oe").replace("æ", "ae")).encode("ascii", "ignore").decode()
    words = re.sub(r"[^a-z0-9]+", " ", text).split()
    return " ".join({"st": "saint", "ste": "sainte"}.get(word, word) for word in words)


def clean(text: str) -> str:
    return " ".join("".join(c if c.isprintable() else " " for c in text).split())[:200]


def city_name(text: str, spellings: dict[str, str]) -> str:
    key = plain(text)
    if key in CITIES or key in spellings:
        return CITIES.get(key) or spellings[key]
    words = [word if word in SMALL_WORDS else word.capitalize() for word in key.split()]
    name = re.sub(r"\b([DL])-(?=[A-Z])", lambda found: found[1].lower() + "'", "-".join(words))
    name = name[:1].upper() + name[1:]
    return re.sub("^(Le|La|Les)-", r"\1 ", name)


# ------------------------------------------------------------------ nombres
def tenths(value: Fraction) -> float:
    """Un chiffre après la virgule, la moitié arrondie vers l'extérieur ; toujours calculé en exact."""
    size = (abs(value) * 20 + 1) // 2
    return int(size if value >= 0 else -size) / 10


def percent(part: int, whole: int) -> float:
    return tenths(Fraction(100 * part, whole))


def number(text: str) -> int | None:
    if not re.fullmatch("[0-9]{0,9}", text):
        raise ValueError(f"nombre inattendu {text!r}")
    return int(text) if text else None


# ------------------------------------------------------------------ lecture
def read(raw: bytes, columns: list[str], delimiter: str = ",") -> list[dict]:
    """Lignes du fichier, réduites aux colonnes utiles. Une colonne absente arrête l'import."""
    rows = csv.DictReader(io.StringIO(raw.decode("utf-8-sig"), newline=""), delimiter=delimiter)
    lost = [column for column in columns if column not in (rows.fieldnames or [])]
    if lost:
        raise ValueError(f"colonnes absentes : {', '.join(lost)}")
    found = []
    for line, row in enumerate(rows, 2):
        if None in row or None in row.values():
            raise ValueError(f"ligne {line} : nombre de colonnes inattendu")
        found.append({column: row[column].strip() for column in columns})
    return found


def attendance_rows(raw: bytes, this_year: int) -> list[dict]:
    rows = []
    for line, row in enumerate(read(raw, COLUMNS, ";"), 2):
        try:
            ref, link = (row[key] and row[key].zfill(7) for key in ("IDPatrimostat", "lien_avec"))
            if not re.fullmatch("[0-9][0-9AB][0-9]{5}", ref) or link and not re.fullmatch("[0-9][0-9AB][0-9]{5}", link):
                raise ValueError(f"référence inattendue {ref!r}, {link!r}")
            if not re.fullmatch("[0-9]{4}", row["annee"]) or not 2001 <= int(row["annee"]) <= this_year:
                raise ValueError(f"année inattendue {row['annee']!r}")
            rows.append({"ref": ref, "link": link, "year": int(row["annee"]), "sheet": row["IDMuseofile"], "name": clean(row["nom_du_musee"]),
                         "city": row["ville"], "region": REGIONS.get(row["region"], row["region"]), "department": row["departement"],
                         "paid": number(row["payant"]), "free": number(row["gratuit"]), "total": number(row["total"])})
        except ValueError as error:
            raise ValueError(f"ligne {line} : {error}") from error
    return rows


def spelling(texts: list[str]) -> dict[str, str]:
    """Pour chaque texte, l'écriture la plus fréquente parmi celles qui ne diffèrent que par la casse ou les accents."""
    groups = defaultdict(Counter)
    for text in texts:
        groups[plain(text)][text] += 1
    chosen = {key: min(found, key=lambda text: (-found[text], text)) for key, found in groups.items()}
    return {key: text[:1].upper() + text[1:] for key, text in chosen.items()}


def domains_by_sheet(catalogue: list[dict]) -> tuple[dict[str, list[str]], list[dict]]:
    """Domaines de chaque fiche Muséofile, et la table des écritures remplacées."""
    raw = {row["Identifiant"]: [d.strip() for d in row["Domaine_thematique"].split(";") if d.strip()] for row in catalogue}
    usual = spelling([DOMAINS.get(domain, domain) for found in raw.values() for domain in found])
    chosen = {domain: usual[plain(DOMAINS.get(domain, domain))] for found in raw.values() for domain in found}
    return ({sheet: sorted({chosen[domain] for domain in found}) for sheet, found in raw.items()},
            [{"from": before, "to": after} for before, after in sorted(chosen.items()) if before != after])


# ------------------------------------------------------------------ une année
def state_of(row: dict, count: int) -> str:
    """Dans cet ordre, comme l'analyse : sans donnée, incohérent, doublon, utilisable."""
    if not row["total"]:
        return "no_data"
    if row["paid"] is None or row["free"] is None or row["paid"] + row["free"] != row["total"]:
        return "inconsistent"
    return "duplicate" if count > 1 else "usable"


def workbook_code(value: str | None) -> str | None:
    if value is None:
        return None
    if value in WORKBOOK_CODES:
        return WORKBOOK_CODES[value]
    if value.isdecimal():
        return "number"
    return "label_withdrawn" if value.lower().startswith("retrait") else "other"


def describe_year(number: int, rows: list[dict], known: str | None) -> dict:
    states = {state_of(row, len(rows)) for row in rows} or {"no_data"}
    state = next(name for name in ("duplicate", "inconsistent", "usable", "no_data") if name in states)
    year = {"year": number, "state": state, "total": None, "free": None, "paid": None, "free_share_pct": None, "share_change_pts": None,
            "missing": None, "notes": [], "perimeter": [], "identical_total_with": []}
    if state == "usable":
        year |= {key: rows[0][key] for key in ("total", "free", "paid")} | {"free_share_pct": percent(rows[0]["free"], rows[0]["total"])}
        if not rows[0]["free"]:
            year["notes"].append("free_zero")
    elif state == "no_data":
        reason = "no_row" if not rows else "empty" if rows[0]["total"] is None else "published_zero"
        code = workbook_code(known)
        year["missing"] = {"reason": reason, "workbook": code, "workbook_total": int(known) if code == "number" else None}
    return year


def compare_shares(years: list[dict]) -> None:
    """Écart de part gratuite avec l'année utilisable précédente ; note au-dessus de 50 points, avant tout arrondi."""
    usable = [year for year in years if year["state"] == "usable"]
    for before, after in pairwise(usable):
        change = 100 * (Fraction(after["free"], after["total"]) - Fraction(before["free"], before["total"]))
        after["share_change_pts"] = tenths(change)
        if abs(change) > SHARE_BREAK_PTS:
            after["notes"].append("share_break")


# ------------------------------------------------------------------ un musée
def naming(ref: str, years: list[int], in_file: str, in_workbook: str) -> dict:
    """Nom à afficher selon les années. Hors des années relues, le nom relu le plus proche."""
    ranges = [(int(row["annee_debut"]), int(row["annee_fin"]), row["nom"]) for row in reviewed("noms") if row["ref"] == ref]
    names = []
    for year in years:
        near = min(ranges, key=lambda known: max(known[0] - year, year - known[1], 0), default=(0, 0, in_file or in_workbook or ref))
        if names and names[-1]["name"] == near[2]:
            names[-1]["to"] = year
        else:
            names.append({"from": year, "to": year, "name": near[2], "in_file": near[2] == in_file})
    return {"name": names[-1]["name"], "file_name": in_file if in_file and not names[-1]["in_file"] else None, "names": names}


def names_to_review(by_ref: dict[str, list[dict]], old: dict[str, dict]) -> list[str]:
    """Lignes que le classeur nomme autrement et que personne n'a relues dans noms.csv, parmi celles qui portent le même nom
    qu'une autre de la même ville, ou qu'une ligne reliée (lien ou fiche Muséofile commune) de n'importe quelle ville."""
    shared, known = defaultdict(set), {row["ref"] for row in reviewed("noms")}
    names = {ref: plain(latest(rows, "name")) for ref, rows in by_ref.items()}
    for ref, rows in by_ref.items():
        shared[names[ref], "city", plain(latest(rows, "city"))].add(ref)
        for row in rows:
            if row["sheet"]:
                shared[names[ref], "sheet", row["sheet"]].add(ref)
            if row["link"] and names.get(row["link"]) == names[ref]:
                shared[names[ref], "link", row["link"]] |= {ref, row["link"]}
    return sorted({ref for (name, *_), refs in shared.items() if name and len(refs) > 1 for ref in refs
                   if ref not in known and plain(old.get(ref, {}).get("name", "")) not in ("", name)})


def latest(rows: list[dict], key: str) -> str:
    return next((row[key] for row in reversed(rows) if row[key]), "")


def brief(found: dict[str, dict], ref: str, name: str | None = None) -> dict:
    museum = found.get(ref)
    return {"ref": ref, "name": museum["name"] if museum else name, "city": museum["city"] if museum else None}


def add_perimeters(found: dict[str, dict]) -> dict:
    """Regroupements prouvés et probables, sur la ligne du musée et sur celles qui sont comptées avec lui."""
    counts, checked = Counter(proven=0, probable=0, to_review=0), 0
    for row in reviewed("regroupements"):
        year, checked = int(row["annee"]), max(checked, int(row["annee"]))
        if row["niveau"] not in LEVELS:
            continue
        level, change, ref = LEVELS[row["niveau"]], CHANGES[row["sens"]], row["ref"]
        counts[level] += 1
        linked = list(zip(row["lignes_liees"].split("+"), row["noms_lignes_liees"].split(" + "), strict=True))
        for one, role, others in [(ref, "main", linked), *((other, "linked", [(ref, row["nom"])]) for other, _ in linked)]:
            target = next((y for y in found[one]["years"] if y["year"] == year), None) if one in found else None
            if target:
                target["perimeter"].append({"level": level, "change": change, "role": role, "with": [brief(found, *other) for other in others]})
                if "perimeter" not in target["notes"]:
                    target["notes"].append("perimeter")
                if target["missing"]:  # ces entrées sont comptées, ou probablement, sur une autre ligne
                    target["missing"]["workbook_total"] = None
                counts["to_review"] += role == "main" and target["total"] != int(row["total_apres"])
    return dict(counts) | {"checked_through": checked}


def add_identical_totals(found: dict[str, dict]) -> None:
    """Même ville, même année, même total : comptage commun possible, le fichier ne le dit pas."""
    groups = defaultdict(list)
    for museum in found.values():
        for year in museum["years"]:
            if year["state"] == "usable":
                groups[plain(museum["city"]), year["year"], year["total"]].append((museum["ref"], year))
    for group in groups.values():
        for ref, year in group:
            year["identical_total_with"] = [other for other, _ in group if other != ref]
            year["notes"] += ["identical_total"] * bool(year["identical_total_with"])


# ------------------------------------------------------------------ constats
def findings(found: list[dict], years: list[int]) -> dict:
    """Constats recalculés à chaque import. Le total national n'y est pas : il mélange fréquentation et périmètre."""
    last, usable = years[-1], {year: {} for year in years}
    for museum in found:
        for year in museum["years"]:
            if year["state"] == "usable":
                usable[year["year"]][museum["ref"]] = year
    first, end = usable.get(BASE_YEAR, {}), usable[last]
    changes = [Fraction(end[ref]["total"], first[ref]["total"]) - 1 for ref in first.keys() & end.keys()] if last > BASE_YEAR else []
    totals = sorted((year["total"] for year in end.values()), reverse=True)
    small = [total for total in totals if total < 10_000]
    return {
        "since_2019": {"from": BASE_YEAR, "to": last, "museums": len(changes), "lower": sum(change < 0 for change in changes),
                       "lower_pct": percent(sum(change < 0 for change in changes), len(changes)),
                       "median_change_pct": tenths(100 * median(changes))} if changes else None,
        "free_share": [{"year": year, "museums": len(rows), "entries_pct": percent(sum(y["free"] for y in rows.values()), sum(y["total"] for y in rows.values())),
                        "median_museum_pct": tenths(100 * median(Fraction(y["free"], y["total"]) for y in rows.values())),
                        "all_free": sum(y["paid"] == 0 for y in rows.values()), "none_free": sum(y["free"] == 0 for y in rows.values())}
                       for year, rows in usable.items() if rows],
        "size": {"year": last, "museums": len(totals), "entries": sum(totals), "median_entries": median(totals), "under_10000": len(small),
                 "top_10_pct": percent(sum(totals[:10]), sum(totals)), "under_10000_pct": percent(sum(small), sum(totals))} if totals else None}


def counted(values) -> list[dict]:
    return [{"name": name, "museums": count} for name, count in sorted(Counter(values).items(), key=lambda item: plain(item[0]))]


# ------------------------------------------------------------------ ensemble
def build(attendance: bytes, catalogue: bytes, workbook: bytes, this_year: int) -> tuple[list[dict], dict]:
    """Musées au format de l'API, triés par référence, et bilan."""
    rows, sheets = attendance_rows(attendance, this_year), read(catalogue, ["Identifiant", "Ville", "Domaine_thematique"])
    if not rows:
        raise ValueError("fichier de fréquentation vide")
    old = {row["ref"]: row for row in read(workbook, ["ref", "name", *WORKBOOK_YEARS])}
    domains, corrections = domains_by_sheet(sheets)
    spellings = spelling([row["Ville"] for row in sheets if row["Ville"]])
    years = list(range(min(row["year"] for row in rows), max(row["year"] for row in rows) + 1))
    by_ref = defaultdict(list)
    for row in sorted(rows, key=lambda row: (row["ref"], row["year"])):
        by_ref[row["ref"]].append(row)

    found = {}
    for ref, mine in by_ref.items():
        known, by_year = old.get(ref, {}), defaultdict(list)
        for row in mine:
            by_year[row["year"]].append(row)
        described = [describe_year(year, by_year[year], known.get(str(year))) for year in years]
        compare_shares(described)
        # Le dernier identifiant de fiche peut être mal saisi : on garde le dernier que Muséofile connaît.
        sheet = next((row["sheet"] for row in reversed(mine) if row["sheet"] in domains), "")
        found[ref] = {"ref": ref, **naming(ref, years, latest(mine, "name"), clean(known.get("name", ""))),
                      "city": city_name(latest(mine, "city"), spellings), "region": latest(mine, "region"), "department": latest(mine, "department"),
                      "domains": domains.get(sheet, []), "usable_years": sum(year["state"] == "usable" for year in described), "years": described}
    same = Counter((plain(museum["name"]), plain(museum["city"])) for museum in found.values())
    for ref, museum in found.items():
        link = next((row["link"] for row in reversed(by_ref[ref]) if row["link"] and row["link"] != ref), None)
        museum["show_ref"] = same[plain(museum["name"]), plain(museum["city"])] > 1
        museum["linked_to"] = link and brief(found, link)
        museum["attached"] = []
    for ref, museum in found.items():
        if museum["linked_to"] and museum["linked_to"]["ref"] in found:
            found[museum["linked_to"]["ref"]]["attached"].append(ref)
    add_identical_totals(found)
    groupings = add_perimeters(found)

    coverage = []
    for year in years:
        mine = [row for row in rows if row["year"] == year]
        count = Counter(row["ref"] for row in mine)
        states = Counter(state_of(row, count[row["ref"]]) for row in mine)
        coverage.append({"year": year, "rows": len(mine), "museums": len(count),
                         **{state: states[state] for state in ("usable", "no_data", "inconsistent", "duplicate")},
                         "in_catalogue": len({row["ref"] for row in mine if row["sheet"] in domains})})
    museums = list(found.values())
    return museums, {
        "rows": len(rows), "museums": len(museums), "usable": sum(row["usable"] for row in coverage), "catalogue": len(domains), "workbook": len(old),
        "years": years, "complete_museums": sum(museum["usable_years"] == len(years) for museum in museums), "coverage": coverage,
        "findings": findings(museums, years), "regions": counted(museum["region"] for museum in museums),
        "domains": counted(domain for museum in museums for domain in museum["domains"]), "domain_corrections": corrections, "groupings": groupings,
        "names_to_review": names_to_review(by_ref, old)}


# ------------------------------------------------------------------ deux musées
def usable_years(museum: dict) -> dict[int, dict]:
    return {year["year"]: year for year in museum["years"] if year["state"] == "usable"}


def perimeter_changed(museum: dict, first: int, last: int) -> bool:
    """Prouvé : l'année elle-même compte d'autres lignes. Probable : le changement a lieu entre l'année d'avant et celle-ci."""
    return any(first <= year["year"] <= last and (entry["level"] == "proven" or year["year"] > first)
               for year in museum["years"] for entry in year["perimeter"])


def comparability(a: dict, b: dict, year: int) -> dict:
    small, large = sorted((usable_years(a)[year]["total"], usable_years(b)[year]["total"]))
    return {"year": year, "size_ratio": int(Fraction(large, small) * 100 + Fraction(1, 2)) / 100, "similar_size": large <= SIZE_RATIO_MAX * small,
            "shared_domains": [domain for domain in a["domains"] if domain in b["domains"]]}


def change(museum: dict, first: int, last: int) -> dict:
    before, after = usable_years(museum)[first], usable_years(museum)[last]
    points = Fraction(after["free"], after["total"]) - Fraction(before["free"], before["total"])
    return {"total_from": before["total"], "total_to": after["total"],
            "total_change_pct": tenths(100 * (Fraction(after["total"], before["total"]) - 1)),
            "free_share_from_pct": before["free_share_pct"], "free_share_to_pct": after["free_share_pct"],
            "free_share_change_pts": tenths(100 * points), "perimeter_changed": perimeter_changed(museum, first, last)}


def related(a: dict, b: dict) -> bool:
    """Reliés, comptés ensemble une année, ou même total la même année : pas une comparaison entre deux musées distincts."""
    links = {(one["ref"], one["linked_to"]["ref"]) for one in (a, b) if one["linked_to"]}
    return bool(links & {(a["ref"], b["ref"]), (b["ref"], a["ref"])}) or any(
        b["ref"] in year["identical_total_with"] or any(b["ref"] == row["ref"] for entry in year["perimeter"] for row in entry["with"])
        for year in a["years"])


def similar(museum: dict, others: list[dict]) -> tuple[list[dict], str | None]:
    """Au moins un domaine commun, taille entre la moitié et le double la dernière année commune, aucun musée relié à un autre."""
    mine, wanted, found = usable_years(museum), set(museum["domains"]), []
    if not mine or not wanted:
        return [], "no_domain" if mine else "no_usable_year"
    for other in others:
        if other["ref"] == museum["ref"] or other["linked_to"] or wanted.isdisjoint(other["domains"]):
            continue
        theirs = usable_years(other)
        shared = mine.keys() & theirs.keys()
        if not shared:
            continue
        last = max(shared)
        own, total = mine[last]["total"], theirs[last]["total"]
        if max(own, total) > SIZE_RATIO_MAX * min(own, total) or related(museum, other):
            continue
        pair = comparability(museum, other, last)
        found.append((-len(shared), Fraction(max(own, total), min(own, total)), other["ref"], {
            "ref": other["ref"], "name": other["name"], "city": other["city"], "show_ref": other["show_ref"],
            "shared_domains": pair["shared_domains"], "shared_years": len(shared), "last_shared_year": last, "total": total,
            "own_total": own, "size_ratio": pair["size_ratio"]}))
    return [row[3] for row in sorted(found, key=lambda row: row[:3])], None if found else "no_match"


def compare(a: dict, b: dict, first: int, last: int) -> dict:
    """Comparaison sur les seules années utilisables des deux côtés, de first à last."""
    return {"from": first, "to": last, "a": change(a, first, last), "b": change(b, first, last)}
