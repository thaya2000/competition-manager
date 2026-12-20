//! Port of `heats.ts`: heat distribution, deterministic seeded shuffle, heat labels.

use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HeatParticipant {
    pub id: String,
    pub index_number: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub index_seq: Option<i64>,
    #[serde(default)]
    pub school: Option<String>,
}

/// Anything that carries a [`HeatParticipant`] view (the TS generic `T extends HeatParticipant`).
pub trait HeatLike {
    fn heat_participant(&self) -> &HeatParticipant;
}

impl HeatLike for HeatParticipant {
    fn heat_participant(&self) -> &HeatParticipant {
        self
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "UPPERCASE")]
pub enum HeatOrder {
    Index,
    Shuffle,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct HeatOptions {
    pub heat_count: Option<f64>,
    pub target_size: Option<f64>,
    pub order: Option<HeatOrder>,
    pub seed: Option<i64>,
    pub spread_schools: bool,
}

/// Deterministic PRNG (mulberry32) returning floats in [0,1).
#[derive(Debug, Clone)]
pub struct Mulberry32 {
    a: u32,
}

impl Mulberry32 {
    pub fn next_u32(&mut self) -> u32 {
        self.a = self.a.wrapping_add(0x6d2b79f5);
        let mut t = self.a;
        t = (t ^ (t >> 15)).wrapping_mul(t | 1);
        t ^= t.wrapping_add((t ^ (t >> 7)).wrapping_mul(t | 61));
        t ^ (t >> 14)
    }
    pub fn next_f64(&mut self) -> f64 {
        self.next_u32() as f64 / 4294967296.0
    }
}

impl Iterator for Mulberry32 {
    type Item = f64;
    fn next(&mut self) -> Option<f64> {
        Some(self.next_f64())
    }
}

/// `seed >>> 0` for integer seeds (modular conversion).
pub fn mulberry32(seed: i64) -> Mulberry32 {
    Mulberry32 { a: seed as u32 }
}

pub fn seeded_shuffle<T: Clone>(items: &[T], seed: i64) -> Vec<T> {
    let mut out = items.to_vec();
    let mut rnd = mulberry32(seed);
    let mut i = out.len();
    while i > 1 {
        i -= 1;
        let j = (rnd.next_f64() * (i + 1) as f64).floor() as usize;
        out.swap(i, j);
    }
    out
}

/// Sizes summing to n, differing by at most 1; larger heats first.
pub fn even_sizes(n: usize, heat_count: usize) -> Vec<usize> {
    let base = n / heat_count;
    let extra = n % heat_count;
    (0..heat_count).map(|i| base + usize::from(i < extra)).collect()
}

pub fn resolve_heat_count(n: usize, opts: &HeatOptions) -> anyhow::Result<usize> {
    let count: f64 = match (opts.heat_count, opts.target_size) {
        (Some(h), _) if h > 0.0 => h.floor(),
        (_, Some(t)) if t > 0.0 => (n as f64 / t).ceil(),
        _ => anyhow::bail!("heatCount or targetSize required"),
    };
    let cap = n.max(1) as f64;
    Ok(count.min(cap).max(1.0) as usize)
}

fn cmp_utf16(a: &str, b: &str) -> std::cmp::Ordering {
    a.encode_utf16().cmp(b.encode_utf16())
}

fn compare_index(a: &HeatParticipant, b: &HeatParticipant) -> std::cmp::Ordering {
    if let (Some(x), Some(y)) = (a.index_seq, b.index_seq) {
        if x != y {
            return x.cmp(&y);
        }
    }
    cmp_utf16(&a.index_number, &b.index_number)
}

fn school_key(s: &str) -> String {
    // trim().toLowerCase().replace(/\s+/g, " ")
    let lower = s.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}').to_lowercase();
    let mut out = String::new();
    let mut in_ws = false;
    for c in lower.chars() {
        if c.is_whitespace() || c == '\u{feff}' {
            if !in_ws {
                out.push(' ');
            }
            in_ws = true;
        } else {
            out.push(c);
            in_ws = false;
        }
    }
    out
}

/// Orders so same-school participants are contiguous (largest schools first); school-less last.
fn group_by_school<T: HeatLike>(list: Vec<T>) -> Vec<T> {
    let mut idx: HashMap<String, usize> = HashMap::new();
    let mut groups: Vec<Vec<T>> = Vec::new();
    let mut none: Vec<T> = Vec::new();
    for p in list {
        let key = school_key(p.heat_participant().school.as_deref().unwrap_or(""));
        if key.is_empty() {
            none.push(p);
            continue;
        }
        match idx.get(&key) {
            Some(&g) => groups[g].push(p),
            None => {
                idx.insert(key, groups.len());
                groups.push(vec![p]);
            }
        }
    }
    // stable sort: largest first, ties keep first-seen order
    groups.sort_by(|a, b| b.len().cmp(&a.len()));
    groups.into_iter().flatten().chain(none).collect()
}

