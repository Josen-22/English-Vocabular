"""Local section labels and deterministic word/phrase classification."""
from store import word_key

LABELS={'reading':'阅读','writing':'写作'}


def validate_sections(value):
    if not isinstance(value,list) or any(not isinstance(v,str) or v not in LABELS for v in value):
        raise ValueError('分区只能选择阅读和写作。')
    return [v for v in LABELS if v in value]


def entry_kind(word):
    return 'phrase' if len(word_key(word).split())>1 else 'word'
