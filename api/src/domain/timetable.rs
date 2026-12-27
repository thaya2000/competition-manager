//! Timetable rules (docs/OWNER_RULES.md, "Rooms, places and timetable"). Pure: no database, no clock.
//! All times are local wall-clock minutes since 1970-01-01, so `t / 1440` is the day.
use std::collections::{BTreeMap, HashSet};

pub const DAY: i64 = 1440;

#[derive(Debug, Clone, Default)]
pub struct Room {
    pub capacity: i64,
    /// (start, end) when nothing can be scheduled
    pub blocked: Vec<(i64, i64)>,
}

/// One round (heat, final or single) to be placed.
#[derive(Debug, Clone, Default)]
pub struct Item {
    pub duration: i64,
    /// people the room must hold
    pub size: i64,
    /// children taking part (indices into `Problem::weights`)
    pub people: Vec<usize>,
    pub judges: Vec<usize>,
    /// heats of one competition share this: a child is in only one of them
    pub heats_of: Option<usize>,
    /// age groups of one event that may share a room at the same start
    pub sitting: Option<usize>,
    /// rooms it may use (indices into `Problem::rooms`); empty = any
    pub rooms: Vec<usize>,
    /// items that must finish before this one starts (the heats of a final)
    pub after: Vec<usize>,
    /// (room, start) already decided; never moved by the generator
    pub fixed: Option<(usize, i64)>,
}

#[derive(Debug, Clone, Default)]
pub struct Problem {
    pub rooms: Vec<Room>,
    pub items: Vec<Item>,
    /// how much one minute of this child's waiting counts
    pub weights: Vec<f64>,
    /// opening hours, one (open, close) per event day, in time order
    pub days: Vec<(i64, i64)>,
    /// free minutes between two items in a room, or for one child or judge
    pub gap: i64,
    /// (start, end) minutes of the day when everyone pauses, every day
    pub breaks: Vec<(i64, i64)>,
}

impl Item {
    pub fn may_use(&self, room: usize) -> bool {
        self.rooms.is_empty() || self.rooms.contains(&room)
    }
}

impl Problem {
    fn sit_together(&self, a: usize, b: usize) -> bool {
        let (x, y) = (&self.items[a], &self.items[b]);
        // heats of one age group still need a room each
        x.sitting.is_some() && x.sitting == y.sitting && (x.heats_of.is_none() || x.heats_of != y.heats_of)
    }
}

/// People already in `room` who sit down with item `i` at `start`.
fn beside(p: &Problem, s: &Schedule, i: usize, room: usize, start: i64) -> i64 {
    (0..p.items.len()).filter(|&j| j != i && p.sit_together(i, j) && s[j] == Some((room, start))).map(|j| p.items[j].size).sum()
}

/// (room, start) per item; `None` when it has no place.
pub type Schedule = Vec<Option<(usize, i64)>>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Warning {
    Capacity { item: usize },
    WrongRoom { item: usize },
    OverBreak { item: usize },
    Blocked { item: usize },
    OutsideHours { item: usize },
    RoomClash { a: usize, b: usize },
    ChildClash { a: usize, b: usize, children: usize },
    JudgeClash { a: usize, b: usize },
    BeforeHeats { item: usize, heat: usize },
    HeatsApart { a: usize, b: usize },
}

#[derive(Debug, Clone, Default, PartialEq)]
pub struct Waiting {
    /// weighted minutes, the number the generator minimises
    pub score: f64,
    /// unweighted waiting minutes per child (idle time between their first and last event of a day)
    pub per_child: Vec<i64>,
}

fn overlaps(a: (i64, i64), b: (i64, i64), gap: i64) -> bool {
    a.0 < b.1 + gap && b.0 < a.1 + gap
}

fn shared(a: &[usize], b: &HashSet<usize>) -> usize {
    a.iter().filter(|x| b.contains(x)).count()
}

