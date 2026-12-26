//! Business logic ported from the Next.js app's `src/domain` (pure functions, no I/O, no database).
//! Each file mirrors the TypeScript file of the same name and carries the ported unit tests.
#![allow(dead_code)] // consumed by endpoints in later phases

pub mod advancement;
pub mod share_out;
pub mod certificate_design;
pub mod certificates;
pub mod codes;
pub mod duplicates;
pub mod edition_status;
pub mod locks;
pub mod entry_rules;
pub mod grade;
pub mod heats;
pub mod import;
pub mod index_number;
pub mod mark_cells;
pub mod people_order;
pub mod people_rank;
pub mod ranking;
pub mod round_label;
pub mod schemes;
pub mod scoring;
pub mod seating;
pub mod sheet_template;
pub mod timetable;
