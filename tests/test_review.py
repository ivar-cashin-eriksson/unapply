"""Review sheet tests. Synthetic data only."""

from datetime import date

import pytest
import yaml
from pydantic import ValidationError

from unapply.matching.filters import experience_kind
from unapply.review import (
    ATTACHED,
    ReviewError,
    apply_review_sheet,
    export_review_sheet,
)
from unapply.schemas import (
    DatePrecision,
    Evidence,
    Experience,
    ExperienceKind,
    PersonalKind,
    PersonalNote,
    Profile,
    Skill,
    SkillCategory,
    SkillLevel,
    Source,
    SourceKind,
)


@pytest.fixture
def profile():
    cv = Source(kind=SourceKind.CV)
    kafka = Evidence(source_id=cv.id, quote="Built Kafka pipelines:\n5M events/day")
    lang = Evidence(source_id=cv.id, quote="Danish (fluent)")
    return Profile(
        headline="Data engineer",
        # The notes file backs nothing, but is kept as a record of what was used.
        sources=[cv, Source(kind=SourceKind.FREE_TEXT, uri="notes.md")],
        evidence=[kafka, lang],
        experiences=[
            Experience(
                title="Data Engineer",
                organisation="Acme",
                start=date(2021, 3, 1),
                end=date(2024, 1, 1),
                end_precision=DatePrecision.YEAR,
                summary='Pipelines with "quotes": and colons',
                evidence_ids=[kafka.id],
            )
        ],
        # Sorted by name, as extraction and review keep them.
        skills=[
            Skill(
                name="danish",
                category=SkillCategory.LANGUAGE,
                self_level=SkillLevel.ADVANCED,
                evidence_ids=[lang.id],
            ),
            Skill(
                name="kafka", category=SkillCategory.TECHNOLOGY, evidence_ids=[kafka.id]
            ),
        ],
    )


def _edit(sheet: str, change) -> str:
    data = yaml.safe_load(sheet)
    change(data)
    return yaml.safe_dump(data, allow_unicode=True)


def test_unedited_sheet_round_trips_without_approval(profile):
    sheet = export_review_sheet(profile)
    assert "# cv: Built Kafka pipelines: 5M events/day" in sheet
    assert 'start: "2021-03"' in sheet
    # A bare year, which YAML reads back as a number.
    assert "    end: 2024\n" in sheet
    reviewed = apply_review_sheet(profile, sheet)
    assert reviewed.model_dump(
        exclude={"approved_by_candidate_at"}
    ) == profile.model_dump(exclude={"approved_by_candidate_at"})
    assert reviewed.approved_by_candidate_at is None


def test_levels_removals_corrections_additions_and_approval(profile):
    def change(d):
        d["approve"] = True
        d["skills"][1]["level"] = 4  # kafka
        d["skills"][0]["keep"] = False  # danish
        d["experiences"][0]["end"] = "2024-06"
        d["add_skills"] = [
            {
                "name": " Matlab ",
                "category": "technology",
                "level": 2,
                "note": "Coursework at university, 2016.",
            }
        ]

    reviewed = apply_review_sheet(profile, _edit(export_review_sheet(profile), change))
    assert reviewed.approved_by_candidate_at is not None
    assert [s.name for s in reviewed.skills] == ["kafka", "matlab"]
    assert reviewed.skill("kafka").self_level == SkillLevel.ADVANCED
    assert reviewed.experiences[0].end == date(2024, 6, 1)
    [note] = [
        e for e in reviewed.evidence if e.id in reviewed.skill("matlab").evidence_ids
    ]
    kinds = {s.id: s.kind for s in reviewed.sources}
    assert kinds[note.source_id] == SourceKind.INTERVIEW
    # Danish's evidence is no longer used by anything, so it is dropped.
    assert "Danish (fluent)" not in [e.quote for e in reviewed.evidence]