/// The break periods of the day `time` falls on.
fn breaks_on(p: &Problem, time: i64) -> impl Iterator<Item = (i64, i64)> + '_ {
    let midnight = time.div_euclid(DAY) * DAY;
    p.breaks.iter().map(move |b| (midnight + b.0, midnight + b.1))
}

fn in_break(p: &Problem, span: (i64, i64)) -> bool {
    breaks_on(p, span.0).any(|b| overlaps(span, b, 0))
}

/// Who and what two items have in common; computed once, used for every candidate slot.
struct Links {
    children: Vec<Vec<usize>>,
    judges: Vec<Vec<bool>>,
}

fn links(p: &Problem) -> Links {
    let n = p.items.len();
    let mut children = vec![vec![0; n]; n];
    let mut judges = vec![vec![false; n]; n];
    for i in 0..n {
        let people: HashSet<usize> = p.items[i].people.iter().copied().collect();
        let panel: HashSet<usize> = p.items[i].judges.iter().copied().collect();
        for j in (0..n).filter(|&j| j != i) {
            let same_heats = p.items[i].heats_of.is_some() && p.items[i].heats_of == p.items[j].heats_of;
            children[i][j] = if same_heats { 0 } else { shared(&p.items[j].people, &people) };
            judges[i][j] = shared(&p.items[j].judges, &panel) > 0;
        }
    }
    Links { children, judges }
}

/// Every broken hard rule in a schedule (used after each manual move).
pub fn check(p: &Problem, s: &Schedule) -> Vec<Warning> {
    let link = links(p);
    let mut out = Vec::new();
    for (i, item) in p.items.iter().enumerate() {
        let Some((room, start)) = s[i] else { continue };
        let span = (start, start + item.duration);
        if !item.may_use(room) {
            out.push(Warning::WrongRoom { item: i });
        }
        if in_break(p, span) {
            out.push(Warning::OverBreak { item: i });
        }
        if let Some(r) = p.rooms.get(room) {
            if item.size + beside(p, s, i, room, start) > r.capacity {
                out.push(Warning::Capacity { item: i });
            }
            if r.blocked.iter().any(|b| overlaps(span, *b, 0)) {
                out.push(Warning::Blocked { item: i });
            }
        }
        if !p.days.is_empty() && !p.days.iter().any(|d| span.0 >= d.0 && span.1 <= d.1) {
            out.push(Warning::OutsideHours { item: i });
        }
        for &h in &item.after {
            if let Some((_, heat_start)) = s[h]
                && start < heat_start + p.items[h].duration
            {
                out.push(Warning::BeforeHeats { item: i, heat: h });
            }
        }
        for j in i + 1..p.items.len() {
            let Some((other_room, other_start)) = s[j] else { continue };
            // heats of one event run side by side; reported against the first of them
            if item.heats_of.is_some() && p.items[j].heats_of == item.heats_of && other_start != start && p.items.iter().position(|x| x.heats_of == item.heats_of) == Some(i) {
                out.push(Warning::HeatsApart { a: i, b: j });
            }
            if !overlaps(span, (other_start, other_start + p.items[j].duration), 0) {
                continue;
            }
            // one sitting: same room, same start
            let joined = p.sit_together(i, j) && room == other_room && start == other_start;
            if room == other_room && !joined {
                out.push(Warning::RoomClash { a: i, b: j });
            }
            if link.children[i][j] > 0 {
                out.push(Warning::ChildClash { a: i, b: j, children: link.children[i][j] });
            }
            if link.judges[i][j] && !joined {
                out.push(Warning::JudgeClash { a: i, b: j });
            }
        }
    }
    out
}

/// Minutes between the first start and last end that no event covers. Parallel heats a child might
/// be in (not seated yet) count once.
fn idle(spans: &mut [(i64, i64)]) -> i64 {
    spans.sort_unstable();
    let mut reached = spans.first().map_or(0, |s| s.1);
    let mut free = 0;
    for &(start, end) in spans.iter() {
        free += (start - reached).max(0);
        reached = reached.max(end);
    }
    free
}

