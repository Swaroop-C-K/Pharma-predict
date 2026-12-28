"""Laboratory reports are stored and format-checked only. Nothing is machine-interpreted."""
from .common import Outcome


def validate_report(path: str) -> Outcome:
    o = Outcome(fmt="REPORT")
    with open(path, "rb") as f:
        head = f.read(5)
    if head != b"%PDF-":
        o.error("NOT_PDF", "Report must be a PDF file")
        return o
    o.warn("NOT_PARSED", "Report content is not machine-interpreted")
    o.limitations.append("Reports require human-reviewed, structured extraction; this system does not claim automated interpretation of PDFs.")
    return o