/// Distribute participants into heats whose sizes differ by at most 1.
pub fn distribute_heats<T: HeatLike + Clone>(
    participants: &[T],
    opts: &HeatOptions,
) -> anyhow::Result<Vec<Vec<T>>> {
    let n = participants.len();
    if n == 0 {
        return Ok(vec![]);
    }
    let count = resolve_heat_count(n, opts)?;
    let mut seq: Vec<T> = participants.to_vec();
    seq.sort_by(|a, b| compare_index(a.heat_participant(), b.heat_participant()));
    if opts.order == Some(HeatOrder::Shuffle) {
        seq = seeded_shuffle(&seq, opts.seed.unwrap_or(0));
    }

    let mut heats: Vec<Vec<T>> = (0..count).map(|_| Vec::new()).collect();
    if opts.spread_schools {
        for (i, p) in group_by_school(seq).into_iter().enumerate() {
            heats[i % count].push(p);
        }
    } else {
        let mut pos = 0;
        for (h, s) in even_sizes(n, count).into_iter().enumerate() {
            heats[h] = seq[pos..pos + s].to_vec();
            pos += s;
        }
    }
    Ok(heats)
}

pub fn heat_label(index: usize) -> String {
    let mut s = String::new();
    let mut i = index as i64;
    loop {
        s.insert(0, (b'A' + (i % 26) as u8) as char);
        i = i / 26 - 1;
        if i < 0 {
            break;
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make(n: usize, school: impl Fn(usize) -> Option<&'static str>) -> Vec<HeatParticipant> {
        (0..n)
            .map(|i| HeatParticipant {
                id: format!("p{}", i + 1),
                index_number: format!("26-JR-{:04}", i + 1),
                index_seq: Some(i as i64 + 1),
                school: school(i).map(String::from),
            })
            .collect()
    }
    fn plain(n: usize) -> Vec<HeatParticipant> {
        make(n, |_| None)
    }
    fn sizes<T>(h: &[Vec<T>]) -> Vec<usize> {
        h.iter().map(|x| x.len()).collect()
    }
    fn ids(h: &[HeatParticipant]) -> Vec<&str> {
        h.iter().map(|p| p.id.as_str()).collect()
    }
    fn hc(n: f64) -> HeatOptions {
        HeatOptions { heat_count: Some(n), ..Default::default() }
    }

    #[test]
    fn mulberry_reproducible() {
        let mut a = mulberry32(42);
        let mut b = mulberry32(42);
        let x: Vec<f64> = (0..3).map(|_| a.next_f64()).collect();
        let y: Vec<f64> = (0..3).map(|_| b.next_f64()).collect();
        assert_eq!(x, y);
    }

    #[test]
    fn mulberry_matches_typescript_bit_for_bit() {
        let cases: [(i64, [u32; 3]); 8] = [
            (0, [1144304738, 1416247, 958946056]),
            (1, [2693262067, 11749833, 2265367787]),
            (7, [50271532, 266108690, 4195786334]),
            (42, [2581720956, 1925393290, 3661312704]),
            (99, [1118692146, 3456687457, 2323025554]),
            (4294967295, [3850105811, 813802916, 3073704848]),
            (-1, [3850105811, 813802916, 3073704848]),
            (123456789, [1107202814, 4169434471, 3372958138]),
        ];
        for (seed, exp) in cases {
            let mut r = mulberry32(seed);
            let got = [r.next_u32(), r.next_u32(), r.next_u32()];
            assert_eq!(got, exp, "seed {seed}");
        }
    }

    #[test]
    fn shuffle_matches_typescript() {
        let range = |n: usize| (0..n as i32).collect::<Vec<_>>();
        assert_eq!(seeded_shuffle(&range(10), 0), vec![3, 8, 6, 4, 5, 9, 7, 1, 0, 2]);
        assert_eq!(seeded_shuffle(&range(10), 1), vec![7, 8, 3, 2, 1, 5, 9, 4, 0, 6]);
        assert_eq!(
            seeded_shuffle(&range(30), 7),
            vec![17, 14, 23, 9, 21, 29, 16, 28, 7, 26, 24, 20, 6, 4, 19, 3, 8, 25, 2, 22, 15, 12, 5, 11, 10, 13, 18, 27, 1, 0]
        );
        assert_eq!(
            seeded_shuffle(&range(40), 99),
            vec![
                18, 21, 33, 8, 27, 24, 34, 26, 16, 22, 30, 2, 38, 32, 7, 15, 13, 36, 14, 11, 5, 23, 17, 29, 4, 6, 19, 9,
                1, 39, 37, 12, 3, 35, 28, 0, 25, 20, 31, 10
            ]
        );
        assert_eq!(seeded_shuffle(&range(5), 42), vec![0, 4, 2, 1, 3]);
        assert_eq!(seeded_shuffle(&range(12), -1), vec![9, 1, 5, 0, 11, 4, 3, 6, 8, 7, 2, 10]);
        assert_eq!(seeded_shuffle(&range(8), 4294967295), vec![0, 2, 6, 3, 5, 4, 1, 7]);
        assert_eq!(seeded_shuffle(&range(3), 7), vec![1, 2, 0]);
    }

    #[test]
    fn shuffle_reproducible_permutation_seed_dependent() {
        let items: Vec<i32> = (0..30).collect();
        let s1 = seeded_shuffle(&items, 7);
        assert_eq!(seeded_shuffle(&items, 7), s1);
        let mut sorted = s1.clone();
        sorted.sort();
        assert_eq!(sorted, items);
        assert_ne!(seeded_shuffle(&items, 8), s1);
        assert_eq!(items[0], 0);
    }

    #[test]
    fn even_sizes_cases() {
        assert_eq!(even_sizes(103, 4), vec![26, 26, 26, 25]);
        assert_eq!(even_sizes(20, 4), vec![5, 5, 5, 5]);
    }

    #[test]
    fn by_heat_count() {
        let h = distribute_heats(&plain(103), &hc(4.0)).unwrap();
        assert_eq!(sizes(&h), vec![26, 26, 26, 25]);
        let flat: Vec<_> = h.iter().flatten().collect();
        assert_eq!(flat.len(), 103);
        let set: std::collections::HashSet<_> = flat.iter().map(|p| p.id.clone()).collect();
        assert_eq!(set.len(), 103);
    }

    #[test]
    fn by_target_size() {
        let o = |t: f64| HeatOptions { target_size: Some(t), ..Default::default() };
        assert_eq!(sizes(&distribute_heats(&plain(103), &o(30.0)).unwrap()), vec![26, 26, 26, 25]);
        assert_eq!(sizes(&distribute_heats(&plain(100), &o(25.0)).unwrap()), vec![25, 25, 25, 25]);
    }

    #[test]
    fn sorts_by_index_regardless_of_input_order() {
        let mut people = plain(10);
        people.reverse();
        let h = distribute_heats(&people, &hc(2.0)).unwrap();
        assert_eq!(ids(&h[0]), vec!["p1", "p2", "p3", "p4", "p5"]);
    }

    #[test]
    fn shuffle_reproducible_per_seed() {
        let o = |seed| HeatOptions { heat_count: Some(4.0), order: Some(HeatOrder::Shuffle), seed: Some(seed), ..Default::default() };
        let a = distribute_heats(&plain(40), &o(99)).unwrap();
        let b = distribute_heats(&plain(40), &o(99)).unwrap();
        let c = distribute_heats(&plain(40), &o(100)).unwrap();
        assert_eq!(a, b);
        assert_ne!(a, c);
        assert_eq!(sizes(&a), vec![10, 10, 10, 10]);
    }

    #[test]
    fn spreads_schools() {
        let schools = ["A", "A", "A", "A", "B", "B", "B", "B"];
        let people = make(8, |i| Some(schools[i]));
        let o = HeatOptions { heat_count: Some(2.0), spread_schools: true, ..Default::default() };
        let h = distribute_heats(&people, &o).unwrap();
        assert_eq!(sizes(&h), vec![4, 4]);
        for heat in &h {
            assert_eq!(heat.iter().filter(|p| p.school.as_deref() == Some("A")).count(), 2);
            assert_eq!(heat.iter().filter(|p| p.school.as_deref() == Some("B")).count(), 2);
        }
    }

    #[test]
    fn spread_keeps_sizes_even_with_uneven_schools() {
        let people = make(11, |i| if i < 5 { Some("Big") } else if i < 8 { Some("Mid") } else if i < 9 { Some("Solo") } else { None });
        let o = HeatOptions { heat_count: Some(3.0), spread_schools: true, ..Default::default() };
        let h = distribute_heats(&people, &o).unwrap();
        assert_eq!(sizes(&h), vec![4, 4, 3]);
        for heat in &h {
            assert!(heat.iter().filter(|p| p.school.as_deref() == Some("Big")).count() <= 2);
        }
    }

    #[test]
    fn caps_heat_count_and_handles_empty() {
        assert_eq!(sizes(&distribute_heats(&plain(2), &hc(5.0)).unwrap()), vec![1, 1]);
        assert!(distribute_heats(&Vec::<HeatParticipant>::new(), &hc(3.0)).unwrap().is_empty());
    }

    #[test]
    fn requires_heat_count_or_target_size() {
        assert!(distribute_heats(&plain(3), &HeatOptions::default()).is_err());
    }

    #[test]
    fn heat_labels() {
        assert_eq!(heat_label(0), "A");
        assert_eq!(heat_label(25), "Z");
        assert_eq!(heat_label(26), "AA");
    }
}