/// Idle minutes per child and day; coming back on another day costs a whole day of opening hours.
pub fn waiting(p: &Problem, s: &Schedule) -> Waiting {
    let day_cost = p.days.iter().map(|d| d.1 - d.0).max().unwrap_or(0);
    let mut visits: Vec<BTreeMap<i64, Vec<(i64, i64)>>> = vec![BTreeMap::new(); p.weights.len()];
    for (item, place) in p.items.iter().zip(s) {
        let Some((_, start)) = *place else { continue };
        for &child in &item.people {
            visits[child].entry(start.div_euclid(DAY)).or_default().push((start, start + item.duration));
        }
    }
    let mut out = Waiting { score: 0.0, per_child: vec![0; p.weights.len()] };
    for (child, days) in visits.iter_mut().enumerate() {
        out.per_child[child] = days.values_mut().map(|v| idle(v)).sum();
        let extra_visits = days.len().saturating_sub(1) as i64;
        out.score += p.weights[child] * (out.per_child[child] + extra_visits * day_cost) as f64;
    }
    out
}

/// Earliest start in `room` at which the item breaks no hard rule.
fn earliest(p: &Problem, link: &Links, s: &Schedule, i: usize, room: usize) -> Option<i64> {
    let item = &p.items[i];
    let ready = item.after.iter().filter_map(|&h| s[h].map(|(_, t)| t + p.items[h].duration + p.gap)).max().unwrap_or(i64::MIN);
    let busy: Vec<(i64, i64)> = (0..p.items.len())
        .filter_map(|j| {
            let (r, t) = s[j]?;
            (r == room || link.children[i][j] > 0 || link.judges[i][j]).then_some((t - p.gap, t + p.items[j].duration + p.gap))
        })
        .chain(p.rooms[room].blocked.iter().copied())
        .chain(p.days.iter().flat_map(|d| breaks_on(p, d.0)))
        .collect();
    for &(open, close) in &p.days {
        let mut start = open.max(ready);
        while start + item.duration <= close {
            match busy.iter().filter(|b| overlaps((start, start + item.duration), **b, 0)).map(|b| b.1).max() {
                Some(next) => start = next,
                None => return Some(start),
            }
        }
    }
    None
}

/// The latest start that still ends by the time the item's children next need to be free, so early
/// items can be pushed towards a later fixed event instead of leaving a hole.
fn next_to_others(p: &Problem, link: &Links, s: &Schedule, i: usize, room: usize) -> Vec<i64> {
    let d = p.items[i].duration;
    (0..p.items.len()).filter(|&j| link.children[i][j] > 0).filter_map(|j| s[j].map(|(_, t)| t - p.gap - d)).filter(|&t| fits(p, link, s, i, room, t)).collect()
}

fn fits(p: &Problem, link: &Links, s: &Schedule, i: usize, room: usize, start: i64) -> bool {
    let item = &p.items[i];
    let span = (start, start + item.duration);
    p.days.iter().any(|d| span.0 >= d.0 && span.1 <= d.1)
        && !p.rooms[room].blocked.iter().any(|b| overlaps(span, *b, 0))
        && !in_break(p, span)
        && item.after.iter().all(|&h| s[h].is_none_or(|(_, t)| start >= t + p.items[h].duration + p.gap))
        && item.size + beside(p, s, i, room, start) <= p.rooms[room].capacity
        && (0..p.items.len()).all(|j| {
            s[j].is_none_or(|(r, t)| {
                (p.sit_together(i, j) && link.children[i][j] == 0 && r == room && t == start)
                    || !(r == room || link.children[i][j] > 0 || link.judges[i][j]) || !overlaps(span, (t, t + p.items[j].duration), p.gap)
            })
        })
}

