//! Port of `import/resolve.ts`: resolve category / competition cells to ids.

use super::headers::normalize_header;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CategoryRef {
    pub id: String,
    pub code: String,
    pub name: String,
    pub name_ta: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompetitionRef {
    pub id: String,
    pub age_category_id: String,
    pub code: String,
    pub name: String,
    pub name_ta: Option<String>,
}

trait Named {
    fn code(&self) -> &str;
    fn name(&self) -> &str;
    fn name_ta(&self) -> Option<&str>;
}
impl Named for CategoryRef {
    fn code(&self) -> &str {
        &self.code
    }
    fn name(&self) -> &str {
        &self.name
    }
    fn name_ta(&self) -> Option<&str> {
        self.name_ta.as_deref()
    }
}
impl Named for CompetitionRef {
    fn code(&self) -> &str {
        &self.code
    }
    fn name(&self) -> &str {
        &self.name
    }
    fn name_ta(&self) -> Option<&str> {
        self.name_ta.as_deref()
    }
}

fn lookup<'a, T: Named>(items: impl Iterator<Item = &'a T> + Clone, value: &str) -> Option<&'a T>
where
    T: 'a,
{
    let k = normalize_header(value);
    if k.is_empty() {
        return None;
    }
    items
        .clone()
        .find(|i| normalize_header(i.code()) == k)
        .or_else(|| items.clone().find(|i| normalize_header(i.name()) == k))
        .or_else(|| {
            items.clone().find(|i| i.name_ta().is_some_and(|t| !t.is_empty() && normalize_header(t) == k))
        })
}

/// By code first, then English name, then Tamil name; case and punctuation insensitive.
pub fn resolve_category<'a>(value: &str, categories: &'a [CategoryRef]) -> Option<&'a CategoryRef> {
    lookup(categories.iter(), value)
}

pub fn split_competitions(value: &str) -> Vec<String> {
    value
        .split([';', ',', '|', '\n', '\r'])
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect()
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ResolvedCompetitions {
    pub ids: Vec<String>,
    pub unknown: Vec<String>,
}

/// Resolves competition tokens inside one category. Unknown tokens are returned separately.
pub fn resolve_competitions(value: &str, category_id: &str, competitions: &[CompetitionRef]) -> ResolvedCompetitions {
    let in_cat: Vec<&CompetitionRef> = competitions.iter().filter(|c| c.age_category_id == category_id).collect();
    let mut ids: Vec<String> = Vec::new();
    let mut unknown: Vec<String> = Vec::new();
    for token in split_competitions(value) {
        match lookup(in_cat.iter().copied(), &token) {
            None => unknown.push(token),
            Some(c) => {
                if !ids.contains(&c.id) {
                    ids.push(c.id.clone());
                }
            }
        }
    }
    ResolvedCompetitions { ids, unknown }
}

#[cfg(test)]
pub(crate) mod test_fixtures {
    use super::*;

    pub fn categories() -> Vec<CategoryRef> {
        vec![
            CategoryRef { id: "c1".into(), code: "JR".into(), name: "Junior".into(), name_ta: Some("இளையோர்".into()) },
            CategoryRef { id: "c2".into(), code: "SR".into(), name: "Senior".into(), name_ta: None },
        ]
    }
    pub fn competitions() -> Vec<CompetitionRef> {
        let c = |id: &str, cat: &str, code: &str, name: &str, ta: Option<&str>| CompetitionRef {
            id: id.into(),
            age_category_id: cat.into(),
            code: code.into(),
            name: name.into(),
            name_ta: ta.map(Into::into),
        };
        vec![
            c("p1", "c1", "SPEECH", "Speech", Some("பேச்சு")),
            c("p2", "c1", "ESSAY", "Essay Writing", None),
            c("p3", "c2", "DEBATE", "Debate", None),
        ]
    }
}

#[cfg(test)]
mod tests {
    use super::test_fixtures::*;
    use super::*;

    #[test]
    fn resolves_by_code_english_name_and_tamil_name() {
        let cats = categories();
        assert_eq!(resolve_category("jr", &cats).map(|c| c.id.as_str()), Some("c1"));
        assert_eq!(resolve_category(" Senior ", &cats).map(|c| c.id.as_str()), Some("c2"));
        assert_eq!(resolve_category("இளையோர்", &cats).map(|c| c.id.as_str()), Some("c1"));
        assert!(resolve_category("XX", &cats).is_none());
    }
    #[test]
    fn resolves_several_competitions_within_the_category_only() {
        let comps = competitions();
        assert_eq!(
            resolve_competitions("SPEECH; essay writing, பேச்சு", "c1", &comps),
            ResolvedCompetitions { ids: vec!["p1".into(), "p2".into()], unknown: vec![] }
        );
        assert_eq!(
            resolve_competitions("DEBATE", "c1", &comps),
            ResolvedCompetitions { ids: vec![], unknown: vec!["DEBATE".into()] }
        );
    }
}
