import json

from app.core.error_monitoring import redact_event


def test_private_inputs_not_attached_to_errors():
    sample = "synthetic-private-passage"
    event = {
        "request": {"query_string": sample, "data": sample},
        "exception": {"values": [{"type": "ValueError", "value": sample}]},
        "breadcrumbs": [{"message": sample}],
        "extra": {"body": sample},
        "spans": [{"description": sample}],
    }
    report = json.dumps(redact_event(event, {}))
    assert sample not in report
    assert "ValueError" in report