/// Allowed rooms that can hold the item, smallest first.
fn rooms_for(p: &Problem, i: usize) -> Vec<usize> {
    let mut rooms: Vec<usize> = (0..p.rooms.len()).filter(|&r| p.items[i].may_use(r) && p.rooms[r].capacity >= p.items[i].size).collect();
    rooms.sort_by_key(|&r| (p.rooms[r].capacity, r));
    rooms
}

/// A room free the moment the item's heats are over.
fn straight_after(p: &Problem, link: &Links, s: &Schedule, i: usize) -> Option<(usize, i64)> {
    let mut end = i64::MIN;
    for &h in &p.items[i].after {
        end = end.max(s[h]?.1 + p.items[h].duration);
    }
    let start = end.checked_add(p.gap)?;
    rooms_for(p, i).into_iter().find(|&r| fits(p, link, s, i, r, start)).map(|r| (r, start))
}

/// One start at which every heat in `group` has its own room, preferably with the final free to follow.
fn together(p: &Problem, link: &Links, s: &Schedule, group: &[usize]) -> Option<Vec<(usize, (usize, i64))>> {
    let event = p.items[group[0]].heats_of;
    let already = (0..p.items.len()).find(|&j| p.items[j].heats_of == event && s[j].is_some());
    let mut starts: Vec<i64> = match already.and_then(|j| s[j]) {
        Some((_, t)) => vec![t],
        None => (p.days.iter().map(|d| d.0))
            .chain(p.items.iter().zip(s).filter_map(|(item, x)| x.map(|(_, t)| t + item.duration + p.gap)))
            .chain(p.rooms.iter().flat_map(|r| r.blocked.iter().map(|b| b.1)))
            .chain(p.days.iter().flat_map(|d| breaks_on(p, d.0).map(|b| b.1)))
            .collect(),
    };
    starts.sort_unstable();
    starts.dedup();
    let mut order = group.to_vec();
    order.sort_by_key(|&j| (-p.items[j].size, j));
    let finals: Vec<usize> = (0..p.items.len()).filter(|&f| s[f].is_none() && p.items[f].after.contains(&group[0])).collect();
    let day_cost = p.days.iter().map(|d| d.1 - d.0).max().unwrap_or(0);
    let mut best: Option<((bool, f64, i64), Vec<(usize, (usize, i64))>)> = None;
    for start in starts {
        let mut trial = s.clone();
        let placed: Option<Vec<_>> = order
            .iter()
            .map(|&j| {
                let room = rooms_for(p, j).into_iter().find(|&r| fits(p, link, &trial, j, r, start))?;
                trial[j] = Some((room, start));
                Some((j, (room, start)))
            })
            .collect();
        let Some(placed) = placed else { continue };
        let late = !finals.iter().all(|&f| straight_after(p, link, &trial, f).is_some());
        let key = (late, order.iter().map(|&j| added_waiting(p, s, j, start, day_cost)).sum::<f64>(), start);
        if best.as_ref().is_none_or(|b| key < b.0) {
            best = Some((key, placed));
        }
    }
    best.map(|b| b.1)
}