def test_plain_words_stay_text(profile):
    # YAML 1.1 reads yes/no/on as booleans; the sheet reads only true/false as them.
    sheet = export_review_sheet(profile)
    sheet = sheet.replace(
        'summary: "Pipelines with \\"quotes\\": and colons"', "summary: yes"
    ).replace("approve: false", "approve: TRUE")
    sheet += "- name: Matlab\n  category: technology\n  note: on\n"
    reviewed = apply_review_sheet(profile, sheet)
    assert reviewed.experiences[0].summary == "yes"
    assert reviewed.approved_by_candidate_at is not None
    [note] = [
        e for e in reviewed.evidence if e.id in reviewed.skill("matlab").evidence_ids
    ]
    assert note.quote == "on"


def test_deleting_a_row_removes_the_item(profile):
    def change(d):
        d["skills"] = [s for s in d["skills"] if s["name"] != "danish"]
        d["experiences"] = []

    reviewed = apply_review_sheet(profile, _edit(export_review_sheet(profile), change))
    assert [s.name for s in reviewed.skills] == ["kafka"]
    assert reviewed.experiences == []


@pytest.mark.parametrize(
    ("change", "message"),
    [
        (
            lambda d: d.update(profile="00000000-0000-0000-0000-000000000000"),
            "is for profile",
        ),
        (lambda d: d["skills"][0].update(level=7), 'skills "danish" level'),
        (lambda d: d["skills"][0].update(name="rust"), "unknown skills"),
        (lambda d: d["skills"].append(dict(d["skills"][0])), "more than once"),
        (lambda d: d["experiences"][0].update(start="March 2021"), "isn't YYYY"),
        (
            lambda d: d.update(
                add_skills=[{"name": "go", "category": "technology", "note": " "}]
            ),
            "where you used",
        ),
        (
            lambda d: d.update(
                add_skills=[{"name": "Kafka", "category": "technology", "note": "x"}]
            ),
            "already in skills",
        ),
        (lambda d: d.update(colour="blue"), "colour"),
    ],
)
def test_invalid_sheets_are_rejected_with_a_reason(profile, change, message):
    with pytest.raises(ReviewError, match=message):
        apply_review_sheet(profile, _edit(export_review_sheet(profile), change))


def test_broken_yaml_is_rejected(profile):
    with pytest.raises(ReviewError, match="valid YAML"):
        apply_review_sheet(profile, "skills: [unclosed")


def test_achievements_are_added_edited_removed_and_round_trip(profile):
    def add(d):
        d["achievements"] = [
            {
                "kind": "certification",
                "name": " AWS Certified Solutions Architect ",
                "issuer": "Amazon Web Services",
                "received": "2021-05",
            },
            {"kind": "award", "name": "Best thesis award", "received": 2019},
        ]

    added = apply_review_sheet(profile, _edit(export_review_sheet(profile), add))
    cert, award = added.achievements
    assert cert.name == "AWS Certified Solutions Architect"
    assert cert.received == date(2021, 5, 1)
    assert cert.evidence_ids == []
    assert award.received_precision == DatePrecision.YEAR

    sheet = export_review_sheet(added)
    assert "    received: 2019\n" in sheet
    again = apply_review_sheet(added, sheet)
    assert again.achievements == added.achievements

    def edit(d):
        d["achievements"][0]["keep"] = False
        d["achievements"][1]["description"] = "For the best master's thesis, 2019."

    edited = apply_review_sheet(added, _edit(sheet, edit))
    assert [a.id for a in edited.achievements] == [award.id]
    assert edited.achievements[0].description.startswith("For the best")


def test_a_sheet_without_achievements_keeps_them(profile):
    def add(d):
        d["achievements"] = [{"kind": "award", "name": "Hackathon winner"}]

    added = apply_review_sheet(profile, _edit(export_review_sheet(profile), add))

    def drop(d):
        del d["achievements"]

    kept = apply_review_sheet(added, _edit(export_review_sheet(added), drop))
    assert kept.achievements == added.achievements

    def empty(d):
        d["achievements"] = None

    assert (
        apply_review_sheet(added, _edit(export_review_sheet(added), empty)).achievements
        == []
    )


