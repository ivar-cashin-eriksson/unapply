"""The skill taxonomy's names, so people can pick a known skill instead of typing it."""

from __future__ import annotations

from fastapi import APIRouter

from unapply.api.models import TaxonomySkillOut
from unapply.taxonomy import default_taxonomy
from unapply.track_record import default_track_record

router = APIRouter(tags=["skills"])


@router.get("/skills")
def list_skills() -> list[TaxonomySkillOut]:
    """List the skills unapply knows, by name, with their categories and synonyms.

    The same list for everyone: it says nothing about any candidate or rubric.
    """
    return [
        TaxonomySkillOut(name=s.name, category=s.category, synonyms=s.synonyms)
        for s in default_taxonomy().skills
    ]


@router.get("/track-record")
def list_track_record() -> list[str]:
    """List the experiences a job can ask for, such as "people management".

    The same list for everyone: it says nothing about any candidate or rubric.
    """
    return [s.name for s in default_track_record().skills]
