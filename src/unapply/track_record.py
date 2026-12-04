"""Track record: things a candidate has done, which a job can ask for.

"Has managed people" or "has worked in banking" are done rather than mastered, so
they aren't skills: they are judged by whether and for how long, from the roles that
show them. The known names are in `config/track_record.yaml`, in the format of the
skill taxonomy (`unapply.taxonomy`), with `synonyms` and `broader`. Names it doesn't
know are kept, only lowercased with single spaces.
"""

from __future__ import annotations

import functools
import os
from collections.abc import Iterable
from pathlib import Path

from unapply.taxonomy import DEFAULT_PATH as SKILLS_PATH
from unapply.taxonomy import Taxonomy, TaxonomyError

TRACK_RECORD_FILE = "UNAPPLY_TRACK_RECORD"
DEFAULT_PATH = SKILLS_PATH.with_name("track_record.yaml")


@functools.cache
def default_track_record() -> Taxonomy:
    """Load the track record names in use, once per process.

    Returns
    -------
    Taxonomy
        From `$UNAPPLY_TRACK_RECORD`, or `config/track_record.yaml`.

    Raises
    ------
    TaxonomyError
        If the file is missing or invalid.
    """
    path = Path(os.environ.get(TRACK_RECORD_FILE) or DEFAULT_PATH)
    if not path.is_file():
        raise TaxonomyError(
            f"no track record names at {path} (set ${TRACK_RECORD_FILE})"
        )
    return Taxonomy.load(path)


def canonical(name: str) -> str:
    """Map a track record item to its canonical name.

    Parameters
    ----------
    name : str
        As written, such as "Line Management".

    Returns
    -------
    str
        The canonical name, such as "people management"; unknown names are
        lowercased with single spaces.
    """
    return default_track_record().canonical(name)


def canonical_items(names: Iterable[str]) -> list[str]:
    """Canonicalise a role's items, dropping blanks and repeats.

    Parameters
    ----------
    names : iterable of str
        Items as written.

    Returns
    -------
    list of str
        Canonical names, sorted.
    """
    return sorted({canonical(n) for n in names if n.strip()})


def counts_for(item: str) -> set[str]:
    """List every name that shows an item: itself and the narrower ones.

    Parameters
    ----------
    item : str
        The item asked for, such as "retail".

    Returns
    -------
    set of str
        Canonical names, such as {"retail", "e-commerce"}.
    """
    taxonomy = default_track_record()
    wanted = taxonomy.canonical(item)
    return {wanted, *taxonomy.supporting(wanted)}