@pytest.mark.parametrize(
    ("rows", "message"),
    [
        ([{"kind": "award", "name": " "}], "give each award a name"),
        ([{"id": "nope", "kind": "award", "name": "x"}], "unknown achievement ids"),
        ([{"kind": "medal", "name": "x"}], "achievements"),
        ([{"kind": "award", "name": "x", "received": "May 2019"}], "date of x"),
    ],
)
def test_invalid_achievements_are_refused(profile, rows, message):
    def change(d):
        d["achievements"] = rows

    with pytest.raises(ReviewError, match=message):
        apply_review_sheet(profile, _edit(export_review_sheet(profile), change))


def test_an_edited_personal_note_is_validated_before_it_is_saved(profile, monkeypatch):
    # No rule on a note can fail yet, so the check is seen through a stand-in that refuses.
    added = apply_review_sheet(
        profile,
        _edit(
            export_review_sheet(profile),
            lambda d: d.update(personal_notes=[{"text": "I bake sourdough"}]),
        ),
    )
    sheet = export_review_sheet(added)
    checked = []

    def refuse(**fields):
        checked.append(fields["text"])
        raise ValidationError.from_exception_data("PersonalNote", [])

    monkeypatch.setattr("unapply.review.PersonalNote", refuse)

    def edit(d):
        d["personal_notes"][0]["text"] = "I bake sourdough bread"

    with pytest.raises(ReviewError, match="I bake sourdough bread is not valid"):
        apply_review_sheet(added, _edit(sheet, edit))
    assert checked == ["I bake sourdough bread"]


def test_personal_notes_are_added_edited_removed_and_round_trip(profile):
    def add(d):
        d["personal_notes"] = [
            {"kind": "trait", "text": " Curious, and I laugh easily. "},
            {"kind": "interest", "text": "I bake sourdough."},
            {"kind": "family", "text": "  "},
        ]

    added = apply_review_sheet(profile, _edit(export_review_sheet(profile), add))
    trait, interest = added.personal_notes
    assert trait.kind == PersonalKind.TRAIT
    assert trait.text == "Curious, and I laugh easily."
    assert interest.text == "I bake sourdough."

    sheet = export_review_sheet(added)
    assert "never used to rank you" in sheet
    assert apply_review_sheet(added, sheet).personal_notes == added.personal_notes

    def change(d):
        d["personal_notes"][0]["keep"] = False
        d["personal_notes"][1]["text"] = "I bake sourdough and run."

    edited = apply_review_sheet(added, _edit(sheet, change))
    assert [(n.id, n.text) for n in edited.personal_notes] == [
        (interest.id, "I bake sourdough and run.")
    ]

    def drop(d):
        del d["personal_notes"]

    kept = apply_review_sheet(added, _edit(sheet, drop))
    assert kept.personal_notes == added.personal_notes


def test_a_suggested_note_keeps_its_quotes_when_edited(profile):
    note = PersonalNote(
        kind=PersonalKind.INTEREST, text="I run.", quotes=["Interests: trail running"]
    )
    suggested = profile.model_copy(update={"personal_notes": [note]})
    sheet = export_review_sheet(suggested)
    assert "    # Interests: trail running" in sheet

    def change(d):
        d["personal_notes"][0]["text"] = "I run trails."

    [edited] = apply_review_sheet(suggested, _edit(sheet, change)).personal_notes
    assert (edited.text, edited.quotes) == ("I run trails.", note.quotes)


@pytest.mark.parametrize(
    ("rows", "message"),
    [
        ([{"id": "nope", "text": "x"}], "unknown personal note ids"),
        ([{"kind": "religion", "text": "x"}], "personal_notes"),
        ([{"text": "x" * 501}], "500 characters"),
    ],
)
def test_invalid_personal_notes_are_refused(profile, rows, message):
    def change(d):
        d["personal_notes"] = rows

    with pytest.raises(ReviewError, match=message):
        apply_review_sheet(profile, _edit(export_review_sheet(profile), change))


