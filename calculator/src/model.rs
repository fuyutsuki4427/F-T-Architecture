use serde::{Deserialize, Serialize};
use std::{collections::BTreeMap, sync::LazyLock};

pub type Row = BTreeMap<String, String>;
pub type Result<T> = std::result::Result<T, String>;
#[derive(Deserialize)]
pub struct Field {
    pub key: String,
    pub label: String,
    pub kind: String,
    pub unit: String,
    pub group: String,
}
impl Field {
    pub fn header(&self) -> String {
        if self.unit.is_empty() {
            self.label.clone()
        } else {
            format!("{} ({})", self.label, self.unit)
        }
    }
}
pub static FIELDS: LazyLock<Vec<Field>> = LazyLock::new(|| {
    serde_json::from_str(include_str!("../../src/parameters/fields.json")).unwrap()
});
pub fn field(key: &str) -> Result<&'static Field> {
    FIELDS
        .iter()
        .find(|f| f.key == key)
        .ok_or_else(|| format!("未知参数 {key}"))
}
#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct Record {
    pub id: i64,
    pub rev: i64,
    pub data: Row,
}

fn number(v: &str) -> Result<f64> {
    v.trim()
        .parse::<f64>()
        .ok()
        .filter(|n| n.is_finite() && *n >= 0. && *n <= 1e12)
        .ok_or_else(|| "请输入 0 到 10¹² 的数值，不含单位".to_owned())
}
const RANGE_SEPARATORS: [char; 7] = ['-', '~', '～', '–', '—', '至', '－'];
const INVERTED_RANGE: &str = "区间下限大于上限";

pub fn intervals(v: &str) -> Result<Vec<(f64, f64)>> {
    let mut items = v
        .split([',', '，', '、', ';', '；', '/'])
        .map(|item| {
            if let Ok(n) = number(item) {
                return Ok((n, n));
            }
            let (l, r) = item.split_once(RANGE_SEPARATORS).unwrap_or((item, item));
            Ok((number(l)?, number(r)?))
        })
        .collect::<Result<Vec<_>>>()?;
    if items.iter().any(|(a, b)| a > b) {
        return Err(INVERTED_RANGE.into());
    }
    items.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut merged: Vec<(f64, f64)> = vec![];
    for (a, b) in items {
        if let Some(last) = merged.last_mut().filter(|x| x.1 >= a) {
            last.1 = last.1.max(b)
        } else {
            merged.push((a, b))
        }
    }
    Ok(merged)
}

// Read an unsigned decimal (including scientific notation) at the start of a token.
fn decimal_end(bytes: &[u8]) -> usize {
    let digits = |s: &[u8]| s.iter().take_while(|b| b.is_ascii_digit()).count();
    let mut end = digits(bytes);
    if bytes.get(end) == Some(&b'.') {
        let fraction = digits(&bytes[end + 1..]);
        if end + fraction > 0 {
            end += 1 + fraction;
        }
    }
    if end > 0 && matches!(bytes.get(end), Some(b'e' | b'E')) {
        let start = end + 1 + usize::from(matches!(bytes.get(end + 1), Some(b'+' | b'-')));
        let exponent = digits(&bytes[start..]);
        if exponent > 0 {
            end = start + exponent;
        }
    }
    end
}

fn segment_spans(v: &str) -> Vec<(f64, f64)> {
    let mut spans: Vec<(f64, f64)> = Vec::new();
    let mut previous_end = 0;
    let mut open = false;
    let mut i = 0;
    while i < v.len() {
        let len = decimal_end(&v.as_bytes()[i..]);
        if len == 0 {
            i += 1;
            continue;
        }
        let end = i + len;
        let gap = v[previous_end..i].trim();
        let range = open && gap.chars().count() == 1 && gap.starts_with(RANGE_SEPARATORS);
        let negative = !range && gap.ends_with(['-', '−', '－']);
        open = false;
        if let Ok(n) = number(&v[i..end]) {
            if !negative {
                if let Some(last) = spans.last_mut().filter(|last| range && last.0 <= n) {
                    last.1 = n;
                } else {
                    spans.push((n, n));
                    open = true;
                }
            }
        }
        previous_end = end;
        i = end;
    }
    spans
}

pub fn numeric_spans(v: &str) -> Vec<(f64, f64)> {
    if v.parse::<f64>().is_ok() {
        return number(v).map_or_else(|_| vec![], |n| vec![(n, n)]);
    }
    let (mut outer, mut inner) = (String::new(), Vec::new());
    let (mut depth, mut start) = (0usize, 0);
    for (end, c) in v
        .match_indices(['(', ')', '（', '）'])
        .chain(std::iter::once((v.len(), "")))
    {
        if depth == 0 {
            outer.push_str(&v[start..end]);
            outer.push(' ');
        } else {
            inner.extend(segment_spans(&v[start..end]));
        }
        match c {
            "(" | "（" => depth += 1,
            ")" | "）" => depth = depth.saturating_sub(1),
            _ => (),
        }
        start = end + c.len();
    }
    let spans = segment_spans(&outer);
    if spans.is_empty() {
        inner
    } else {
        spans
    }
}

