# Skærmlys Devices: a synthetic job ad

An invented company and ad for the demo job board, matched against the synthetic pool in
`tests/fixtures/pool`. An embedded firmware role, far from John Doe's profile, so the
demo shows a "Low fit" job for him. Nobody in the pool knows C++ or RTOS work; Nadia Kowal, the strongest in Python, ranks first.

| File | What it is |
|---|---|
| `ad.md` | The job ad |
| `extraction.json` | A **hand-written stand-in** for the rubric extraction, with quotes copied verbatim from the ad. Not a model answer |

Its vacancies and the other demo jobs are listed in `tests/fixtures/jobs/board.yaml`.

To record a real extraction (one paid call, about $0.03; only with permission):

```bash
uv run unapply job extract tests/fixtures/jobs/skaerm_embedded/ad.md --allow-api --record tests/fixtures/jobs/skaerm_embedded/extraction.json --out data/jobs/skaerm_embedded.json
```

Then run `uv run pytest tests/test_board.py` and adjust the expected results if the model
splits the ad differently.