def test_skill_categories_are_not_the_candidates_to_change(profile):
    sheet = export_review_sheet(profile)
    # Shown for reference only, as a comment.
    assert "    # category: technology\n" in sheet

    def change(d):
        # An older sheet with a category still applies; the category is ignored.
        d["skills"][1]["category"] = "domain"  # kafka
        d["add_skills"] = [
            # The taxonomy knows these: its category wins, or is used when none is given.
            {"name": "python", "category": "domain", "note": "Thesis, 2018."},
            {"name": "sql", "note": "Reports at work."},
            # It doesn't know these: the sheet's category, or none.
            {"name": "fortran", "category": "technology", "note": "Old models."},
            {"name": "cobol", "note": "A bank, 1999."},
        ]

    reviewed = apply_review_sheet(profile, _edit(sheet, change))
    category = {s.name: s.category for s in reviewed.skills}
    assert category == {
        "danish": SkillCategory.LANGUAGE,
        "kafka": SkillCategory.TECHNOLOGY,
        "python": SkillCategory.TECHNOLOGY,
        "sql": SkillCategory.TECHNOLOGY,
        "fortran": SkillCategory.TECHNOLOGY,
        "cobol": None,
    }


def test_attached_documents_become_evidence_once(profile):
    def add(d):
        d["add_skills"] = [
            {"name": "matlab", "note": "Thesis, 2019.", "documents": ["thesis.pdf"]}
        ]
        d["achievements"] = [
            {
                "kind": "certification",
                "name": "AWS Certified Solutions Architect",
                "documents": ["aws.pdf", "aws.pdf", "thesis.pdf"],
            }
        ]

    added = apply_review_sheet(profile, _edit(export_review_sheet(profile), add))
    quotes = {e.id: e for e in added.evidence}
    matlab = next(s for s in added.skills if s.name == "matlab")
    note, thesis = (quotes[i] for i in matlab.evidence_ids)
    assert note.quote == "Thesis, 2019."
    assert thesis.quote == "Attached document: thesis.pdf"
    assert thesis.locator == ATTACHED
    [cert] = added.achievements
    assert [quotes[i].quote for i in cert.evidence_ids] == [
        "Attached document: aws.pdf",
        "Attached document: thesis.pdf",
    ]
    # One source per file, shared by the entries it backs; the profile's own
    # sources are kept.
    uris = [s.uri for s in added.sources]
    assert uris.count("thesis.pdf") == 1 and uris.count("aws.pdf") == 1
    assert {s.id for s in profile.sources} <= {s.id for s in added.sources}

    # Attaching a file again to the same entry adds nothing; to an entry without
    # it, it adds evidence from the same source.
    def again(d):
        d["achievements"][0]["documents"] = ["aws.pdf"]
        d["achievements"].append(
            {"kind": "award", "name": "Best thesis award", "documents": ["thesis.pdf"]}
        )

    twice = apply_review_sheet(added, _edit(export_review_sheet(added), again))
    cert, award = twice.achievements
    assert cert.evidence_ids == added.achievements[0].evidence_ids
    [award_evidence] = [e for e in twice.evidence if e.id in award.evidence_ids]
    assert award_evidence.source_id == thesis.source_id
    assert [s.uri for s in twice.sources].count("thesis.pdf") == 1


def _add_experiences(profile, *rows):
    def add(d):
        d["experiences"] += list(rows)

    return apply_review_sheet(profile, _edit(export_review_sheet(profile), add))


def test_experiences_are_added_as_the_candidates_own_statements(profile):
    added = _add_experiences(
        profile,
        {
            "kind": "work",
            "title": " Analyst ",
            "organisation": "Nordbank",
            "start": "2019-03",
            "end": 2021,
            "summary": "Credit models.",
        },
        {"kind": "education", "title": "MSc Computer Science", "organisation": "KTH"},
        {"kind": "project", "title": "Weather station (side project)"},
        # Without a kind, the title says which it is.
        {"title": "BSc Mathematics", "start": 2012},
    )
    kept, *new = added.experiences
    assert kept == profile.experiences[0]
    assert [(x.title, experience_kind(x).value) for x in new] == [
        ("Analyst", "work"),
        ("MSc Computer Science", "education"),
        ("Weather station (side project)", "project"),
        ("BSc Mathematics", "education"),
    ]
    assert new[0].start == date(2019, 3, 1)
    assert new[0].end_precision == DatePrecision.YEAR
    sources = {s.id: s for s in added.sources}
    quotes = {e.id: e for e in added.evidence}
    stated = [quotes[i] for x in new for i in x.evidence_ids]
    assert [e.quote for e in stated] == [
        "Analyst at Nordbank, 2019-03 to 2021: Credit models.",
        "MSc Computer Science at KTH",
        "Weather station (side project)",
        "BSc Mathematics, from 2012",
    ]
    assert {sources[e.source_id].kind for e in stated} == {SourceKind.INTERVIEW}
    # One statement source for the whole sheet.
    assert len(added.sources) == len(profile.sources) + 1


