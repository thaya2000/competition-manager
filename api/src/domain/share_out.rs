//! Sharing out the people of a dropped heat among the heats that stay.

/// For each person to move (given by school, in order) the index of the heat that takes them.
/// The smallest heat goes first; between equals, the one with fewer from that school.
pub fn share_out(heats: &[Vec<String>], moving: &[String]) -> Vec<usize> {
    let mut heats: Vec<Vec<String>> = heats.to_vec();
    let same = |a: &str, b: &str| a.trim().eq_ignore_ascii_case(b.trim());
    moving
        .iter()
        .filter_map(|school| {
            let to = (0..heats.len()).min_by_key(|&i| (heats[i].len(), heats[i].iter().filter(|s| same(s, school)).count()))?;
            heats[to].push(school.clone());
            Some(to)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::share_out;

    fn v(s: &[&str]) -> Vec<String> {
        s.iter().map(|x| x.to_string()).collect()
    }

    #[test]
    fn splits_evenly() {
        let heats = [v(&["a", "b", "c"]), v(&["d", "e", "f"])];
        let to = share_out(&heats, &v(&["g", "h", "i", "j"]));
        assert_eq!(to.iter().filter(|&&i| i == 0).count(), 2);
        assert_eq!(to.iter().filter(|&&i| i == 1).count(), 2);
    }

    #[test]
    fn evens_up_a_smaller_heat_first() {
        assert_eq!(share_out(&[v(&["a", "b", "c"]), v(&["d"])], &v(&["x", "y"])), vec![1, 1]);
    }

    #[test]
    fn keeps_schools_apart_between_equals() {
        assert_eq!(share_out(&[v(&["Hindu"]), v(&["Central"])], &v(&["hindu "])), vec![1]);
    }

    #[test]
    fn nowhere_to_go() {
        assert!(share_out(&[], &v(&["a"])).is_empty());
    }
}
