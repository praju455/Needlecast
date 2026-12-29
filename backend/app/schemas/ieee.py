"""Contracts for IEEE-CIS batch scoring."""

from typing import Annotated, Literal

from pydantic import BaseModel, Field

Column = Annotated[str, Field(min_length=1, max_length=64)]
Value = Annotated[str, Field(max_length=200)]
Row = Annotated[dict[Column, Value], Field(min_length=1, max_length=500)]


class IeeeRequest(BaseModel):
    rows: list[Row] = Field(min_length=1, max_length=100)


class IeeeDriver(BaseModel):
    column: str
    contribution: float


class IeeeResult(BaseModel):
    row: int
    status: Literal["scored", "not_enough"]
    coverage: float
    score: float | None = None
    decision: Literal["review", "clear"] | None = None
    drivers: list[IeeeDriver] = []
    # The most important inputs this row has no value for, so the analyst can supply them.
    blank: list[str] = []


class IeeeResponse(BaseModel):
    model_id: str
    threshold: float
    # Share of genuine transactions the threshold was set to flag.
    genuine_flag_rate: float = 0.01
    column_coverage: float
    required_coverage: float
    missing_columns: list[str]
    results: list[IeeeResult]