def test_the_chosen_kind_wins_over_what_the_title_reads_as(profile):
    added = _add_experiences(
        profile,
        {"kind": "education", "title": "Computer Science"},
        {"kind": "project", "title": "Weather station"},
        {"kind": "work", "title": "MSc Physics"},
    )
    assert [experience_kind(x).value for x in added.experiences[1:]] == [
        "education",
        "project",
        "work",
    ]


def test_an_existing_experiences_kind_can_be_changed_and_is_kept(profile):
    def correct(d):
        d["experiences"][0]["kind"] = "education"

    corrected = apply_review_sheet(
        profile, _edit(export_review_sheet(profile), correct)
    )
    assert corrected.experiences[0].kind == ExperienceKind.EDUCATION
    assert corrected.experiences[0].evidence_ids == (
        profile.experiences[0].evidence_ids
    )

    # Exported again, or in a sheet that leaves it out, it stays.
    again = apply_review_sheet(corrected, export_review_sheet(corrected))
    assert again.experiences[0].kind == ExperienceKind.EDUCATION

    def leave_out(d):
        del d["experiences"][0]["kind"]

    older = apply_review_sheet(
        corrected, _edit(export_review_sheet(corrected), leave_out)
    )
    assert older.experiences[0].kind == ExperienceKind.EDUCATION


def test_a_sheet_with_the_kind_left_empty_stores_none(profile):
    reviewed = apply_review_sheet(profile, export_review_sheet(profile))
    assert reviewed.experiences[0].kind is None


def test_a_sheet_that_adds_nothing_adds_no_source(profile):
    reviewed = apply_review_sheet(profile, export_review_sheet(profile))
    assert reviewed.sources == profile.sources


def test_documents_are_attached_to_new_and_existing_experiences(profile):
    def add(d):
        d["experiences"][0]["documents"] = ["reference.pdf"]
        d["experiences"].append({"title": "Analyst", "documents": ["reference.pdf"]})

    added = apply_review_sheet(profile, _edit(export_review_sheet(profile), add))
    quotes = {e.id: e for e in added.evidence}
    old, new = ([quotes[i] for i in x.evidence_ids] for x in added.experiences)
    assert old[0].id == profile.experiences[0].evidence_ids[0]
    assert [e.locator for e in old] == [None, ATTACHED]
    assert [e.locator for e in new] == [None, ATTACHED]
    assert [s.uri for s in added.sources].count("reference.pdf") == 1


@pytest.mark.parametrize(
    "row, message",
    [
        ({"title": " "}, "title"),
        ({"title": "Analyst", "start": 2022, "end": 2020}, "ends before it starts"),
        ({"kind": "hobby", "title": "Weather station"}, "kind"),
    ],
)
def test_invalid_new_experiences_are_refused(profile, row, message):
    with pytest.raises(ReviewError, match=message):
        _add_experiences(profile, row)


def test_invalid_existing_experience_rows_are_refused(profile):
    def twice(d):
        d["experiences"] *= 2

    def no_organisation(d):
        del d["experiences"][0]["organisation"]

    def ends_first(d):
        d["experiences"][0]["start"] = 2022
        d["experiences"][0]["end"] = 2020

    for change, message in [
        (twice, "more than once"),
        (no_organisation, "its organ"),
        (ends_first, "ends before it starts"),
    ]:
        with pytest.raises(ReviewError, match=message):
            apply_review_sheet(profile, _edit(export_review_sheet(profile), change))