fn looks_like_date(v: &str) -> bool {
    let b = v.as_bytes();
    let d = |i: usize| b.get(i).is_some_and(u8::is_ascii_digit);
    let date = b.len() >= 10
        && d(0)
        && d(1)
        && d(2)
        && d(3)
        && b[4] == b'-'
        && d(5)
        && d(6)
        && b[7] == b'-'
        && d(8)
        && d(9);
    if !date {
        return false;
    }
    if b.len() == 10 {
        return true;
    }
    b.len() == 19
        && matches!(b[10], b' ' | b'T')
        && d(11)
        && d(12)
        && b[13] == b':'
        && d(14)
        && d(15)
        && b[16] == b':'
        && d(17)
        && d(18)
}

pub fn clean(input: &Row) -> Result<Row> {
    let mut out = Row::new();
    for (k, raw) in input {
        let f = field(k)?;
        let v = raw.trim();
        if v.is_empty() {
            continue;
        }
        let identity = matches!(k.as_str(), "name" | "platform");
        let limit = match k.as_str() {
            "name" | "platform" => 128,
            "codes" => 200_000,
            _ => 2000,
        };
        if v.chars().count() > limit
            || v.chars()
                .any(|c| c.is_control() && (identity || !matches!(c, '\n' | '\r' | '\t')))
        {
            return Err(format!("{} 内容过长或有非法字符", f.label));
        }
        let val = match f.kind.as_str() {
            "number" => {
                if looks_like_date(v) {
                    return Err(format!("{} · 请勿填入日期格式，请检查单元格格式", f.label));
                }
                match number(v) {
                    Ok(n) => {
                        if k == "valves" && n.fract() != 0. {
                            return Err("多路阀路数应为整数".into());
                        }
                        n.to_string()
                    }
                    Err(_) if !numeric_spans(v).is_empty() => v.to_string(),
                    Err(e) => return Err(format!("{} · {e}", f.label)),
                }
            }
            "range" => {
                if looks_like_date(v) {
                    return Err(format!("{} · 请勿填入日期格式，请检查单元格格式", f.label));
                }
                match intervals(v) {
                    Ok(spans) => spans
                        .iter()
                        .map(|(a, b)| {
                            if a == b {
                                a.to_string()
                            } else {
                                format!("{a}–{b}")
                            }
                        })
                        .collect::<Vec<_>>()
                        .join(", "),
                    Err(e) if e != INVERTED_RANGE && !numeric_spans(v).is_empty() => v.to_string(),
                    Err(e) => return Err(format!("{} · {e}，示例 1200, 1300-1500", f.label)),
                }
            }
            _ => v.to_string(),
        };
        out.insert(k.clone(), val);
    }
    if !out.contains_key("name") {
        return Err("机型不能为空".into());
    }
    if let (Some(a), Some(b)) = (out.get("minMass"), out.get("maxMass")) {
        if matches!((number(a), number(b)), (Ok(min), Ok(max)) if min > max) {
            return Err("最小使用质量大于最大使用质量".into());
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn extracts_ranges_and_prefers_values_outside_annotations() {
        assert_eq!(
            numeric_spans("常用：1173（出厂轮距）-1329"),
            vec![(1173., 1329.)]
        );
        assert_eq!(
            numeric_spans("2780（90缸径）\n2200（80缸径）"),
            vec![(2780., 2780.), (2200., 2200.)]
        );
        assert_eq!(numeric_spans("测试（12.5-16.5）"), vec![(12.5, 16.5)]);
        assert_eq!(
            numeric_spans("试验 3.5±0.3 / 1e-3 / -5 MM"),
            vec![(3.5, 3.5), (0.3, 0.3), (0.001, 0.001)]
        );
        assert!(numeric_spans("≥-5").is_empty());
    }

    #[test]
    fn rejects_invalid_identity_and_strict_numeric_values() {
        let mut row = Row::from([("name".into(), "测试机型 (A) / B".into())]);
        assert!(clean(&row).is_ok());
        row.insert("name".into(), "机型\n名称".into());
        assert!(clean(&row).is_err());
        row.insert("name".into(), "型".repeat(128));
        assert!(clean(&row).is_ok());
        row.insert("name".into(), "型".repeat(129));
        assert!(clean(&row).is_err());
        row.insert("name".into(), "MODEL-TEST".into());
        row.insert("rear".into(), "200-100".into());
        assert!(clean(&row).unwrap_err().contains(INVERTED_RANGE));
        row.insert("rear".into(), "1200, 1300-1500".into());
        assert_eq!(clean(&row).unwrap()["rear"], "1200, 1300–1500");
        row.insert("length".into(), "-5".into());
        assert!(clean(&row).is_err());
        row.remove("length");
        row.insert("speed".into(), "2026-03-05 00:00:00".into());
        assert!(clean(&row).is_err());
        row.insert("speed".into(), "2026-03-05".into());
        assert!(clean(&row).is_err());
        row.remove("speed");
        row.insert(
            "codes".into(),
            (0..60)
                .map(|i| format!("{:080}", i))
                .collect::<Vec<_>>()
                .join(", "),
        );
        assert!(clean(&row).is_ok());
    }
}
