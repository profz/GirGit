use serde::{Serialize, Deserialize};

fn main() {
    let arr: [u8; 4] = [1, 2, 3, 4];
    let s = serde_json::to_string(&arr).unwrap();
    println!("{s}");
}