/// One start and one room big enough for every age group in `group`.
fn one_sitting(p: &Problem, link: &Links, s: &Schedule, group: &[usize]) -> Option<(usize, i64)> {
    let total: i64 = group.iter().map(|&j| p.items[j].size).sum();
    let mut starts: Vec<i64> = (p.days.iter().map(|d| d.0))
        .chain(p.items.iter().zip(s).filter_map(|(item, x)| x.map(|(_, t)| t + item.duration + p.gap)))
        .chain(p.rooms.iter().flat_map(|r| r.blocked.iter().map(|b| b.1)))
        .chain(p.days.iter().flat_map(|d| breaks_on(p, d.0).map(|b| b.1)))
        .collect();
    starts.sort_unstable();
    starts.dedup();
    let mut rooms: Vec<usize> = (0..p.rooms.len()).filter(|&r| p.rooms[r].capacity >= total && group.iter().all(|&j| p.items[j].may_use(r))).collect();
    rooms.sort_by_key(|&r| (p.rooms[r].capacity, r));
    let day_cost = p.days.iter().map(|d| d.1 - d.0).max().unwrap_or(0);
    let mut best: Option<(f64, i64, usize)> = None;
    for &start in &starts {
        let Some(&room) = rooms.iter().find(|&&r| {
            let mut trial = s.clone();
            group.iter().all(|&j| {
                let ok = fits(p, link, &trial, j, r, start);
                trial[j] = Some((r, start));
                ok
            })
        }) else {
            continue;
        };
        let cost = group.iter().map(|&j| added_waiting(p, s, j, start, day_cost)).sum::<f64>();
        if best.is_none_or(|b| (cost, start) < (b.0, b.1)) {
            best = Some((cost, start, room));
        }
    }
    best.map(|b| (b.2, b.1))
}

/// Places the items in `order`: heats of one event side by side with their final straight after,
/// everything else where it adds the least waiting, then earliest.
fn build(p: &Problem, link: &Links, order: &[usize]) -> Schedule {
    let mut s: Schedule = p.items.iter().map(|i| i.fixed).collect();
    let mut pending: Vec<usize> = order.iter().copied().filter(|&i| s[i].is_none()).collect();
    while !pending.is_empty() {
        // A final waits until its heats have been tried, and so does anyone sitting with it.
        let free = |i: usize| p.items[i].after.iter().all(|h| !pending.contains(h));
        let k = pending
            .iter()
            .position(|&i| free(i) && pending.iter().all(|&j| !p.sit_together(i, j) || free(j)))
            .or_else(|| pending.iter().position(|&i| free(i)))
            .unwrap_or(0);
        let i = pending.remove(k);
        if p.items[i].after.iter().any(|&h| s[h].is_none()) {
            continue;
        }
        if let Some(event) = p.items[i].heats_of {
            let group: Vec<usize> = std::iter::once(i).chain(pending.iter().copied().filter(|&j| p.items[j].heats_of == Some(event))).collect();
            if let Some(places) = together(p, link, &s, &group) {
                for (j, place) in places {
                    s[j] = Some(place);
                    pending.retain(|&x| x != j);
                }
                // book the final before anything else takes that slot
                for f in pending.clone() {
                    if p.items[f].after.contains(&i)
                        && let Some(place) = straight_after(p, link, &s, f)
                    {
                        s[f] = Some(place);
                        pending.retain(|&x| x != f);
                    }
                }
                continue;
            }
        }
        if p.items[i].sitting.is_some() {
            // join the sitting already booked, if the room still has seats
            let joined = (0..p.items.len()).filter(|&j| p.sit_together(i, j)).filter_map(|j| s[j]).filter(|&(r, t)| p.items[i].may_use(r) && fits(p, link, &s, i, r, t)).min_by_key(|&(r, t)| (t, r));
            if joined.is_some() {
                s[i] = joined;
                continue;
            }
            let ready = |j: usize| p.items[j].after.iter().all(|&h| s[h].is_some());
            let group: Vec<usize> = std::iter::once(i).chain(pending.iter().copied().filter(|&j| p.sit_together(i, j) && ready(j))).collect();
            if group.len() > 1
                && let Some(place) = one_sitting(p, link, &s, &group)
            {
                for j in group {
                    s[j] = Some(place);
                    pending.retain(|&x| x != j);
                }
                continue;
            }
        }
        let day_cost = p.days.iter().map(|d| d.1 - d.0).max().unwrap_or(0);
        let mut best: Option<(f64, i64, usize)> = None;
        for room in (0..p.rooms.len()).filter(|&r| p.items[i].may_use(r) && p.rooms[r].capacity >= p.items[i].size) {
            let mut starts: Vec<i64> = earliest(p, link, &s, i, room).into_iter().collect();
            starts.extend(next_to_others(p, link, &s, i, room));
            for start in starts {
                // a final that could not follow straight on comes as soon as it can
                let cost = if p.items[i].after.is_empty() { added_waiting(p, &s, i, start, day_cost) } else { start as f64 };
                if best.is_none_or(|b| (cost, start, room) < b) {
                    best = Some((cost, start, room));
                }
            }
        }
        s[i] = best.map(|(_, start, room)| (room, start));
    }
    s
}

