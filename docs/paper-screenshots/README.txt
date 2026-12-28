PGx Research Platform - images for the IEEE paper
Captured from the running application (Docker stack, http://localhost:8080), light theme, 2x resolution.

01-docker-development.png   Real output of `docker compose ps -a`, `docker images` and `docker volume ls` for the five-service stack.
02-initial-website.png      The public landing page as a signed-out visitor sees it.
03-dashboard.png            The full analytics dashboard (cohort overview, phenotype charts, response by medication,
                            gnomAD comparison, analysis runner, saved results). Data are synthetic plus an open public cohort.

Items 4 to 6 (duration graph, onset graph, symptoms graph) are NOT included.
The platform does not record those quantities: treatment start/end dates and assessment dates are empty in the data,
there is no symptom-onset field, and the only adverse event in the demo data is one placeholder term. Charts of them
would have to be invented, so none were made. Add the fields and data first (or tell us which real quantities to plot).

closest-available/          Real outcome charts the platform does produce, if the paper needs figures in their place:
  A-clopidogrel-CYP2C19-response-by-phenotype.png   Proportion improved by CYP2C19 phenotype, Wilson 95% CI, n shown.
  B-codeine-CYP2D6-response-by-phenotype.png        Proportion improved by CYP2D6 phenotype, Wilson 95% CI, n shown.
Both come from a synthetic cohort with an artificial built-in effect; the platform says so on the page. They show the
pipeline working, not biology. Groups under 5 people are masked by design.
