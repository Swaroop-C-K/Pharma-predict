"""Convert CPIC/PharmVar gene xlsx tables to JSON (one folder per gene). Cells are copied verbatim; nothing invented.
Usage: python database/reference/convert_cpic.py
"""
import json, hashlib, warnings, pathlib, datetime
import openpyxl
warnings.filterwarnings("ignore")
SRC = pathlib.Path(__file__).parent / "cpic" / "source"
OUTROOT = pathlib.Path(__file__).parent / "cpic" / "json"

def sheet(name, tab):
    return list(openpyxl.load_workbook(SRC / name, data_only=True)[tab].iter_rows(values_only=True))
def s(v):
    if v is None: return None
    v = str(v).strip()
    return None if v in ("", "None") else v
def sha(name): return hashlib.sha256((SRC / name).read_bytes()).hexdigest()

def convert(G):
    out = OUTROOT / G; out.mkdir(exist_ok=True, parents=True)
    rows = sheet(f"{G}_allele_definition_table.xlsx", "Alleles")
    hdr = rows[1]
    variants = [{"col": i, "name": s(hdr[i]), "protein_effect": s(rows[2][i]), "grch38_position": s(rows[3][i]),
                 "ng_position": s(rows[4][i]), "rsid": s(rows[5][i])} for i in range(1, len(hdr))]
    struct_col = next((i for i in range(1, len(hdr)) if hdr[i] and "Structural" in str(hdr[i])), None)
    alleles = []
    for r in rows[7:]:
        if not s(r[0]): continue
        defs = {str(i): s(r[i]) for i in range(1, len(r)) if s(r[i]) is not None}
        alleles.append({"allele": s(r[0]), "definition": defs,
                        "structural_note": s(r[struct_col]) if struct_col is not None else None})
    chg = sheet(f"{G}_allele_definition_table.xlsx", "Change log")
    latest_def = f"{str(chg[1][0])[:10]}: {s(chg[1][1])}" if len(chg) > 1 else None
    json.dump({"gene": G, "variants": variants, "alleles": alleles}, open(out / "allele_definitions.json", "w"), indent=1)

    fn = [{"allele": s(r[0]), "activity_value": s(r[1]), "clinical_function": s(r[3]), "strength_of_evidence": s(r[6])}
          for r in sheet(f"{G}_allele_functionality_reference.xlsx", "Allele Function")[2:] if s(r[0])]
    json.dump(fn, open(out / "allele_function.json", "w"), indent=1)

    dp = [{"diplotype": s(r[0]), "activity_score": s(r[1]), "phenotype": s(r[2]), "ehr_priority": s(r[3])}
          for r in sheet(f"{G}_Diplotype_Phenotype_Table.xlsx", "Diplotypes")[1:] if s(r[0])]
    json.dump(dp, open(out / "diplotype_phenotype.json", "w"), indent=1)
    gen = sheet(f"{G}_Diplotype_Phenotype_Table.xlsx", "Generated")[0][1]

    ph = [{"allele1_function": s(r[0]), "allele2_function": s(r[1]), "activity_value1": s(r[2]), "activity_value2": s(r[3]),
           "activity_score": s(r[4]), "phenotype": s(r[5]), "description": s(r[6])}
          for r in sheet(f"{G}_phenotypes.xlsx", "Phenotype")[2:] if s(r[0])]
    json.dump(ph, open(out / "function_pair_phenotype.json", "w"), indent=1)

    gm = [{"source": s(r[1]), "code_type": s(r[2]), "code": s(r[3])}
          for r in sheet(f"{G}-Gene_Resource_Mappings.xlsx", "mapping")[1:] if s(r[0])]
    json.dump(gm, open(out / "gene_resource_mappings.json", "w"), indent=1)

    fr = sheet(f"{G}_frequency_table.xlsx", "Allele frequency"); fh = fr[1]
    json.dump([{"allele": s(r[0]), "frequencies": {s(fh[i]): r[i] for i in range(1, len(fh)) if s(fh[i])}}
               for r in fr[2:] if s(r[0])], open(out / "allele_frequency.json", "w"), indent=1)

    files = sorted(p.name for p in SRC.glob(f"{G}*.xlsx"))
    json.dump({"gene": G, "source": "CPIC (cpicpgx.org) / PharmVar (pharmvar.org) tables supplied by project owner",
               "converted_at": datetime.datetime.now(datetime.timezone.utc).isoformat(),
               "diplotype_table_generated_on": str(gen),
               "allele_definition_changelog_latest": latest_def,
               "licence_note": "Verify CPIC/PharmVar licence/terms before any redistribution; used here for academic research.",
               "source_files_sha256": {f: sha(f) for f in files}}, open(out / "PROVENANCE.json", "w"), indent=1)
    print(G, "alleles", len(alleles), "variants", len(variants), "diplotypes", len(dp), "functions", len(fn))

for g in ("CYP2C19", "CYP2D6"): convert(g)