/// Weighted change in waiting if item `i` starts at `start`, for its own children only.
fn added_waiting(p: &Problem, s: &Schedule, i: usize, start: i64, day_cost: i64) -> f64 {
    let item = &p.items[i];
    let mut total = 0.0;
    for &child in &item.people {
        let mut days: BTreeMap<i64, Vec<(i64, i64)>> = BTreeMap::new();
        for (other, place) in p.items.iter().zip(s) {
            let Some((_, t)) = *place else { continue };
            if other.people.contains(&child) {
                days.entry(t.div_euclid(DAY)).or_default().push((t, t + other.duration));
            }
        }
        if days.is_empty() {
            continue;
        }
        let change = match days.get_mut(&start.div_euclid(DAY)) {
            Some(v) => {
                let before = idle(v);
                v.push((start, start + item.duration));
                idle(v) - before
            }
            None => day_cost,
        };
        total += p.weights[child] * change as f64;
    }
    total
}

/// How many extra sittings the events that should sit together were split into.
fn split(p: &Problem, s: &Schedule) -> usize {
    let mut places: BTreeMap<usize, HashSet<(usize, i64)>> = BTreeMap::new();
    for (item, place) in p.items.iter().zip(s) {
        if let (Some(group), Some(place)) = (item.sitting, place) {
            places.entry(group).or_default().insert(*place);
        }
    }
    places.values().map(|v| v.len() - 1).sum()
}

/// Fewer unplaced items first, then fewer split sittings, then less waiting, then finishing earlier.
fn rank_of(p: &Problem, s: &Schedule) -> (usize, usize, f64, i64) {
    let unplaced = s.iter().filter(|x| x.is_none()).count();
    let finish = s.iter().zip(&p.items).filter_map(|(x, i)| x.map(|(_, t)| t + i.duration)).sum();
    (unplaced, split(p, s), waiting(p, s).score, finish)
}

/// Best schedule found: a sensible first order, then random reorderings while `keep_going` says so.
pub fn generate(p: &Problem, seed: u64, mut keep_going: impl FnMut(u32) -> bool) -> Schedule {
    let link = links(p);
    let mut order: Vec<usize> = (0..p.items.len()).collect();
    // Hardest first: biggest rooms needed, then the children who matter most.
    let weight = |i: usize| p.items[i].people.iter().map(|&c| p.weights[c]).sum::<f64>();
    order.sort_by(|&a, &b| p.items[b].size.cmp(&p.items[a].size).then(weight(b).total_cmp(&weight(a))).then(a.cmp(&b)));
    let mut best = build(p, &link, &order);
    let mut best_rank = rank_of(p, &best);
    if order.len() < 2 {
        return best;
    }
    let mut state = seed | 1;
    let mut random = |n: usize| {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        (state % n as u64) as usize
    };
    let mut round = 0;
    while keep_going(round) && (best_rank.0 > 0 || best_rank.1 > 0 || best_rank.2 > 0.0) {
        round += 1;
        let mut trial = order.clone();
        let moved = trial.remove(random(trial.len()));
        let to = random(trial.len() + 1);
        trial.insert(to, moved);
        let s = build(p, &link, &trial);
        let r = rank_of(p, &s);
        if r <= best_rank {
            (order, best, best_rank) = (trial, s, r);
        }
    }
    best
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 09:00 on day 0
    const NINE: i64 = 9 * 60;

    fn room(capacity: i64) -> Room {
        Room { capacity, blocked: vec![] }
    }

    fn item(people: &[usize]) -> Item {
        Item { duration: 60, size: people.len() as i64, people: people.to_vec(), ..Item::default() }
    }

    fn problem(rooms: Vec<Room>, items: Vec<Item>, children: usize) -> Problem {
        Problem { rooms, items, weights: vec![1.0; children], days: vec![(NINE, 17 * 60)], gap: 0, breaks: vec![] }
    }

    fn run(p: &Problem) -> Schedule {
        generate(p, 7, |i| i < 300)
    }

    #[test]
    fn a_child_is_never_in_two_places() {
        let p = problem(vec![room(10), room(10)], vec![item(&[0]), item(&[0])], 1);
        let s = run(&p);
        assert!(check(&p, &s).is_empty());
        assert_eq!(waiting(&p, &s).per_child, vec![0], "back to back");
    }

    #[test]
    fn blocked_times_and_capacity_are_respected() {
        let lunch = Room { capacity: 10, blocked: vec![(NINE, NINE + 120)] };
        let p = problem(vec![room(1), lunch], vec![item(&[0, 1, 2])], 3);
        let s = run(&p);
        assert_eq!(s[0], Some((1, NINE + 120)));
        assert!(check(&p, &s).is_empty());
    }

    #[test]
    fn a_final_follows_its_heats_and_heats_may_run_together() {
        let heat = Item { heats_of: Some(0), ..item(&[0, 1]) };
        let fin = Item { after: vec![0, 1], ..item(&[0, 1]) };
        let p = problem(vec![room(10), room(10)], vec![heat.clone(), heat, fin], 2);
        let s = run(&p);
        assert!(check(&p, &s).is_empty());
        assert_eq!(s[0].unwrap().1, s[1].unwrap().1);
        assert_eq!(s[2].unwrap().1, NINE + 60);
    }

    #[test]
    fn priority_children_wait_less() {
        // One room, three events: child 0 is in A and B, child 1 in A and C. Only one of them can be back to back twice.
        let mut p = problem(vec![room(10)], vec![item(&[0, 1]), item(&[0]), item(&[1])], 2);
        p.weights = vec![1.0, 5.0];
        let w = waiting(&p, &run(&p));
        assert_eq!(w.per_child[1], 0);
    }

    #[test]
    fn parallel_heats_are_not_counted_twice() {
        let p = problem(vec![room(10), room(10), room(10)], vec![item(&[0]), item(&[0]), item(&[0])], 1);
        let s = vec![Some((0, NINE)), Some((1, NINE)), Some((2, NINE + 120))];
        assert_eq!(waiting(&p, &s).per_child, vec![60]);
    }

    #[test]
    fn what_cannot_fit_is_left_unplaced() {
        let p = problem(vec![room(1)], vec![item(&[0, 1])], 2);
        assert_eq!(run(&p), vec![None]);
    }

    #[test]
    fn manual_moves_are_checked() {
        let mut p = problem(vec![room(10)], vec![item(&[0]), item(&[0])], 1);
        p.items[0].judges = vec![3];
        p.items[1].judges = vec![3];
        let w = check(&p, &vec![Some((0, NINE)), Some((0, NINE + 30))]);
        assert_eq!(w, vec![Warning::RoomClash { a: 0, b: 1 }, Warning::ChildClash { a: 0, b: 1, children: 1 }, Warning::JudgeClash { a: 0, b: 1 }]);
        assert_eq!(check(&p, &vec![Some((0, 8 * 60)), None]), vec![Warning::OutsideHours { item: 0 }]);
    }

    #[test]
    fn an_event_stays_in_its_allowed_rooms() {
        let mut only_second = item(&[0]);
        only_second.rooms = vec![1];
        let p = problem(vec![room(10), room(10)], vec![only_second], 1);
        assert_eq!(generate(&p, 1, |_| false), vec![Some((1, NINE))]);
        assert_eq!(check(&p, &vec![Some((0, NINE))]), vec![Warning::WrongRoom { item: 0 }]);
    }

    #[test]
    fn heats_run_side_by_side_and_the_final_follows() {
        let mut heat_a = item(&[0]);
        let mut heat_b = item(&[1]);
        (heat_a.heats_of, heat_b.heats_of) = (Some(0), Some(0));
        let mut last = item(&[0, 1]);
        last.after = vec![0, 1];
        let p = problem(vec![room(10), room(10)], vec![heat_a, heat_b, last, item(&[2])], 3);
        let s = generate(&p, 1, |_| false);
        assert_eq!(s[0].map(|x| x.1), s[1].map(|x| x.1));
        assert_ne!(s[0].map(|x| x.0), s[1].map(|x| x.0));
        assert_eq!(s[2].map(|x| x.1), s[0].map(|x| x.1 + 60));
        assert_eq!(check(&p, &vec![Some((0, NINE)), Some((1, NINE + 60)), None, None]), vec![Warning::HeatsApart { a: 0, b: 1 }]);
    }

    #[test]
    fn nothing_runs_over_a_break() {
        let mut p = problem(vec![room(10)], vec![item(&[0]), item(&[1])], 2);
        p.breaks = vec![(10 * 60, 11 * 60)];
        let s = generate(&p, 1, |_| false);
        let mut starts: Vec<i64> = s.iter().filter_map(|x| x.map(|x| x.1)).collect();
        starts.sort_unstable();
        assert_eq!(starts, vec![NINE, 11 * 60]);
        assert_eq!(check(&p, &vec![Some((0, NINE + 30)), None]), vec![Warning::OverBreak { item: 0 }]);
    }

    #[test]
    fn age_groups_of_one_event_sit_together() {
        let together = |people: &[usize]| Item { sitting: Some(0), ..item(people) };
        let mut p = problem(vec![room(1), room(10)], vec![together(&[0]), together(&[1]), together(&[2])], 3);
        let s = generate(&p, 1, |_| false);
        assert_eq!(s, vec![Some((1, NINE)); 3]);
        assert_eq!(check(&p, &s), vec![]);
        // two heats of one age group never share
        let heat = |people: &[usize]| Item { heats_of: Some(0), ..together(people) };
        let two = problem(vec![room(10), room(10)], vec![heat(&[0]), heat(&[1])], 2);
        let h = generate(&two, 1, |_| false);
        assert_ne!(h[0].unwrap().0, h[1].unwrap().0);
        // too small for all three: the third cannot squeeze in
        p.rooms[1].capacity = 2;
        let s = generate(&p, 1, |_| false);
        assert!(check(&p, &s).is_empty());
        assert_eq!(s.iter().filter(|x| **x == Some((1, NINE))).count(), 2);
        assert!(check(&p, &vec![Some((1, NINE)); 3]).contains(&Warning::Capacity { item: 0 }));
    }
}

/// Length of one round from the event's time, rounded up to five minutes (mirrors `roundMinutes`).
pub fn round_minutes(minutes: i64, per_child: bool, children: i64) -> i64 {
    let raw = if per_child { minutes * children.max(1) } else { minutes };
    ((raw + 4) / 5 * 5).clamp(5, DAY)
}

#[cfg(test)]
mod round_minutes_tests {
    use super::round_minutes;

    #[test]
    fn per_child_rounds_up_to_five() {
        assert_eq!(round_minutes(3, true, 17), 55);
        assert_eq!(round_minutes(45, false, 90), 45);
        assert_eq!(round_minutes(1, true, 0), 5);
        assert_eq!(round_minutes(10, true, 500), 1440);
    }
}
